# LifeLink ML service

AI datasets and model artifacts are designed for S3-compatible object storage;
Convex stores versions, checksums, lineage and model references. See
[`docs/ai-storage.md`](../docs/ai-storage.md) for the bucket layout, capacity
plan, retention and the bounded local scalability results. Bulk storage requires
`requirements-storage.txt`; it is separate from the inference service.

Python 3.10+/3.13 FastAPI service for:

- **XGBoost blood-demand forecasting** (24-hour, 7-day and 30-day horizons;
  blood-group/component series; chronological holdout; rolling-average baseline).
- **Random Forest donor-response ranking** for consented donors. It never
  determines medical eligibility, compatibility or release.
- **Isolation Forest anomaly detection** with an explanatory trailing z-score.
- Optional **ANN donor**, **LSTM demand** and **Autoencoder inventory** inference, only after verified TensorFlow artifacts are installed.

Clinical compatibility, reservation and allocation remain deterministic in
LifeLink's shared rules engine. No model in this service decides whether blood
can be issued.

## Verified environment

All six models are trained and their artifacts verified on **Python 3.12.3**
with **TensorFlow 2.17.1 (CPU)**, Keras 3.5.0, XGBoost 2.1.4 and
scikit-learn 1.6.1; the **77-test suite** passes. `requirements.txt` pins
scikit-learn to the version the joblib artifacts were fitted with and selects
the NumPy/SciPy wheels appropriate to each interpreter. The Dockerfile targets
**Python 3.12** (`tensorflow-cpu==2.17.1` has no cp313 wheel) and installs both
`requirements.txt` and `requirements-deep.txt`, so the LSTM, ANN and Autoencoder
routes are served by the image instead of returning 503. The image is built on a
real Docker host by the [`ML service image`](../.github/workflows/ml-service-image.yml)
GitHub Actions workflow, which also runs `scripts/container_verify.sh` against
the running container: authenticated inference through all six models, 401s for
missing and invalid tokens, and restart recovery.

Deep training on CPU took about 3 minutes for all three networks. The Colab
notebook remains the way to retrain on a GPU; it is no longer required to
produce artifacts.

## Install and run (Windows PowerShell)

```powershell
cd ml_service
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python scripts/train_all.py
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

If Python 3.13 is unavailable, use Python 3.10+; state which interpreter is
actually running rather than claiming 3.13.

Liveness check (public, minimal):

```powershell
Invoke-RestMethod http://127.0.0.1:8000/livez | ConvertTo-Json -Depth 4
```

Authenticated readiness check:

```powershell
$headers = @{ Authorization = "Bearer $env:ML_SERVICE_TOKEN" }
Invoke-RestMethod http://127.0.0.1:8000/health -Headers $headers | ConvertTo-Json -Depth 8
```

For a production process set `ML_REQUIRE_AUTH=true`; startup then fails rather
than serving protected model endpoints without a token. The Dockerfile sets this
by default.

## Connect Convex

Convex Cloud cannot reach `127.0.0.1`. For local development, expose the service
through an HTTPS tunnel, or deploy the service. Set the deployment variables:

```powershell
bunx convex env set ML_SERVICE_URL "https://your-ml-service.example.org"
bunx convex env set ML_SERVICE_TOKEN "a-long-random-secret"
```

The same `ML_SERVICE_TOKEN` must be set in the ML process environment. Without
it, protected endpoints are unauthenticated and must not be exposed publicly.

The app uses:

- `ml.refreshDemandForecasts` → `POST /v1/predict/demand/batch`
- `ml.trainDemandModel` (admin) → `POST /v1/train/demand`
- `ml.runAnomalyScan` → `POST /v1/detect/anomalies`
- `ml.trainDonorModel` (admin) → `POST /v1/train/donor`
- donor invitation action → `POST /v1/predict/donor/batch`
- `ml.mlServiceStatus` → `GET /health` (bearer token required when configured)

## AI endpoints

Authenticated aliases for application integration:

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/ai/demand/predict` | XGBoost demand forecast |
| POST | `/ai/donor-response/predict` | Consent-gated Random Forest response score |
| POST | `/ai/inventory/anomaly-detect` | Isolation Forest + z-score review prompt |
| GET | `/ai/models` | Trained and missing model status |
| GET | `/ai/models/{name}/status` | One model's readiness |
| GET | `/ai/models/{name}/metrics` | Stored evaluation metrics |
| GET | `/ai/health` | AI service and model health |
| POST | `/ai/ann/predict` | ANN consented donor-response probability |
| POST | `/ai/ann/predict/batch` | Up to 50 donors; non-consented rows are refused individually |
| POST | `/ai/lstm/predict` | LSTM next-day demand forecast from 28 units |
| POST | `/ai/autoencoder/detect` | Autoencoder reconstruction-error review prompt |

Deep models report `not_trained` until a TensorFlow environment produces and
registers `.keras` artifacts, and they return **503** when the artifact or the
TensorFlow runtime is absent; they never fall back to another model. ANN scoring
rejects a non-consented single request with 403 and refuses non-consented rows
inside a batch. No metrics are fabricated.

The Convex donor escalation calls `/v1/predict/donor/batch` (Random Forest) and
then `/ai/ann/predict/batch`. ANN ordering replaces the Random Forest ordering
only when every candidate received an ANN score; a partial batch, a 503 or a
timeout keeps the Random Forest ranking, and a complete failure keeps distance
ordering. Invitations are only written for donors who already passed the
deterministic eligibility and consent checks.

## Deep training

### Local CPU run (actual result in this workspace)

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt tensorflow-cpu==2.17.1 keras==3.5.0
python scripts/train_all_deep.py        # ANN, LSTM, Autoencoder
python scripts/verify_deep_artifacts.py # loads each model, runs inference, writes checksums
python scripts/evaluate_all.py          # prints stored metrics only
python scripts/benchmark_inference.py   # latency, memory, artifact size, failure rate
```

Measured on deterministic synthetic data (Python 3.12.3, CPU, no GPU):

| Model | Version | Holdout result |
| --- | --- | --- |
| ANN donor | `ann-donor-20261212-144816` | ROC-AUC 0.7030, precision 0.8922, recall 0.6107, F1 0.7251, Brier 0.2239 |
| LSTM demand | `lstm-demand-20261212-135110` | MAE 0.3696, RMSE 0.5351, MAPE 7.03%, 7-day-mean baseline MAE 0.7355 (49.75% better) |
| Autoencoder inventory | `autoencoder-inventory-20261212-135243` | precision 0.8333, recall 1.0, F1 0.9091, false-positive rate 0.0213 |

The ANN run is reproducible and is judged on ranking quality:

- A fixed random seed (42) is set before the model is built, so the same code
  and data give the same result.
- Early stopping and checkpointing both watch **validation ROC-AUC** (higher is
  better, patience 12), not the validation loss.
- The metadata records a stratified **4-fold cross-validated ROC-AUC** on the
  train+validation rows: `cross_validation` holds the fold scores, mean and
  standard deviation, and `metrics` repeats the mean as `cv_roc_auc_mean` and
  the spread as `cv_roc_auc_std`. The folds never touch the 20% holdout.

The holdout alone is noisy on this data. One fixed-seed run scored ROC-AUC
0.7099 on the holdout but 0.5922 (std 0.048) in cross-validation, so one holdout
number is not evidence that a model got better. The active ANN is the restored
`ann-donor-20261212-144816` (holdout ROC-AUC 0.7030, same weights as
`ann-donor-20261129-044041`). A newer candidate that failed the comparison is
kept in `artifacts/deep/rejected/` with its comparison record.

On this synthetic set XGBoost is slightly more accurate than the LSTM (MAE
0.2998 vs 0.3696). Neither is deployed as "the more accurate model"; the LSTM is
available for sequence forecasting and the comparison is reported as measured.

The LSTM first trained with MAE 53.3 because the script inverse-transformed an
already-units prediction through the input scaler. That bug is fixed and a
regression test now asserts the stored LSTM beats its naive baseline.

### Colab / GPU

The reproducible GPU workflow is
[`notebooks/LifeLink_Deep_Training_Colab.ipynb`](notebooks/LifeLink_Deep_Training_Colab.ipynb).
It installs the pinned dependencies, reports the actual CPU/GPU device, runs the
existing `scripts/train_all_deep.py`, reports stored metrics, then loads each
model and runs a one-row inference with
`scripts/verify_deep_artifacts.py --package lifelink-deep-artifacts.zip`.

The verifier writes SHA-256 checksums, TensorFlow/Keras versions and a manifest
inside `artifacts/deep/`. It exits 2 if any model, scaler, history, metadata
field or inference check is missing. Extract the package into
`ml_service/artifacts/deep/`, then run the verifier and pytest again; do not
integrate a package that fails.

Current status: **ANN, LSTM and Autoencoder are trained and verified here**;
`artifacts/deep/deep-artifacts-manifest.json` records the SHA-256 checksums,
runtime versions and a one-row inference for each. These are synthetic-data
metrics and are not evidence of hospital performance. Retraining on real
hospital data requires an authorized dataset.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/livez` | Minimal unauthenticated liveness response for container probes. |
| GET | `/health` | Authenticated artifact readiness, model metadata and version. |
| GET | `/v1/models` | Versioned artifact summaries. |
| POST | `/v1/train/demand` | Train XGBoost from `{date, blood_group, component, units, is_synthetic}` records. Requires ≥60 continuous days per retained series. |
| POST | `/v1/predict/demand` | One group/component forecast. Requires ≥29 continuous days. |
| POST | `/v1/predict/demand/batch` | Up to 32 group/component series in one call. |
| POST | `/v1/train/donor` | Train Random Forest from consented labelled responses. Requires ≥40 samples with both classes. |
| POST | `/v1/predict/donor` | Response probability; rejects `consented: false`. |
| POST | `/v1/predict/donor/batch` | Up to 50 consented donors; returns probabilities, model versions, top model-wide factors and explicit non-causal explanation. |
| POST | `/v1/detect/anomalies` | Isolation Forest + trailing z-score findings. Requires ≥15 observations. |
| POST | `/v1/train/anomalies` | Refit Isolation Forest from labelled synthetic/normal observations. |

OpenAPI docs are served at `/docs` while the service is running.

## Artifacts and sample data

- `artifacts/demand_model.json` — XGBoost booster.
- `artifacts/demand_metadata.json` — version, chronological split, metrics.
- `artifacts/donor_response.joblib` and metadata.
- `artifacts/inventory_anomaly.joblib` and metadata.
- `artifacts/training-summary.json` — actual run summary.
- `artifacts/deep/` — TensorFlow artifacts, history, scaler, metadata, manifest
  and checksums for ANN, LSTM and Autoencoder (retrained and verified
  2026-12-12).
- `artifacts/inference-benchmark.json` — measured latency, memory, artifact size
  and failure rate for all six models on this machine.
- `data/*.csv` — deterministic, explicitly synthetic sample datasets.

The bundled metrics were measured on synthetic data. They are **not evidence of
hospital performance** and must not be presented as real-world accuracy.

## Tests

```powershell
$env:PYTHONPATH="ml_service;drone_bridge"
python -m pytest ml_service/tests drone_bridge/tests -q
```

The **77-test suite** (65 tests here, 12 in the root tests) covers artifact loading, real holdout metrics shape,
prediction horizons, insufficient-history refusal, consent rejection, batch
donor scoring with explainability, anomaly detection, authenticated
health/readiness, service-token enforcement, deep endpoints failing closed,
chronological split integrity, deep artifact verification failing closed, SITL
export validation and dry-run-only safety.

```powershell
# Python 3.13
py -3.13 -m pytest -q --junitxml=..\docs\python-3.13-test-results.xml
```

## Docker

```powershell
docker build -t lifelink-ml ml_service
docker run --rm -p 8000:8000 `
  -e ML_SERVICE_TOKEN="a-long-random-secret" `
  lifelink-ml
```

The image sets `ML_REQUIRE_AUTH=true`, so the token is mandatory. Its health
check uses `/livez`, which does not expose model metadata.

Build-time verification: the Dockerfile runs `scripts/verify_runtime.py`, which
loads the Keras, scikit-learn and XGBoost artifacts and runs one real inference
through each route, so an image whose wheels cannot deserialize the artifacts
fails to build. `scripts/container_verify.sh` builds, starts, probes
missing/invalid tokens, re-runs that check with the real token and exercises a
restart.

The image includes the checked-in artifacts. Set a persistent volume or retrain
from Convex after deployment if you want deployment-specific models.

Hosting, token rotation and the Convex wiring are covered in
[`docs/ml-service-deployment.md`](../docs/ml-service-deployment.md).
