"""Construction du vecteur de features à partir d'une observation.

Reproduit les notebooks de préparation (`CloudPredict-Notebook-Prep.ipynb`) :
- `hour_sin`, `hour_cos` : heure UTC, minutes incluses (`hour = h + m/60`),
  `sin/cos(2π·hour/24)` ;
- `cpu_lag_5/10/15` : CPU mesuré 5, 10 et 15 minutes avant l'observation.

et la transformation polynomiale du notebook d'entraînement
(`polynomialTransform` : monômes de degré 1 à d, ordre de
`itertools.combinations_with_replacement`).
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from itertools import combinations_with_replacement
from math import comb
from typing import Iterable, Mapping, Sequence

import numpy as np

from ..config import INTERVAL_MINUTES, LAG_STEPS

EXPECTED_FEATURES: tuple[str, ...] = (
    "cpu_usage",
    "disk_read",
    "disk_write",
    "net_rx",
    "net_tx",
    "mem_usage",
    "hour_sin",
    "hour_cos",
    "cpu_lag_5",
    "cpu_lag_10",
    "cpu_lag_15",
)

METRIC_FEATURES = ("cpu_usage", "disk_read", "disk_write", "net_rx", "net_tx", "mem_usage")
LAG_MINUTES = tuple(INTERVAL_MINUTES * k for k in range(1, LAG_STEPS + 1))  # (5, 10, 15)


class FeatureError(ValueError):
    """Entrée incomplète ou ambiguë : convertie en 422 par les routes."""

    def __init__(self, code: str, message: str, details: object = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details


@dataclass(frozen=True)
class TimeConvention:
    timezone: str = "UTC"
    hour_includes_minutes: bool = True

    @property
    def hour_formula(self) -> str:
        h = "heure_UTC + minute/60" if self.hour_includes_minutes else "heure_UTC (minutes ignorées)"
        return f"hour = {h} ; hour_sin = sin(2π·hour/24) ; hour_cos = cos(2π·hour/24)"


def _utc(ts: datetime, field: str) -> datetime:
    if ts.tzinfo is None or ts.utcoffset() is None:
        raise FeatureError("naive_timestamp", f"{field} : fuseau horaire absent (ambigu). Utilisez un timestamp UTC suffixé par Z.")
    return ts.astimezone(timezone.utc)


def hour_features(ts: datetime, convention: TimeConvention) -> tuple[float, float]:
    t = _utc(ts, "timestamp")
    hour = t.hour + (t.minute / 60 if convention.hour_includes_minutes else 0.0)
    angle = 2 * np.pi * hour / 24
    return float(np.sin(angle)), float(np.cos(angle))


def derive_lags(timestamp: datetime, history: Iterable[tuple[datetime, float]]) -> dict[str, float]:
    """Associe chaque mesure passée à t−5, t−10 ou t−15 d'après SON timestamp.

    Rejette (sans jamais compléter) : lag absent, doublon sur un même instant,
    mesure à un instant qui n'est pas un lag attendu.
    """
    t = _utc(timestamp, "timestamp")
    slots = {t - timedelta(minutes=m): f"cpu_lag_{m}" for m in LAG_MINUTES}
    found: dict[str, float] = {}
    for i, (ts, value) in enumerate(history):
        when = _utc(ts, f"cpu_history[{i}].timestamp")
        name = slots.get(when)
        if name is None:
            delta = (t - when).total_seconds() / 60
            raise FeatureError(
                "unexpected_history_timestamp",
                f"cpu_history[{i}] est à t−{delta:g} min : seuls t−5, t−10 et t−15 min sont attendus.",
                {"index": i, "timestamp": when.isoformat().replace("+00:00", "Z"), "expected_offsets_minutes": list(LAG_MINUTES)},
            )
        if name in found:
            raise FeatureError("duplicate_lag", f"Plusieurs mesures pour {name} : entrée ambiguë.", {"lag": name})
        found[name] = float(value)
    missing = [f"cpu_lag_{m}" for m in LAG_MINUTES if f"cpu_lag_{m}" not in found]
    if missing:
        raise FeatureError(
            "missing_lag",
            "Mesure(s) CPU passée(s) manquante(s) : " + ", ".join(missing) + ". Aucune valeur n'est complétée automatiquement.",
            {"missing": missing},
        )
    return found


def raw_features(
    timestamp: datetime,
    metrics: Mapping[str, float],
    lags: Mapping[str, float],
    convention: TimeConvention,
) -> dict[str, float]:
    """Toutes les features brutes (avant polynôme et standardisation)."""
    sin, cos = hour_features(timestamp, convention)
    out = {name: float(metrics[name]) for name in METRIC_FEATURES}
    out["hour_sin"], out["hour_cos"] = sin, cos
    out.update({k: float(v) for k, v in lags.items()})
    for name, value in out.items():
        if not np.isfinite(value):
            raise FeatureError("non_finite_feature", f"La feature {name} n'est pas un nombre fini.", {"feature": name})
    return out


def vector(features: Mapping[str, float], order: Sequence[str]) -> np.ndarray:
    """Vecteur dans l'ordre EXACT déclaré par l'artefact (`feature_names`)."""
    return np.array([features[name] for name in order], dtype=float)


def n_polynomial_terms(n_features: int, degree: int) -> int:
    """Nombre de monômes de degré 1..d (sans constante)."""
    return comb(n_features + degree, degree) - 1


def _combos(n_features: int, degree: int) -> list[tuple[int, ...]]:
    return [c for k in range(1, degree + 1) for c in combinations_with_replacement(range(n_features), k)]


def polynomial_expand(x: np.ndarray, degree: int) -> np.ndarray:
    """Même ordre que `polynomialTransform` du notebook d'entraînement."""
    if degree == 1:
        return x.copy()
    return np.array([np.prod(x[list(c)]) for c in _combos(len(x), degree)], dtype=float)


def polynomial_term_names(feature_names: Sequence[str], degree: int) -> list[str]:
    names = []
    for combo in _combos(len(feature_names), degree):
        counts = Counter(combo)
        parts = [feature_names[i] + (f"^{p}" if p > 1 else "") for i, p in sorted(counts.items())]
        names.append("*".join(parts))
    return names
