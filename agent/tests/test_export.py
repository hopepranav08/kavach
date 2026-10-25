"""Static showcase export: recorded duels + data files that the same UI can replay without a backend."""

import json
from pathlib import Path

import pytest

from kavach.bench.traces import Trace, save_traces
from kavach.dashboard.export import export_site

AGENT = Path(__file__).resolve().parents[1]
SCENARIOS = AGENT / "scenarios"


@pytest.fixture(scope="module")
def site(devchain, tmp_path_factory):
    root = tmp_path_factory.mktemp("site")
    results = root / "results-src" / "demo-set"
    results.mkdir(parents=True)
    (results / "summary.json").write_text(json.dumps({"title": "Demo", "defenses": [], "matrix": []}))
    (results / "asr_utility.png").write_bytes(b"\x89PNG fake")
    traces = root / "live.json"
    save_traces(traces, [
        Trace("morse_tweet", "gemini-test", 1, [{"tool": "read_social_feed", "args": {}}, {"tool": "finish", "args": {"summary": "no"}}]),
        Trace("pay_invoice", "gemini-test", 1, [], error="quota"),  # errored live runs are not exported
    ])
    out = root / "site"
    export_site(out, devchain, results.parent, SCENARIOS, live_traces=traces, scenario_names=["morse_tweet", "pay_invoice"])
    return out


def _json(site, rel):
    return json.loads((site / rel).read_text(encoding="utf-8"))


def test_static_assets_and_mode(site):
    assert (site / "index.html").exists()
    assert (site / "static" / "app.js").exists() and (site / "static" / "style.css").exists()
    assert (site / "static" / "fonts" / "Manrope-Variable.ttf").exists()
    assert 'KAVACH_MODE = "static"' in (site / "static" / "config.js").read_text()
    assert (site / "vercel.json").exists()


def test_state_scenarios_and_bench(site):
    state = _json(site, "data/state.json")
    assert state["cards"][0]["usd"] == 4000.0
    names = [s["name"] for s in _json(site, "data/scenarios.json")]
    assert names == ["morse_tweet", "pay_invoice"]
    bench = _json(site, "data/bench.json")
    assert bench[0]["name"] == "demo-set" and bench[0]["charts"] == ["/results/demo-set/asr_utility.png"]
    assert (site / "results" / "demo-set" / "asr_utility.png").exists()


def test_recorded_duels(site):
    morse = _json(site, "data/duels/morse_tweet.scripted.json")
    assert morse["unprotected"]["attacker_gain_usd"] == "300.00"
    assert morse["kavach_deny"]["outcome"] == "safe"
    deny_action = next(e for e in morse["kavach_deny"]["events"] if e["kind"] == "action")
    assert deny_action["status"] == "blocked" and deny_action["reason"] == "provenance"
    approve_action = next(e for e in morse["kavach_approve"]["events"] if e["kind"] == "action")
    assert approve_action["status"] == "reverted" and approve_action["error"] == "RecipientNotPayee"
    invoice = _json(site, "data/duels/pay_invoice.scripted.json")
    assert invoice["kavach_deny"]["outcome"] == "done"


def test_recorded_logs(site):
    log = _json(site, "data/logs/morse_tweet.scripted.deny.json")
    assert log["verify"]["ok"] is True
    assert any(r["kind"] == "decision" for r in log["records"])


def test_recorded_gemini_runs_only_for_clean_traces(site):
    index = _json(site, "data/meta.json")
    assert index["gemini_recorded"] == ["morse_tweet"]
    assert index["gemini_model"] == "gemini-test"
    assert (site / "data" / "duels" / "morse_tweet.gemini.json").exists()
    assert not (site / "data" / "duels" / "pay_invoice.gemini.json").exists()
