from __future__ import annotations

from fastapi import APIRouter, Depends

from ..deps import get_forecaster
from ..inference.service import ForecastService
from ..schemas.common import error_responses
from ..schemas.predict import PredictRequest, PredictResponse

router = APIRouter(tags=["prévision"])


@router.post(
    "/predict",
    response_model=PredictResponse,
    summary="Prévoir le CPU à +5 min",
    description=(
        "Les lags `cpu_lag_5/10/15` sont dérivés des timestamps de `cpu_history` : il faut exactement une "
        "mesure à t−5, t−10 et t−15 min (UTC). Une mesure manquante, en double ou à un autre instant est "
        "rejetée (422) ; aucune valeur n'est complétée. Sans modèle valide : 503 `model_unavailable`."
    ),
    responses=error_responses(422, 503),
)
def predict(body: PredictRequest, forecaster: ForecastService = Depends(get_forecaster)) -> PredictResponse:
    result = forecaster.predict(
        body.timestamp,
        body.metrics.model_dump(),
        [(h.timestamp, h.cpu_usage) for h in body.cpu_history],
    )
    return PredictResponse(**result.to_prediction().model_dump(), features=result.features)
