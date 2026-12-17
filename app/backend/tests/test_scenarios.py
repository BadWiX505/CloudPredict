from __future__ import annotations

from datetime import datetime, timedelta

import pytest

SCENARIOS = ["normal", "web_growth", "sudden_spike", "batch", "database", "network", "idle"]


def ts(value: str) -> datetime:
    assert value.endswith("Z")
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


@pytest.mark.parametrize("scenario", SCENARIOS)
def test_scenario_shape_and_lags(client, scenario):
    r = client.post("/api/scenarios/generate", json={"scenario": scenario, "seed": 5})
    assert r.status_code == 200
    body = r.json()
    assert body["simulated"] is True and body["scenario"] == scenario and body["seed"] == 5
    t = ts(body["timestamp"])
    lags = [ts(h["timestamp"]) for h in body["cpu_history"]]
    assert lags == [t - timedelta(minutes=15), t - timedelta(minutes=10), t - timedelta(minutes=5)]
    m = body["metrics"]
    assert 0 <= m["cpu_usage"] <= 100 and 0 <= m["mem_usage"] <= 100
    assert all(m[k] >= 0 for k in ("disk_read", "disk_write", "net_rx", "net_tx"))
    assert all(0 <= h["cpu_usage"] <= 100 for h in body["cpu_history"])


def test_same_seed_same_scenario(client):
    a = client.post("/api/scenarios/generate", json={"scenario": "batch", "seed": 99}).json()
    b = client.post("/api/scenarios/generate", json={"scenario": "batch", "seed": 99}).json()
    c = client.post("/api/scenarios/generate", json={"scenario": "batch", "seed": 100}).json()
    assert a == b
    assert a != c


def test_missing_seed_is_drawn_and_returned(client):
    a = client.post("/api/scenarios/generate", json={"scenario": "normal"}).json()
    again = client.post("/api/scenarios/generate", json={"scenario": "normal", "seed": a["seed"]}).json()
    assert again == a


def test_scenarios_have_their_character(client):
    def gen(s):
        return client.post("/api/scenarios/generate", json={"scenario": s, "seed": 1}).json()

    idle, batch, db, net = gen("idle"), gen("batch"), gen("database"), gen("network")
    spike, growth = gen("sudden_spike"), gen("web_growth")
    assert idle["metrics"]["cpu_usage"] < 5
    assert batch["metrics"]["cpu_usage"] > 70 and batch["metrics"]["disk_write"] > 1500
    assert db["metrics"]["mem_usage"] > 75
    assert net["metrics"]["net_rx"] > 3000
    assert spike["metrics"]["cpu_usage"] - spike["cpu_history"][-1]["cpu_usage"] > 40
    growth_cpu = [h["cpu_usage"] for h in growth["cpu_history"]] + [growth["metrics"]["cpu_usage"]]
    assert growth_cpu[-1] > growth_cpu[0] + 10


@pytest.mark.parametrize("body", [{"scenario": "custom"}, {"scenario": "unknown"}, {"scenario": "normal", "seed": -1}, {}])
def test_invalid_scenario_requests(client, body):
    r = client.post("/api/scenarios/generate", json=body)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"
