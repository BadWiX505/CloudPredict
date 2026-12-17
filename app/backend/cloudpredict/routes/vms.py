from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from ..config import INTERVAL_MINUTES
from ..deps import get_forecaster, get_store
from ..inference.service import ForecastService
from ..schemas.common import MetricPoint, error_responses
from ..schemas.vms import VmDetailResponse, VmHistoryResponse, VmListResponse, VmSummary
from ..simulation.store import SimulationStore

router = APIRouter(prefix="/vms", tags=["inventaire"])

CURSOR_QUERY = Query(
    None,
    description="Curseur du replay détenu par le client (index de l'observation). Absent = début du replay.",
)


def build_summary(store: SimulationStore, forecaster: ForecastService, vm_id: str, cursor: int) -> VmSummary:
    spec = store.get(vm_id).spec
    return VmSummary(
        id=spec.id,
        name=spec.name,
        profile=spec.profile,
        vcpus=spec.vcpus,
        memory_gib=spec.memory_gib,
        instances=spec.instances,
        current=MetricPoint(**store.point(vm_id, cursor)),
        forecast=forecaster.forecast_replay(store, vm_id, cursor),
    )


@router.get(
    "",
    response_model=VmListResponse,
    summary="Inventaire des VMs simulées",
    description="État courant de chaque VM au curseur donné, avec une prévision si disponible (sinon `forecast.prediction = null` et son statut).",
    responses=error_responses(422),
)
def list_vms(
    cursor: int | None = CURSOR_QUERY,
    store: SimulationStore = Depends(get_store),
    forecaster: ForecastService = Depends(get_forecaster),
) -> VmListResponse:
    c = store.resolve_cursor(cursor)
    return VmListResponse(
        seed=store.settings.seed,
        cursor=c,
        timestamp=store.timestamp(c),
        has_next=store.has_next(c),
        vms=[build_summary(store, forecaster, spec.id, c) for spec in store.specs],
    )


@router.get(
    "/{vm_id}",
    response_model=VmDetailResponse,
    summary="État et capacités d'une VM",
    responses=error_responses(404, 422),
)
def get_vm(
    vm_id: str,
    cursor: int | None = CURSOR_QUERY,
    store: SimulationStore = Depends(get_store),
    forecaster: ForecastService = Depends(get_forecaster),
) -> VmDetailResponse:
    store.get(vm_id)
    c = store.resolve_cursor(cursor)
    summary = build_summary(store, forecaster, vm_id, c)
    return VmDetailResponse(**summary.model_dump(), cursor=c, has_next=store.has_next(c))


@router.get(
    "/{vm_id}/history",
    response_model=VmHistoryResponse,
    summary="Historique chronologique des ressources d'une VM",
    description="Points espacés de 5 minutes, du plus ancien au plus récent ; le dernier point correspond au curseur.",
    responses=error_responses(404, 422),
)
def vm_history(
    vm_id: str,
    cursor: int | None = CURSOR_QUERY,
    limit: int | None = Query(None, ge=1, le=10_000, description="Nombre maximal de points (défaut : 72, soit 6 h)."),
    store: SimulationStore = Depends(get_store),
) -> VmHistoryResponse:
    store.get(vm_id)
    c = store.resolve_cursor(cursor)
    n = limit or store.settings.default_history_limit
    return VmHistoryResponse(
        vm_id=vm_id,
        cursor=c,
        interval_minutes=INTERVAL_MINUTES,
        points=[MetricPoint(**p) for p in store.history(vm_id, c, n)],
    )
