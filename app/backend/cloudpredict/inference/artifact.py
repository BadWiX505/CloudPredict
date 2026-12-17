"""Chargement et validation de l'artefact du modèle (model.json).

Deux formats sont acceptés :

1. **Contrat CloudPredict** (proposition à confirmer avec l'équipe ML), voir
   `app/backend/models/README.md` : `feature_names`, `weights`, `bias`,
   `prediction_horizon_minutes`, `standardization`, `time_convention`, ...
2. **Format natif du notebook d'entraînement** (`polynomial_regression.json`,
   branche `zakaria`) : `degree`, `weights` (w0 = biais en tête), `mean`,
   `std` (incluant la colonne de 1), `metrics`. Il est adapté tel quel, à
   condition d'y ajouter `feature_names` et `prediction_horizon_minutes`.

Aucun modèle de substitution n'est jamais créé : un artefact absent ou
invalide laisse le service dans l'état « Modèle indisponible ».
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

import numpy as np
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from ..features.engineering import EXPECTED_FEATURES, TimeConvention, n_polynomial_terms, polynomial_term_names
from ..schemas.common import CpuMeasurement, ResourceMetrics
from ..schemas.model import ModelEvaluation

REQUIRED_HORIZON = 5
MAX_DEGREE = 10
REFERENCE_TOLERANCE = 1e-6


class ArtifactError(Exception):
    """Artefact illisible ou non conforme ; le message est affiché tel quel."""


class _Strict(BaseModel):
    model_config = ConfigDict(extra="ignore", allow_inf_nan=False)


class StandardizationSpec(_Strict):
    enabled: bool
    means: list[float] | None = None
    stds: list[float] | None = None


class TimeConventionSpec(_Strict):
    timezone: Literal["UTC"] = Field(description="Seul UTC est pris en charge (convention des notebooks).")
    hour_includes_minutes: bool


class ReferenceExample(_Strict):
    """Entrée fournie par l'équipe ML avec la prédiction brute attendue."""

    timestamp: AwareDatetime
    metrics: ResourceMetrics
    cpu_history: list[CpuMeasurement]
    expected_raw_prediction: float


class ModelArtifact(_Strict):
    """Contrat proposé (normalisé). `weights`, `means`, `stds` suivent l'ordre des termes."""

    name: str = Field(min_length=1)
    model_type: Literal["multiple_linear_regression", "polynomial_ridge_regression"] | None = None
    prediction_horizon_minutes: int
    feature_names: list[str]
    polynomial_degree: int = Field(default=1, ge=1, le=MAX_DEGREE)
    weights: list[float]
    bias: float
    standardization: StandardizationSpec | None = None
    time_convention: TimeConventionSpec | None = None
    evaluation: ModelEvaluation | None = None
    reference_examples: list[ReferenceExample] = Field(default_factory=list)

    @field_validator("prediction_horizon_minutes")
    @classmethod
    def _horizon(cls, v: int) -> int:
        if v != REQUIRED_HORIZON:
            raise ValueError(f"l'application prévoit à +{REQUIRED_HORIZON} min, l'artefact déclare {v} min")
        return v

    @field_validator("feature_names")
    @classmethod
    def _features(cls, v: list[str]) -> list[str]:
        dupes = sorted({f for f in v if v.count(f) > 1})
        if dupes:
            raise ValueError(f"features en double : {', '.join(dupes)}")
        missing = [f for f in EXPECTED_FEATURES if f not in v]
        unknown = [f for f in v if f not in EXPECTED_FEATURES]
        if missing or unknown:
            parts = []
            if missing:
                parts.append("manquantes : " + ", ".join(missing))
            if unknown:
                parts.append("inconnues : " + ", ".join(unknown))
            raise ValueError("features attendues " + " ; ".join(parts))
        return v

    @model_validator(mode="after")
    def _dimensions(self) -> "ModelArtifact":
        n_terms = n_polynomial_terms(len(self.feature_names), self.polynomial_degree)
        if self.model_type == "multiple_linear_regression" and self.polynomial_degree != 1:
            raise ValueError("model_type multiple_linear_regression exige polynomial_degree = 1")
        if len(self.weights) != n_terms:
            raise ValueError(
                f"weights contient {len(self.weights)} valeurs, {n_terms} attendues "
                f"({len(self.feature_names)} features, degré {self.polynomial_degree})"
            )
        std = self.standardization
        if std and std.enabled:
            if std.means is None or std.stds is None:
                raise ValueError("standardisation activée : means et stds sont requis")
            for key, values in (("means", std.means), ("stds", std.stds)):
                if len(values) != n_terms:
                    raise ValueError(f"standardization.{key} contient {len(values)} valeurs, {n_terms} attendues")
            bad = [i for i, s in enumerate(std.stds) if not s > 0]
            if bad:
                raise ValueError(f"écarts-types non strictement positifs aux positions {bad[:10]}")
        elif std and (std.means or std.stds):
            raise ValueError("standardisation désactivée mais means/stds fournis : artefact ambigu")
        return self


@dataclass
class LoadedModel:
    """Modèle prêt pour l'inférence NumPy."""

    artifact: ModelArtifact
    source_format: Literal["cloudpredict", "notebook_polynomial"]
    path: Path
    weights: np.ndarray
    bias: float
    means: np.ndarray | None
    stds: np.ndarray | None
    convention: TimeConvention
    term_names: list[str]
    warnings: list[str] = field(default_factory=list)
    reference_check: dict[str, Any] | None = None

    @property
    def degree(self) -> int:
        return self.artifact.polynomial_degree

    @property
    def feature_names(self) -> list[str]:
        return self.artifact.feature_names

    @property
    def display_type(self) -> str:
        if self.degree == 1:
            return "Multiple Linear Regression"
        return f"Polynomial Ridge Regression (degré {self.degree})"


# ---------------------------------------------------------------------------
# Adaptation du format natif du notebook
# ---------------------------------------------------------------------------


def _is_notebook_format(raw: dict[str, Any]) -> bool:
    return "bias" not in raw and {"degree", "weights", "mean", "std"} <= raw.keys()


def _adapt_notebook_format(raw: dict[str, Any]) -> dict[str, Any]:
    """`polynomial_regression.json` → contrat normalisé.

    Le notebook prédit `[1 | φ(x)] − μ) / σ · W` ; la colonne de 1 n'est pas
    modifiée par le z-score (μ₀ = 0, σ₀ = 1), donc `w0` est le biais.
    """
    missing = [k for k in ("feature_names", "prediction_horizon_minutes") if k not in raw]
    if missing:
        raise ArtifactError(
            "Format du notebook reconnu (polynomial_regression.json), mais "
            + " et ".join(missing)
            + " manque(nt) : l'ordre exact des features et l'horizon doivent être déclarés pour éviter toute ambiguïté."
        )
    weights, mean, std = raw["weights"], raw["mean"], raw["std"]
    if not (isinstance(weights, list) and isinstance(mean, list) and isinstance(std, list)) or not weights:
        raise ArtifactError("weights, mean et std doivent être des listes non vides.")
    if not (len(weights) == len(mean) == len(std)):
        raise ArtifactError(f"weights ({len(weights)}), mean ({len(mean)}) et std ({len(std)}) n'ont pas la même longueur.")
    if mean[0] != 0 or std[0] != 1:
        raise ArtifactError("La colonne de biais doit avoir mean[0] = 0 et std[0] = 1 (colonne de 1 non normalisée).")
    if "n_input_features" in raw and raw["n_input_features"] != len(raw["feature_names"]):
        raise ArtifactError(
            f"n_input_features ({raw['n_input_features']}) ≠ nombre de feature_names ({len(raw['feature_names'])})."
        )

    metrics = raw.get("metrics") or {}
    evaluation = None
    if any(k in metrics for k in ("rmse_test", "r2_test")):
        evaluation = {
            "dataset": "jeu de test du notebook d'entraînement",
            "rmse": metrics.get("rmse_test"),
            "r2": metrics.get("r2_test"),
        }
    return {
        "name": raw.get("name", "polynomial_regression"),
        "model_type": "polynomial_ridge_regression",
        "prediction_horizon_minutes": raw["prediction_horizon_minutes"],
        "feature_names": raw["feature_names"],
        "polynomial_degree": raw["degree"],
        "weights": weights[1:],
        "bias": weights[0],
        "standardization": {"enabled": True, "means": mean[1:], "stds": std[1:]},
        "time_convention": raw.get("time_convention"),
        "evaluation": raw.get("evaluation", evaluation),
        "reference_examples": raw.get("reference_examples", []),
    }


# ---------------------------------------------------------------------------
# Chargement
# ---------------------------------------------------------------------------


def _format_validation_error(exc: ValidationError) -> str:
    parts = []
    for err in exc.errors()[:5]:
        loc = ".".join(str(p) for p in err["loc"])
        msg = err["msg"].removeprefix("Value error, ")
        parts.append(f"{loc} : {msg}" if loc else msg)
    return "Artefact non conforme — " + " ; ".join(parts)


def load_artifact(path: Path) -> LoadedModel:
    """Lit, valide et prépare le modèle. Lève FileNotFoundError ou ArtifactError."""
    text = path.read_text(encoding="utf-8")  # FileNotFoundError si absent
    try:
        raw = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ArtifactError(f"JSON illisible (ligne {exc.lineno}, colonne {exc.colno}) : {exc.msg}.") from exc
    if not isinstance(raw, dict):
        raise ArtifactError("Le fichier doit contenir un objet JSON.")

    source: Literal["cloudpredict", "notebook_polynomial"] = "cloudpredict"
    if _is_notebook_format(raw):
        raw = _adapt_notebook_format(raw)
        source = "notebook_polynomial"

    try:
        artifact = ModelArtifact.model_validate(raw)
    except ValidationError as exc:
        raise ArtifactError(_format_validation_error(exc)) from exc

    warnings: list[str] = []
    if artifact.time_convention is None:
        convention = TimeConvention(timezone="UTC", hour_includes_minutes=True)
        warnings.append(
            "time_convention absente : convention des notebooks de préparation appliquée "
            "(UTC, minutes incluses) — à confirmer avec l'équipe ML."
        )
    else:
        convention = TimeConvention(
            timezone=artifact.time_convention.timezone,
            hour_includes_minutes=artifact.time_convention.hour_includes_minutes,
        )

    std = artifact.standardization
    enabled = bool(std and std.enabled)
    if std is None:
        warnings.append("standardization absente : les features sont utilisées sans standardisation.")

    return LoadedModel(
        artifact=artifact,
        source_format=source,
        path=path,
        weights=np.asarray(artifact.weights, dtype=float),
        bias=float(artifact.bias),
        means=np.asarray(std.means, dtype=float) if enabled and std and std.means is not None else None,
        stds=np.asarray(std.stds, dtype=float) if enabled and std and std.stds is not None else None,
        convention=convention,
        term_names=polynomial_term_names(artifact.feature_names, artifact.polynomial_degree),
        warnings=warnings,
    )
