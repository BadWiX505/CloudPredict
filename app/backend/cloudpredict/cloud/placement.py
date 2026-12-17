"""Heuristique de placement d'une nouvelle charge (décision simulée).

Règle : parmi les VMs dont la marge CPU prédite couvre le besoin CPU ET dont
la mémoire disponible couvre le besoin mémoire, recommander celle qui a la
plus grande marge CPU prédite. Égalité : plus de mémoire disponible, puis id.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from .state import VmState

HEURISTIC = (
    "Heuristique de placement : parmi les VMs qui satisfont les besoins CPU et mémoire, "
    "choisir la plus grande marge CPU prédite à +5 min, marge = vCPU × (1 − CPU prédit / 100). "
    "Mémoire disponible = mémoire provisionnée × (1 − utilisation actuelle)."
)

STANDARD_VCPUS = (1, 2, 4, 8, 16, 32, 64, 96, 128)
STANDARD_MEMORY_GIB = (1, 2, 4, 8, 16, 32, 64, 128, 256, 512)
EPS = 1e-9


@dataclass(frozen=True)
class Candidate:
    vm: VmState
    margin: float | None
    memory_available: float
    fits_cpu: bool
    fits_memory: bool
    reason: str

    @property
    def fits(self) -> bool:
        return self.fits_cpu and self.fits_memory


def _standard_size(need: float, sizes: tuple[int, ...]) -> float:
    for s in sizes:
        if s >= need - EPS:
            return float(s)
    return float(math.ceil(need))


def evaluate(vm: VmState, need_cpu: float, need_mem: float) -> Candidate:
    margin = vm.predicted_margin_vcpus
    mem = vm.memory_available_gib
    fits_mem = mem >= need_mem - EPS
    if margin is None:
        return Candidate(vm, None, mem, False, fits_mem, "Prévision indisponible : marge CPU inconnue, VM écartée.")
    fits_cpu = margin >= need_cpu - EPS
    if fits_cpu and fits_mem:
        reason = (
            f"Marge CPU prévue {margin:.2f} vCPU ≥ {need_cpu:g} vCPU requis "
            f"(CPU prédit {vm.predicted_cpu:.1f} % sur {vm.vcpus} vCPU) ; "
            f"mémoire disponible {mem:.1f} GiB ≥ {need_mem:g} GiB."
        )
    else:
        problems = []
        if not fits_cpu:
            problems.append(f"CPU insuffisant : marge prévue {margin:.2f} vCPU < {need_cpu:g} vCPU requis")
        if not fits_mem:
            problems.append(f"mémoire insuffisante : {mem:.1f} GiB disponibles < {need_mem:g} GiB requis")
        text = " ; ".join(problems)
        reason = text[0].upper() + text[1:] + "."
    return Candidate(vm, margin, mem, fits_cpu, fits_mem, reason)


def recommend(states: list[VmState], need_cpu: float, need_mem: float) -> dict:
    """Retourne un dict compatible avec `PlacementResponse` (sans les champs fixes)."""
    candidates = [evaluate(vm, need_cpu, need_mem) for vm in states]
    fitting = sorted(
        (c for c in candidates if c.fits),
        key=lambda c: (-(c.margin or 0.0), -c.memory_available, c.vm.vm_id),
    )
    insufficient = sorted(
        (c for c in candidates if not c.fits),
        key=lambda c: (c.margin is None, -(c.margin or 0.0), c.vm.vm_id),
    )

    result: dict = {
        "heuristic": HEURISTIC,
        "candidates": candidates,
        "alternatives": fitting[1:],
        "insufficient": insufficient,
        "additional_capacity": None,
    }

    if fitting:
        best = fitting[0]
        remaining = (best.margin or 0.0) - need_cpu
        result.update(
            status="recommended",
            recommended=best,
            reason=(
                f"{best.vm.name} offre la plus grande marge CPU prédite ({best.margin:.2f} vCPU, "
                f"{remaining:.2f} vCPU restants après la charge) parmi {len(fitting)} VM(s) compatible(s), "
                f"avec {best.memory_available:.1f} GiB de mémoire disponibles."
            ),
        )
        return result

    # Aucune VM ne convient : capacité supplémentaire (simulée).
    known = [c for c in candidates if c.margin is not None]
    closest = None
    if known:
        closest = min(
            known,
            key=lambda c: (
                max(0.0, need_cpu - (c.margin or 0.0)) / need_cpu + max(0.0, need_mem - c.memory_available) / need_mem,
                c.vm.vm_id,
            ),
        )
    cpu_size = _standard_size(need_cpu, STANDARD_VCPUS)
    mem_size = _standard_size(need_mem, STANDARD_MEMORY_GIB)
    message = f"Simulation : ajouter une VM d'au moins {cpu_size:g} vCPU et {mem_size:g} GiB (taille standard la plus proche du besoin)."
    if closest is not None:
        missing_cpu = max(0.0, need_cpu - (closest.margin or 0.0))
        missing_mem = max(0.0, need_mem - closest.memory_available)
        message += (
            f" VM existante la plus proche : {closest.vm.name}, à laquelle il manquerait "
            f"{missing_cpu:.2f} vCPU et {missing_mem:.1f} GiB."
        )
    result.update(
        status="no_capacity",
        recommended=None,
        reason=(
            f"Aucune VM ne satisfait à la fois {need_cpu:g} vCPU et {need_mem:g} GiB "
            "d'après les prévisions à +5 min : une capacité supplémentaire est nécessaire."
        ),
        additional_capacity={"cpu_vcpus": cpu_size, "memory_gib": mem_size, "message": message},
    )
    return result
