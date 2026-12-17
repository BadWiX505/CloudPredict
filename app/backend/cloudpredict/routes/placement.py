from __future__ import annotations

from fastapi import APIRouter, Depends

from ..cloud import placement as policy
from ..cloud.placement import Candidate
from ..deps import get_forecaster, get_store
from ..inference.service import ForecastService
from ..cloud.state import collect_states
from ..schemas.common import error_responses
from ..schemas.placement import AdditionalCapacity, PlacementCandidate, PlacementRequest, PlacementResponse
from ..simulation.store import SimulationStore

router = APIRouter(prefix="/placement", tags=["placement"])


def _out(c: Candidate) -> PlacementCandidate:
    return PlacementCandidate(
        vm_id=c.vm.vm_id,
        name=c.vm.name,
        vcpus=c.vm.vcpus,
        memory_gib=c.vm.memory_gib,
        current_cpu=c.vm.current_cpu,
        predicted_cpu=c.vm.predicted_cpu,
        memory_available_gib=round(c.memory_available, 4),
        predicted_cpu_margin_vcpus=None if c.margin is None else round(c.margin, 4),
        fits_cpu=c.fits_cpu,
        fits_memory=c.fits_memory,
        reason=c.reason,
    )


@router.post(
    "/recommend",
    response_model=PlacementResponse,
    summary="Recommander une VM pour une nouvelle charge (heuristique simulée)",
    description=(
        "Appelle le service d'inférence pour chaque VM candidate au curseur donné. "
        "Marge CPU prédite = vCPU × (1 − CPU prédit / 100) ; mémoire disponible = mémoire provisionnée × "
        "(1 − utilisation actuelle). Parmi les VMs compatibles, la plus grande marge est recommandée. "
        "Sans VM compatible : `status = no_capacity` et capacité supplémentaire suggérée. "
        "Sans modèle : 503 `model_unavailable` (la recommandation ne peut pas être calculée)."
    ),
    responses=error_responses(422, 503),
)
def recommend(
    body: PlacementRequest,
    store: SimulationStore = Depends(get_store),
    forecaster: ForecastService = Depends(get_forecaster),
) -> PlacementResponse:
    cursor = store.resolve_cursor(body.cursor)
    timestamp, states = collect_states(store, forecaster, cursor)
    r = policy.recommend(states, body.cpu_vcpus, body.memory_gib)
    return PlacementResponse(
        cursor=cursor,
        timestamp=timestamp,
        heuristic=r["heuristic"],
        status=r["status"],
        recommended=_out(r["recommended"]) if r["recommended"] else None,
        reason=r["reason"],
        alternatives=[_out(c) for c in r["alternatives"]],
        insufficient=[_out(c) for c in r["insufficient"]],
        candidates=[_out(c) for c in r["candidates"]],
        additional_capacity=AdditionalCapacity(**r["additional_capacity"]) if r["additional_capacity"] else None,
    )
