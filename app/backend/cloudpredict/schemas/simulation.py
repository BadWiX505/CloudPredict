from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

from .common import MetricPoint, PredictionState, StrictModel


class SimulationStepRequest(StrictModel):
    cursor: int | None = Field(
        default=None,
        description="Curseur courant détenu par le client. null = début du replay (curseur initial).",
    )


class VmStep(BaseModel):
    vm_id: str
    point: MetricPoint
    forecast: PredictionState


class SimulationStepResponse(BaseModel):
    simulated: Literal[True] = True
    cursor: int = Field(description="Nouveau curseur (ancien + 1), à renvoyer à la requête suivante.")
    timestamp: AwareDatetime
    has_next: bool
    vms: list[VmStep]
