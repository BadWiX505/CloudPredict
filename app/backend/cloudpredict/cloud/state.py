"""État des VMs au curseur, avec la prévision du service d'inférence unique."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from ..inference.service import ForecastService, model_unavailable_error
from ..simulation.store import SimulationStore


@dataclass(frozen=True)
class VmState:
    vm_id: str
    name: str
    vcpus: int
    memory_gib: float
    current_cpu: float
    mem_usage: float
    predicted_cpu: float | None
    instances: int

    @property
    def memory_available_gib(self) -> float:
        """Mémoire provisionnée × (1 − utilisation actuelle)."""
        return self.memory_gib * (1.0 - self.mem_usage / 100.0)

    @property
    def predicted_margin_vcpus(self) -> float | None:
        """Marge CPU prédite utilisable : vCPU × (1 − CPU prédit / 100)."""
        if self.predicted_cpu is None:
            return None
        return self.vcpus * (1.0 - self.predicted_cpu / 100.0)


def collect_states(store: SimulationStore, forecaster: ForecastService, cursor: int) -> tuple[datetime, list[VmState]]:
    """Mesures + prévisions de toutes les VMs. 503 si le modèle est indisponible."""
    if not forecaster.available:
        raise model_unavailable_error(
            "La recommandation ne peut pas être calculée sans prévision : " + (forecaster.detail or "modèle indisponible.")
        )
    states = []
    for spec in store.specs:
        point = store.point(spec.id, cursor)
        forecast = forecaster.forecast_replay(store, spec.id, cursor)
        predicted = forecast.prediction.predicted_cpu if forecast.status == "available" and forecast.prediction else None
        states.append(
            VmState(
                vm_id=spec.id,
                name=spec.name,
                vcpus=spec.vcpus,
                memory_gib=float(spec.memory_gib),
                current_cpu=point["cpu_usage"],
                mem_usage=point["mem_usage"],
                predicted_cpu=predicted,
                instances=spec.instances,
            )
        )
    return store.timestamp(cursor), states
