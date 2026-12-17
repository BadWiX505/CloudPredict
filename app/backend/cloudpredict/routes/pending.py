"""Routes dont le contrat est documenté mais dont la logique arrive aux étapes 3 et 4.

Elles répondent 501 `not_implemented` : elles ne sont jamais présentées comme fonctionnelles.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from ..deps import get_forecaster
from ..errors import ApiError
from ..inference.service import ForecastService
from ..schemas.autoscaling import AutoscalingRequest, AutoscalingResponse
from ..schemas.common import error_responses
from ..schemas.model import ModelInfoResponse
from ..schemas.placement import PlacementRequest, PlacementResponse
from ..schemas.predict import PredictRequest, PredictResponse

router = APIRouter()


def _not_implemented(feature: str, step: int) -> ApiError:
    return ApiError(501, "not_implemented", f"{feature} : non implémenté (prévu à l'étape {step}).", {"planned_step": step})


@router.get(
    "/model",
    response_model=ModelInfoResponse,
    tags=["modèle"],
    summary="Métadonnées du modèle (poids, biais, standardisation)",
    description="Étape 2 : aucun modèle n'est chargé, la réponse l'indique (`available: false`, `model: null`).",
)
def model_info(forecaster: ForecastService = Depends(get_forecaster)) -> ModelInfoResponse:
    h = forecaster.health()
    return ModelInfoResponse(available=h.available, status=h.status, detail=h.detail, model=None)


@router.post(
    "/predict",
    response_model=PredictResponse,
    tags=["prévision"],
    summary="[Étape 3 — non implémentée] Prévoir le CPU à +5 min",
    responses=error_responses(422, 501, 503),
)
def predict(_: PredictRequest) -> PredictResponse:
    raise _not_implemented("L'inférence", 3)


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
