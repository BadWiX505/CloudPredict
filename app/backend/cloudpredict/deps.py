"""Dépendances FastAPI : accès aux services créés au démarrage."""

from __future__ import annotations

from fastapi import Request

from .config import Settings
from .inference.service import ForecastService
from .simulation.store import SimulationStore


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_store(request: Request) -> SimulationStore:
    return request.app.state.store


def get_forecaster(request: Request) -> ForecastService:
    return request.app.state.forecaster
