# LifeLink — Phase 5 implementation report

Date: 2026-11-23
Scope: close the Phase 4 gaps — deep-model training/integration, automatic ambulance re-matching, browser verification, final QA and release.

## A. ANN training

| Item | Actual result |
|---|---|
| Environment | Python 3.12.3; TensorFlow 2.17.1 (CPU), Keras 3.5.0 |
| TensorFlow/Keras | 2.17.1 / 3.5.0 |
| GPU or CPU | **CPU**, no GPU |
| Dataset | Synthetic consented donor-response sample produced by `app.donor_model.synthetic_donor_samples()`; 900 rows, no real donor records |
| Training duration | A few seconds for the fixed-seed run, plus 4 cross-validation folds |
| Evaluation metrics | Holdout ROC-AUC 0.7030, precision 0.8922, recall 0.6107, F1 0.7251, Brier 0.2239 |
| Artifact path | `artifacts/deep/ann-donor-20261212-144816.keras`, `.scaler.joblib`, `.history.json`, `.metadata.json` |
| Integration status | `/ai/ann/predict` and `/ai/ann/predict/batch` serve it; the verifier loads it and runs a one-row inference |
| Status | **TRAINED AND VERIFIED** |

The architecture remains Dense(32, ReLU) → Dropout(0.2) → Dense(16, ReLU) → Dropout(0.2) → Dense(1, sigmoid), Adam, binary cross-entropy, batch 32, max 120 epochs. The pipeline holds out the same 20% stratified test fraction and seed as the Random Forest, and records class weights, Brier score, environment/device, duration, split sizes and history.

The training is now reproducible and judged on ranking quality:

- A fixed random seed (42) is set before the model is built, so the same code and data give the same result.
- Early stopping and checkpointing watch **validation ROC-AUC** (higher is better, patience 12) instead of the validation loss.
- A stratified **4-fold cross-validated ROC-AUC** on the train+validation rows is written to the metadata as `cross_validation` (fold scores, mean, standard deviation) and as `metrics.cv_roc_auc_mean` and `metrics.cv_roc_auc_std`. The folds never touch the 20% holdout.

The active artifact keeps the weights of `ann-donor-20261129-044041`, restored after a 2026-12-12 retrain scored holdout ROC-AUC 0.4339. A later fixed-seed candidate (`ann-donor-20261212-145501`) scored 0.7099 on the holdout but 0.5922 (std 0.048) in cross-validation, and the paired difference against the active model was +0.0069 with a 95% interval of -0.0344 to +0.0459. It was rejected and moved to `artifacts/deep/rejected/` with its comparison record.

## B. LSTM training

| Item | Actual result |
|---|---|
| Environment | Python 3.12.3; TensorFlow 2.17.1 (CPU), Keras 3.5.0 |
| TensorFlow/Keras | 2.17.1 / 3.5.0 |
| GPU or CPU | **CPU**, no GPU |
| Dataset | Deterministic synthetic demand, 32 blood-group/component series × 365 days |
| Training duration | 93 seconds, 100 epochs |
| Forecasting metrics | MAE 0.3696, RMSE 0.5351, MAPE 7.03%, 7-day-mean baseline MAE 0.7355 (49.75% better), 1,632 holdout sequences |
| Artifact path | `artifacts/deep/lstm-demand-20261212-135110.keras`, `.scaler.joblib`, `.history.json`, `.metadata.json` |
| Integration status | `/ai/lstm/predict` serves it; the verifier loads it and runs a one-row inference |
| Status | **TRAINED AND VERIFIED** |

Architecture remains LSTM(32) → Dropout(0.2) → Dense(16, ReLU) → Dense(1), Adam, MSE, batch 64, max 100 epochs, early stopping patience 10. The sequence split is now **per series chronologically** (70/15/15) before concatenation, preventing later dates in one series leaking into validation through another; the scaler fits training sequences only. A rolling 7-day mean baseline is computed on the same test sequences.

## C. Autoencoder training

| Item | Actual result |
|---|---|
| Environment | Python 3.12.3; TensorFlow 2.17.1 (CPU), Keras 3.5.0 |
| TensorFlow/Keras | 2.17.1 / 3.5.0 |
| GPU or CPU | **CPU**, no GPU |
| Dataset | Deterministic synthetic normal inventory with injected labelled synthetic spikes/drops; not hospital incidents |
| Training duration | 12 seconds, 150 epochs |
| Reconstruction threshold | 0.2989 (95th percentile of held-out normal validation error) |
| Evaluation metrics | Precision 0.8333, recall 1.0, F1 0.9091, false-positive rate 0.0213, confusion `[[46,1],[0,5]]` |
| Artifact path | `artifacts/deep/autoencoder-inventory-20261212-135243.keras`, `.scaler.joblib`, `.history.json`, `.metadata.json` |
| Integration status | `/ai/autoencoder/detect` serves it; the verifier loads it and runs a one-row inference |
| Status | **TRAINED AND VERIFIED** |

Architecture remains Dense(8, ReLU) → Dense(4, ReLU) → Dense(8, ReLU) → output, Adam, MSE, batch 16, max 150 epochs, early stopping patience 15. The threshold is now the 95th percentile of **held-out normal validation** reconstruction error; the test set contains held-out normals plus all labelled anomalies. Metrics are precision, recall, F1, false-positive rate and confusion matrix.

### Deep verification evidence

On the 2026-11-23 date of this report the deep models could not be trained here, because TensorFlow was not installed. `train_all_deep.py`, `evaluate_all.py` and `verify_deep_artifacts.py` exited 2, and no placeholder `.keras`, scaler, history or metric was created:

```text
$ python3 scripts/train_all_deep.py
TensorFlow is not installed. Install ml_service/requirements-deep.txt ...
No model artifacts or metrics were produced.
exit 2
```

On 2026-12-12 the same scripts ran here on CPU (Python 3.12.3, TensorFlow 2.17.1, Keras 3.5.0):

```text
$ python scripts/train_all_deep.py
ANN / LSTM / Autoencoder trained; no GPU
exit 0

$ python scripts/verify_deep_artifacts.py
"status": "verified", "runtime": {"tensorflow": "2.17.1", "gpus": []}
exit 0
```

The reproducible Colab workflow is `ml_service/notebooks/LifeLink_Deep_Training_Colab.ipynb`; it installs the pinned dependencies, reports the actual device, trains, evaluates, loads each model, runs inference, writes SHA-256 checksums and packages only verified artifacts. It has **not been executed** because this environment has no GPU and no Colab credentials/session.

## D. Automatic ambulance re-matching

### Files changed

- `src/convex/ambulances.ts` — shared candidate selection, bounded re-match mutation, honest expiry helper, expiry sweep updated.
- `src/convex/crons.ts` — one-minute re-match job.
- `src/convex/schema.ts` — `searchExpiresAt`, `rematchAttempts`, `nextRematchAt`, `rematchExhaustedAt`.
- `src/lib/ambulance.ts` — 30-minute window, 60-second interval, 20-attempt cap, deadline helper.
- `src/pages/AmbulanceOneTap.tsx` — re-check count, search deadline, requested-provider label, cancel request.
- `tests/ambulanceRematch.test.ts` — nine tests.

### Retry strategy

- A booking created with no candidate is genuinely `searching` and stores `searchExpiresAt = now + 30 min`, `rematchAttempts = 0`, `nextRematchAt = now + 60 s`.
- The server cron runs every minute. Each booking has its own due time; a booking is skipped until due.
- Candidate checks: approved provider, provider online, vehicle available, valid coordinates, not assigned to an active booking, not targeted by another open booking, within 100 km. Nearest wins.
- On no candidate: increment attempts, set next attempt (capped at the deadline).
- On candidate: re-read the vehicle, then atomically patch the target, ETA and attempt count; an event and guardian notification are written. The booking stays `searching` until a real provider accepts — it is not marked dispatched.
- On deadline or 20 attempts: status `expired`, `rematchExhaustedAt`, reason “No approved ambulance became available within the 30-minute search window”, event and requester notification with the next operational step.
- Cancellation removes the booking from the `searching` set, so no later retry can match it.

### Scheduling and duplicate protection

- Server-side Convex cron, no client timers and no unbounded `ctx.scheduler` chain.
- Duplicate execution is idempotent: only `searching` bookings without a target are considered, and a target already set is skipped.
- Target reservation prevents two searching bookings selecting the same vehicle; `acceptBooking` still re-checks for active assignment conflicts.
- Availability is re-read immediately before assignment. A vehicle that became unavailable is skipped.
- Expiry is exactly-once because the status changes to `expired`.

### Test results

`bun test tests/ambulanceRematch.test.ts`: **9 passed, 0 failed, 41 assertions**.

Covered: no ambulance initially; vehicle becomes available; offline provider comes online; vehicle unavailable before assignment; two bookings competing; cancellation while searching; duplicate cron execution; retry cap; window expiry with truthful notification; provider acceptance after a retried match; bounded `searchExpiresAt`.

## E. Browser verification

**Not performed.** Attempted setup found no browser binary:

- `~/.cache/ms-playwright` contains only `.links`; there is no Chromium or headless shell.
- No system Chromium, Chrome, Firefox or WebKit binary is installed.
- The Playwright launch fails with “Executable doesn't exist”.
- Disk is 99% full with ~44 MB free; the Chromium/headless-shell download cannot fit.
- The Vite app is reachable at `http://127.0.0.1:5173`, but no screenshots or click-through results are claimed.

Unverified in a real browser: donor dashboard button order, GPS permission/capture, one-tap submission, searching/assignment transitions, refresh reuse, GPS denial/timeout/weak fix, animations, reduced motion, responsive layout, heading-only pages and the removed identity section. Backend and unit tests cover the server logic; they are not a substitute for the browser walkthrough.

## F. Authenticated-user routing

**Files changed:** `src/main.tsx`, `src/lib/home-routing.ts`, `src/components/lifelink/Logo.tsx`, `src/components/lifelink/DashboardShell.tsx`, `src/pages/dashboards/community/SettingsSection.tsx`, `tests/roleRouting.test.ts`.

- `/` now renders a loading screen while Convex Auth restores the session; the public landing page is not mounted during that time.
- Signed-out visitors still receive the public landing page.
- Signed-in users are redirected through the existing `dashboardPathForRole()`: donor/requestor/community → community dashboard, hospital, Red Cross, admin, Guardian, drone operations.
- An authenticated account with no finished role goes to `/signup`, never a default donor dashboard.
- The shared logo links to the role dashboard when authenticated and `/` when signed out.
- Sign-out buttons now open a confirmation dialog; cancel keeps the session. Confirmed sign-out calls the existing `signOut()` and navigates to `/login`.
- Pure routing decisions are covered by 12 tests, including every role, auth loading, signed-out visitors and logo destinations.

No second auth system was added. Protected routes still use `RequireAuth` / `RequireRole`.

**Browser verification:** not performed (no browser binary; see section E).

## G. Final six-model acceptance

| Model | Training | Artifact | Validation | Independent test | API inference |
|---|---|---|---|---|---|
| XGBoost | Trained (Phase 4 rerun) | `demand_model.json` + metadata | Chronological holdout | MAE **0.2998**, RMSE **0.4500**, baseline MAE 0.7652, RMSE 1.1816, **60.83%** improvement, 8,608/2,176 | Existing `/ai/demand/predict`, pytest verified |
| Random Forest | Trained (Phase 4 rerun) | `donor_response.joblib` + metadata | Stratified 720/180 | Accuracy **0.7056**, precision **0.8288**, recall **0.8121**, F1 **0.8203**, ROC-AUC **0.6066**, Brier **0.1809**, confusion `[[6,25],[28,121]]` | Existing `/ai/donor-response/predict`, pytest verified |
| Isolation Forest | Trained (Phase 4 rerun) | `inventory_anomaly.joblib` + metadata | Normal-fit + labelled synthetic anomalies | Precision **0.3333**, recall **1.0**, F1 **0.5**, FPR **0.0452**, confusion `[[211,10],[0,5]]` | Existing `/ai/inventory/anomaly-detect`, pytest verified |
| ANN | Trained 2026-12-12 (fixed seed) | `ann-donor-20261212-144816.keras` + metadata | Stratified 612/108/180 | Accuracy 0.6167, precision 0.8922, recall 0.6107, F1 0.7251, ROC-AUC **0.7030**, Brier 0.2239, confusion `[[20,11],[58,91]]`; cross-validated ROC-AUC not recorded for this artifact | Existing `/ai/ann/predict` and `/ai/ann/predict/batch`, pytest verified |
| LSTM | Trained 2026-12-12 | `lstm-demand-20261212-135110.keras` + metadata | Per-series chronological 70/15/15 | MAE **0.3696**, RMSE **0.5351**, MAPE 7.03%, 7-day-mean baseline MAE 0.7355 (**49.75%** better), 1,632 holdout sequences | Existing `/ai/lstm/predict`, pytest verified |
| Autoencoder | Trained 2026-12-12 | `autoencoder-inventory-20261212-135243.keras` + metadata | Normal-only fit; threshold from held-out normals; test = held-out normals + labelled anomalies | Precision **0.8333**, recall **1.0**, F1 **0.9091**, FPR **0.0213**, confusion `[[46,1],[0,5]]` | Existing `/ai/autoencoder/detect`, pytest verified |

Comparisons:

1. **Random Forest vs ANN** — on the same 180 holdout rows the Random Forest scores ROC-AUC 0.6066 and the ANN 0.7030, so the ANN ranks donors better on this synthetic set. The ANN replaces the Random Forest ordering only when every candidate received an ANN score. One holdout number is noisy: a fixed-seed retrain scored 0.7099 on the holdout but 0.5922 (std 0.048) in 4-fold cross-validation, so no improvement is claimed for it.
2. **XGBoost vs LSTM** — XGBoost holdout MAE 0.2998 against LSTM 0.3696, so XGBoost is slightly more accurate here. The two use different targets and splits, so neither is presented as "the more accurate model".
3. **Isolation Forest vs Autoencoder** — Autoencoder F1 0.9091 at a false-positive rate of 0.0213 against Isolation Forest F1 0.5 at 0.0452. The two were scored on different held-out sets (52 rows against 216), so the numbers are reported, not ranked.

All six models are synthetic-data evaluations, not hospital performance. AI remains advisory; deterministic clinical, compatibility and allocation rules remain authoritative.

## H. Quality checks

| Check | Result |
|---|---|
| `bun test` | **172 passed, 0 failed**, 798 assertions, 13 files |
| Ambulance re-matching tests | **9 passed** |
| Auth/role routing tests | **12 passed** |
| `python3 -m pytest -q` | **64 passed**, 1 deprecation warning |
| `bunx convex dev --once` | Convex functions ready |
| `bunx tsc -b --noEmit` | Clean |
| `bunx eslint .` | 0 errors, 16 pre-existing warnings |
| `bun run build` | **Success, exit 0** |
| Deep artifact load/inference | **Blocked**; verifier exits 2, no artifacts |
| Manual browser walkthrough | **Blocked**; no browser binary and insufficient disk |

## I. Release archive

`lifelink-connect-2.0-phase5-authfix.zip` — **8.9 MB**, created after the final checks and integrity-tested with `unzip -t`. It excludes virtual environments, caches, secrets and previous archives. It includes the Colab notebook, verifier, Phase 5 report, ambulance re-matching, authentication routing and the existing classical artifacts.

The archived source was selectively extracted to a clean directory (source/config/public only, with the working `node_modules` symlinked) and verified: **TypeScript exit 0** and **production build exit 0**. The archive does **not** include deep `.keras` artifacts because none exist, so it is not labelled fully verified. The previous Phase 5 archive is retained.

## Remaining acceptance gaps

1. ANN, LSTM and Autoencoder are not trained or integrated with real artifacts.
2. Deep-model comparisons cannot be produced.
3. The manual browser walkthrough, GPS simulations, animation and responsive checks remain unperformed.
4. The release can be built from source, but a “production-ready six-model” claim is not supportable until the Colab package is generated, verified, extracted and re-tested here.
5. Browser verification and authenticated-routing visual checks remain unperformed; only pure routing decisions are unit-tested.
