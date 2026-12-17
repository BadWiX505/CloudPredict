"""Artefacts de modèle FICTIFS, réservés aux tests du calcul.

Ils ne servent qu'à vérifier le prétraitement et l'inférence ; ils ne sont
jamais écrits ailleurs que dans un dossier temporaire de test et ne valident
en rien le vrai modèle de l'équipe ML.
"""

from __future__ import annotations

import json
from itertools import combinations_with_replacement
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

from cloudpredict.config import Settings
from cloudpredict.features.engineering import EXPECTED_FEATURES
from cloudpredict.main import create_app

FEATURES = list(EXPECTED_FEATURES)
WEIGHTS = [0.8, 0.002, -0.001, 0.003, -0.002, 0.05, 1.5, -2.0, 0.1, 0.05, -0.02]
MEANS = [10.0, 50.0, 40.0, 30.0, 20.0, 45.0, 0.0, 0.0, 10.0, 10.0, 10.0]
STDS = [25.0, 100.0, 80.0, 60.0, 50.0, 15.0, 0.7, 0.7, 25.0, 25.0, 25.0]
BIAS = 12.5


def mlr_artifact(**overrides) -> dict:
    art = {
        "name": "fixture-de-test",
        "model_type": "multiple_linear_regression",
        "prediction_horizon_minutes": 5,
        "feature_names": FEATURES,
        "weights": WEIGHTS,
        "bias": BIAS,
        "standardization": {"enabled": True, "means": MEANS, "stds": STDS},
        "time_convention": {"timezone": "UTC", "hour_includes_minutes": True},
    }
    art.update(overrides)
    return art


def client_for(tmp_path: Path, artifact: dict | str, name: str = "model.json") -> TestClient:
    path = tmp_path / name
    path.write_text(artifact if isinstance(artifact, str) else json.dumps(artifact), encoding="utf-8")
    return TestClient(create_app(Settings(seed=42, model_path=path)))


# --- Copie conforme des fonctions du notebook d'entraînement (branche zakaria) -------------


def nb_polynomialTransform(X, degree):
    X = np.asarray(X, dtype=float)
    if X.ndim == 1:
        X = X.reshape(-1, 1)
    n_features = X.shape[1]
    columns = []
    for k in range(1, degree + 1):
        for combo in combinations_with_replacement(range(n_features), k):
            columns.append(np.prod(X[:, list(combo)], axis=1))
    return np.column_stack(columns)


def nb_addColumnOfOnes(X):
    return np.hstack((np.ones((X.shape[0], 1)), X))


def nb_zScoreNormalization(X):
    mean = X.mean(axis=0)
    std = X.std(axis=0)
    constant_columns = std == 0
    mean[constant_columns] = 0.0
    std[constant_columns] = 1.0
    return (X - mean) / std, mean, std


def nb_prepareData(X, degree, mean=None, std=None):
    X_poly = nb_polynomialTransform(X, degree)
    X_bias = nb_addColumnOfOnes(X_poly)
    if mean is None or std is None:
        return nb_zScoreNormalization(X_bias)
    return (X_bias - mean) / std, mean, std
