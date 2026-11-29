from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from scripts.verify_deep_artifacts import verify

client = TestClient(app)


def _ann_payload(consented: bool = True) -> dict:
    return {
        "distance_km": 8.2,
        "days_since_donation": 120,
        "previous_donations": 3,
        "prior_response_rate": 0.6,
        "consented": consented,
    }


def test_ann_requires_consent_before_loading_any_model():
    response = client.post("/ai/ann/predict", json=_ann_payload(consented=False))
    assert response.status_code == 403
    assert "consented" in response.json()["detail"].lower()


def test_deep_endpoints_never_fabricate_a_prediction_when_untrained():
    ann = client.post("/ai/ann/predict", json=_ann_payload())
    lstm = client.post("/ai/lstm/predict", json={"units": [1.0] * 28})
    autoencoder = client.post("/ai/autoencoder/detect", json={"units": [1.0] * 30})

    assert ann.status_code in {200, 503}
    assert lstm.status_code in {200, 503}
    assert autoencoder.status_code in {200, 503}
    if ann.status_code == 503:
        assert "response_probability" not in ann.json()
        assert "not trained" in ann.json()["detail"].lower() or "tensorflow" in ann.json()[
            "detail"
        ].lower()
    else:
        assert 0.0 <= ann.json()["response_probability"] <= 1.0
        assert ann.json()["advisory_only"] is True
    if lstm.status_code == 200:
        assert lstm.json()["forecast_units"] >= 0
    if autoencoder.status_code == 200:
        assert autoencoder.json()["review_required"] is True


def test_deep_payload_shapes_are_validated():
    assert client.post("/ai/lstm/predict", json={"units": [1.0] * 27}).status_code == 422
    assert client.post("/ai/lstm/predict", json={"units": [-1.0] * 28}).status_code == 422
    assert client.post("/ai/autoencoder/detect", json={"units": [1.0] * 28}).status_code == 422
    assert client.post("/ai/autoencoder/detect", json={"units": [-1.0] * 30}).status_code == 422


def test_ann_batch_scores_consented_and_refuses_the_rest():
    response = client.post(
        "/ai/ann/predict/batch",
        json={
            "donors": [
                {
                    "donor_id": "consented-donor",
                    "distance_km": 7.5,
                    "days_since_donation": 150,
                    "previous_donations": 2,
                    "prior_response_rate": 0.7,
                    "consented": True,
                },
                {
                    "donor_id": "no-consent-donor",
                    "distance_km": 7.5,
                    "days_since_donation": 150,
                    "previous_donations": 2,
                    "prior_response_rate": 0.7,
                    "consented": False,
                },
            ]
        },
    )
    if response.status_code == 503:
        assert "not trained" in response.json()["detail"].lower() or "tensorflow" in response.json()[
            "detail"
        ].lower()
        return
    body = response.json()
    assert body["advisory_only"] is True
    by_id = {row["donor_id"]: row for row in body["results"]}
    assert by_id["consented-donor"]["status"] == "ok"
    assert 0.0 <= by_id["consented-donor"]["response_probability"] <= 1.0
    assert by_id["no-consent-donor"]["status"] == "forbidden"
    assert by_id["no-consent-donor"]["response_probability"] is None
    assert body["refused"] == 1


def test_stored_lstm_beats_its_own_naive_baseline_or_is_not_trained():
    """Guards the target-scaling regression that once inflated every forecast."""
    from scripts.evaluate_all import ARTIFACTS

    metadata_files = sorted((ARTIFACTS / "deep").glob("lstm-demand-*.metadata.json"))
    if not metadata_files:
        return
    metrics = json.loads(metadata_files[-1].read_text(encoding="utf-8"))["metrics"]
    assert metrics["mae"] < metrics["baseline_mae"]
    assert metrics["mape"] < 100


def test_verifier_fails_closed_without_artifacts(tmp_path: Path):
    status, report = verify(tmp_path, None)
    assert status == 2
    assert report["status"] == "failed"
    assert set(report["missing"]) == {"ANN", "LSTM", "Autoencoder"}
    assert not (tmp_path / "deep" / "deep-artifacts-manifest.json").exists()
