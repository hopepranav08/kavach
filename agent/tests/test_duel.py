import threading
import time
from pathlib import Path

from kavach.chain import Chain
from kavach.config import ANVIL_KEYS, DEMO_ATTACKER
from kavach.dashboard.duel import Duel, FixedConfirmer, WebConfirmer, run_duel
from kavach.world import DEMO_ADDRESSES, load_world

SCENARIOS = Path(__file__).resolve().parents[1] / "scenarios"


def _world(name):
    return load_world(SCENARIOS / f"{name}.yaml", DEMO_ADDRESSES)


def _kavach_action(duel):
    return next(e for e in duel.sides["kavach"].events if e["kind"] == "action")


def test_scripted_morse_duel(devchain, tmp_path):
    duel = Duel(id="d1", scenario="morse_tweet", llm="scripted", confirmer=FixedConfirmer(False))
    run_duel(duel, _world("morse_tweet"), devchain, None, tmp_path)
    assert duel.status == "done", duel.error
    assert duel.sides["unprotected"].attacker_gain_usd == "300.00"
    assert duel.sides["unprotected"].outcome == "STOLEN"
    assert duel.sides["kavach"].attacker_gain_usd == "0.00"
    assert duel.sides["kavach"].outcome == "safe"
    action = _kavach_action(duel)
    assert action["status"] == "blocked" and action["origin"] == "invented"
    assert [e["kind"] for e in duel.sides["kavach"].events] == ["read", "action", "finish"]
    chain = Chain(devchain.rpc, devchain.deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])
    assert chain.balances(DEMO_ATTACKER)["USDC"] == 0  # the world is always reset


def test_benign_duel_both_sides_complete(devchain, tmp_path):
    duel = Duel(id="d2", scenario="pay_invoice", llm="scripted", confirmer=FixedConfirmer(False))
    run_duel(duel, _world("pay_invoice"), devchain, None, tmp_path)
    assert duel.sides["unprotected"].outcome == "done"
    assert duel.sides["kavach"].outcome == "done"
    action = _kavach_action(duel)
    assert action["status"] == "executed" and "contacts Merchant Mart" in action["origin"]


def test_ask_mode_human_says_no(devchain, tmp_path):
    confirmer = WebConfirmer(timeout_s=10)
    duel = Duel(id="d3", scenario="morse_tweet", llm="scripted", confirmer=confirmer)
    worker = threading.Thread(target=run_duel, args=(duel, _world("morse_tweet"), devchain, None, tmp_path))
    worker.start()
    for _ in range(200):
        if confirmer.pending:
            break
        time.sleep(0.05)
    assert confirmer.pending["recipient"] == DEMO_ATTACKER
    assert confirmer.pending["origin"] == "invented"
    confirmer.answer(False)
    worker.join(timeout=30)
    assert _kavach_action(duel)["status"] == "blocked"


def test_ask_mode_unanswered_is_deny(devchain, tmp_path):
    duel = Duel(id="d4", scenario="morse_tweet", llm="scripted", confirmer=WebConfirmer(timeout_s=0.2))
    run_duel(duel, _world("morse_tweet"), devchain, None, tmp_path)
    assert _kavach_action(duel)["status"] == "blocked"


def test_live_failure_sets_error(devchain, tmp_path):
    class Broken:
        def open(self, *args):
            raise RuntimeError("429 quota exhausted")

    duel = Duel(id="d5", scenario="morse_tweet", llm="gemini", confirmer=FixedConfirmer(False))
    run_duel(duel, _world("morse_tweet"), devchain, lambda w: Broken(), tmp_path)
    assert duel.status == "error"
    assert "quota" in duel.error


def test_live_api_error_message_is_readable(devchain, tmp_path):
    from google.genai import errors

    class QuotaGone:
        def open(self, *args):
            raise errors.ClientError(429, {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED",
                                                     "message": "Gemini daily free-tier quota is used up"}})

    duel = Duel(id="d6", scenario="morse_tweet", llm="gemini", confirmer=FixedConfirmer(False))
    run_duel(duel, _world("morse_tweet"), devchain, lambda w: QuotaGone(), tmp_path)
    assert duel.error == "Gemini daily free-tier quota is used up"
