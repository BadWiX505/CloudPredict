from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

from .common import CpuMeasurement, ResourceMetrics, StrictModel

GeneratedScenario = Literal["normal", "web_growth", "sudden_spike", "batch", "database", "network", "idle"]


class ScenarioGenerateRequest(StrictModel):
    scenario: GeneratedScenario = Field(description="Scénario prédéfini. « custom » est saisi côté client et n'est pas généré.")
    seed: int | None = Field(default=None, ge=0, le=2**32 - 1, description="Graine facultative ; absente = tirée puis renvoyée.")


class ScenarioGenerateResponse(BaseModel):
    simulated: Literal[True] = True
    scenario: GeneratedScenario
    seed: int
    timestamp: AwareDatetime
    metrics: ResourceMetrics
    cpu_history: list[CpuMeasurement] = Field(description="Mesures CPU à t−15, t−10, t−5 min (ordre chronologique).")
