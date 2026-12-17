"""Types partagés : mesures, prévisions, erreurs."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

UTC_NOTE = "Timestamp ISO 8601 en UTC (suffixe Z)."


class StrictModel(BaseModel):
    """Refuse les champs inconnus, NaN et infinis."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class ResourceMetrics(StrictModel):
    cpu_usage: float = Field(ge=0, le=100, description="Utilisation CPU (%).")
    mem_usage: float = Field(ge=0, le=100, description="Mémoire utilisée (% de la mémoire provisionnée).")
    disk_read: float = Field(ge=0, description="Débit de lecture disque (KB/s).")
    disk_write: float = Field(ge=0, description="Débit d'écriture disque (KB/s).")
    net_rx: float = Field(ge=0, description="Débit réseau reçu (KB/s).")
    net_tx: float = Field(ge=0, description="Débit réseau émis (KB/s).")


class MetricPoint(ResourceMetrics):
    timestamp: AwareDatetime = Field(description=UTC_NOTE)


class CpuMeasurement(StrictModel):
    timestamp: AwareDatetime = Field(description=UTC_NOTE)
    cpu_usage: float = Field(ge=0, le=100, description="Utilisation CPU (%).")


PredictionStatus = Literal["available", "model_unavailable", "insufficient_history", "error"]


class Prediction(BaseModel):
    raw_prediction: float = Field(description="Sortie brute bias + dot(weights, features_prepared), non bornée.")
    predicted_cpu: float = Field(ge=0, le=100, description="Prévision bornée à [0, 100].")
    clipped: bool = Field(description="Vrai si raw_prediction a été bornée.")
    source_timestamp: AwareDatetime = Field(description="Observation utilisée (t). " + UTC_NOTE)
    target_timestamp: AwareDatetime = Field(description="Instant prévu (t + horizon). " + UTC_NOTE)
    horizon_minutes: int


class PredictionState(BaseModel):
    """Prévision éventuelle : `prediction` vaut null si elle n'a pas pu être calculée."""

    status: PredictionStatus
    prediction: Prediction | None = None
    detail: str | None = None


class ErrorBody(BaseModel):
    code: str
    message: str
    details: Any | None = None


class ErrorEnvelope(BaseModel):
    error: ErrorBody


def error_responses(*codes: int) -> dict[int | str, dict[str, Any]]:
    """Documente les réponses d'erreur JSON dans OpenAPI."""
    descriptions = {
        404: "Ressource inconnue (ex. VM).",
        409: "Conflit (ex. fin du replay).",
        422: "Entrée invalide.",
        501: "Route déclarée mais pas encore implémentée.",
        503: "Modèle indisponible (code model_unavailable).",
    }
    return {c: {"model": ErrorEnvelope, "description": descriptions.get(c, "Erreur.")} for c in codes}
