"""Point d'entrée UNIQUE des prévisions.

Étape 2 : aucun modèle n'est chargé (le chargeur de model.json et le feature
engineering arrivent à l'étape 3). Le service renvoie donc toujours une
prévision absente avec le statut `model_unavailable` — jamais de valeur
inventée — et aucun modèle de substitution n'existe.
"""

from __future__ import annotations

from dataclasses import dataclass

from ..config import LAG_STEPS
from ..schemas.common import PredictionState
from ..schemas.health import ModelHealth


@dataclass(frozen=True)
class ModelStatus:
    available: bool
    status: str
    name: str | None
    detail: str | None


class ForecastService:
    def __init__(self) -> None:
        self._status = ModelStatus(
            available=False,
            status="missing",
            name=None,
            detail="Aucun modèle chargé : l'intégration de model.json est prévue à l'étape 3.",
        )

    @property
    def available(self) -> bool:
        return self._status.available

    def health(self) -> ModelHealth:
        s = self._status
        return ModelHealth(available=s.available, status=s.status, name=s.name, detail=s.detail)  # type: ignore[arg-type]

    def forecast_replay(self, cursor: int) -> PredictionState:
        """Prévision à +5 min pour l'observation `cursor` d'une VM du replay."""
        if cursor < LAG_STEPS:
            return PredictionState(
                status="insufficient_history",
                detail=f"Il faut {LAG_STEPS} mesures CPU avant l'observation pour former les lags.",
            )
        return PredictionState(status="model_unavailable", prediction=None, detail=self._status.detail)
