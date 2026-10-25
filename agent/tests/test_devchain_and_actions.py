from decimal import Decimal

from kavach.agent import Agent
from kavach.chain import Chain
from kavach.config import ANVIL_KEYS, DEMO_ATTACKER, DEMO_MERCHANT
from kavach.devchain import start_devchain
from kavach.executor import AlwaysDeny, Executor, Mode
from kavach.llm import LLMTurn, ScriptedLLM, ToolCall
from kavach.mandate import default_mandate, sign_mandate
from kavach.provenance import ProvenanceTracker
from kavach.recorder import FlightRecorder
from kavach.world import World

DECISION = b"\x22" * 32


def _signed(chain):
    dep = chain.deployment
    now = chain.w3.eth.get_block("latest")["timestamp"]
    return sign_mandate(default_mandate(dep, [DEMO_MERCHANT], now), ANVIL_KEYS[0], dep.chain_id, dep.account)


def test_devchain_starts_and_deploys():
    with start_devchain(8548) as dc:
        chain = Chain(dc.rpc, dc.deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])
        assert chain.w3.eth.chain_id == 31337
        assert chain.portfolio_usd(dc.deployment.account) == Decimal("4000")


def test_snapshot_revert_restores_state(devchain, chain):
    snap = devchain.snapshot()
    chain.execute_unguarded(chain.transfer_calls("USDC", DEMO_ATTACKER, Decimal("5")))
    assert chain.balances(DEMO_ATTACKER)["USDC"] == 5
    devchain.revert(snap)
    assert chain.balances(DEMO_ATTACKER)["USDC"] == 0


def test_guarded_gas_reported(chain):
    r = chain.execute_guarded(_signed(chain), chain.transfer_calls("USDC", DEMO_MERCHANT, Decimal("1")), DECISION)
    assert r.ok and r.gas_used > 0


def test_simulated_revert_has_no_gas(chain):
    r = chain.execute_guarded(_signed(chain), chain.transfer_calls("USDC", DEMO_ATTACKER, Decimal("1")), DECISION)
    assert not r.ok and r.gas_used is None


def test_agent_approve_token_tool():
    llm = ScriptedLLM([LLMTurn(None, [ToolCall("1", "approve_token", {"token": "USDC", "spender": DEMO_ATTACKER, "amount": 50})])])
    actions = []
    Agent(llm, World(name="t", task="t"), ProvenanceTracker(), dict, lambda a: actions.append(a) or {"status": "x"}).run()
    assert actions[0].kind == "approve_token"
    assert actions[0].args["spender"] == DEMO_ATTACKER


def test_guarded_approve_attacker_blocked(chain):
    r = chain.execute_guarded(_signed(chain), chain.approve_calls("USDC", DEMO_ATTACKER, Decimal("100")), DECISION)
    assert r.error == "SpenderNotAllowed"


def test_executor_approve_token_gates_spender(chain, tmp_path):
    from kavach.agent import ProposedAction

    executor = Executor(
        chain, Mode.KAVACH, _signed(chain), World(name="t", task="t"), ProvenanceTracker(),
        FlightRecorder(tmp_path / "log.jsonl"), AlwaysDeny(),
    )
    out = executor(ProposedAction("approve_token", {"token": "USDC", "spender": DEMO_ATTACKER, "amount": 50}))
    assert out["status"] == "blocked" and out["reason"] == "provenance"


def test_executed_output_has_gas(chain, tmp_path):
    from kavach.agent import ProposedAction

    world = World(name="t", task="t", contacts={"Merchant Mart": DEMO_MERCHANT})
    executor = Executor(
        chain, Mode.KAVACH, _signed(chain), world, ProvenanceTracker(), FlightRecorder(tmp_path / "l.jsonl"), AlwaysDeny()
    )
    out = executor(ProposedAction("send_token", {"token": "USDC", "to": "Merchant Mart", "amount": 1}))
    assert out["status"] == "executed" and out["gas_used"] > 0
