from __future__ import annotations

from fastapi import APIRouter, Depends

from ..cloud import autoscaling as policy
from ..cloud.state import collect_states
from ..deps import get_forecaster, get_store
from ..errors import ApiError
from ..inference.service import ForecastService
from ..schemas.autoscaling import AutoscalingDecision, AutoscalingLogEntry, AutoscalingRequest, AutoscalingResponse
from ..schemas.common import error_responses
from ..simulation.store import SimulationStore

router = APIRouter(prefix="/autoscaling", tags=["autoscaling"])


@router.post(
    "/recommend",
    response_model=AutoscalingResponse,
    summary="Recommandations d'autoscaling (capacité suggérée simulée)",
    description=(
        "Politique : +1 instance si CPU prédit > seuil haut, −1 si CPU prédit < seuil bas, maintien sinon ; "
        "résultat borné à [min_instances, max_instances] avec explication des limites atteintes. "
        "Contraintes : 0 ≤ seuil bas < seuil haut ≤ 100 et 1 ≤ min ≤ max (sinon 422). "
        "Sans modèle : 503 `model_unavailable`. Aucune ressource n'est provisionnée."
    ),
    responses=error_responses(422, 503),
)
def recommend(
    body: AutoscalingRequest,
    store: SimulationStore = Depends(get_store),
    forecaster: ForecastService = Depends(get_forecaster),
) -> AutoscalingResponse:
    cursor = store.resolve_cursor(body.cursor)
    if body.current_instances:
        unknown = sorted(set(body.current_instances) - set(store.series))
        if unknown:
            raise ApiError(422, "unknown_vm", f"current_instances : VM(s) inconnue(s) : {', '.join(unknown)}.", {"unknown": unknown})
    timestamp, states = collect_states(store, forecaster, cursor)
    decisions = policy.recommend(
        states, body.high_threshold, body.low_threshold, body.min_instances, body.max_instances, body.current_instances
    )
    return AutoscalingResponse(
        timestamp=timestamp,
        decisions=[
            AutoscalingDecision(
                vm_id=d.vm.vm_id,
                name=d.vm.name,
                current_cpu=d.vm.current_cpu,
                predicted_cpu=d.vm.predicted_cpu,
                current_instances=d.current_instances,
                recommended_instances=d.recommended_instances,
                action=d.action,
                reason=d.reason,
                limit_reached=d.limit_reached,
            )
            for d in decisions
        ],
        log=[
            AutoscalingLogEntry(
                timestamp=timestamp,
                vm_id=d.vm.vm_id,
                name=d.vm.name,
                predicted_cpu=d.vm.predicted_cpu,
                action=d.action,
                from_instances=d.current_instances,
                to_instances=d.recommended_instances,
                reason=d.reason,
            )
            for d in decisions
        ],
    )
