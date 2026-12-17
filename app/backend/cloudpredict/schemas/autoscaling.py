from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from .common import StrictModel

ScalingAction = Literal["scale_up", "scale_down", "maintain"]


class AutoscalingRequest(StrictModel):
    high_threshold: float = Field(ge=0, le=100, description="Seuil haut sur le CPU prédit (%).")
    low_threshold: float = Field(ge=0, le=100, description="Seuil bas sur le CPU prédit (%).")
    min_instances: int = Field(ge=1, description="Nombre minimal d'instances.")
    max_instances: int = Field(ge=1, le=1000, description="Nombre maximal d'instances.")
    cursor: int | None = Field(default=None, description="Curseur du replay détenu par le client.")
    current_instances: dict[str, int] | None = Field(
        default=None,
        description=(
            "Nombre d'instances simulées actuellement allouées, par id de VM, détenu par le client "
            "(ex. après avoir appliqué des recommandations). Absent = valeurs initiales de l'inventaire."
        ),
    )

    @model_validator(mode="after")
    def _consistency(self) -> "AutoscalingRequest":
        if not self.low_threshold < self.high_threshold:
            raise ValueError("il faut 0 ≤ seuil bas < seuil haut ≤ 100")
        if not self.min_instances <= self.max_instances:
            raise ValueError("il faut 1 ≤ min_instances ≤ max_instances")
        if self.current_instances and any(v < 1 for v in self.current_instances.values()):
            raise ValueError("current_instances : chaque VM doit avoir au moins 1 instance")
        return self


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
