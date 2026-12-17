from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

from .common import StrictModel

ScalingAction = Literal["scale_up", "scale_down", "maintain"]


class AutoscalingRequest(StrictModel):
    high_threshold: float = Field(ge=0, le=100)
    low_threshold: float = Field(ge=0, le=100)
    min_instances: int = Field(ge=1)
    max_instances: int = Field(ge=1)
    cursor: int | None = None


class AutoscalingDecision(BaseModel):
    vm_id: str
    name: str
    current_cpu: float
    predicted_cpu: float | None
    current_instances: int
    recommended_instances: int
    action: ScalingAction
    reason: str
    limit_reached: bool


class AutoscalingLogEntry(BaseModel):
    timestamp: AwareDatetime
    vm_id: str
    name: str
    predicted_cpu: float | None
    action: ScalingAction
    from_instances: int
    to_instances: int
    reason: str


class AutoscalingResponse(BaseModel):
    simulated: Literal[True] = True
    timestamp: AwareDatetime
    decisions: list[AutoscalingDecision]
    log: list[AutoscalingLogEntry]
