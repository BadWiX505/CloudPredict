"""Point d'entrée UNIQUE des prévisions (replay, /api/predict, placement, autoscaling).

Inférence NumPy : `raw = bias + dot(weights, features_prepared)` où
`features_prepared = (φ_d(x) − μ) / σ` (φ_1 = identité ; standardisation si
activée). Seule `predicted_cpu` est bornée à [0, 100].
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable, Mapping

import numpy as np

from ..config import BACKEND_DIR, LAG_STEPS
from ..errors import ApiError
from ..features.engineering import (
    FeatureError,
    derive_lags,
    polynomial_expand,
    raw_features,
    vector,
)
from ..schemas.common import Prediction, PredictionState
from ..schemas.health import ModelHealth
from ..schemas.model import ModelArtifactInfo, ModelInfoResponse, Standardization, TimeConvention as TimeConventionOut
from .artifact import REFERENCE_TOLERANCE, ArtifactError, LoadedModel, load_artifact


@dataclass(frozen=True)
class InferenceResult:
    raw_prediction: float
    predicted_cpu: float
    clipped: bool
    source_timestamp: datetime
    target_timestamp: datetime
    horizon_minutes: int
    features: dict[str, float]

    def to_prediction(self) -> Prediction:
        return Prediction(
            raw_prediction=self.raw_prediction,
            predicted_cpu=self.predicted_cpu,
            clipped=self.clipped,
            source_timestamp=self.source_timestamp,
            target_timestamp=self.target_timestamp,
            horizon_minutes=self.horizon_minutes,
        )


def display_path(path: Path) -> str:
    """Chemin affiché dans les messages : relatif à app/backend si possible (pas de chemin machine)."""
    try:
        return path.resolve().relative_to(BACKEND_DIR).as_posix()
    except ValueError:
        return path.name


def model_unavailable_error(detail: str | None) -> ApiError:
    return ApiError(503, "model_unavailable", detail or "Modèle indisponible.", None)


def feature_error_to_api(exc: FeatureError) -> ApiError:
    return ApiError(422, exc.code, exc.message, exc.details)


class ForecastService:
    def __init__(self, model_path: Path | None) -> None:
        self.model_path = model_path
        self.model: LoadedModel | None = None
        self.status = "missing"
        self.detail: str | None = None
        self.reload()

    # -- Chargement ----------------------------------------------------------------

    def reload(self) -> None:
        self.model = None
        if self.model_path is None:
            self.status, self.detail = "missing", "Aucun chemin de modèle configuré."
            return
        try:
            model = load_artifact(self.model_path)
        except FileNotFoundError:
            self.status = "missing"
            self.detail = (
                f"Artefact introuvable : {display_path(self.model_path)}. "
                "Déposez model.json ou réglez CLOUDPREDICT_MODEL_PATH."
            )
            return
        except (ArtifactError, OSError) as exc:
            self.status, self.detail = "invalid", f"Artefact invalide ({display_path(self.model_path)}) : {exc}"
            return

        check = self._check_references(model)
        model.reference_check = check
        if check and not check["passed"]:
            self.status = "invalid"
            ecart = "entrée(s) invalide(s)" if check["failed_inputs"] else f"écart max {check['max_abs_error']:.3g} > {check['tolerance']:.3g}"
            self.detail = (
                f"Les exemples de référence de l'équipe ML ne sont pas reproduits ({ecart}) : "
                "le prétraitement diffère de celui de l'entraînement."
            )
            return
        self.model, self.status = model, "loaded"
        self.detail = " ".join(model.warnings) or None

    @property
    def available(self) -> bool:
        return self.model is not None

    def health(self) -> ModelHealth:
        return ModelHealth(
            available=self.available,
            status=self.status,  # type: ignore[arg-type]
            name=self.model.artifact.name if self.model else None,
            detail=self.detail,
        )

    def info(self) -> ModelInfoResponse:
        m = self.model
        if m is None:
            return ModelInfoResponse(available=False, status=self.status, detail=self.detail, model=None)  # type: ignore[arg-type]
        a = m.artifact
        std = a.standardization
        return ModelInfoResponse(
            available=True,
            status="loaded",
            detail=self.detail,
            model=ModelArtifactInfo(
                name=a.name,
                model_type=m.display_type,
                prediction_horizon_minutes=a.prediction_horizon_minutes,
                feature_names=m.term_names,
                input_features=a.feature_names,
                polynomial_degree=m.degree,
                weights=m.weights.tolist(),
                bias=m.bias,
                standardization=Standardization(
                    enabled=bool(std and std.enabled),
                    means=m.means.tolist() if m.means is not None else None,
                    stds=m.stds.tolist() if m.stds is not None else None,
                ),
                time_convention=TimeConventionOut(
                    timezone=m.convention.timezone,
                    hour_formula=m.convention.hour_formula,
                    hour_includes_minutes=m.convention.hour_includes_minutes,
                    source="artefact" if a.time_convention else "défaut (notebooks de préparation, à confirmer)",
                ),
                evaluation=a.evaluation,
                source_format=m.source_format,
                warnings=m.warnings,
                reference_check=m.reference_check,
            ),
        )

    # -- Inférence ----------------------------------------------------------------

    @staticmethod
    def _infer(model: LoadedModel, timestamp: datetime, features: dict[str, float]) -> InferenceResult:
        x = vector(features, model.feature_names)  # ordre exact de feature_names
        terms = polynomial_expand(x, model.degree)
        prepared = (terms - model.means) / model.stds if model.means is not None and model.stds is not None else terms
        raw = float(model.bias + np.dot(model.weights, prepared))
        if not np.isfinite(raw):
            raise FeatureError("non_finite_prediction", "La prédiction brute n'est pas un nombre fini.")
        predicted = float(np.clip(raw, 0.0, 100.0))
        horizon = model.artifact.prediction_horizon_minutes
        t = timestamp.astimezone(timezone.utc)
        return InferenceResult(
            raw_prediction=raw,
            predicted_cpu=predicted,
            clipped=predicted != raw,
            source_timestamp=t,
            target_timestamp=t + timedelta(minutes=horizon),
            horizon_minutes=horizon,
            features={name: features[name] for name in model.feature_names},
        )

    @classmethod
    def _infer_inputs(
        cls,
        model: LoadedModel,
        timestamp: datetime,
        metrics: Mapping[str, float],
        cpu_history: Iterable[tuple[datetime, float]],
    ) -> InferenceResult:
        lags = derive_lags(timestamp, cpu_history)
        features = raw_features(timestamp, metrics, lags, model.convention)
        return cls._infer(model, timestamp, features)

    def predict(
        self,
        timestamp: datetime,
        metrics: Mapping[str, float],
        cpu_history: Iterable[tuple[datetime, float]],
    ) -> InferenceResult:
        """Pour /api/predict : 503 si modèle indisponible, 422 si entrée incomplète/ambiguë."""
        if self.model is None:
            raise model_unavailable_error(self.detail)
        try:
            return self._infer_inputs(self.model, timestamp, metrics, cpu_history)
        except FeatureError as exc:
            raise feature_error_to_api(exc) from exc

    def forecast_replay(self, store, vm_id: str, cursor: int) -> PredictionState:  # noqa: ANN001 (évite un import circulaire)
        """Prévision de l'observation `cursor` d'une VM du replay ; jamais d'exception."""
        if cursor < LAG_STEPS:
            return PredictionState(
                status="insufficient_history",
                detail=f"Il faut {LAG_STEPS} mesures CPU avant l'observation pour former les lags.",
            )
        if self.model is None:
            return PredictionState(status="model_unavailable", prediction=None, detail=self.detail)
        point = store.point(vm_id, cursor)
        history = [(store.timestamp(cursor - k), store.cpu_at(vm_id, cursor - k)) for k in range(1, LAG_STEPS + 1)]
        try:
            result = self._infer_inputs(self.model, point["timestamp"], point, history)
        except FeatureError as exc:
            return PredictionState(status="error", prediction=None, detail=exc.message)
        return PredictionState(status="available", prediction=result.to_prediction())

    # -- Exemples de référence fournis par l'équipe ML --------------------------------

    @classmethod
    def _check_references(cls, model: LoadedModel) -> dict | None:
        examples = model.artifact.reference_examples
        if not examples:
            return None
        errors: list[float] = []
        failed = 0
        for ex in examples:
            try:
                res = cls._infer_inputs(
                    model,
                    ex.timestamp,
                    ex.metrics.model_dump(),
                    [(h.timestamp, h.cpu_usage) for h in ex.cpu_history],
                )
                errors.append(abs(res.raw_prediction - ex.expected_raw_prediction))
            except FeatureError:
                failed += 1
        scale = max(1.0, max(abs(e.expected_raw_prediction) for e in examples))
        tolerance = REFERENCE_TOLERANCE * scale
        max_err = max(errors) if errors else None
        return {
            "count": len(examples),
            "failed_inputs": failed,
            "max_abs_error": max_err,
            "tolerance": tolerance,
            "passed": failed == 0 and max_err is not None and max_err <= tolerance,
        }
