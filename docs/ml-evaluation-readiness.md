# ML evaluation readiness

This document defines what must happen before any model in `ml_service/` is
described as validated for a real blood bank. It is a checklist and a method,
not a claim of results. **No production accuracy figure exists for any model in
this repository.** Every number in `docs/ml-operations.md` was measured on
deterministic synthetic data.

Status vocabulary used here and in the final Milestone 2 report:

| Status | Meaning |
| --- | --- |
| Implemented | Code path exists and is exercised by tests. |
| Trained on synthetic data | An artifact exists and was produced by the checked-in training script. |
| Evaluated on synthetic data | Metrics were computed on a held-out synthetic split. |
| Live API verified | A real HTTP request reached the running service. |
| Convex integration verified | A Convex action made a real request to the service. |
| Application workflow verified | A user-facing flow completed end to end. |
| Production evaluation pending | No real-world data has been used. |

## 1. Data authorization and minimization

Real evaluation needs a written data-sharing agreement with the hospital or
blood bank before any export happens. Required before extraction:

- Named data controller, processor roles and lawful basis for processing.
- Purpose limitation: evaluation of demand forecasting and donor ranking only.
- Minimum fields required; every field below is optional until proven necessary.
- Retention period for the evaluation extract and its destruction date.
- Named approver (medical director plus data protection officer).

Minimization rules for the extract:

| Model | Fields needed | Fields that must never be exported |
| --- | --- | --- |
| Demand (XGBoost, LSTM) | date, component, units issued, units dispatched, stock on hand, district | donor identity, patient identity, case notes |
| Donor ranking (Random Forest, ANN) | invitation sent timestamp, response outcome, distance bucket, city, component | donor name, phone, email, exact address, ID numbers |
| Anomaly (Isolation Forest, autoencoder) | timestamp, component, stock delta, transaction type, facility | staff identity, free-text notes |

Direct identifiers are removed **before** the extract leaves the hospital:
name, phone, email, national ID, Aadhaar, address line, and any free-text field
that could contain them. Dates are shifted per subject where longitudinal
linkage is needed. Rows are pseudonymized with a rotating per-extract salt that
is not stored with the data.

## 2. Provenance

Every evaluation run must record:

- Source system, extract query text (or hash), extraction timestamp, row counts
  before and after filtering.
- SHA-256 of the extract file plus the salt identifier (never the salt itself).
- `ml_service/artifacts/training-summary.json` style record for the run:
  package versions, Python version, random seeds, git commit of the service.
- The approval reference from section 1.

The service already pins runtime versions and stores SHA-256 checksums for the
deep artifacts in `artifacts/deep/deep-artifacts-manifest.json`. The same
pattern must be used for real evaluation extracts.

## 3. Splits and leakage control

- **Time-based split is mandatory** for demand and anomaly models: train on the
  earliest window, validate on the next, test on the most recent window. Random
  row splits leak future information through lags and rolling features.
- No row in the test window may contribute to a feature used in that window.
  The one-step holdout used for the synthetic XGBoost run is not sufficient
  evidence for a 30-day recursive forecast; multi-step backtesting is required.
- Donor ranking uses a per-donor split, not a per-invitation split, so a donor
  cannot appear in both train and test.
- Anomaly evaluation must separate facilities and, where possible, calendar
  periods.
- Any row carrying consent withdrawal or audit-flagged status is excluded.

## 4. Baselines and acceptance criteria

Report each model against a naive baseline on the same test window or cohort:

| Model | Baseline to beat | Proposed acceptance gate (to be agreed with the hospital) |
| --- | --- | --- |
| XGBoost demand | 7-day moving average per component | MAE at least 10% lower, no component worse than baseline |
| LSTM demand | same moving average | MAE at least 10% lower over a 30-day recursive backtest |
| Random Forest / ANN donor ranking | distance-only ordering | precision@10 improvement without lowering acceptance yield |
| Isolation Forest | z-score-only rule | no increase in false positives at equal recall |
| Autoencoder | same z-score rule | F1 not worse than Isolation Forest |

Gates are proposals. The hospital sets the final numbers before the run starts,
so the result cannot be chosen after seeing it.

## 5. Drift and monitoring

Live inference telemetry is stored in the Convex `mlInferenceLog` table and
summarized by `ml.mlInferenceSummary` (p50/p95 latency, call count, failures,
fallbacks). That covers availability, not accuracy.

Before real use, add:

- **Input drift**: per-feature distribution comparison against the training
  window, alerted on a population stability index above an agreed threshold.
- **Output drift**: forecast error tracked against actual issues once they are
  recorded; anomaly flag rate per facility tracked weekly.
- **Delayed-label loop**: a scheduled job that joins stored predictions to
  realized outcomes and writes a rolling error metric.
- **Alert routing** to an on-call owner, with a documented rollback to the
  baseline ordering.

## 6. Versioning and rollback

- Artifact, scaler and metadata files are versioned together; a model is not
  promoted unless all three match the manifest checksum.
- Promotion and disabling are admin actions on `mlModels`, audited, and the
  admin console shows artifact presence, dataset label and dataset size.
- The previous active artifact must remain loadable so promotion can be
  reversed without retraining.
- Serving keeps a deterministic fallback: distance ordering for donor
  invitations and the moving-average forecast when the service is unreachable.
  The fail-safe is tested and must stay in place.

## 7. Reproducibility

`scripts/deep_training.py`, `scripts/benchmark_inference.py` and
`scripts/verify_deep_artifacts.py` are the entry points. A reproducible
evaluation run needs: fixed seeds, pinned requirements, a recorded commit, the
extract checksum and the exact command line. Any run that cannot be replayed
from those inputs is not evidence.

## 8. Safety boundaries (unchanged by evaluation)

- Compatibility, deferral, eligibility and release remain deterministic rules in
  `src/lib/blood.ts` and the Convex eligibility code. No model may override them.
- Anomaly detection never changes stock, reserves units or blocks a
  transaction. It raises an alert for human review.
- Donor ranking orders already-eligible, consented donors. A model score is
  never shown as a clinical reason and never bypasses consent.
- Newly trained artifacts stay inactive until an administrator promotes them.

## 9. What is verified today

- Implemented, trained on synthetic data and evaluated on synthetic data: all
  six models.
- Live API verified: authenticated HTTPS requests to the running FastAPI service
  (`/health`, `/ai/models`, `/v1/*`, `/ai/ann/predict`) returned expected
  responses, and unknown models, malformed bodies and oversized payloads were
  rejected.
- Convex integration verified: a Convex action reached the service over public
  HTTPS and the service logged the matching batch demand request.
- Application workflow verified: the scheduled forecast refresh and anomaly scan
  paths executed with stored results and persisted telemetry.
- Production evaluation pending: everything in sections 1-7 above.
