"""Guard the ANN training contract.

The 2026-12-12 retrain showed how easily this pipeline can regress: an
unfixed seed, stopping on ``val_loss`` and no cross-validated score let a
below-random model look acceptable. These tests run ``train_ann`` with a
stand-in for Keras, so they check the metadata contract in about a second
instead of retraining the network.
"""

from __future__ import annotations

import json
import sys
import types
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from scripts import deep_training


class _FakeHistory:
    def __init__(self, values: dict[str, list[float]]) -> None:
        self.history = values


class _FakeModel:
    def __init__(self) -> None:
        self.fit_kwargs: dict[str, Any] = {}

    def fit(self, x, y, **kwargs):
        self.fit_kwargs = kwargs
        return _FakeHistory(
            {
                "loss": [0.70, 0.68, 0.66],
                "auc": [0.55, 0.60, 0.57],
                "val_loss": [0.69, 0.67, 0.66],
                "val_auc": [0.50, 0.61, 0.58],
            }
        )

    def predict(self, x, verbose: int = 0):
        rows = len(x)
        return np.array([[0.30], [0.80]] * (rows // 2) + [[0.75]] * (rows % 2))


class _FakeKeras:
    def __init__(self) -> None:
        self.seeds: list[int] = []
        self.utils = types.SimpleNamespace(set_random_seed=self.seeds.append)
        self.callbacks = types.SimpleNamespace(
            EarlyStopping=_record_callbacks("EarlyStopping"),
            ModelCheckpoint=_record_callbacks("ModelCheckpoint"),
        )


def _record_callbacks(name: str):
    def factory(*args, **kwargs):
        created = getattr(_record_callbacks, "created", None)
        assert created is not None
        created.append({"name": name, "args": args, **kwargs})
        return types.SimpleNamespace(name=name, **kwargs)

    return factory


def _fake_tensorflow(keras_stub: _FakeKeras) -> types.ModuleType:
    module = types.ModuleType("tensorflow")
    module.__version__ = "test"
    module.keras = keras_stub
    module.config = types.SimpleNamespace(list_physical_devices=lambda kind: [])
    return module


@pytest.fixture()
def ann_run(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    keras_stub = _FakeKeras()
    _record_callbacks.created = []  # type: ignore[attr-defined]
    tensorflow_stub = _fake_tensorflow(keras_stub)
    monkeypatch.setitem(sys.modules, "tensorflow", tensorflow_stub)
    monkeypatch.setattr(deep_training, "require_tensorflow", lambda: tensorflow_stub)
    monkeypatch.setattr(
        deep_training,
        "_environment",
        lambda tf: {"tensorflow": "test", "device": "CPU", "random_seed": 42},
    )

    model = _FakeModel()
    seen: dict[str, Any] = {}

    def build(keras, features):
        seen["keras"] = keras
        seen["features"] = features
        return model

    def cross_validate(keras, X, y, class_weight, **kwargs):
        seen["cv_rows"] = len(X)
        return {
            "method": "unit-test cross-validation",
            "folds": 4,
            "fold_roc_auc": [0.61, 0.64, 0.58, 0.66],
            "mean_roc_auc": 0.6225,
            "std_roc_auc": 0.0304,
            "random_seed": 42,
        }

    monkeypatch.setattr(deep_training, "_build_ann_model", build)
    monkeypatch.setattr(deep_training, "_compile_ann", lambda keras, m: None)
    monkeypatch.setattr(deep_training, "_cross_validated_auc", cross_validate)

    metadata = deep_training.train_ann(tmp_path)
    written = next((tmp_path / "deep").glob("ann-donor-*.metadata.json"))
    return {
        "metadata": metadata,
        "stored": json.loads(written.read_text()),
        "keras": keras_stub,
        "model": model,
        "callbacks": _record_callbacks.created,  # type: ignore[attr-defined]
        "seen": seen,
    }


def test_ann_metadata_records_the_fixed_seed(ann_run: dict[str, Any]) -> None:
    assert deep_training.ANN_SEED == 42, "The ANN seed must stay pinned."
    assert ann_run["keras"].seeds == [42], "train_ann must seed Keras with ANN_SEED."
    for metadata in (ann_run["metadata"], ann_run["stored"]):
        assert metadata["random_seed"] == 42


def test_ann_stopping_and_checkpointing_follow_validation_roc_auc(
    ann_run: dict[str, Any],
) -> None:
    stopping = [
        cb for cb in ann_run["callbacks"] if cb["name"].endswith("EarlyStopping")
    ]
    checkpointing = [
        cb for cb in ann_run["callbacks"] if cb["name"].endswith("ModelCheckpoint")
    ]
    assert stopping, "train_ann must keep early stopping."
    assert checkpointing, "train_ann must keep best-checkpoint saving."
    for callback in stopping + checkpointing:
        assert callback["monitor"] == "val_auc"
        assert callback["mode"] == "max"

    for metadata in (ann_run["metadata"], ann_run["stored"]):
        early = metadata["early_stopping"]
        assert early["monitor"] == "val_auc"
        assert early["mode"] == "max"
        assert early["patience"] == 12
        # val_auc history peaks at epoch 2 (0.61).
        assert early["best_epoch"] == 2
        assert early["best_validation_roc_auc"] == pytest.approx(0.61)


def test_ann_metadata_records_cross_validated_roc_auc(ann_run: dict[str, Any]) -> None:
    for metadata in (ann_run["metadata"], ann_run["stored"]):
        cross = metadata["cross_validation"]
        assert cross["folds"] == 4
        assert cross["fold_roc_auc"] == [0.61, 0.64, 0.58, 0.66]
        assert cross["mean_roc_auc"] == pytest.approx(0.6225)
        assert cross["std_roc_auc"] == pytest.approx(0.0304)
        assert cross["random_seed"] == 42
        assert 0.0 <= cross["mean_roc_auc"] <= 1.0

        assert metadata["metrics"]["cv_roc_auc_mean"] == pytest.approx(0.6225)
        assert metadata["metrics"]["cv_roc_auc_std"] == pytest.approx(0.0304)


def test_ann_cross_validation_never_uses_the_holdout(ann_run: dict[str, Any]) -> None:
    metadata = ann_run["metadata"]
    dataset = metadata["dataset"]
    assert ann_run["seen"]["cv_rows"] == dataset["train"] + dataset["validation"]
    assert ann_run["seen"]["cv_rows"] != dataset["samples"]
