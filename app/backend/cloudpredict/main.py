"""Application FastAPI CloudPredict.

Lancement (depuis app/backend) : uvicorn cloudpredict.main:app --reload --port 8000
Documentation interactive : http://127.0.0.1:8000/api/docs
"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .config import Settings
from .errors import install_error_handlers
from .inference.service import ForecastService
from .routes import autoscaling, health, model, placement, predict, scenarios, simulation, vms
from .simulation.store import SimulationStore

DESCRIPTION = """
API de **CloudPredict** : prévision de l'utilisation CPU d'une VM à **+5 minutes**.

* Toutes les VMs, mesures et décisions d'infrastructure sont **simulées**.
* Timestamps ISO 8601 en **UTC** (suffixe `Z`) ; utilisations en %, débits en KB/s.
* Le curseur du replay est **fourni par le client** à chaque requête : aucun état n'est partagé entre sessions.
* Placement et autoscaling sont des **décisions simulées** fondées sur la prévision à +5 min.
* Erreurs : `{"error": {"code", "message", "details"}}` — 422 entrée invalide, 404 inconnu,
  409 fin du replay, 503 `model_unavailable`.
"""


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    app = FastAPI(
        title="CloudPredict API",
        version=__version__,
        description=DESCRIPTION,
        openapi_url="/api/openapi.json",
        docs_url="/api/docs",
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.store = SimulationStore(settings)
    app.state.forecaster = ForecastService(settings.model_path)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Accept"],
    )
    install_error_handlers(app)

    for module in (health, model, vms, simulation, scenarios, predict, placement, autoscaling):
        app.include_router(module.router, prefix="/api")
    return app


app = create_app()
