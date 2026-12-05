"""Fail-closed runtime check: load every trained model and run real inference.

This is the check that must run *inside* the built container. It does not read
metadata and call that readiness: it drives the real FastAPI routes, so an
artifact that cannot be deserialized by the installed TensorFlow/Keras (or a
scaler that cannot be unpickled by the installed scikit-learn) fails the run.

Usage (from ``ml_service``):

    ML_SERVICE_TOKEN=... python scripts/verify_runtime.py
    docker run --rm -e ML_SERVICE_TOKEN=... lifelink-ml python scripts/verify_runtime.py

Exit status is 0 only when all six trained models produced a finite advisory
output and the documented authentication contract held. ``cnn_research`` is
reported as intentionally untrained and is never counted as ready.

The Dockerfile runs this at build time with authentication disabled, so a broken
image never ships; the deployment smoke test runs it again with the real token.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

TRAINED_MODELS = (
    "xgboost_demand",
    "random_forest_donor",
    "isolation_forest",
    "ann_donor",
    "lstm_demand",
    "autoencoder_inventory",
)


def _daily_points(days: int = 40) -> list[dict]:
    today = date.today()
    return [
        {
            "date": (today - timedelta(days=offset)).isoformat(),
            "units": float(4 + (offset % 7) * 1.5),
        }
        for offset in range(days - 1, -1, -1)
    ]


def _check(entry: dict, name: str, response, keys: tuple[str, ...]) -> None:
    """Require every key to exist; numeric keys must be finite numbers."""
    entry["status_code"] = response.status_code
    if response.status_code != 200:
        entry["ok"] = False
        entry["error"] = f"HTTP {response.status_code}: {response.text[:300]}"
        return
    try:
        payload = response.json()
    except ValueError:
        entry["ok"] = False
        entry["error"] = "Response was not JSON."
        return
    missing = [key for key in keys if key not in payload]
    if missing:
        entry["ok"] = False
        entry["error"] = f"Response missing {missing}."
        return
    for key in keys:
        value = payload[key]
        if isinstance(value, (bool, str)):
            # e.g. status="ok" / direction="spike": presence is the assertion.
            continue
        if not isinstance(value, (int, float)):
            entry["ok"] = False
            entry["error"] = f"{key} is not numeric: {value!r}"
            return
        if value != value or value in (float("inf"), float("-inf")):
            entry["ok"] = False
            entry["error"] = f"{key} is not finite."
            return
    entry["ok"] = True
    entry["model"] = name
    entry["model_version"] = payload.get("model_version")
    entry["output"] = {key: payload[key] for key in keys}
    if payload.get("status") not in (None, "ok"):
        entry["ok"] = False
        entry["error"] = f"Model reported status {payload.get('status')!r}."
        return
    entry["synthetic_training_data"] = payload.get("synthetic_training_data")


def main() -> int:
    token = os.environ.get("ML_SERVICE_TOKEN")
    try:
        from fastapi.testclient import TestClient
    except ImportError as error:  # pragma: no cover - environment dependent
        print(json.dumps({"ok": False, "error": f"TestClient unavailable: {error}"}))
        return 2

    from app.main import app

    headers = {"Authorization": f"Bearer {token}"} if token else {}
    client = TestClient(app)
    results: dict[str, dict] = {}
    failures: list[str] = []

    live = client.get("/livez")
    results["livez"] = {
        "ok": live.status_code == 200 and set(live.json()) <= {"status", "service", "version"},
        "status_code": live.status_code,
    }
    if not results["livez"]["ok"]:
        failures.append("livez")

    health = client.get("/health", headers=headers)
    results["health"] = {
        "ok": health.status_code == 200,
        "status_code": health.status_code,
        "detail": health.json() if health.status_code == 200 else health.text[:300],
    }
    if not results["health"]["ok"]:
        failures.append("health")

    catalog = client.get("/ai/models", headers=headers)
    catalog_ok = catalog.status_code == 200
    entries: dict[str, dict] = {}
    if catalog_ok:
        entries = {item["name"]: item for item in catalog.json().get("models", [])}
        catalog_ok = all(name in entries and entries[name].get("ready") for name in TRAINED_MODELS)
        catalog_ok = catalog_ok and entries.get("cnn_research", {}).get("ready") is False
    results["ai_models"] = {
        "ok": catalog_ok,
        "status_code": catalog.status_code,
        "ready": sorted(
            name for name, item in entries.items() if item.get("ready")
        ),
        "not_ready": sorted(
            name for name, item in entries.items() if not item.get("ready")
        ),
    }
    if not catalog_ok:
        failures.append("ai_models")

    probes = {
        "xgboost_demand": (
            "/v1/demand/forecast",
            {
                "blood_group": "O+",
                "component": "red_cells",
                "points": _daily_points(40),
                "horizon_days": 7,
            },
            ("status",),
        ),
        "random_forest_donor": (
            "/v1/donor/predict",
            {
                "distance_km": 12.5,
                "days_since_donation": 120,
                "previous_donations": 4,
                "prior_response_rate": 0.6,
                "consented": True,
            },
            ("response_probability",),
        ),
        "isolation_forest": (
            "/v1/inventory/anomaly",
            {"observations": _daily_points(30)},
            ("status",),
        ),
        "ann_donor": (
            "/ai/ann/predict",
            {
                "distance_km": 12.5,
                "days_since_donation": 120,
                "previous_donations": 4,
                "prior_response_rate": 0.6,
                "consented": True,
            },
            ("response_probability",),
        ),
        "lstm_demand": (
            "/ai/lstm/predict",
            {"units": [float(5 + (index % 5)) for index in range(28)]},
            ("forecast_units",),
        ),
        "autoencoder_inventory": (
            "/ai/autoencoder/detect",
            {"units": [float(6 + (index % 4)) for index in range(29)]},
            ("reconstruction_error", "threshold"),
        ),
    }

    for name, (path, body, keys) in probes.items():
        entry: dict = {"path": path}
        try:
            response = client.post(path, json=body, headers=headers)
        except Exception as error:  # noqa: BLE001 - report the exact failure
            entry["ok"] = False
            entry["error"] = f"{type(error).__name__}: {error}"
        else:
            _check(entry, name, response, keys)
            if entry.get("ok") and name == "xgboost_demand":
                # The forecast router returns horizons; require a numeric h24.
                payload = response.json()
                h24 = (payload.get("horizons") or {}).get("h24")
                if not isinstance(h24, (int, float)):
                    entry["ok"] = False
                    entry["error"] = "XGBoost response has no numeric h24 horizon."
        results[name] = entry
        if not entry.get("ok"):
            failures.append(name)

    if token:
        unauthorized = client.get("/health")
        results["auth_rejects_missing_token"] = {"status_code": unauthorized.status_code}
        results["auth_rejects_missing_token"]["ok"] = unauthorized.status_code == 401
        wrong = client.get("/health", headers={"Authorization": "Bearer not-the-real-token"})
        results["auth_rejects_invalid_token"] = {"status_code": wrong.status_code}
        results["auth_rejects_invalid_token"]["ok"] = wrong.status_code == 401
        for key in ("auth_rejects_missing_token", "auth_rejects_invalid_token"):
            if not results[key]["ok"]:
                failures.append(key)
    else:
        results["auth"] = {
            "ok": None,
            "skipped": "ML_SERVICE_TOKEN is unset; authentication was not exercised.",
        }

    try:
        import keras
        import sklearn
        import tensorflow as tf
        import xgboost

        runtime = {
            "python": sys.version.split()[0],
            "tensorflow": tf.__version__,
            "keras": keras.__version__,
            "scikit_learn": sklearn.__version__,
            "xgboost": xgboost.__version__,
        }
    except Exception as error:  # noqa: BLE001
        runtime = {"error": f"{type(error).__name__}: {error}"}

    report = {
        "ok": not failures,
        "failures": failures,
        "runtime": runtime,
        "models": results,
        "advisory_only": True,
    }
    print(json.dumps(report, indent=2, default=str))
    return 0 if not failures else 2


if __name__ == "__main__":
    raise SystemExit(main())
