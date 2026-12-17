"""Scénarios de charge générés pour le Workload Simulator (valeurs simulées)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np

from ..config import INTERVAL_MINUTES, LAG_STEPS, POINTS_PER_DAY

SCENARIO_BASE_DATE = datetime(2024, 3, 4, tzinfo=timezone.utc)

# Plages (min, max) des métriques hors CPU : mémoire en %, débits en KB/s.
_RANGES: dict[str, dict[str, tuple[float, float]]] = {
    "normal": {"mem_usage": (40, 55), "disk_read": (40, 120), "disk_write": (30, 90), "net_rx": (200, 500), "net_tx": (200, 600)},
    "web_growth": {"mem_usage": (50, 65), "disk_read": (30, 90), "disk_write": (20, 60), "net_rx": (1200, 2200), "net_tx": (1800, 3200)},
    "sudden_spike": {"mem_usage": (45, 60), "disk_read": (50, 150), "disk_write": (40, 120), "net_rx": (600, 1400), "net_tx": (700, 1600)},
    "batch": {"mem_usage": (55, 75), "disk_read": (600, 1500), "disk_write": (2000, 4500), "net_rx": (60, 200), "net_tx": (40, 150)},
    "database": {"mem_usage": (80, 92), "disk_read": (2500, 5000), "disk_write": (900, 2000), "net_rx": (400, 900), "net_tx": (600, 1200)},
    "network": {"mem_usage": (45, 60), "disk_read": (20, 80), "disk_write": (100, 400), "net_rx": (4500, 8000), "net_tx": (3000, 6000)},
    "idle": {"mem_usage": (10, 20), "disk_read": (0, 5), "disk_write": (0, 6), "net_rx": (0, 3), "net_tx": (0, 2)},
}

SCENARIOS = tuple(_RANGES)


def _cpu_trajectory(rng: np.random.Generator, scenario: str) -> np.ndarray:
    """CPU (%) aux instants t−15, t−10, t−5, t."""
    n = LAG_STEPS + 1
    if scenario == "normal":
        cpu = rng.uniform(25, 40) + rng.normal(0, 2, n)
    elif scenario == "web_growth":
        start = rng.uniform(30, 40)
        cpu = np.linspace(start, start + rng.uniform(20, 30), n) + rng.normal(0, 1, n)
    elif scenario == "sudden_spike":
        cpu = rng.uniform(20, 30) + rng.normal(0, 1.5, n)
        cpu[-1] = rng.uniform(80, 95)
    elif scenario == "batch":
        cpu = rng.uniform(78, 92) + rng.normal(0, 3, n)
    elif scenario == "database":
        cpu = rng.uniform(45, 60) + rng.normal(0, 3, n)
    elif scenario == "network":
        cpu = rng.uniform(35, 50) + rng.normal(0, 3, n)
    elif scenario == "idle":
        cpu = rng.uniform(0.5, 3) + np.abs(rng.normal(0, 0.3, n))
    else:  # pragma: no cover - filtré par le schéma
        raise ValueError(scenario)
    return np.clip(cpu, 0, 100)


def draw_seed() -> int:
    """Graine aléatoire 32 bits, renvoyée au client pour reproduire le scénario."""
    return int(np.random.SeedSequence().entropy % 2**32)


def generate_scenario(scenario: str, seed: int) -> dict:
    rng = np.random.default_rng([seed, SCENARIOS.index(scenario)])
    slot = int(rng.integers(0, POINTS_PER_DAY))
    t = SCENARIO_BASE_DATE + timedelta(minutes=INTERVAL_MINUTES * slot)
    cpu = _cpu_trajectory(rng, scenario)
    metrics = {k: round(float(rng.uniform(lo, hi)), 3) for k, (lo, hi) in _RANGES[scenario].items()}
    metrics["cpu_usage"] = round(float(cpu[-1]), 3)
    history = [
        {"timestamp": t - timedelta(minutes=INTERVAL_MINUTES * k), "cpu_usage": round(float(cpu[LAG_STEPS - k]), 3)}
        for k in range(LAG_STEPS, 0, -1)
    ]
    return {"scenario": scenario, "seed": seed, "timestamp": t, "metrics": metrics, "cpu_history": history}
