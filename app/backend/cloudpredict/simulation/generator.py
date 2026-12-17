"""Séries temporelles synthétiques reproductibles (NumPy).

Chaque VM combine : niveau de base, cycle journalier (UTC), tendance, bruit
AR(1) modéré, pointes localisées et, pour le profil batch, des fenêtres de
traitement périodiques. La mémoire, le disque et le réseau sont corrélés au CPU.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

import numpy as np

from ..config import INTERVAL_MINUTES, POINTS_PER_DAY
from .profiles import ProfileParams, VmSpec

METRICS = ("cpu_usage", "mem_usage", "disk_read", "disk_write", "net_rx", "net_tx")


@dataclass(frozen=True)
class VmSeries:
    spec: VmSpec
    data: dict[str, np.ndarray]


def _ar1(rng: np.random.Generator, n: int, sd: float, phi: float) -> np.ndarray:
    """Bruit AR(1) stationnaire d'écart-type `sd`."""
    eps = rng.normal(0.0, sd * np.sqrt(1.0 - phi**2), n)
    out = np.empty(n)
    out[0] = rng.normal(0.0, sd)
    for i in range(1, n):
        out[i] = phi * out[i - 1] + eps[i]
    return out


def _spikes(rng: np.random.Generator, n: int, p: ProfileParams) -> np.ndarray:
    out = np.zeros(n)
    if p.spike_rate <= 0 or p.spike_height <= 0:
        return out
    starts = np.flatnonzero(rng.random(n) < p.spike_rate)
    decay = np.exp(-np.arange(p.spike_len) / max(1.0, p.spike_len / 2))
    for s in starts:
        h = p.spike_height * rng.uniform(0.6, 1.0)
        seg = h * decay[: n - s]
        out[s : s + len(seg)] += seg
    return out


def generate_series(spec: VmSpec, seed: int, index: int, start: datetime, n: int) -> VmSeries:
    """Génère les 6 métriques d'une VM. Graine dérivée de (seed, index) : stable et indépendante des autres VMs."""
    p = spec.params
    rng = np.random.default_rng([seed, index])
    t = np.arange(n)
    hours = (start.hour + start.minute / 60 + t * INTERVAL_MINUTES / 60) % 24
    daily = np.cos(2 * np.pi * (hours - p.peak_hour) / 24)  # 1 au pic
    days = t / POINTS_PER_DAY

    batch = np.zeros(n, dtype=bool)
    if p.batch_period_h > 0:
        phase_h = (t * INTERVAL_MINUTES / 60) % p.batch_period_h
        batch = phase_h < p.batch_len_h

    cpu = (
        p.cpu_base
        + p.cpu_daily_amp * daily
        + p.cpu_trend_per_day * days
        + _ar1(rng, n, p.cpu_noise, p.cpu_ar)
        + _spikes(rng, n, p)
        + p.batch_level * batch * rng.uniform(0.85, 1.0, n)
    )
    cpu = np.clip(cpu, 0.0, 100.0)

    mem = p.mem_base + p.mem_cpu_coupling * (cpu - cpu.mean()) + p.mem_drift_per_day * days + _ar1(rng, n, p.mem_noise, 0.95)
    mem = np.clip(mem, 0.0, 100.0)

    load = 1.0 + p.disk_cpu_coupling * cpu / 100.0
    disk_read = p.disk_read_base * load * rng.lognormal(0.0, 0.25, n)
    disk_write = (p.disk_write_base * load + p.batch_disk_write_boost * batch) * rng.lognormal(0.0, 0.25, n)

    net_factor = np.clip(1.0 + p.net_daily_amp * daily, 0.05, None) * (1.0 + cpu / 200.0)
    net_rx = p.net_rx_base * net_factor * rng.lognormal(0.0, 0.2, n)
    net_tx = p.net_tx_base * net_factor * rng.lognormal(0.0, 0.2, n)

    data = {
        "cpu_usage": cpu,
        "mem_usage": mem,
        "disk_read": np.maximum(disk_read, 0.0),
        "disk_write": np.maximum(disk_write, 0.0),
        "net_rx": np.maximum(net_rx, 0.0),
        "net_tx": np.maximum(net_tx, 0.0),
    }
    data = {k: np.round(v, 3) for k, v in data.items()}
    return VmSeries(spec=spec, data=data)
