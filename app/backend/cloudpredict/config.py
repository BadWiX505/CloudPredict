"""Configuration lue dans les variables d'environnement (valeurs par défaut documentées)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_SEED = 42
DEFAULT_DAYS = 2
DEFAULT_START = "2024-03-01T00:00:00Z"
DEFAULT_CORS = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_MODEL_PATH = BACKEND_DIR / "models" / "model.json"
"""Chemin par défaut de l'artefact : app/backend/models/model.json."""

INTERVAL_MINUTES = 5
"""Pas de temps des séries simulées (minutes)."""

LAG_STEPS = 3
"""Nombre de mesures CPU passées requises par le modèle (t−5, t−10, t−15)."""

POINTS_PER_DAY = 24 * 60 // INTERVAL_MINUTES


def _parse_utc(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("CLOUDPREDICT_START doit préciser le fuseau (ex. suffixe Z)")
    return dt.astimezone(timezone.utc)


@dataclass(frozen=True)
class Settings:
    seed: int = DEFAULT_SEED
    """Graine NumPy de la simulation (CLOUDPREDICT_SEED)."""
    days: int = DEFAULT_DAYS
    """Durée simulée en jours (CLOUDPREDICT_DAYS)."""
    start: datetime = field(default_factory=lambda: _parse_utc(DEFAULT_START))
    """Premier timestamp simulé, UTC (CLOUDPREDICT_START)."""
    initial_cursor: int = 36
    """Index de la première observation du replay : 3 h d'historique avant elle."""
    default_history_limit: int = 72
    """Nombre de points renvoyés par défaut par /history (6 h)."""
    cors_origins: tuple[str, ...] = tuple(DEFAULT_CORS.split(","))
    model_path: Path | None = DEFAULT_MODEL_PATH
    """Artefact du modèle (CLOUDPREDICT_MODEL_PATH ; relatif = depuis le dossier courant)."""

    @property
    def n_points(self) -> int:
        return self.days * POINTS_PER_DAY

    @property
    def max_cursor(self) -> int:
        return self.n_points - 1

    @property
    def min_cursor(self) -> int:
        """Premier index pour lequel les trois lags existent."""
        return LAG_STEPS

    def __post_init__(self) -> None:
        if self.days < 1:
            raise ValueError("CLOUDPREDICT_DAYS doit être ≥ 1")
        if not (self.min_cursor <= self.initial_cursor < self.max_cursor):
            raise ValueError("initial_cursor hors de la plage simulée")

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            seed=int(os.environ.get("CLOUDPREDICT_SEED", DEFAULT_SEED)),
            days=int(os.environ.get("CLOUDPREDICT_DAYS", DEFAULT_DAYS)),
            start=_parse_utc(os.environ.get("CLOUDPREDICT_START", DEFAULT_START)),
            model_path=Path(os.environ["CLOUDPREDICT_MODEL_PATH"]).resolve()
            if os.environ.get("CLOUDPREDICT_MODEL_PATH")
            else DEFAULT_MODEL_PATH,
            cors_origins=tuple(
                o.strip() for o in os.environ.get("CLOUDPREDICT_CORS_ORIGINS", DEFAULT_CORS).split(",") if o.strip()
            ),
        )
