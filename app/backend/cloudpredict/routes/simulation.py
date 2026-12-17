from __future__ import annotations

from fastapi import APIRouter, Depends

from ..deps import get_forecaster, get_store
from ..errors import ApiError
from ..inference.service import ForecastService
from ..schemas.common import MetricPoint, error_responses
from ..schemas.simulation import SimulationStepRequest, SimulationStepResponse, VmStep
from ..simulation.store import SimulationStore

router = APIRouter(prefix="/simulation", tags=["simulation"])


@router.post(
    "/step",
    response_model=SimulationStepResponse,
    summary="Avancer le replay de cinq minutes",
    description=(
        "Sans état côté serveur : le client envoie son curseur et reçoit l'observation suivante "
        "(curseur + 1) pour chaque VM, avec la prévision disponible. Reset = renvoyer `cursor: null` "
        "à GET /api/vms (début du replay)."
    ),
    responses=error_responses(409, 422),
)
def step(
    body: SimulationStepRequest,
    store: SimulationStore = Depends(get_store),
    forecaster: ForecastService = Depends(get_forecaster),
) -> SimulationStepResponse:
    current = store.resolve_cursor(body.cursor)
    if not store.has_next(current):
        raise ApiError(409, "end_of_replay", "Fin du replay : aucune observation après ce curseur.", {"cursor": current})
    nxt = current + 1
    return SimulationStepResponse(
        cursor=nxt,
        timestamp=store.timestamp(nxt),
        has_next=store.has_next(nxt),
        vms=[
            VmStep(vm_id=spec.id, point=MetricPoint(**store.point(spec.id, nxt)), forecast=forecaster.forecast_replay(store, spec.id, nxt))
            for spec in store.specs
        ],
    )
