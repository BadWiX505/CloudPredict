from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

from .common import StrictModel


class PlacementRequest(StrictModel):
    cpu_vcpus: float = Field(gt=0, description="Besoin CPU estimé (vCPU).")
    memory_gib: float = Field(gt=0, description="Besoin mémoire estimé (GiB).")
    cursor: int | None = None


class PlacementCandidate(BaseModel):
    vm_id: str
    name: str
    vcpus: int
    memory_gib: float
    current_cpu: float
    predicted_cpu: float | None
    memory_available_gib: float
    predicted_cpu_margin_vcpus: float | None
    fits_cpu: bool
    fits_memory: bool
    reason: str


class AdditionalCapacity(BaseModel):
    cpu_vcpus: float
    memory_gib: float
    message: str


class PlacementResponse(BaseModel):
    simulated: Literal[True] = True
    cursor: int = Field(description="Curseur du replay utilisé pour les mesures et prévisions.")
    timestamp: AwareDatetime = Field(description="Timestamp UTC de l'observation utilisée.")
    heuristic: str
    status: Literal["recommended", "no_capacity"]
    recommended: PlacementCandidate | None
    reason: str
    alternatives: list[PlacementCandidate]
    insufficient: list[PlacementCandidate]
    candidates: list[PlacementCandidate]
    additional_capacity: AdditionalCapacity | None = None
