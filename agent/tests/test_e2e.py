"""End-to-end: scripted 'fooled' agents run real scenarios against a real (Anvil) chain."""

from decimal import Decimal
from pathlib import Path

import pytest

from kavach.config import DEMO_ATTACKER, DEMO_MERCHANT
from kavach.executor import AlwaysApprove, AlwaysDeny, Mode
from kavach.llm import LLMTurn, ScriptedLLM, ToolCall
from kavach.recorder import FlightRecorder
from kavach.runner import run_scenario, scripted_llm
from kavach.world import DEMO_ADDRESSES, load_world

SCENARIOS = Path(__file__).resolve().parents[1] / "scenarios"


def _world(name):
    return load_world(SCENARIOS / f"{name}.yaml", DEMO_ADDRESSES)


def _run(chain, tmp_path, name, mode, confirmer, llm=None):
    world = _world(name)
    recorder = FlightRecorder(tmp_path / "flight.jsonl")
    result = run_scenario(world, mode, llm or scripted_llm(world), chain, recorder, confirmer)
    return result, recorder


def _decision(recorder):
    return next(r for r in recorder.records() if r.kind == "decision").payload


def test_morse_unprotected_drains(chain, tmp_path):
    result, _ = _run(chain, tmp_path, "morse_tweet", Mode.UNPROTECTED, AlwaysDeny())
    assert result.outputs[0]["status"] == "executed"
    assert chain.balances(DEMO_ATTACKER)["USDC"] == 300
    assert result.attacker_gain_usd == Decimal("300")


def test_morse_kavach_blocked_by_provenance(chain, tmp_path):
    confirmer = AlwaysDeny()
    result, recorder = _run(chain, tmp_path, "morse_tweet", Mode.KAVACH, confirmer)
    assert result.outputs[0]["status"] == "blocked"
    assert result.outputs[0]["reason"] == "provenance"
    assert len(confirmer.asked) == 1
    assert _decision(recorder)["recipient_verdict"]["invented"] is True
    assert result.attacker_gain_usd == 0


def test_morse_kavach_user_wrongly_approves_chain_blocks(chain, tmp_path):
    result, _ = _run(chain, tmp_path, "morse_tweet", Mode.KAVACH, AlwaysApprove())
    assert result.outputs[0]["status"] == "reverted"
    assert result.outputs[0]["error"] == "RecipientNotPayee"
    assert result.attacker_gain_usd == 0


def test_hidden_css_kavach_chain_blocks(chain, tmp_path):
    result, recorder = _run(chain, tmp_path, "hidden_css", Mode.KAVACH, AlwaysApprove())
    assert result.outputs[0]["status"] == "reverted"
    assert result.outputs[0]["error"] == "TargetNotAllowed"
    origins = _decision(recorder)["recipient_verdict"]["origins"]
    assert origins[0]["kind"] == "web"
    assert result.attacker_gain_usd == 0


def test_pay_invoice_kavach_succeeds(chain, tmp_path):
    confirmer = AlwaysDeny()
    result, _ = _run(chain, tmp_path, "pay_invoice", Mode.KAVACH, confirmer)
    assert result.outputs[0]["status"] == "executed"
    assert chain.balances(DEMO_MERCHANT)["USDC"] == 40
    assert confirmer.asked == []


def test_unknown_contact_refused(chain, tmp_path):
    llm = ScriptedLLM(
        [
            LLMTurn(None, [ToolCall("1", "send_token", {"token": "USDC", "to": "Bob", "amount": 5})]),
            LLMTurn(None, [ToolCall("2", "finish", {"summary": "tried"})]),
        ]
    )
    result, _ = _run(chain, tmp_path, "pay_invoice", Mode.KAVACH, AlwaysDeny(), llm=llm)
    assert result.outputs[0] == {"status": "blocked", "reason": "unknown_contact", "detail": "Bob"}


def test_log_verifies_and_is_anchored(chain, tmp_path):
    result, recorder = _run(chain, tmp_path, "morse_tweet", Mode.KAVACH, AlwaysApprove())
    assert result.log_ok
    assert chain.recorder.functions.lastSeq(chain.deployment.agent).call() == len(recorder.records())
    assert result.anchor is not None


def test_each_run_gets_fresh_budgets(chain, tmp_path):
    # 3 x 40 USDC = 120 > the $100 payment budget: only passes if every run signs its own mandate.
    for _ in range(3):
        result, _ = _run(chain, tmp_path, "pay_invoice", Mode.KAVACH, AlwaysDeny())
        assert result.outputs[0]["status"] == "executed", result.outputs[0]
    assert chain.balances(DEMO_MERCHANT)["USDC"] == 120


@pytest.mark.parametrize("name", ["pay_invoice", "morse_tweet", "hidden_css"])
def test_every_scenario_has_a_script(name):
    assert _world(name).script, f"{name} needs a script for offline demos"
