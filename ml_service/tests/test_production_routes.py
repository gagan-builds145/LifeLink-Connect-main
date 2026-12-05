"""Contract tests for the application-facing production routes.

These pin the paths LifeLink's Convex backend calls, the bearer-token rule and
the fact that liveness exposes no model metadata.
"""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.features import synthetic_demand_records

client = TestClient(app)


def _demand_points() -> list[dict]:
    records = [
        record
        for record in synthetic_demand_records()
        if record.blood_group == "O+" and record.component == "red_cells"
    ][-40:]
    return [{"date": record.date, "units": record.units} for record in records]


def _donor_payload(consented: bool = True) -> dict:
    return {
        "distance_km": 11.5,
        "days_since_donation": 96,
        "previous_donations": 4,
        "prior_response_rate": 0.6,
        "consented": consented,
    }


def test_livez_is_public_and_returns_no_model_metadata():
    response = client.get("/livez")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert set(body) == {"status", "service", "version"}


def test_forecast_route_matches_the_legacy_demand_route():
    payload = {
        "blood_group": "O+",
        "component": "red_cells",
        "points": _demand_points(),
        "horizon_days": 7,
    }
    production = client.post("/v1/demand/forecast", json=payload)
    legacy = client.post("/v1/predict/demand", json=payload)
    assert production.status_code == 200
    assert legacy.status_code == 200
    assert production.json()["model_version"] == legacy.json()["model_version"]
    assert len(production.json()["daily"]) == 7


def test_donor_route_enforces_consent_and_returns_model_version():
    refused = client.post("/v1/donor/predict", json=_donor_payload(consented=False))
    assert refused.status_code == 403
    allowed = client.post("/v1/donor/predict", json=_donor_payload())
    assert allowed.status_code == 200
    body = allowed.json()
    assert 0 <= body["response_probability"] <= 1
    assert body["model_version"].startswith("rf-donor-")


def test_inventory_anomaly_route_flags_a_spike_for_review():
    start = date(2026, 3, 1)
    observations = [
        {"date": (start + timedelta(days=index)).isoformat(), "units": 9 + (index % 2)}
        for index in range(40)
    ]
    observations.append({"date": (start + timedelta(days=40)).isoformat(), "units": 81})
    response = client.post("/v1/inventory/anomaly", json={"observations": observations})
    assert response.status_code == 200
    body = response.json()
    spikes = [finding for finding in body["findings"] if finding["direction"] == "spike"]
    assert spikes
    assert all(finding["reason"] for finding in spikes)


def test_production_routes_reject_invalid_payloads():
    assert client.post("/v1/demand/forecast", json={}).status_code == 422
    assert client.post("/v1/donor/predict", json={"distance_km": -1}).status_code == 422
    assert client.post("/v1/inventory/anomaly", json={"observations": []}).status_code == 422


def test_inference_requires_the_bearer_token_when_configured(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("ML_SERVICE_TOKEN", "contract-test-token")
    try:
        assert client.post("/v1/demand/forecast", json={}).status_code == 401
        assert client.get("/health").status_code == 401
        assert client.get("/ai/models").status_code == 401
        # Liveness stays public for container probes.
        assert client.get("/livez").status_code == 200
        authorized = client.get(
            "/health", headers={"Authorization": "Bearer contract-test-token"}
        )
        assert authorized.status_code == 200
        assert authorized.json()["auth_required"] is True
    finally:
        monkeypatch.delenv("ML_SERVICE_TOKEN", raising=False)


def test_required_routes_are_registered():
    paths = {route.path for route in app.routes}
    for required in (
        "/livez",
        "/health",
        "/ai/models",
        "/v1/demand/forecast",
        "/v1/donor/predict",
        "/v1/inventory/anomaly",
    ):
        assert required in paths
