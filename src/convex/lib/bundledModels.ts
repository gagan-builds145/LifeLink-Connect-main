/**
 * Verified metadata for the ML artifacts bundled in `ml_service/artifacts`.
 *
 * Every value here was read from the artifact metadata, dataset files and the
 * training reports written by `scripts/train_all.py` / `train_all_deep.py`; the
 * SHA-256 checksums are of the exact checked-in files. The metrics were
 * measured on deterministic synthetic data, so they are recorded as synthetic
 * evidence, never as hospital performance.
 *
 * `cnn_research` is deliberately absent: no image dataset or image-based task
 * exists, so it must stay "not trained".
 */

export type BundledDatasetDescriptor = {
  datasetKey: string;
  version: string;
  stage: "raw" | "cleaned" | "processed" | "training" | "validation" | "testing";
  format: "parquet" | "csv" | "json";
  objectKey: string;
  sizeBytes: number;
  rowCount: number;
  checksumSha256: string;
  synthetic: boolean;
  containsPhi: boolean;
  source: string;
  schemaJson: string;
  retentionDays: number;
  lineage: string;
};

export type BundledModelDescriptor = {
  modelKind:
    | "xgboost_demand"
    | "random_forest_donor"
    | "isolation_forest"
    | "ann_donor"
    | "lstm_demand"
    | "autoencoder_inventory";
  version: string;
  purpose: string;
  framework: string;
  artifactKey: string;
  artifactFormat: "keras" | "joblib" | "json";
  sizeBytes: number;
  checksumSha256: string;
  trainedAt: string;
  metricsJson: string;
  trainingConfigJson: string;
  datasetKey: string;
};

export const BUNDLED_DATASETS: BundledDatasetDescriptor[] = [
  {
    "datasetKey": "demand-history",
    "version": "synthetic-2026-12-03",
    "stage": "training",
    "format": "csv",
    "objectKey": "datasets/training/demand-history/synthetic-2026-12-03/demand_history.csv",
    "sizeBytes": 838960,
    "rowCount": 11680,
    "checksumSha256": "74ab01579b489ef1bc03e5465b7751ac322e4b123ec36bc90ed94ff216c1bdad",
    "synthetic": true,
    "containsPhi": false,
    "source": "ml_service/data/demand_history.csv (deterministic synthetic generator)",
    "schemaJson": "{\"date\": \"string\", \"blood_group\": \"string\", \"component\": \"string\", \"units\": \"number\"}",
    "retentionDays": 365,
    "lineage": "32 blood-group/component series x 365 synthetic days"
  },
  {
    "datasetKey": "donor-responses",
    "version": "synthetic-2026-12-03",
    "stage": "training",
    "format": "csv",
    "objectKey": "datasets/training/donor-responses/synthetic-2026-12-03/donor_responses.csv",
    "sizeBytes": 29378,
    "rowCount": 900,
    "checksumSha256": "7881af888d7ff5c1c1abaf1323b3e0e8f8c752ff490f0c9d01eef3a4900a6cad",
    "synthetic": true,
    "containsPhi": false,
    "source": "ml_service/data/donor_responses.csv (deterministic synthetic generator)",
    "schemaJson": "{\"distance_km\": \"number\", \"days_since_donation\": \"number\", \"previous_donations\": \"number\", \"prior_response_rate\": \"number\", \"responded\": \"number\"}",
    "retentionDays": 365,
    "lineage": "synthetic consented donor-response sample; no real donor rows"
  },
  {
    "datasetKey": "inventory-observations",
    "version": "synthetic-2026-12-03",
    "stage": "training",
    "format": "csv",
    "objectKey": "datasets/training/inventory-observations/synthetic-2026-12-03/anomaly_observations.csv",
    "sizeBytes": 7208,
    "rowCount": 240,
    "checksumSha256": "0bf735dc0401203b78d1a36cecd3046d1b371dac1e59ec1a4bafa39b3a821e4a",
    "synthetic": true,
    "containsPhi": false,
    "source": "ml_service/data/anomaly_observations.csv (deterministic synthetic generator)",
    "schemaJson": "{\"date\": \"string\", \"units\": \"number\", \"is_anomaly\": \"number\"}",
    "retentionDays": 365,
    "lineage": "235 synthetic normal observations plus 5 labelled anomaly rows"
  }
];

export const BUNDLED_MODELS: BundledModelDescriptor[] = [
  {
    "modelKind": "xgboost_demand",
    "version": "xgboost-demand-2026-09-30-58530099a9",
    "purpose": "Advisory blood-demand forecast per blood group and component; never decides issue or allocation.",
    "framework": "xgboost-cpu 2.1.4",
    "artifactKey": "models/xgboost_demand/xgboost-demand-2026-09-30-58530099a9/demand_model.json",
    "artifactFormat": "json",
    "sizeBytes": 558763,
    "checksumSha256": "0e8023c035fd6c015e72fb88cf9163dc34f69245ac4b2dc23d33748f53f8c110",
    "trainedAt": "2026-12-03T10:06:19.779698+00:00",
    "metricsJson": "{\"mae\": 0.2998, \"rmse\": 0.45, \"baseline_mae\": 0.7652, \"baseline_rmse\": 1.1816, \"mae_improvement_pct\": 60.83, \"train_size\": 8608, \"holdout_size\": 2176, \"mean_actual\": 7.852}",
    "trainingConfigJson": "{\"feature_names\": 17, \"lookback_days\": 28, \"horizon\": \"1..90 days recursive\", \"split\": \"chronological\", \"dataset_label\": \"deterministic synthetic demand, 32 blood-group/component series, 365 days\", \"synthetic\": true, \"runtime\": \"python fastapi /v1/demand/forecast\"}",
    "datasetKey": "demand-history"
  },
  {
    "modelKind": "random_forest_donor",
    "version": "rf-donor-2026-12-03-f8337253ac",
    "purpose": "Ranks already-eligible, consented donors by response likelihood. Ordering only; never eligibility or contact.",
    "framework": "scikit-learn 1.6.1",
    "artifactKey": "models/random_forest_donor/rf-donor-2026-12-03-f8337253ac/donor_response.joblib",
    "artifactFormat": "joblib",
    "sizeBytes": 1674425,
    "checksumSha256": "22211f475e26ac68f07183d16e7e454fc0cbc7160224f2f95f6f886ed9ad51a3",
    "trainedAt": "2026-12-03T10:06:21.433455+00:00",
    "metricsJson": "{\"roc_auc\": 0.6066, \"accuracy\": 0.7056, \"precision\": 0.8288, \"recall\": 0.8121, \"f1\": 0.8203, \"brier_score\": 0.1809, \"confusion_matrix\": [[6, 25], [28, 121]], \"base_rate\": 0.83, \"class_imbalance\": {\"positive\": 747, \"negative\": 153, \"positive_ratio\": 0.83, \"handling\": \"class_weight=balanced\"}, \"calibration_note\": \"Probabilities are uncalibrated Random Forest scores. Brier score is reported; advisory ranking only, never clinical eligibility.\", \"train_size\": 720, \"holdout_size\": 180}",
    "trainingConfigJson": "{\"features\": 4, \"split\": \"chronological 80/20\", \"class_weight\": \"balanced\", \"dataset_label\": \"deterministic synthetic data\", \"synthetic\": true, \"runtime\": \"python fastapi /v1/donor/predict\"}",
    "datasetKey": "donor-responses"
  },
  {
    "modelKind": "isolation_forest",
    "version": "isolation-forest-2026-12-03-240",
    "purpose": "Flags unusual inventory/demand observations for human review. Never classifies fraud or changes stock.",
    "framework": "scikit-learn 1.6.1",
    "artifactKey": "models/isolation_forest/isolation-forest-2026-12-03-240/inventory_anomaly.joblib",
    "artifactFormat": "joblib",
    "sizeBytes": 3974136,
    "checksumSha256": "0eafc72db1dc892cd22bf13cdbb52216382077b4ec4a1e8d23aa857bd632b775",
    "trainedAt": "2026-12-03T10:06:22.799533+00:00",
    "metricsJson": "{\"precision\": 0.3333, \"recall\": 1.0, \"f1\": 0.5, \"false_positive_rate\": 0.0452, \"confusion_matrix\": [[211, 10], [0, 5]], \"holdout_size\": 226, \"labelled_anomalies\": 5, \"normal_samples\": 235}",
    "trainingConfigJson": "{\"contamination\": 0.02, \"explanation\": \"trailing z-score review prompt\", \"dataset_label\": \"deterministic synthetic data\", \"synthetic\": true, \"runtime\": \"python fastapi /v1/inventory/anomaly\"}",
    "datasetKey": "inventory-observations"
  },
  {
    "modelKind": "ann_donor",
    "version": "ann-donor-20261203-100635",
    "purpose": "Neural donor response likelihood, used only when every candidate is scored; Random Forest ranking is kept otherwise.",
    "framework": "tensorflow-cpu 2.17.1 / keras 3.5.0",
    "artifactKey": "models/ann_donor/ann-donor-20261203-100635/ann-donor-20261203-100635.keras",
    "artifactFormat": "keras",
    "sizeBytes": 33702,
    "checksumSha256": "c7d2f5d2310d59f51344ef788c716f5f72d9b2e4aa7216a113389d83fcc6b90b",
    "trainedAt": "2026-12-03T10:06:38.794854+00:00",
    "metricsJson": "{\"accuracy\": 0.6666666666666666, \"precision\": 0.8617886178861789, \"recall\": 0.7114093959731543, \"f1\": 0.7794117647058824, \"roc_auc\": 0.6131197228837412, \"brier_score\": 0.2303238678149396, \"confusion_matrix\": [[14, 17], [43, 106]], \"roc_curve_points\": 52, \"train_size\": 612, \"validation_size\": 108, \"test_size\": 180}",
    "trainingConfigJson": "{\"features\": 4, \"split\": \"chronological 68/12/20\", \"consent_gated\": true, \"dataset_label\": \"deterministic synthetic data\", \"synthetic\": true, \"runtime\": \"python fastapi /ai/ann/predict\"}",
    "datasetKey": "donor-responses"
  },
  {
    "modelKind": "lstm_demand",
    "version": "lstm-demand-20261203-100638",
    "purpose": "One-step-ahead demand forecast from a 30-day sequence; advisory comparison against XGBoost.",
    "framework": "tensorflow-cpu 2.17.1 / keras 3.5.0",
    "artifactKey": "models/lstm_demand/lstm-demand-20261203-100638/lstm-demand-20261203-100638.keras",
    "artifactFormat": "keras",
    "sizeBytes": 85235,
    "checksumSha256": "512e9467d64c9bf80526b9131d8eb2a6167ea542ed160f994657f22253023ceb",
    "trainedAt": "2026-12-03T10:07:41.117468+00:00",
    "metricsJson": "{\"mae\": 0.4337594126369439, \"rmse\": 0.5918028952991233, \"mape\": 9.518475530873399, \"baseline_mae\": 0.7355129551820728, \"baseline_rmse\": 1.1326168552852949, \"mae_improvement_pct\": 41.03, \"train_size\": 7520, \"validation_size\": 1632, \"holdout_size\": 1632, \"mean_actual\": 7.729166666666667}",
    "trainingConfigJson": "{\"sequence_length\": 28, \"scaled_target\": true, \"split\": \"chronological\", \"dataset_label\": \"deterministic synthetic demand, 32 blood-group/component series, 365 days\", \"synthetic\": true, \"runtime\": \"python fastapi /ai/lstm/predict\"}",
    "datasetKey": "demand-history"
  },
  {
    "modelKind": "autoencoder_inventory",
    "version": "autoencoder-inventory-20261203-100741",
    "purpose": "Reconstruction-error anomaly prompt for inventory series. Alerts only; never changes stock.",
    "framework": "tensorflow-cpu 2.17.1 / keras 3.5.0",
    "artifactKey": "models/autoencoder_inventory/autoencoder-inventory-20261203-100741/autoencoder-inventory-20261203-100741.keras",
    "artifactFormat": "keras",
    "sizeBytes": 27997,
    "checksumSha256": "68410dd3f7b69c24bbf24e89534ab32b7326d57ea6e2d0d45903a724ce6cfde2",
    "trainedAt": "2026-12-03T10:07:54.533701+00:00",
    "metricsJson": "{\"precision\": 0.7142857142857143, \"recall\": 1.0, \"f1\": 0.8333333333333334, \"false_positive_rate\": 0.0425531914893617, \"threshold\": 1.8067821443534218, \"confusion_matrix\": [[45, 2], [0, 5]], \"holdout_size\": 52, \"labelled_anomalies\": 5, \"normal_samples\": 47}",
    "trainingConfigJson": "{\"threshold\": \"validation reconstruction error\", \"window\": \"29..365 observations\", \"dataset_label\": \"deterministic synthetic data\", \"synthetic\": true, \"runtime\": \"python fastapi /ai/autoencoder/detect\"}",
    "datasetKey": "inventory-observations"
  }
];
