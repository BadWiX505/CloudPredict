from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from cloudpredict.config import Settings
from cloudpredict.main import create_app


@pytest.fixture(scope="session")
def settings(tmp_path_factory) -> Settings:
    # Chemin de modèle volontairement absent : ces tests valident le fonctionnement SANS artefact,
    # indépendamment d'un éventuel app/backend/models/model.json réel.
    return Settings(seed=42, model_path=tmp_path_factory.mktemp("no-model") / "model.json")


@pytest.fixture(scope="session")
def client(settings: Settings) -> TestClient:
    return TestClient(create_app(settings))
