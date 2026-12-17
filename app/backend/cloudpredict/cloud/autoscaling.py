"""Politique d'autoscaling simple sur le CPU prédit (décision simulée).

- CPU prédit > seuil haut  → +1 instance
- CPU prédit < seuil bas   → −1 instance
- sinon                     → maintien
Le résultat est toujours ramené dans [min, max] ; la limite atteinte est expliquée.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from .state import VmState

Action = Literal["scale_up", "scale_down", "maintain"]


@dataclass(frozen=True)
class Decision:
    vm: VmState
    current_instances: int
    recommended_instances: int
    action: Action
    reason: str
    limit_reached: bool


def decide(vm: VmState, current: int, high: float, low: float, min_i: int, max_i: int) -> Decision:
    pred = vm.predicted_cpu
    if pred is None:
        target, base = current, "Prévision indisponible : aucune variation demandée"
    elif pred > high:
        target, base = current + 1, f"CPU prédit {pred:.1f} % > seuil haut {high:g} % : +1 instance demandée"
    elif pred < low:
        target, base = current - 1, f"CPU prédit {pred:.1f} % < seuil bas {low:g} % : −1 instance demandée"
    else:
        target, base = current, f"CPU prédit {pred:.1f} % entre les seuils [{low:g} %, {high:g} %] : maintien"

    recommended = min(max(target, min_i), max_i)
    limit_reached = recommended != target
    action: Action = "scale_up" if recommended > current else "scale_down" if recommended < current else "maintain"

    note = None
    if target > max_i:
        note = (
            f"borne max ({max_i}) déjà atteinte : pas d'instance supplémentaire"
            if current == max_i
            else f"{current} instances au-dessus de la borne max ({max_i}) : ramenées à {max_i}"
        )
    elif target < min_i:
        note = (
            f"borne min ({min_i}) déjà atteinte : aucune instance retirée"
            if current == min_i
            else f"{current} instance(s) sous la borne min ({min_i}) : relevées à {min_i}"
        )
    outcome = {"scale_up": "augmenter", "scale_down": "réduire", "maintain": "maintenir"}[action]
    reason = base + (f" ; {note}" if note else "") + f" → {outcome} : {current} → {recommended}."
    return Decision(vm, current, recommended, action, reason, limit_reached)


def recommend(
    states: list[VmState],
    high: float,
    low: float,
    min_i: int,
    max_i: int,
    current_instances: dict[str, int] | None = None,
) -> list[Decision]:
    overrides = current_instances or {}
    return [decide(vm, overrides.get(vm.vm_id, vm.instances), high, low, min_i, max_i) for vm in states]
