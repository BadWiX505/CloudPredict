"""Vérifie l'artefact RÉEL livré par l'équipe ML (app/backend/models/model.json).

Les autres tests utilisent des fixtures mathématiques ; celui-ci contrôle le
modèle effectivement servi par l'application :
- il est chargé sans avertissement et ses exemples de référence (prédictions
  brutes calculées par le code du notebook sur de vraies lignes de test) sont
  reproduits ;
- l'API renvoie exactement ces prédictions brutes ;
- les poids et la standardisation du fichier des collègues sont conservés tels quels.
"""

from __future__ import annotations

import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from cloudpredict.config import BACKEND_DIR, DEFAULT_MODEL_PATH, Settings
from cloudpredict.features.engineering import EXPECTED_FEATURES
from cloudpredict.inference.service import ForecastService
from cloudpredict.main import create_app

ORIGINAL_PATH = BACKEND_DIR.parent.parent / "models" / "polynomial_regression.json"

pytestmark = pytest.mark.skipif(not DEFAULT_MODEL_PATH.exists(), reason="model.json réel absent")


@pytest.fixture(scope="module")
def artifact() -> dict:
    return json.loads(DEFAULT_MODEL_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def api() -> TestClient:
    return TestClient(create_app(Settings(seed=42, model_path=DEFAULT_MODEL_PATH)))


def test_loaded_without_warning_and_references_reproduced():
    service = ForecastService(DEFAULT_MODEL_PATH)
    assert service.status == "loaded" and service.detail is None
    info = service.info().model
    assert info.input_features == list(EXPECTED_FEATURES)
    assert info.prediction_horizon_minutes == 5
    assert info.warnings == []
    check = info.reference_check
    assert check["passed"] is True and check["count"] >= 3 and check["failed_inputs"] == 0
    assert check["max_abs_error"] < 1e-9


def test_api_model_and_health_report_the_delivered_model(api, artifact):
    health = api.get("/api/health").json()
    assert health["model"]["available"] is True and health["model"]["status"] == "loaded"
    body = api.get("/api/model").json()
    model = body["model"]
    assert body["available"] is True and model["reference_check"]["passed"] is True
    assert model["polynomial_degree"] == artifact["degree"]
    # Seules les métriques fournies par le notebook sont exposées.
    evaluation = model["evaluation"]
    assert evaluation["rmse"] == artifact["metrics"]["rmse_test"] and evaluation["r2"] == artifact["metrics"]["r2_test"]
    assert evaluation["mae"] is None and evaluation["loss_curve"] is None and evaluation["sklearn_comparison"] is None


def test_api_predict_reproduces_notebook_raw_predictions(api, artifact):
    examples = artifact["reference_examples"]
    assert examples
    for ex in examples:
        r = api.post(
            "/api/predict",
            json={"timestamp": ex["timestamp"], "metrics": ex["metrics"], "cpu_history": ex["cpu_history"]},
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["raw_prediction"] == pytest.approx(ex["expected_raw_prediction"], abs=1e-9)
        assert body["predicted_cpu"] == pytest.approx(min(100.0, max(0.0, ex["expected_raw_prediction"])), abs=1e-9)
        assert body["clipped"] is (not 0 <= ex["expected_raw_prediction"] <= 100)


def test_bias_handling_matches_notebook_formula(api, artifact):
    """ŷ = ((1 | x) − mean) / std · W, avec mean[0] = 0 et std[0] = 1 : w0 est le biais."""
    w, mean, std = (np.asarray(artifact[k]) for k in ("weights", "mean", "std"))
    assert mean[0] == 0 and std[0] == 1
    ex = artifact["reference_examples"][-1]
    features = api.post(
        "/api/predict", json={"timestamp": ex["timestamp"], "metrics": ex["metrics"], "cpu_history": ex["cpu_history"]}
    ).json()["features"]
    x = np.array([1.0] + [features[name] for name in artifact["feature_names"]])
    assert float(((x - mean) / std) @ w) == pytest.approx(ex["expected_raw_prediction"], abs=1e-9)


@pytest.mark.skipif(not ORIGINAL_PATH.exists(), reason="fichier des collègues absent")
def test_colleague_values_are_preserved(artifact):
    original = json.loads(ORIGINAL_PATH.read_text(encoding="utf-8"))
    for key, value in original.items():
        assert artifact[key] == value, f"{key} modifié par rapport à models/polynomial_regression.json"
    assert artifact["feature_names"] == list(EXPECTED_FEATURES)
