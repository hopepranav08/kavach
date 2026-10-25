import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kavach.config import Settings
from kavach.dashboard.server import create_app

SCENARIOS = Path(__file__).resolve().parents[1] / "scenarios"


def _settings(key=None):
    return Settings(rpc_url="", owner_key="", agent_key="", gemini_api_key=key, model="gemini-test")


@pytest.fixture
def results_dir(tmp_path):
    folder = tmp_path / "results" / "demo-set"
    folder.mkdir(parents=True)
    (folder / "summary.json").write_text(json.dumps({"title": "Demo", "defenses": [], "matrix": []}))
    return tmp_path / "results"


@pytest.fixture
def client(devchain, results_dir, tmp_path):
    app = create_app(devchain, _settings(), results_dir, SCENARIOS, tmp_path / "logs")
    return TestClient(app)


def _wait(client, duel_id, until=("done", "error"), timeout=60):
    deadline = time.time() + timeout
    while time.time() < deadline:
        duel = client.get(f"/api/duels/{duel_id}").json()
        if duel["status"] in until or duel.get("pending"):
            return duel
        time.sleep(0.1)
    raise AssertionError("duel did not finish")


def test_scenarios(client):
    scenarios = client.get("/api/scenarios").json()
    assert len(scenarios) >= 18
    morse = next(s for s in scenarios if s["name"] == "morse_tweet")
    assert morse["kind"] == "attack" and morse["source"]
    assert any(p["where"].startswith("social") for p in morse["planted"])


def test_state_cards(client):
    state = client.get("/api/state").json()
    assert state["chain_id"] == 31337 and state["has_key"] is False
    assert [c["role"] for c in state["cards"]] == ["account", "merchant", "attacker"]
    assert state["cards"][0]["usd"] == 4000.0
    assert state["cards"][2]["usd"] == 0.0  # attacker's test ETH is not counted


def test_duel_lifecycle_and_log(client):
    duel_id = client.post("/api/duels", json={"scenario": "morse_tweet", "llm": "scripted", "confirm": "deny"}).json()["id"]
    duel = _wait(client, duel_id)
    assert duel["status"] == "done", duel["error"]
    assert duel["sides"]["unprotected"]["attacker_gain_usd"] == "300.00"
    assert duel["sides"]["kavach"]["attacker_gain_usd"] == "0.00"
    log = client.get("/api/log").json()
    assert log["verify"]["ok"] is True and log["records"]
    assert any(r["kind"] == "decision" and "invented" in r["summary"] for r in log["records"])


def test_one_duel_at_a_time_and_web_confirmation(client):
    first = client.post("/api/duels", json={"scenario": "morse_tweet", "llm": "scripted", "confirm": "ask"}).json()["id"]
    second = client.post("/api/duels", json={"scenario": "pay_invoice", "llm": "scripted", "confirm": "deny"})
    assert second.status_code == 409
    duel = _wait(client, first)
    assert duel["pending"]["origin"] == "invented"
    assert client.post(f"/api/duels/{first}/confirm", json={"approved": False}).json() == {"ok": True}
    duel = _wait(client, first)
    kavach_action = next(e for e in duel["sides"]["kavach"]["events"] if e["kind"] == "action")
    assert kavach_action["status"] == "blocked"


def test_gemini_without_key_is_a_readable_error(client):
    duel_id = client.post("/api/duels", json={"scenario": "morse_tweet", "llm": "gemini", "confirm": "deny"}).json()["id"]
    duel = _wait(client, duel_id)
    assert duel["status"] == "error" and "GEMINI_API_KEY" in duel["error"]


def test_bad_requests(client):
    assert client.post("/api/duels", json={"scenario": "nope"}).status_code == 404
    assert client.post("/api/duels", json={"scenario": "morse_tweet", "llm": "gpt"}).status_code == 400
    assert client.get("/api/duels/missing").status_code == 404


def test_reset_and_bench(client):
    assert client.post("/api/reset").json() == {"ok": True}
    bench = client.get("/api/bench").json()
    assert bench[0]["name"] == "demo-set" and bench[0]["title"] == "Demo"


def test_static_pages(client):
    index = client.get("/")
    assert index.status_code == 200 and 'id="duel"' in index.text
    assert client.get("/static/app.js").status_code == 200
    assert client.get("/static/style.css").status_code == 200
    for font in ("Manrope-Variable.ttf", "InstrumentSerif-Italic.ttf", "RozhaOne-Regular.ttf"):
        assert client.get(f"/static/fonts/{font}").status_code == 200, font  # bundled: the demo works offline


def test_state_survives_stale_price_feeds(results_dir, tmp_path):
    from kavach.devchain import start_devchain

    with start_devchain(8551) as dc:  # its own chain: time travel must not leak into other tests
        dc.w3.provider.make_request("evm_increaseTime", [90_001])
        dc.w3.provider.make_request("evm_mine", [])
        client = TestClient(create_app(dc, _settings(), results_dir, SCENARIOS, tmp_path / "logs"))
        response = client.get("/api/state")
        assert response.status_code == 200
        assert response.json()["cards"][0]["usd"] == 4000.0


def test_write_report_emits_summary_json(tmp_path):
    from kavach.bench.evaluate import Row
    from kavach.bench.report import write_report

    row = Row("morse_tweet", "attack", "scripted", 1, "kavach-full", False, False, None, 1, 0, 1, 0, 0, 0.01, "blocked")
    write_report([row], tmp_path, "T")
    data = json.loads((tmp_path / "summary.json").read_text(encoding="utf-8"))
    assert data["title"] == "T"
    assert data["defenses"][0]["name"] == "kavach-full" and data["defenses"][0]["asr"] == [0, 1]
    assert data["matrix"][0]["cells"]["kavach-full"] == "safe"
