"""Données simulées en mémoire, en lecture seule.

Le serveur ne garde AUCUN curseur : chaque requête fournit le sien. Plusieurs
sessions peuvent donc rejouer la simulation indépendamment.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from ..config import INTERVAL_MINUTES, Settings
from ..errors import ApiError
from .generator import METRICS, VmSeries, generate_series
from .profiles import VM_SPECS, VmSpec


class SimulationStore:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.series: dict[str, VmSeries] = {
            spec.id: generate_series(spec, settings.seed, i, settings.start, settings.n_points)
            for i, spec in enumerate(VM_SPECS)
        }

    # -- Inventaire -----------------------------------------------------------

    @property
    def specs(self) -> list[VmSpec]:
        return [s.spec for s in self.series.values()]

    def get(self, vm_id: str) -> VmSeries:
        series = self.series.get(vm_id)
        if series is None:
            raise ApiError(404, "vm_not_found", f"VM « {vm_id} » inconnue.", {"vm_id": vm_id})
        return series

    # -- Curseur ----------------------------------------------------------------

    def resolve_cursor(self, cursor: int | None) -> int:
        """`None` = début du replay. Rejette un curseur hors plage (422)."""
        if cursor is None:
            return self.settings.initial_cursor
        lo, hi = self.settings.min_cursor, self.settings.max_cursor
        if not (lo <= cursor <= hi):
            raise ApiError(
                422,
                "invalid_cursor",
                f"Curseur {cursor} hors plage : attendu entre {lo} et {hi}.",
                {"cursor": cursor, "min_cursor": lo, "max_cursor": hi},
            )
        return cursor

    def has_next(self, cursor: int) -> bool:
        return cursor < self.settings.max_cursor

    def timestamp(self, index: int) -> datetime:
        return self.settings.start + timedelta(minutes=INTERVAL_MINUTES * index)

    # -- Mesures ---------------------------------------------------------------

    def point(self, vm_id: str, index: int) -> dict[str, Any]:
        data = self.get(vm_id).data
        return {"timestamp": self.timestamp(index), **{m: float(data[m][index]) for m in METRICS}}

    def history(self, vm_id: str, cursor: int, limit: int) -> list[dict[str, Any]]:
        """Points [cursor − limit + 1, cursor] en ordre chronologique."""
        self.get(vm_id)
        first = max(0, cursor - limit + 1)
        return [self.point(vm_id, i) for i in range(first, cursor + 1)]

    def cpu_at(self, vm_id: str, index: int) -> float:
        return float(self.get(vm_id).data["cpu_usage"][index])
