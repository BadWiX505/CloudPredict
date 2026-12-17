from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

from .common import MetricPoint, PredictionState


class VmSummary(BaseModel):
    id: str
    name: str
    profile: str = Field(description="Profil de charge simulé.")
    vcpus: int
    memory_gib: float
    instances: int = Field(description="Nombre d'instances simulées actuellement allouées.")
    current: MetricPoint
    forecast: PredictionState


class VmListResponse(BaseModel):
    simulated: Literal[True] = True
    seed: int
    cursor: int
    timestamp: AwareDatetime
    has_next: bool
    vms: list[VmSummary]


class VmDetailResponse(VmSummary):
    simulated: Literal[True] = True
    cursor: int
    has_next: bool


class VmHistoryResponse(BaseModel):
    simulated: Literal[True] = True
    vm_id: str
    cursor: int
    interval_minutes: int
    points: list[MetricPoint] = Field(description="Ordre chronologique strict, pas de 5 minutes, dernier point = curseur.")
