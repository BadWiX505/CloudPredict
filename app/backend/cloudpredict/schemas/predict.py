from __future__ import annotations

from pydantic import AwareDatetime, Field

from .common import CpuMeasurement, Prediction, ResourceMetrics, StrictModel


class PredictRequest(StrictModel):
    timestamp: AwareDatetime = Field(description="Observation courante (t), UTC.")
    metrics: ResourceMetrics
    cpu_history: list[CpuMeasurement] = Field(description="Mesures CPU à t−5, t−10 et t−15 min, timestamps UTC explicites.")


class PredictResponse(Prediction):
    features: dict[str, float] | None = Field(default=None, description="Features avant standardisation, dans l'ordre du modèle.")
