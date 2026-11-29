"""Measure inference latency, memory, artifact size and failure rate.

Every number written here is measured in this process; nothing is estimated.
Deep models are skipped (and reported as skipped) when their artifact or the
TensorFlow runtime is absent.

Run from ``ml_service/``:
    python scripts/benchmark_inference.py
    python scripts/benchmark_inference.py --iterations 100 --output artifacts/inference-benchmark.json
"""

from __future__ import annotations

import argparse
import json
import platform
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import numpy as np

SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_ROOT))

from app.anomaly_model import AnomalyModel, Observation, synthetic_labeled_observations  # noqa: E402
from app.demand_model import DemandModel  # noqa: E402
from app.donor_model import DonorModel, DonorSample, synthetic_donor_samples  # noqa: E402
from app.features import (  # noqa: E402
    DemandPoint,
    group_records,
    normalize_points,
    synthetic_demand_records,
)

ARTIFACTS = SERVICE_ROOT / "artifacts"


def _rss_mb() -> float:
    """Resident set size in MiB from /proc, or NaN where unavailable."""
    try:
        with open("/proc/self/status", encoding="utf-8") as handle:
            for line in handle:
                if line.startswith("VmRSS:"):
                    return int(line.split()[1]) / 1024
    except OSError:
        pass
    return float("nan")


def _percentile(values: list[float], fraction: float) -> float:
    ordered = sorted(values)
    index = min(len(ordered) - 1, int(round(fraction * (len(ordered) - 1))))
    return ordered[index]


def _measure(name: str, artifacts: list[Path], call: Callable[[], Any], iterations: int) -> dict[str, Any]:
    before = _rss_mb()
    started = time.perf_counter()
    call()  # warm-up / first-call cost
    first_call_ms = (time.perf_counter() - started) * 1000
    latencies: list[float] = []
    failures = 0
    for _ in range(iterations):
        begin = time.perf_counter()
        try:
            result = call()
            if result is None:
                failures += 1
        except Exception:  # noqa: BLE001 - a failure is measured, never hidden
            failures += 1
        latencies.append((time.perf_counter() - begin) * 1000)
    after = _rss_mb()
    return {
        "model": name,
        "artifact_bytes": {
            path.name: path.stat().st_size for path in artifacts if path.exists()
        },
        "iterations": iterations,
        "first_call_ms": round(first_call_ms, 3),
        "p50_ms": round(statistics.median(latencies), 3),
        "p95_ms": round(_percentile(latencies, 0.95), 3),
        "max_ms": round(max(latencies), 3),
        "failures": failures,
        "failure_rate": round(failures / iterations, 4),
        "rss_mb_before": round(before, 1),
        "rss_mb_after": round(after, 1),
    }


def _demand_model(iterations: int) -> dict[str, Any]:
    model = DemandModel(ARTIFACTS)
    if not model.ready:
        return {"model": "xgboost_demand", "skipped": "artifact or metadata missing"}
    series = group_records(
        [
            record
            for record in synthetic_demand_records(days=120)
            if (record.blood_group, record.component) == ("O+", "red_cells")
        ]
    )
    red_cells = series[("O+", "red_cells")]
    points = normalize_points(
        [
            DemandPoint(date=day.isoformat(), units=units)
            for day, units in zip(red_cells.dates, red_cells.units)
        ],
        "O+",
        "red_cells",
    )
    return _measure(
        "xgboost_demand",
        [ARTIFACTS / "demand_model.json", ARTIFACTS / "demand_metadata.json"],
        lambda: model.predict(points, horizon_days=30),
        iterations,
    )


def _donor_model(iterations: int) -> dict[str, Any]:
    model = DonorModel(ARTIFACTS)
    if not model.ready:
        return {"model": "random_forest_donor", "skipped": "artifact or metadata missing"}
    sample = synthetic_donor_samples(count=1)[0]
    return _measure(
        "random_forest_donor",
        [ARTIFACTS / "donor_response.joblib", ARTIFACTS / "donor_metadata.json"],
        lambda: model.predict(sample),
        iterations,
    )


def _anomaly_model(iterations: int) -> dict[str, Any]:
    model = AnomalyModel(ARTIFACTS)
    if not model.ready:
        return {"model": "isolation_forest_inventory", "skipped": "artifact or metadata missing"}
    observations = [Observation(date=item.date, units=item.units) for item in synthetic_labeled_observations()]
    return _measure(
        "isolation_forest_inventory",
        [ARTIFACTS / "inventory_anomaly.joblib", ARTIFACTS / "anomaly_metadata.json"],
        lambda: model.detect(observations),
        iterations,
    )


def _latest(prefix: str) -> tuple[Path | None, dict[str, Any] | None]:
    for path in reversed(sorted((ARTIFACTS / "deep").glob(f"{prefix}-*.metadata.json"))):
        try:
            return path, json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
    return None, None


def _deep(iterations: int) -> list[dict[str, Any]]:
    try:
        from tensorflow import keras  # type: ignore
        import joblib  # type: ignore
    except ImportError:
        return [{"model": name, "skipped": "TensorFlow is not installed"} for name in
                ("ann_donor_response", "lstm_demand", "autoencoder_inventory")]

    results: list[dict[str, Any]] = []
    specs = {
        "ANN": ("ann-donor", "ann_donor_response"),
        "LSTM": ("lstm-demand", "lstm_demand"),
        "Autoencoder": ("autoencoder-inventory", "autoencoder_inventory"),
    }
    for kind, (prefix, label) in specs.items():
        metadata_path, metadata = _latest(prefix)
        if not metadata_path or not metadata:
            results.append({"model": label, "skipped": "artifact not trained"})
            continue
        version = metadata["version"]
        model_path = ARTIFACTS / "deep" / f"{version}.keras"
        scaler_path = ARTIFACTS / "deep" / f"{version}.scaler.joblib"
        if not model_path.exists() or not scaler_path.exists():
            results.append({"model": label, "skipped": "artifact or scaler missing"})
            continue
        model = keras.models.load_model(model_path, compile=False)
        scaler = joblib.load(scaler_path)
        if kind == "ANN":
            raw = np.asarray([[18.0, 140.0, 3.0, 0.6]], dtype=float)
            call = lambda: float(model.predict(scaler.transform(raw), verbose=0).ravel()[0])  # noqa: E731
        elif kind == "LSTM":
            raw = np.full((1, 28), 8.0, dtype=float)
            scaled = scaler.transform(raw.reshape(-1, 1)).reshape(1, 28, 1)
            call = lambda: float(model.predict(scaled, verbose=0).ravel()[0])  # noqa: E731
        else:
            raw = np.full((1, 7), 12.0, dtype=float)
            call = lambda: float(  # noqa: E731
                np.mean((model.predict(scaler.transform(raw), verbose=0) - scaler.transform(raw)) ** 2)
            )
        entry = _measure(label, [metadata_path, model_path, scaler_path], call, iterations)
        entry["version"] = version
        results.append(entry)
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--iterations", type=int, default=50)
    parser.add_argument("--output", type=Path, default=ARTIFACTS / "inference-benchmark.json")
    args = parser.parse_args()
    iterations = max(5, min(1000, args.iterations))

    started = time.perf_counter()
    payload: dict[str, Any] = {
        "measured_at": datetime.now(timezone.utc).isoformat(),
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "numpy": np.__version__,
            "cpu_count": __import__("os").cpu_count(),
        },
        "warning": (
            "Latency and memory were measured on this machine only. They are not "
            "production capacity guarantees."
        ),
        "models": [
            _demand_model(iterations),
            _donor_model(iterations),
            _anomaly_model(iterations),
            *_deep(iterations),
        ],
    }
    payload["total_seconds"] = round(time.perf_counter() - started, 3)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
