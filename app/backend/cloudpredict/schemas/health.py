from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class ModelHealth(BaseModel):
    available: bool
    status: Literal["loaded", "missing", "invalid"]
    name: str | None = None
    detail: str | None = None


class SimulationInfo(BaseModel):
    seed: int
    vm_count: int
    initial_cursor: int
    min_cursor: int
    max_cursor: int
    interval_minutes: int


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    version: str
    model: ModelHealth
    simulation: SimulationInfo
