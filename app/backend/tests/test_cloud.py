"""Placement et autoscaling : logique pure (prévisions fixées) puis API (artefact fictif de test)."""

from __future__ import annotations

import pytest

from cloudpredict.cloud import autoscaling, placement
from cloudpredict.cloud.state import VmState

from .artifacts import client_for, mlr_artifact


def vm(vm_id, vcpus, memory_gib, predicted, mem_usage=50.0, instances=2, current=30.0):
    return VmState(
        vm_id=vm_id,
        name=f"name-{vm_id}",
        vcpus=vcpus,
        memory_gib=memory_gib,
        current_cpu=current,
        mem_usage=mem_usage,
        predicted_cpu=predicted,
        instances=instances,
    )


# ---------------------------------------------------------------------------
# Placement
# ---------------------------------------------------------------------------


def test_margin_and_available_memory_formulas():
    v = vm("a", 8, 32, predicted=75.0, mem_usage=25.0)
    assert v.predicted_margin_vcpus == pytest.approx(8 * (1 - 0.75))  # 2.0
    assert v.memory_available_gib == pytest.approx(32 * (1 - 0.25))  # 24.0


def test_candidate_found_largest_predicted_margin():
    states = [
        vm("a", 4, 16, predicted=50.0),  # marge 2.0
        vm("b", 8, 16, predicted=60.0),  # marge 3.2  ← meilleure
        vm("c", 16, 16, predicted=95.0),  # marge 0.8  → CPU insuffisant
        vm("d", 32, 8, predicted=10.0),  # marge 28.8 mais 4 GiB dispo → mémoire insuffisante
    ]
    r = placement.recommend(states, need_cpu=1.5, need_mem=6)
    assert r["status"] == "recommended"
    assert r["recommended"].vm.vm_id == "b"
    assert [c.vm.vm_id for c in r["alternatives"]] == ["a"]
    assert {c.vm.vm_id for c in r["insufficient"]} == {"c", "d"}
    assert "plus grande marge" in r["reason"] and "name-b" in r["reason"]
    reasons = {c.vm.vm_id: c.reason for c in r["insufficient"]}
    assert "CPU insuffisant" in reasons["c"]
    assert "mémoire insuffisante" in reasons["d"].lower()
    assert r["additional_capacity"] is None
    assert [c.vm.vm_id for c in r["candidates"]] == ["a", "b", "c", "d"]


def test_exact_margin_is_enough():
    r = placement.recommend([vm("a", 4, 16, predicted=50.0)], need_cpu=2.0, need_mem=8.0)
    assert r["status"] == "recommended"


def test_tie_break_on_memory_then_id():
    states = [vm("b", 4, 16, 50.0, mem_usage=50), vm("a", 4, 16, 50.0, mem_usage=50), vm("c", 4, 32, 50.0, mem_usage=50)]
    assert placement.recommend(states, 1, 1)["recommended"].vm.vm_id == "c"
    assert placement.recommend(states[:2], 1, 1)["recommended"].vm.vm_id == "a"


def test_insufficient_capacity_suggests_additional_capacity():
    states = [vm("a", 2, 4, predicted=80.0), vm("b", 4, 8, predicted=90.0)]
    r = placement.recommend(states, need_cpu=3, need_mem=6)
    assert r["status"] == "no_capacity" and r["recommended"] is None
    assert r["alternatives"] == [] and len(r["insufficient"]) == 2
    cap = r["additional_capacity"]
    assert cap["cpu_vcpus"] == 4 and cap["memory_gib"] == 8  # tailles standard ≥ besoin
    assert "Simulation" in cap["message"] and "plus proche" in cap["message"]
    assert "capacité supplémentaire" in r["reason"]


def test_vm_without_prediction_is_never_recommended():
    r = placement.recommend([vm("a", 64, 256, predicted=None), vm("b", 2, 8, predicted=50.0)], 0.5, 1)
    assert r["recommended"].vm.vm_id == "b"
    unknown = next(c for c in r["insufficient"] if c.vm.vm_id == "a")
    assert unknown.margin is None and "indisponible" in unknown.reason


# ---------------------------------------------------------------------------
# Autoscaling
# ---------------------------------------------------------------------------


def decide(pred, current=2, high=75, low=25, mn=1, mx=5):
    return autoscaling.decide(vm("a", 4, 8, predicted=pred), current, high, low, mn, mx)


def test_scale_up_above_high_threshold():
    d = decide(90)
    assert (d.action, d.recommended_instances, d.limit_reached) == ("scale_up", 3, False)
    assert "> seuil haut" in d.reason and "2 → 3" in d.reason


def test_scale_down_below_low_threshold():
    d = decide(10)
    assert (d.action, d.recommended_instances, d.limit_reached) == ("scale_down", 1, False)
    assert "< seuil bas" in d.reason


@pytest.mark.parametrize("pred", [25.0, 50.0, 75.0])
def test_maintain_between_thresholds_inclusive(pred):
    d = decide(pred)
    assert (d.action, d.recommended_instances, d.limit_reached) == ("maintain", 2, False)
    assert "entre les seuils" in d.reason


def test_max_bound_blocks_scale_up():
    d = decide(95, current=5, mx=5)
    assert (d.action, d.recommended_instances, d.limit_reached) == ("maintain", 5, True)
    assert "borne max (5) déjà atteinte" in d.reason


def test_min_bound_blocks_scale_down():
    d = decide(5, current=1, mn=1)
    assert (d.action, d.recommended_instances, d.limit_reached) == ("maintain", 1, True)
    assert "borne min (1) déjà atteinte" in d.reason


def test_current_above_max_is_brought_back():
    d = decide(50, current=4, mx=2)
    assert (d.action, d.recommended_instances, d.limit_reached) == ("scale_down", 2, True)
    assert "au-dessus de la borne max (2)" in d.reason


def test_current_below_min_is_raised():
    d = decide(50, current=1, mn=3, mx=5)
    assert (d.action, d.recommended_instances, d.limit_reached) == ("scale_up", 3, True)
    assert "sous la borne min (3)" in d.reason


def test_missing_prediction_maintains():
    d = decide(None)
    assert d.action == "maintain" and "indisponible" in d.reason


def test_overrides_current_instances():
    states = [vm("a", 4, 8, 90.0, instances=2), vm("b", 4, 8, 90.0, instances=2)]
    out = autoscaling.recommend(states, 75, 25, 1, 5, {"a": 4})
    assert [(d.current_instances, d.recommended_instances) for d in out] == [(4, 5), (2, 3)]


# ---------------------------------------------------------------------------
# API (artefact FICTIF de test, jamais utilisé par l'application)
# ---------------------------------------------------------------------------


@pytest.fixture
def api(tmp_path):
    return client_for(tmp_path, mlr_artifact())


def test_placement_api_uses_inference_for_each_candidate(api):
    listing = api.get("/api/vms", params={"cursor": 100}).json()
    vms = {v["id"]: v for v in listing["vms"]}
    r = api.post("/api/placement/recommend", json={"cpu_vcpus": 1, "memory_gib": 2, "cursor": 100})
    assert r.status_code == 200
    body = r.json()
    assert body["simulated"] is True and "Heuristique de placement" in body["heuristic"]
    # L'observation utilisée est identifiée (le frontend détecte un résultat périmé).
    assert body["cursor"] == 100 and body["timestamp"] == listing["timestamp"] and body["timestamp"].endswith("Z")
    assert len(body["candidates"]) == 10
    for c in body["candidates"]:
        v = vms[c["vm_id"]]
        pred = v["forecast"]["prediction"]["predicted_cpu"]
        assert c["predicted_cpu"] == pred
        assert c["predicted_cpu_margin_vcpus"] == pytest.approx(v["vcpus"] * (1 - pred / 100), abs=1e-3)
        assert c["memory_available_gib"] == pytest.approx(v["memory_gib"] * (1 - v["current"]["mem_usage"] / 100), abs=1e-3)
    if body["status"] == "recommended":
        fitting = [c for c in body["candidates"] if c["fits_cpu"] and c["fits_memory"]]
        best = max(fitting, key=lambda c: c["predicted_cpu_margin_vcpus"])
        assert body["recommended"]["vm_id"] == best["vm_id"]
        assert len(body["alternatives"]) == len(fitting) - 1


def test_placement_api_no_capacity(api):
    body = api.post("/api/placement/recommend", json={"cpu_vcpus": 500, "memory_gib": 2000}).json()
    assert body["status"] == "no_capacity" and body["recommended"] is None
    assert len(body["insufficient"]) == 10
    assert body["additional_capacity"]["cpu_vcpus"] >= 500 and body["additional_capacity"]["memory_gib"] >= 2000


@pytest.mark.parametrize("payload", [{"cpu_vcpus": 0, "memory_gib": 1}, {"cpu_vcpus": 1}, {"cpu_vcpus": 1, "memory_gib": -2}])
def test_placement_api_validation(api, payload):
    r = api.post("/api/placement/recommend", json=payload)
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"


def test_placement_invalid_cursor(api):
    r = api.post("/api/placement/recommend", json={"cpu_vcpus": 1, "memory_gib": 1, "cursor": 0})
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_cursor"


POLICY = {"high_threshold": 75, "low_threshold": 25, "min_instances": 1, "max_instances": 4}


def test_autoscaling_api_decisions_and_log(api):
    cursor = 150
    vms = {v["id"]: v for v in api.get("/api/vms", params={"cursor": cursor}).json()["vms"]}
    r = api.post("/api/autoscaling/recommend", json={**POLICY, "cursor": cursor})
    assert r.status_code == 200
    body = r.json()
    assert body["simulated"] is True
    assert body["timestamp"] == api.get("/api/vms", params={"cursor": cursor}).json()["timestamp"]
    assert len(body["decisions"]) == 10 and len(body["log"]) == 10
    for d in body["decisions"]:
        v = vms[d["vm_id"]]
        pred = v["forecast"]["prediction"]["predicted_cpu"]
        assert d["predicted_cpu"] == pred and d["current_instances"] == v["instances"]
        target = d["current_instances"] + (1 if pred > 75 else -1 if pred < 25 else 0)
        assert d["recommended_instances"] == min(max(target, 1), 4)
        assert d["limit_reached"] == (d["recommended_instances"] != target)
        assert 1 <= d["recommended_instances"] <= 4
    for entry, d in zip(body["log"], body["decisions"]):
        assert entry["timestamp"] == body["timestamp"]
        assert (entry["vm_id"], entry["predicted_cpu"], entry["action"]) == (d["vm_id"], d["predicted_cpu"], d["action"])
        assert (entry["from_instances"], entry["to_instances"]) == (d["current_instances"], d["recommended_instances"])


def test_autoscaling_api_client_held_instances(api):
    body = api.post("/api/autoscaling/recommend", json={**POLICY, "current_instances": {"vm-01": 4}}).json()
    d = next(x for x in body["decisions"] if x["vm_id"] == "vm-01")
    assert d["current_instances"] == 4 and d["recommended_instances"] <= 4


@pytest.mark.parametrize(
    "patch",
    [
        {"low_threshold": 80, "high_threshold": 70},
        {"low_threshold": 50, "high_threshold": 50},
        {"high_threshold": 101},
        {"low_threshold": -1},
        {"min_instances": 0},
        {"min_instances": 5, "max_instances": 3},
        {"current_instances": {"vm-01": 0}},
    ],
)
def test_autoscaling_api_validation(api, patch):
    r = api.post("/api/autoscaling/recommend", json={**POLICY, **patch})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"


def test_autoscaling_validation_messages(api):
    msg = api.post("/api/autoscaling/recommend", json={**POLICY, "low_threshold": 80, "high_threshold": 70}).json()["error"]["message"]
    assert "seuil bas < seuil haut" in msg and "Value error" not in msg
    msg = api.post("/api/autoscaling/recommend", json={**POLICY, "min_instances": 5, "max_instances": 3}).json()["error"]["message"]
    assert "min_instances ≤ max_instances" in msg


def test_autoscaling_unknown_vm_override(api):
    r = api.post("/api/autoscaling/recommend", json={**POLICY, "current_instances": {"vm-99": 2}})
    assert r.status_code == 422 and r.json()["error"]["code"] == "unknown_vm"
