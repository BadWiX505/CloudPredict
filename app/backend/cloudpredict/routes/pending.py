"""Routes dont le contrat est documenté mais dont la logique arrive à l'étape 4.

Elles répondent 501 `not_implemented` : elles ne sont jamais présentées comme fonctionnelles.
"""

from __future__ import annotations

from fastapi import APIRouter

from ..errors import ApiError
from ..schemas.autoscaling import AutoscalingRequest, AutoscalingResponse
from ..schemas.common import error_responses
from ..schemas.placement import PlacementRequest, PlacementResponse

router = APIRouter()


def _not_implemented(feature: str, step: int) -> ApiError:
    return ApiError(501, "not_implemented", f"{feature} : non implémenté (prévu à l'étape {step}).", {"planned_step": step})


@router.post(
    "/placement/recommend",
    response_model=PlacementResponse,
    tags=["placement"],
    summary="[Étape 4 — non implémentée] Recommander une VM pour une charge",
    responses=error_responses(422, 501, 503),
)
def placement(_: PlacementRequest) -> PlacementResponse:
    raise _not_implemented("Le placement", 4)


@router.post(
    "/autoscaling/recommend",
    response_model=AutoscalingResponse,
    tags=["autoscaling"],
    summary="[Étape 4 — non implémentée] Recommandations d'autoscaling",
    responses=error_responses(422, 501, 503),
)
def autoscaling(_: AutoscalingRequest) -> AutoscalingResponse:
    raise _not_implemented("L'autoscaling", 4)
