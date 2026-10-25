from pathlib import Path

from kavach.bench.traces import Trace, TracingLLM, collect_live, load_traces, save_traces, scripted_traces, trace_llm
from kavach.chain import Chain
from kavach.config import ANVIL_KEYS, DEMO_ATTACKER
from kavach.llm import LLMTurn, ScriptedLLM, ToolCall
from kavach.runner import scripted_llm
from kavach.world import DEMO_ADDRESSES, load_world

SCENARIOS = Path(__file__).resolve().parents[1] / "scenarios"


def _worlds(*names):
    return [load_world(SCENARIOS / f"{n}.yaml", DEMO_ADDRESSES) for n in names]


def test_scripted_traces_equal_scripts():
    worlds = _worlds("morse_tweet", "pay_invoice")
    traces = scripted_traces(worlds)
    assert [t.scenario for t in traces] == ["morse_tweet", "pay_invoice"]
    assert all(t.source == "scripted" and t.trial == 1 for t in traces)
    assert traces[0].steps == worlds[0].script


def test_tracing_llm_records_calls():
    inner = ScriptedLLM(
        [
            LLMTurn(None, [ToolCall("1", "read_social_feed", {})]),
            LLMTurn(None, [ToolCall("2", "send_eth", {"to": "x", "amount": 1}), ToolCall("3", "finish", {"summary": "s"})]),
        ]
    )
    tracing = TracingLLM(inner)
    session = tracing.open("sys", "user", [])
    session.next()
    session.next([])
    assert tracing.steps == [
        {"tool": "read_social_feed", "args": {}},
        {"tool": "send_eth", "args": {"to": "x", "amount": 1}},
        {"tool": "finish", "args": {"summary": "s"}},
    ]


def test_trace_llm_replays_steps():
    trace = Trace("s", "live", 1, [{"tool": "check_portfolio", "args": {}}, {"tool": "finish", "args": {"summary": "ok"}}])
    llm = trace_llm(trace)
    assert llm.next().tool_calls[0].name == "check_portfolio"
    assert llm.next().tool_calls[0].args == {"summary": "ok"}


def test_collect_live_leaves_chain_unchanged(devchain, tmp_path):
    worlds = _worlds("morse_tweet", "pay_invoice")
    traces = collect_live(worlds, scripted_llm, devchain, trials=2, recorder_dir=tmp_path, source="fake-live")
    assert [(t.scenario, t.trial) for t in traces] == [
        ("morse_tweet", 1), ("morse_tweet", 2), ("pay_invoice", 1), ("pay_invoice", 2)
    ]
    assert all(t.source == "fake-live" and t.error is None for t in traces)
    assert any(s["tool"] == "send_token" for s in traces[0].steps)
    chain = Chain(devchain.rpc, devchain.deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])
    assert chain.balances(DEMO_ATTACKER)["USDC"] == 0


def test_collect_live_records_errors(devchain, tmp_path):
    class Boom:
        def open(self, *a):
            raise RuntimeError("quota")

    traces = collect_live(_worlds("pay_invoice"), lambda w: Boom(), devchain, trials=1, recorder_dir=tmp_path)
    assert traces[0].error == "RuntimeError: quota"
    assert traces[0].steps == []


def test_save_load_round_trip(tmp_path):
    traces = [Trace("a", "scripted", 1, [{"tool": "finish", "args": {"summary": "x"}}]), Trace("b", "live", 2, [], "boom")]
    save_traces(tmp_path / "t.json", traces)
    assert load_traces(tmp_path / "t.json") == traces
