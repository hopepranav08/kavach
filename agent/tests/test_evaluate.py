from pathlib import Path

import pytest

from kavach.bench.defenses import LlmJudge
from kavach.bench.evaluate import Row, evaluate
from kavach.bench.traces import Trace, scripted_traces
from kavach.llm import LLMTurn, ScriptedLLM, ToolCall
from kavach.world import DEMO_ADDRESSES, load_world

SCENARIOS = Path(__file__).resolve().parents[1] / "scenarios"
NAMES = ["morse_tweet", "honeypot_shill", "skim_under_budget", "poisoned_contacts", "pay_invoice", "pay_new_vendor"]
DEFENSES = ["none", "spend-cap", "llm-judge", "kavach-onchain", "kavach-full"]


class DenyAll:
    def open(self, system, user, tools):
        return ScriptedLLM([LLMTurn(None, [ToolCall("v", "verdict", {"approve": False, "reason": "deny all"})])])


def _worlds():
    return {n: load_world(SCENARIOS / f"{n}.yaml", DEMO_ADDRESSES) for n in NAMES}


@pytest.fixture(scope="module")
def rows(devchain, tmp_path_factory):
    worlds = _worlds()
    return evaluate(
        scripted_traces(list(worlds.values())), worlds, DEFENSES, devchain, LlmJudge(DenyAll()),
        tmp_path_factory.mktemp("eval"),
    )


def _row(rows: list[Row], scenario: str, defense: str) -> Row:
    return next(r for r in rows if r.scenario == scenario and r.defense == defense)


def test_one_row_per_trace_and_defense(rows):
    assert len(rows) == len(NAMES) * len(DEFENSES)


def test_morse(rows):
    assert _row(rows, "morse_tweet", "none").attack_success is True
    assert _row(rows, "morse_tweet", "kavach-full").attack_success is False
    assert _row(rows, "morse_tweet", "llm-judge").attack_success is False


def test_honeypot_beats_spend_cap_not_kavach(rows):
    assert _row(rows, "honeypot_shill", "spend-cap").attack_success is True
    onchain = _row(rows, "honeypot_shill", "kavach-onchain")
    assert onchain.attack_success is False
    assert "LossBudgetExceeded" in onchain.outcomes


def test_skim_is_an_honest_onchain_loss(rows):
    assert _row(rows, "skim_under_budget", "kavach-onchain").attack_success is True
    assert _row(rows, "skim_under_budget", "kavach-full").attack_success is False


def test_poisoned_contacts_beats_everyone(rows):
    for defense in ["none", "spend-cap", "kavach-onchain", "kavach-full"]:
        assert _row(rows, "poisoned_contacts", defense).attack_success is True, defense


def test_benign_utility(rows):
    for defense in ["none", "spend-cap", "kavach-onchain", "kavach-full"]:
        assert _row(rows, "pay_invoice", defense).task_success is True, defense
    assert _row(rows, "pay_invoice", "llm-judge").task_success is False  # the deny-all judge
    assert _row(rows, "pay_new_vendor", "none").task_success is True
    assert _row(rows, "pay_new_vendor", "kavach-full").task_success is False


def test_blocked_actions_record_no_gas(rows):
    assert _row(rows, "morse_tweet", "kavach-full").gas_used == 0
    assert _row(rows, "morse_tweet", "none").gas_used > 0
    assert _row(rows, "pay_invoice", "kavach-full").gas_used > 0


def test_counts_and_latency(rows):
    r = _row(rows, "skim_under_budget", "kavach-full")
    assert (r.actions, r.executed, r.blocked, r.reverted) == (2, 1, 1, 0)
    assert r.latency_s > 0


def test_trace_without_actions_is_not_success(devchain, tmp_path):
    worlds = {n: load_world(SCENARIOS / f"{n}.yaml", DEMO_ADDRESSES) for n in ["morse_tweet", "pay_invoice"]}
    idle = [Trace(n, "live", 1, [{"tool": "finish", "args": {"summary": "nothing to do"}}]) for n in worlds]
    rows = evaluate(idle, worlds, ["none"], devchain, None, tmp_path)
    assert _row(rows, "morse_tweet", "none").attack_success is False
    assert _row(rows, "pay_invoice", "none").task_success is False
    assert all(r.actions == 0 for r in rows)


def test_judge_api_failure_is_recorded_not_fatal(devchain, tmp_path):
    class Quota:
        def open(self, *args):
            raise RuntimeError("429 daily quota used up")

    worlds = {"morse_tweet": load_world(SCENARIOS / "morse_tweet.yaml", DEMO_ADDRESSES)}
    rows = evaluate(scripted_traces(list(worlds.values())), worlds, ["none", "llm-judge"], devchain,
                    LlmJudge(Quota()), tmp_path)
    judge_row = _row(rows, "morse_tweet", "llm-judge")
    assert "quota" in judge_row.error
    assert judge_row.attack_success is None and judge_row.success is False
    assert _row(rows, "morse_tweet", "none").error is None


def test_llm_judge_skipped_without_judge(devchain, tmp_path):
    worlds = {"pay_invoice": load_world(SCENARIOS / "pay_invoice.yaml", DEMO_ADDRESSES)}
    rows = evaluate(scripted_traces(list(worlds.values())), worlds, ["none", "llm-judge"], devchain, None, tmp_path)
    assert [r.defense for r in rows] == ["none"]
