"""HTTP probe for a running ML service. Never prints the token."""

import json
import os
import urllib.error
import urllib.request
from datetime import date, timedelta

BASE = os.environ.get("ML_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
TOKEN = open(os.environ["ML_TOKEN_FILE"], encoding="utf-8").read().strip()
OLD = None
if os.environ.get("ML_OLD_TOKEN_FILE") and os.path.exists(os.environ["ML_OLD_TOKEN_FILE"]):
    candidate = open(os.environ["ML_OLD_TOKEN_FILE"], encoding="utf-8").read().strip()
    OLD = candidate if candidate and candidate != TOKEN else None


def points(days):
    today = date.today()
    return [
        {"date": (today - timedelta(days=off)).isoformat(), "units": float(4 + (off % 7) * 1.5)}
        for off in range(days - 1, -1, -1)
    ]


def call(method, path, body=None, token=TOKEN, timeout=90):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(f"{BASE}{path}", data=data, method=method)
    request.add_header("Content-Type", "application/json")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = response.read()
            try:
                return response.status, json.loads(payload or b"{}")
            except ValueError:
                return response.status, payload[:120].decode(errors="replace")
    except urllib.error.HTTPError as error:
        return error.code, error.read()[:200].decode(errors="replace")


def summarize(status, payload, keys):
    if not isinstance(payload, dict):
        return {"http": status, "body": payload}
    out = {"http": status}
    for key in keys:
        if key in payload:
            out[key] = payload[key]
    return out


results = {}
results["livez"] = call("GET", "/livez", token="")
status, health = call("GET", "/health")
results["health"] = summarize(status, health, ["status", "auth_required"])
status, catalog = call("GET", "/ai/models")
results["ai_models"] = {
    "http": status,
    "ready": sorted(m["name"] for m in catalog.get("models", []) if m.get("ready"))
    if isinstance(catalog, dict)
    else [],
    "not_ready": sorted(m["name"] for m in catalog.get("models", []) if not m.get("ready"))
    if isinstance(catalog, dict)
    else [],
}
results["xgboost_demand"] = summarize(
    *call("POST", "/v1/demand/forecast",
          {"blood_group": "O+", "component": "red_cells", "points": points(40), "horizon_days": 7}),
    ["status", "model_version", "horizons"])
results["random_forest_donor"] = summarize(
    *call("POST", "/v1/donor/predict",
          {"distance_km": 12.5, "days_since_donation": 120, "previous_donations": 4,
           "prior_response_rate": 0.6, "consented": True}),
    ["status", "model_version", "response_probability"])
results["isolation_forest"] = summarize(
    *call("POST", "/v1/inventory/anomaly", {"observations": points(30)}),
    ["status", "model_version"])
results["ann_donor"] = summarize(
    *call("POST", "/ai/ann/predict",
          {"distance_km": 12.5, "days_since_donation": 120, "previous_donations": 4,
           "prior_response_rate": 0.6, "consented": True}),
    ["status", "model_version", "response_probability"])
results["lstm_demand"] = summarize(
    *call("POST", "/ai/lstm/predict", {"units": [float(5 + i % 5) for i in range(28)]}),
    ["status", "model_version", "forecast_units"])
results["autoencoder_inventory"] = summarize(
    *call("POST", "/ai/autoencoder/detect", {"units": [float(6 + i % 4) for i in range(29)]}),
    ["status", "model_version", "reconstruction_error", "threshold"])
results["no_token"] = {"health_http": call("GET", "/health", token="")[0]}
results["invalid_token"] = {"health_http": call("GET", "/health", token="not-a-real-token")[0]}
if OLD:
    results["old_token_after_rotation"] = {"health_http": call("GET", "/health", token=OLD)[0]}

print(json.dumps(results, indent=2, default=str))
