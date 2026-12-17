"""Tests du CALCUL (prétraitement + inférence) avec des artefacts fictifs.

La validation du vrai modèle de l'équipe ML reste à faire à la réception de
model.json (comparaison avec des prédictions brutes attendues).
"""

from __future__ import annotations

import json
import math

import numpy as np
import pytest

from .artifacts import BIAS, FEATURES, MEANS, STDS, WEIGHTS, client_for, mlr_artifact, nb_prepareData

T = "2024-03-01T23:55:00Z"
METRICS = {"cpu_usage": 42.0, "mem_usage": 55.0, "disk_read": 120.0, "disk_write": 80.0, "net_rx": 300.0, "net_tx": 250.0}
HISTORY = [
    {"timestamp": "2024-03-01T23:40:00Z", "cpu_usage": 35.0},
    {"timestamp": "2024-03-01T23:45:00Z", "cpu_usage": 38.0},
    {"timestamp": "2024-03-01T23:50:00Z", "cpu_usage": 40.0},
]


def body(**overrides):
    b = {"timestamp": T, "metrics": dict(METRICS), "cpu_history": [dict(h) for h in HISTORY]}
    b.update(overrides)
    return b


def expected_features(hour=23 + 55 / 60):
    return {
        **METRICS,
        "hour_sin": math.sin(2 * math.pi * hour / 24),
        "hour_cos": math.cos(2 * math.pi * hour / 24),
        "cpu_lag_5": 40.0,
        "cpu_lag_10": 38.0,
        "cpu_lag_15": 35.0,
    }


def manual_raw(features, standardized=True, bias=BIAS):
    x = np.array([features[f] for f in FEATURES])
    prepared = (x - np.array(MEANS)) / np.array(STDS) if standardized else x
    return bias + float(np.dot(WEIGHTS, prepared))


# ---------------------------------------------------------------------------
# Disponibilité sans artefact / artefact invalide
# ---------------------------------------------------------------------------


def test_backend_available_without_artifact(client):
    h = client.get("/api/health").json()
    assert h["status"] == "ok" and h["model"]["available"] is False and h["model"]["status"] == "missing"
    r = client.post("/api/predict", json=body())
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "model_unavailable"
    assert "introuvable" in r.json()["error"]["message"]
    # Les routes de consultation et de replay fonctionnent, prévision absente avec son état.
    vms = client.get("/api/vms").json()["vms"]
    assert all(v["forecast"] == {"status": "model_unavailable", "prediction": None, "detail": h["model"]["detail"]} for v in vms)
    step = client.post("/api/simulation/step", json={"cursor": None})
    assert step.status_code == 200 and step.json()["vms"][0]["forecast"]["prediction"] is None


def _perturb(key, value):
    return mlr_artifact(**{key: value})


INVALID = [
    ("{not json", "JSON illisible"),
    ("[1, 2]", "objet JSON"),
    (_perturb("feature_names", FEATURES[:-1]), "manquantes : cpu_lag_15"),
    (_perturb("feature_names", FEATURES[:-1] + ["cpu_lag_20"]), "inconnues : cpu_lag_20"),
    (_perturb("feature_names", FEATURES[:-1] + ["cpu_usage"]), "en double"),
    (_perturb("weights", WEIGHTS[:-1]), "weights contient 10 valeurs, 11 attendues"),
    (_perturb("standardization", {"enabled": True, "means": MEANS, "stds": STDS[:-1] + [0.0]}), "strictement positifs"),
    (_perturb("standardization", {"enabled": True, "means": MEANS, "stds": STDS[:-1] + [-1.0]}), "strictement positifs"),
    (_perturb("standardization", {"enabled": True, "means": MEANS}), "means et stds sont requis"),
    (_perturb("standardization", {"enabled": True, "means": MEANS[:3], "stds": STDS}), "means contient 3 valeurs"),
    (_perturb("standardization", {"enabled": False, "means": MEANS, "stds": STDS}), "ambigu"),
    (_perturb("prediction_horizon_minutes", 10), "+5 min"),
    (_perturb("time_convention", {"timezone": "Europe/Paris", "hour_includes_minutes": True}), "time_convention.timezone"),
    (_perturb("polynomial_degree", 2), "exige polynomial_degree = 1"),
    (json.dumps(mlr_artifact()).replace("12.5", "NaN"), "bias"),
    ({"degree": 1, "weights": [BIAS] + WEIGHTS, "mean": [0] + MEANS, "std": [1] + STDS}, "feature_names et prediction_horizon_minutes"),
    (
        {"degree": 1, "weights": [BIAS] + WEIGHTS, "mean": [5] + MEANS, "std": [1] + STDS, "feature_names": FEATURES, "prediction_horizon_minutes": 5},
        "mean[0] = 0",
    ),
]


@pytest.mark.parametrize(("artifact", "expected"), INVALID)
def test_invalid_artifact_keeps_backend_up(tmp_path, artifact, expected):
    c = client_for(tmp_path, artifact)
    h = c.get("/api/health")
    assert h.status_code == 200
    model = h.json()["model"]
    assert model["available"] is False and model["status"] == "invalid"
    assert expected in model["detail"], model["detail"]
    r = c.post("/api/predict", json=body())
    assert r.status_code == 503 and r.json()["error"]["code"] == "model_unavailable"
    assert c.get("/api/model").json()["model"] is None
    assert c.get("/api/vms").json()["vms"][0]["forecast"]["status"] == "model_unavailable"


# ---------------------------------------------------------------------------
# Calcul : standardisation, ordre des features, heure, lags, clipping
# ---------------------------------------------------------------------------


@pytest.fixture
def mlr(tmp_path):
    return client_for(tmp_path, mlr_artifact())


def test_model_loaded_and_described(mlr):
    h = mlr.get("/api/health").json()["model"]
    assert h == {"available": True, "status": "loaded", "name": "fixture-de-test", "detail": None}
    m = mlr.get("/api/model").json()["model"]
    assert m["model_type"] == "Multiple Linear Regression"
    assert m["feature_names"] == FEATURES and m["input_features"] == FEATURES
    assert m["weights"] == WEIGHTS and m["bias"] == BIAS
    assert m["standardization"] == {"enabled": True, "means": MEANS, "stds": STDS}
    assert m["time_convention"]["timezone"] == "UTC" and m["time_convention"]["source"] == "artefact"


def test_standardized_inference_matches_formula(mlr):
    r = mlr.post("/api/predict", json=body())
    assert r.status_code == 200
    out = r.json()
    assert out["raw_prediction"] == pytest.approx(manual_raw(expected_features()), abs=1e-9)
    assert out["predicted_cpu"] == pytest.approx(out["raw_prediction"])
    assert out["clipped"] is False
    assert out["source_timestamp"] == T and out["target_timestamp"] == "2024-03-02T00:00:00Z"
    assert out["horizon_minutes"] == 5


def test_inference_without_standardization(tmp_path):
    c = client_for(tmp_path, mlr_artifact(standardization={"enabled": False}))
    out = c.post("/api/predict", json=body()).json()
    assert out["raw_prediction"] == pytest.approx(manual_raw(expected_features(), standardized=False), abs=1e-9)


def test_features_follow_declared_order_and_values(mlr):
    feats = mlr.post("/api/predict", json=body()).json()["features"]
    assert list(feats) == FEATURES
    for k, v in expected_features().items():
        assert feats[k] == pytest.approx(v, abs=1e-12), k


def test_permuted_feature_order_gives_same_prediction(tmp_path):
    perm = [10, 3, 7, 0, 5, 1, 9, 2, 8, 4, 6]
    art = mlr_artifact(
        feature_names=[FEATURES[i] for i in perm],
        weights=[WEIGHTS[i] for i in perm],
        standardization={"enabled": True, "means": [MEANS[i] for i in perm], "stds": [STDS[i] for i in perm]},
    )
    out = client_for(tmp_path, art).post("/api/predict", json=body()).json()
    assert list(out["features"]) == [FEATURES[i] for i in perm]
    assert out["raw_prediction"] == pytest.approx(manual_raw(expected_features()), abs=1e-9)


def test_wrong_order_without_reordering_would_differ(tmp_path):
    # Garde-fou : déclarer un ordre différent SANS permuter les poids change bien le résultat.
    art = mlr_artifact(feature_names=list(reversed(FEATURES)))
    out = client_for(tmp_path, art).post("/api/predict", json=body()).json()
    assert out["raw_prediction"] != pytest.approx(manual_raw(expected_features()), abs=1e-6)


def test_hour_uses_utc_with_minutes(mlr):
    # Même instant exprimé avec un décalage +02:00 : même heure UTC, même prévision.
    shifted = body(
        timestamp="2024-03-02T01:55:00+02:00",
        cpu_history=[
            {"timestamp": "2024-03-02T01:40:00+02:00", "cpu_usage": 35.0},
            {"timestamp": "2024-03-02T01:45:00+02:00", "cpu_usage": 38.0},
            {"timestamp": "2024-03-02T01:50:00+02:00", "cpu_usage": 40.0},
        ],
    )
    a = mlr.post("/api/predict", json=body()).json()
    b = mlr.post("/api/predict", json=shifted).json()
    assert b["raw_prediction"] == pytest.approx(a["raw_prediction"], abs=1e-12)
    assert b["source_timestamp"] == T


def test_hour_without_minutes_convention(tmp_path):
    c = client_for(tmp_path, mlr_artifact(time_convention={"timezone": "UTC", "hour_includes_minutes": False}))
    feats = c.post("/api/predict", json=body()).json()["features"]
    assert feats["hour_sin"] == pytest.approx(math.sin(2 * math.pi * 23 / 24))


def test_missing_time_convention_is_flagged(tmp_path):
    art = mlr_artifact()
    del art["time_convention"]
    c = client_for(tmp_path, art)
    h = c.get("/api/health").json()["model"]
    assert h["status"] == "loaded" and "time_convention absente" in h["detail"]
    tc = c.get("/api/model").json()["model"]["time_convention"]
    assert tc["hour_includes_minutes"] is True and "défaut" in tc["source"]


def test_lags_derived_from_timestamps_not_order(mlr):
    shuffled = body(cpu_history=[HISTORY[2], HISTORY[0], HISTORY[1]])
    a = mlr.post("/api/predict", json=body()).json()
    b = mlr.post("/api/predict", json=shuffled).json()
    assert b["features"]["cpu_lag_5"] == 40.0 and b["features"]["cpu_lag_15"] == 35.0
    assert a["raw_prediction"] == b["raw_prediction"]


@pytest.mark.parametrize(
    ("history", "code"),
    [
        (HISTORY[1:], "missing_lag"),
        ([], "missing_lag"),
        (HISTORY + [{"timestamp": "2024-03-01T23:50:00Z", "cpu_usage": 41.0}], "duplicate_lag"),
        (HISTORY + [{"timestamp": "2024-03-01T23:35:00Z", "cpu_usage": 30.0}], "unexpected_history_timestamp"),
        (HISTORY[:2] + [{"timestamp": "2024-03-01T23:52:00Z", "cpu_usage": 40.0}], "unexpected_history_timestamp"),
        (HISTORY + [{"timestamp": T, "cpu_usage": 42.0}], "unexpected_history_timestamp"),
    ],
)
def test_incomplete_or_ambiguous_lags_are_rejected(mlr, history, code):
    r = mlr.post("/api/predict", json=body(cpu_history=history))
    assert r.status_code == 422
    assert r.json()["error"]["code"] == code


def test_missing_lag_message_is_precise(mlr):
    err = mlr.post("/api/predict", json=body(cpu_history=HISTORY[:2])).json()["error"]
    assert err["details"] == {"missing": ["cpu_lag_5"]}
    assert "cpu_lag_5" in err["message"]


@pytest.mark.parametrize(
    "patch",
    [
        {"timestamp": "2024-03-01T23:55:00"},  # sans fuseau : ambigu
        {"metrics": {**METRICS, "cpu_usage": 120}},
        {"metrics": {**METRICS, "net_rx": -1}},
        {"metrics": {k: v for k, v in METRICS.items() if k != "mem_usage"}},
        {"metrics": {**METRICS, "extra": 1}},
    ],
)
def test_invalid_inputs_rejected(mlr, patch):
    r = mlr.post("/api/predict", json=body(**patch))
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"


def test_non_finite_input_rejected(mlr):
    raw = json.dumps(body()).replace("120.0", "NaN")
    r = mlr.post("/api/predict", content=raw, headers={"content-type": "application/json"})
    assert r.status_code == 422


@pytest.mark.parametrize(("bias", "expected", "clipped"), [(500.0, 100.0, True), (-500.0, 0.0, True)])
def test_clipping_applies_to_predicted_cpu_only(tmp_path, bias, expected, clipped):
    out = client_for(tmp_path, mlr_artifact(bias=bias)).post("/api/predict", json=body()).json()
    assert out["predicted_cpu"] == expected and out["clipped"] is clipped
    assert out["raw_prediction"] == pytest.approx(manual_raw(expected_features(), bias=bias), abs=1e-9)
    assert out["raw_prediction"] != expected


# ---------------------------------------------------------------------------
# Un seul service pour toutes les routes
# ---------------------------------------------------------------------------


def test_replay_and_predict_use_same_service(mlr):
    cursor = 120
    vm = mlr.get("/api/vms/vm-04", params={"cursor": cursor}).json()
    assert vm["forecast"]["status"] == "available"
    hist = mlr.get("/api/vms/vm-04/history", params={"cursor": cursor, "limit": 4}).json()["points"]
    current = hist[-1]
    req = {
        "timestamp": current["timestamp"],
        "metrics": {k: current[k] for k in METRICS},
        "cpu_history": [{"timestamp": p["timestamp"], "cpu_usage": p["cpu_usage"]} for p in hist[:-1]],
    }
    direct = mlr.post("/api/predict", json=req).json()
    replay = vm["forecast"]["prediction"]
    for key in ("raw_prediction", "predicted_cpu", "clipped", "source_timestamp", "target_timestamp"):
        assert replay[key] == direct[key], key

    step = mlr.post("/api/simulation/step", json={"cursor": cursor - 1}).json()
    stepped = next(v for v in step["vms"] if v["vm_id"] == "vm-04")["forecast"]["prediction"]
    assert stepped == replay


def test_all_replay_vms_get_forecasts(mlr):
    vms = mlr.get("/api/vms").json()["vms"]
    assert all(v["forecast"]["status"] == "available" and 0 <= v["forecast"]["prediction"]["predicted_cpu"] <= 100 for v in vms)


# ---------------------------------------------------------------------------
# Format natif du notebook d'entraînement (régression polynomiale Ridge)
# ---------------------------------------------------------------------------


def _notebook_artifact(degree: int, rng_seed: int = 0) -> tuple[dict, np.ndarray]:
    """Construit un polynomial_regression.json comme le notebook (poids fictifs)."""
    rng = np.random.default_rng(rng_seed)
    X_train = np.column_stack(
        [rng.uniform(0, 100, 200)]
        + [rng.uniform(0, 500, 200) for _ in range(4)]
        + [rng.uniform(0, 100, 200), rng.uniform(-1, 1, 200), rng.uniform(-1, 1, 200)]
        + [rng.uniform(0, 100, 200) for _ in range(3)]
    )
    _, mean, std = nb_prepareData(X_train, degree)
    W = rng.normal(0, 0.5, mean.shape[0])
    artifact = {
        "degree": degree,
        "regularizationParameter": 1.0,
        "learning_rate": 0.05,
        "n_iterations": 5000,
        "n_input_features": 11,
        "metrics": {"rmse_train": 1.1, "rmse_test": 1.3, "r2_train": 0.95, "r2_test": 0.93},
        "weights": W.tolist(),
        "mean": mean.tolist(),
        "std": std.tolist(),
        # Ajouts demandés à l'équipe ML pour lever toute ambiguïté :
        "feature_names": FEATURES,
        "prediction_horizon_minutes": 5,
    }
    return artifact, W


@pytest.mark.parametrize("degree", [1, 2])
def test_notebook_format_matches_notebook_predict(tmp_path, degree):
    artifact, W = _notebook_artifact(degree)
    c = client_for(tmp_path, artifact, "polynomial_regression.json")
    assert c.get("/api/health").json()["model"]["status"] == "loaded"

    x = np.array([[expected_features()[f] for f in FEATURES]])
    X_prep, _, _ = nb_prepareData(x, degree, np.array(artifact["mean"]), np.array(artifact["std"]))
    expected_raw = float(np.dot(X_prep, W)[0])  # = predict() du notebook

    out = c.post("/api/predict", json=body()).json()
    assert out["raw_prediction"] == pytest.approx(expected_raw, rel=1e-10, abs=1e-9)

    m = c.get("/api/model").json()["model"]
    assert m["polynomial_degree"] == degree and m["source_format"] == "notebook_polynomial"
    assert m["bias"] == W[0] and len(m["weights"]) == len(W) - 1 == len(m["feature_names"])
    assert m["evaluation"]["rmse"] == 1.3 and m["evaluation"]["r2"] == 0.93 and m["evaluation"]["mae"] is None
    if degree == 2:
        assert len(m["feature_names"]) == 77
        assert m["feature_names"][11] == "cpu_usage^2" and m["feature_names"][12] == "cpu_usage*disk_read"


# ---------------------------------------------------------------------------
# Exemples de référence fournis par l'équipe ML
# ---------------------------------------------------------------------------


def _reference(expected_raw):
    return [{"timestamp": T, "metrics": METRICS, "cpu_history": HISTORY, "expected_raw_prediction": expected_raw}]


def test_reference_examples_reproduced(tmp_path):
    good = manual_raw(expected_features())
    c = client_for(tmp_path, mlr_artifact(reference_examples=_reference(good)))
    assert c.get("/api/health").json()["model"]["status"] == "loaded"
    check = c.get("/api/model").json()["model"]["reference_check"]
    assert check["passed"] is True and check["count"] == 1 and check["max_abs_error"] < 1e-9


def test_reference_mismatch_marks_model_invalid(tmp_path):
    c = client_for(tmp_path, mlr_artifact(reference_examples=_reference(manual_raw(expected_features()) + 0.5)))
    h = c.get("/api/health").json()["model"]
    assert h["status"] == "invalid" and "exemples de référence" in h["detail"]
    assert c.post("/api/predict", json=body()).status_code == 503
