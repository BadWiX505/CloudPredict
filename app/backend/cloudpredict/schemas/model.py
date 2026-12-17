from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class Standardization(BaseModel):
    enabled: bool
    means: list[float] | None = None
    stds: list[float] | None = None


class TimeConvention(BaseModel):
    timezone: str
    hour_formula: str
    hour_includes_minutes: bool | None = None
    source: str | None = Field(default=None, description="« artefact » ou convention par défaut à confirmer.")


class SklearnComparison(BaseModel):
    mae: float | None = None
    rmse: float | None = None
    r2: float | None = None


class ModelEvaluation(BaseModel):
    model_config = {"allow_inf_nan": False}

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
    feature_names: list[str] = Field(description="Termes associés aux poids (= features d'entrée si degré 1).")
    input_features: list[str] | None = Field(default=None, description="Features d'entrée, dans l'ordre d'entraînement.")
    polynomial_degree: int = 1
    weights: list[float]
    bias: float
    standardization: Standardization | None = None
    time_convention: TimeConvention | None = None
    evaluation: ModelEvaluation | None = None
    source_format: str | None = None
    warnings: list[str] = Field(default_factory=list)
    reference_check: dict[str, Any] | None = Field(
        default=None, description="Comparaison avec les prédictions brutes attendues fournies par l'équipe ML."
    )


class ModelInfoResponse(BaseModel):
    available: bool
    status: Literal["loaded", "missing", "invalid"]
    detail: str | None = None
    model: ModelArtifactInfo | None = None
