from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from cloudpredict.config import Settings
from cloudpredict.main import create_app


@pytest.fixture(scope="session")
def settings() -> Settings:
    return Settings(seed=42)


@pytest.fixture(scope="session")
def client(settings: Settings) -> TestClient:
    return TestClient(create_app(settings))
