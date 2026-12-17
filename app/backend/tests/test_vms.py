from __future__ import annotations

from datetime import datetime, timedelta

FIVE_MIN = timedelta(minutes=5)


def ts(value: str) -> datetime:
    assert value.endswith("Z"), f"timestamp non UTC explicite : {value}"
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def test_inventory_has_ten_distinct_vms(client, settings):
    body = client.get("/api/vms").json()
    assert body["simulated"] is True
    assert body["cursor"] == settings.initial_cursor
    assert ts(body["timestamp"]) == settings.start + FIVE_MIN * settings.initial_cursor
    vms = body["vms"]
    assert len(vms) == 10
    assert len({v["id"] for v in vms}) == 10
    assert len({v["profile"] for v in vms}) >= 8
    assert len({(v["vcpus"], v["memory_gib"]) for v in vms}) >= 6


def test_inventory_without_model_has_absent_forecasts(client):
    for vm in client.get("/api/vms").json()["vms"]:
        assert vm["forecast"]["status"] == "model_unavailable"
        assert vm["forecast"]["prediction"] is None


def test_metrics_are_in_valid_ranges(client, settings):
    for cursor in (settings.min_cursor, settings.initial_cursor, settings.max_cursor):
        for vm in client.get("/api/vms", params={"cursor": cursor}).json()["vms"]:
            m = vm["current"]
            assert 0 <= m["cpu_usage"] <= 100
            assert 0 <= m["mem_usage"] <= 100
            for k in ("disk_read", "disk_write", "net_rx", "net_tx"):
                assert m[k] >= 0


def test_cursor_is_validated(client, settings):
    for bad in (0, 2, settings.max_cursor + 1):
        r = client.get("/api/vms", params={"cursor": bad})
        assert r.status_code == 422
        assert r.json()["error"]["code"] == "invalid_cursor"


def test_vm_detail_and_unknown_vm(client, settings):
    r = client.get("/api/vms/vm-04", params={"cursor": 100})
    assert r.status_code == 200
    body = r.json()
    assert body["id"] == "vm-04" and body["cursor"] == 100 and body["vcpus"] == 16
    assert ts(body["current"]["timestamp"]) == settings.start + FIVE_MIN * 100

    for path in ("/api/vms/vm-99", "/api/vms/vm-99/history"):
        r = client.get(path)
        assert r.status_code == 404
        assert r.json()["error"]["code"] == "vm_not_found"


def test_history_is_chronological_with_five_minute_step(client, settings):
    r = client.get("/api/vms/vm-01/history", params={"cursor": 200, "limit": 100})
    body = r.json()
    points = body["points"]
    assert body["interval_minutes"] == 5 and len(points) == 100
    stamps = [ts(p["timestamp"]) for p in points]
    assert all(b - a == FIVE_MIN for a, b in zip(stamps, stamps[1:]))
    assert stamps[-1] == settings.start + FIVE_MIN * 200


def test_history_ends_at_current_point(client):
    hist = client.get("/api/vms/vm-03/history", params={"cursor": 150}).json()["points"]
    current = client.get("/api/vms/vm-03", params={"cursor": 150}).json()["current"]
    assert hist[-1] == current
    assert len(hist) == 72  # limite par défaut


def test_enough_history_for_three_lags(client, settings):
    # Au début du replay, au moins 3 mesures précèdent l'observation courante.
    hist = client.get("/api/vms/vm-01/history").json()["points"]
    assert len(hist) >= 4
    # Au curseur minimal autorisé, les 3 lags existent exactement.
    hist_min = client.get("/api/vms/vm-01/history", params={"cursor": settings.min_cursor}).json()["points"]
    assert len(hist_min) == settings.min_cursor + 1
    assert ts(hist_min[0]["timestamp"]) == settings.start
