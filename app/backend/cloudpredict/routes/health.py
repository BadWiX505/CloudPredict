from __future__ import annotations

from fastapi import APIRouter, Depends

from .. import __version__
from ..config import INTERVAL_MINUTES
from ..deps import get_forecaster, get_store
from ..inference.service import ForecastService
from ..schemas.health import HealthResponse, SimulationInfo
from ..simulation.store import SimulationStore

router = APIRouter(tags=["santé"])


@router.get("/health", response_model=HealthResponse, summary="Disponibilité du backend et du modèle")
def health(store: SimulationStore = Depends(get_store), forecaster: ForecastService = Depends(get_forecaster)) -> HealthResponse:
    s = store.settings
    return HealthResponse(
        version=__version__,
        model=forecaster.health(),
        simulation=SimulationInfo(
            seed=s.seed,
            vm_count=len(store.series),
            initial_cursor=s.initial_cursor,
            min_cursor=s.min_cursor,
            max_cursor=s.max_cursor,
            interval_minutes=INTERVAL_MINUTES,
        ),
    )
