from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class Standardization(BaseModel):
    enabled: bool
    means: list[float] | None = None
    stds: list[float] | None = None


class TimeConvention(BaseModel):
    timezone: str
    hour_formula: str


class SklearnComparison(BaseModel):
    mae: float | None = None
    rmse: float | None = None
    r2: float | None = None


class ModelEvaluation(BaseModel):
    dataset: str | None = None
    mae: float | None = None
    rmse: float | None = None
    r2: float | None = None
    loss_curve: list[float] | None = None
    sklearn_comparison: SklearnComparison | None = None


class ModelArtifactInfo(BaseModel):
    name: str
    model_type: str
    prediction_horizon_minutes: int
    feature_names: list[str]
    weights: list[float]
    bias: float
    standardization: Standardization | None = None
    time_convention: TimeConvention | None = None
    evaluation: ModelEvaluation | None = None


class ModelInfoResponse(BaseModel):
    available: bool
    status: Literal["loaded", "missing", "invalid"]
    detail: str | None = None
    model: ModelArtifactInfo | None = None
