from __future__ import annotations

from fastapi import APIRouter, Depends

from ..deps import get_forecaster
from ..inference.service import ForecastService
from ..schemas.model import ModelInfoResponse

router = APIRouter(tags=["modèle"])


@router.get(
    "/model",
    response_model=ModelInfoResponse,
    summary="Métadonnées du modèle (poids, biais, standardisation)",
    description=(
        "Route de consultation : répond toujours 200. Sans artefact valide, `available: false`, "
        "`model: null` et `status` = `missing` ou `invalid` avec la raison dans `detail`."
    ),
)
def model_info(forecaster: ForecastService = Depends(get_forecaster)) -> ModelInfoResponse:
    return forecaster.info()
