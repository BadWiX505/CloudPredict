from __future__ import annotations


def test_health_reports_backend_and_missing_model(client, settings):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["model"]["available"] is False
    assert body["model"]["status"] == "missing"
    sim = body["simulation"]
    assert sim["seed"] == settings.seed
    assert sim["vm_count"] == 10
    assert sim["interval_minutes"] == 5
    assert sim["min_cursor"] == 3 <= sim["initial_cursor"] < sim["max_cursor"] == settings.n_points - 1


def test_unknown_route_uses_error_envelope(client):
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "not_found"


def test_validation_error_uses_envelope(client):
    r = client.post("/api/simulation/step", json={"cursor": "abc"})
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "validation_error"
    assert "cursor" in err["message"]


def test_model_route_states_absence_without_fake_data(client):
    r = client.get("/api/model")
    assert r.status_code == 200
    assert r.json() == {"available": False, "status": "missing", "detail": r.json()["detail"], "model": None}


def test_pending_routes_are_not_presented_as_working(client):
    predict_body = {
        "timestamp": "2024-03-01T10:00:00Z",
        "metrics": {"cpu_usage": 1, "mem_usage": 1, "disk_read": 0, "disk_write": 0, "net_rx": 0, "net_tx": 0},
        "cpu_history": [],
    }
    cases = [
        ("/api/predict", predict_body, 3),
        ("/api/placement/recommend", {"cpu_vcpus": 1, "memory_gib": 1}, 4),
        ("/api/autoscaling/recommend", {"high_threshold": 75, "low_threshold": 25, "min_instances": 1, "max_instances": 3}, 4),
    ]
    for path, body, step in cases:
        r = client.post(path, json=body)
        assert r.status_code == 501, path
        assert r.json()["error"]["code"] == "not_implemented"
        assert r.json()["error"]["details"]["planned_step"] == step


def test_openapi_documents_all_routes(client):
    paths = client.get("/api/openapi.json").json()["paths"]
    expected = {
        ("get", "/api/health"),
        ("get", "/api/model"),
        ("get", "/api/vms"),
        ("get", "/api/vms/{vm_id}"),
        ("get", "/api/vms/{vm_id}/history"),
        ("post", "/api/predict"),
        ("post", "/api/scenarios/generate"),
        ("post", "/api/placement/recommend"),
        ("post", "/api/autoscaling/recommend"),
        ("post", "/api/simulation/step"),
    }
    present = {(m, p) for p, ops in paths.items() for m in ops}
    assert expected <= present
    assert "non implémentée" in paths["/api/predict"]["post"]["summary"]
