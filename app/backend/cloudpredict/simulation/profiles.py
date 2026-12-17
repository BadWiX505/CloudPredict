"""Inventaire simulé : 10 VMs de tailles et profils de charge distincts."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ProfileParams:
    """Paramètres d'une série synthétique (utilisations en %, débits en KB/s)."""

    cpu_base: float
    cpu_daily_amp: float
    peak_hour: float
    """Heure UTC du pic du cycle journalier."""
    cpu_trend_per_day: float = 0.0
    cpu_noise: float = 2.0
    cpu_ar: float = 0.8
    """Autocorrélation AR(1) du bruit CPU (séries lisses mais non déterministes)."""
    spike_rate: float = 0.0
    """Probabilité qu'une pointe localisée démarre à chaque pas."""
    spike_height: float = 0.0
    spike_len: int = 3
    batch_period_h: float = 0.0
    """Période des fenêtres de traitement batch (0 = aucune)."""
    batch_len_h: float = 0.0
    batch_level: float = 0.0
    mem_base: float = 40.0
    mem_cpu_coupling: float = 0.1
    mem_drift_per_day: float = 0.0
    mem_noise: float = 0.8
    disk_read_base: float = 50.0
    disk_write_base: float = 30.0
    disk_cpu_coupling: float = 1.0
    batch_disk_write_boost: float = 0.0
    net_rx_base: float = 20.0
    net_tx_base: float = 15.0
    net_daily_amp: float = 0.4


@dataclass(frozen=True)
class VmSpec:
    id: str
    name: str
    profile: str
    vcpus: int
    memory_gib: float
    instances: int
    params: ProfileParams


VM_SPECS: tuple[VmSpec, ...] = (
    VmSpec("vm-01", "web-frontend-01", "web", 4, 8, 3,
           ProfileParams(cpu_base=38, cpu_daily_amp=22, peak_hour=14, cpu_noise=3, spike_rate=0.01, spike_height=18,
                         mem_base=48, net_rx_base=900, net_tx_base=1400, net_daily_amp=0.6, disk_read_base=40, disk_write_base=25)),
    VmSpec("vm-02", "web-frontend-02", "web (croissance)", 2, 4, 2,
           ProfileParams(cpu_base=30, cpu_daily_amp=15, peak_hour=15, cpu_trend_per_day=12, cpu_noise=2.5,
                         mem_base=42, mem_drift_per_day=4, net_rx_base=500, net_tx_base=800, net_daily_amp=0.5)),
    VmSpec("vm-03", "api-gateway-01", "api", 8, 16, 2,
           ProfileParams(cpu_base=45, cpu_daily_amp=18, peak_hour=11, cpu_noise=3.5, spike_rate=0.03, spike_height=30, spike_len=4,
                         mem_base=55, net_rx_base=1600, net_tx_base=1500, net_daily_amp=0.5)),
    VmSpec("vm-04", "db-primary-01", "base de données", 16, 64, 1,
           ProfileParams(cpu_base=52, cpu_daily_amp=14, peak_hour=13, cpu_noise=2.5, cpu_ar=0.9, spike_rate=0.008, spike_height=20,
                         mem_base=78, mem_cpu_coupling=0.05, mem_noise=0.5, disk_read_base=3200, disk_write_base=1400,
                         disk_cpu_coupling=1.5, net_rx_base=600, net_tx_base=900)),
    VmSpec("vm-05", "db-replica-01", "base de données (réplica)", 8, 32, 1,
           ProfileParams(cpu_base=28, cpu_daily_amp=10, peak_hour=13, cpu_noise=2, cpu_ar=0.9,
                         mem_base=70, mem_noise=0.5, disk_read_base=2100, disk_write_base=700, net_rx_base=400, net_tx_base=250)),
    VmSpec("vm-06", "batch-worker-01", "batch", 8, 16, 2,
           ProfileParams(cpu_base=12, cpu_daily_amp=4, peak_hour=3, cpu_noise=2, batch_period_h=4, batch_len_h=1.25,
                         batch_level=68, mem_base=35, mem_cpu_coupling=0.25, disk_read_base=300, disk_write_base=150,
                         batch_disk_write_boost=2500, net_rx_base=80, net_tx_base=60)),
    VmSpec("vm-07", "cache-01", "cache mémoire", 4, 32, 2,
           ProfileParams(cpu_base=14, cpu_daily_amp=8, peak_hour=14, cpu_noise=1.5, mem_base=86, mem_cpu_coupling=0.02,
                         mem_noise=0.3, disk_read_base=10, disk_write_base=8, net_rx_base=2200, net_tx_base=2600, net_daily_amp=0.5)),
    VmSpec("vm-08", "ml-training-01", "calcul intensif", 32, 128, 1,
           ProfileParams(cpu_base=82, cpu_daily_amp=5, peak_hour=2, cpu_noise=3, cpu_ar=0.85, spike_rate=0.01, spike_height=10,
                         mem_base=64, mem_cpu_coupling=0.2, disk_read_base=900, disk_write_base=300, net_rx_base=150, net_tx_base=40)),
    VmSpec("vm-09", "stream-ingest-01", "réseau intensif", 4, 8, 2,
           ProfileParams(cpu_base=34, cpu_daily_amp=12, peak_hour=18, cpu_noise=3, spike_rate=0.02, spike_height=25,
                         mem_base=50, net_rx_base=5200, net_tx_base=3100, net_daily_amp=0.55, disk_write_base=400)),
    VmSpec("vm-10", "dev-sandbox-01", "inactive", 2, 4, 1,
           ProfileParams(cpu_base=1.8, cpu_daily_amp=0.8, peak_hour=10, cpu_noise=0.4, cpu_ar=0.6, mem_base=18,
                         mem_cpu_coupling=0.0, mem_noise=0.3, disk_read_base=2, disk_write_base=3, disk_cpu_coupling=0.2,
                         net_rx_base=1.5, net_tx_base=1.0, net_daily_amp=0.2)),
)
