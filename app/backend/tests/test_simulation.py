from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from cloudpredict.config import Settings
from cloudpredict.main import create_app
from cloudpredict.simulation.store import SimulationStore


def test_same_seed_is_reproducible():
    a = SimulationStore(Settings(seed=7))
    b = SimulationStore(Settings(seed=7))
    for vm_id in a.series:
        for metric, values in a.series[vm_id].data.items():
            np.testing.assert_array_equal(values, b.series[vm_id].data[metric])


def test_different_seed_changes_series():
    a = SimulationStore(Settings(seed=7))
    b = SimulationStore(Settings(seed=8))
    assert not np.array_equal(a.series["vm-01"].data["cpu_usage"], b.series["vm-01"].data["cpu_usage"])


def test_seed_is_configurable_through_environment(monkeypatch):
    monkeypatch.setenv("CLOUDPREDICT_SEED", "123")
    client = TestClient(create_app())
    assert client.get("/api/health").json()["simulation"]["seed"] == 123
    assert client.get("/api/vms").json()["seed"] == 123


def test_step_advances_five_minutes(client, settings):
    first = client.get("/api/vms").json()
    r = client.post("/api/simulation/step", json={"cursor": first["cursor"]})
    assert r.status_code == 200
    step = r.json()
    assert step["simulated"] is True
    assert step["cursor"] == first["cursor"] + 1
    assert step["timestamp"] == client.get("/api/vms", params={"cursor": step["cursor"]}).json()["timestamp"]
    assert len(step["vms"]) == 10
    for vm in step["vms"]:
        assert vm["point"]["timestamp"] == step["timestamp"]
        assert vm["forecast"]["status"] == "model_unavailable" and vm["forecast"]["prediction"] is None


def test_step_point_matches_history(client):
    step = client.post("/api/simulation/step", json={"cursor": 80}).json()
    vm = next(v for v in step["vms"] if v["vm_id"] == "vm-06")
    hist = client.get("/api/vms/vm-06/history", params={"cursor": 81, "limit": 1}).json()["points"]
    assert hist == [vm["point"]]


def test_null_cursor_starts_from_initial(client, settings):
    step = client.post("/api/simulation/step", json={"cursor": None}).json()
    assert step["cursor"] == settings.initial_cursor + 1


def test_no_global_cursor_sessions_are_isolated(client, settings):
    # Session A avance de 5 pas, session B d'un seul : aucune n'influence l'autre ni l'état serveur.
    a = None
    for _ in range(5):
        a = client.post("/api/simulation/step", json={"cursor": a}).json()["cursor"]
    b = client.post("/api/simulation/step", json={"cursor": None}).json()["cursor"]
    assert a == settings.initial_cursor + 5
    assert b == settings.initial_cursor + 1
    # Reset : sans curseur, le replay revient au début.
    assert client.get("/api/vms").json()["cursor"] == settings.initial_cursor


def test_step_is_deterministic_for_same_cursor(client):
    r1 = client.post("/api/simulation/step", json={"cursor": 120}).json()
    r2 = client.post("/api/simulation/step", json={"cursor": 120}).json()
    assert r1 == r2


def test_end_of_replay(client, settings):
    last = client.post("/api/simulation/step", json={"cursor": settings.max_cursor - 1}).json()
    assert last["cursor"] == settings.max_cursor and last["has_next"] is False
    r = client.post("/api/simulation/step", json={"cursor": settings.max_cursor})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "end_of_replay"


def test_step_rejects_invalid_cursor(client):
    r = client.post("/api/simulation/step", json={"cursor": -1})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_cursor"


def test_profiles_produce_coherent_signals():
    store = SimulationStore(Settings(seed=42))
    cpu = {vm_id: s.data["cpu_usage"] for vm_id, s in store.series.items()}
    # VM inactive : CPU très bas ; calcul intensif : CPU soutenu.
    assert cpu["vm-10"].mean() < 5
    assert cpu["vm-08"].mean() > 65
    # Batch : fenêtres périodiques (≈ 30 % du temps au-dessus de 50 %).
    busy = (cpu["vm-06"] > 50).mean()
    assert 0.2 < busy < 0.45
    # Tendance : le 2e jour de vm-02 est plus chargé que le 1er.
    half = len(cpu["vm-02"]) // 2
    assert cpu["vm-02"][half:].mean() > cpu["vm-02"][:half].mean() + 5
    # Cycle journalier marqué pour le frontal web.
    t = np.arange(len(cpu["vm-01"]))
    daily = np.cos(2 * np.pi * ((t * 5 / 60) % 24 - 14) / 24)
    assert np.corrcoef(cpu["vm-01"], daily)[0, 1] > 0.6
    # Pointes localisées sur la passerelle API.
    assert cpu["vm-03"].max() - np.median(cpu["vm-03"]) > 20
    # Bruit modéré : variation typique d'un pas à l'autre limitée.
    for vm_id in ("vm-01", "vm-04", "vm-07", "vm-08"):
        assert np.median(np.abs(np.diff(cpu[vm_id]))) < 4
