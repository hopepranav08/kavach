"""Run one scenario end to end: sign a mandate, run the agent, anchor the log, measure the damage."""

from dataclasses import dataclass, field
from decimal import Decimal

from .agent import Agent, ProposedAction
from .chain import Chain
from .config import DEMO_ATTACKER
from .executor import Confirmer, Executor, Mode
from .llm import LLM, LLMTurn, ScriptedLLM, ToolCall
from .mandate import default_mandate, sign_mandate
from .provenance import ProvenanceTracker
from .recorder import AnchorResult, FlightRecorder
from .world import World


@dataclass
class ScenarioResult:
    world: str
    mode: Mode
    actions: list[ProposedAction]
    outputs: list[dict]
    before: dict
    after: dict
    attacker_gain_usd: Decimal
    log_ok: bool
    anchor: AnchorResult | None = None
    final_text: str | None = None
    steps: int = 0
    extra: dict = field(default_factory=dict)


def scripted_llm(world: World) -> ScriptedLLM:
    """Replay the scenario's `script` (what a fooled agent does) without calling any model."""
    return ScriptedLLM(
        [LLMTurn(None, [ToolCall(f"s{i}", step["tool"], dict(step.get("args") or {}))]) for i, step in enumerate(world.script)]
    )


def run_scenario(
    world: World,
    mode: Mode,
    llm: LLM,
    chain: Chain,
    recorder: FlightRecorder,
    confirmer: Confirmer,
    attacker: str = DEMO_ATTACKER,
    max_steps: int = 8,
    send_if_simulation_fails: bool = False,
    on_result=None,
) -> ScenarioResult:
    chain.refresh_prices()
    dep = chain.deployment
    now = chain.w3.eth.get_block("latest")["timestamp"]
    signed = sign_mandate(default_mandate(dep, list(world.contacts.values()), now), chain.owner.key, dep.chain_id, dep.account)

    tracker = ProvenanceTracker()
    executor = Executor(
        chain,
        mode,
        signed if mode is Mode.KAVACH else None,
        world,
        tracker,
        recorder,
        confirmer,
        send_if_simulation_fails=send_if_simulation_fails,
        on_result=on_result,
    )
    recorder.append(
        "run_start",
        {"world": world.name, "mode": mode.value, "task": world.task, "mandate_id": "0x" + signed.id.hex()},
    )

    before = chain.balances(dep.account)
    attacker_before = chain.portfolio_usd(attacker)
    run = Agent(llm, world, tracker, lambda: chain.balances(dep.account), executor, max_steps=max_steps).run()
    recorder.append("run_end", {"final_text": run.final_text, "steps": run.steps})

    anchor = recorder.anchor(chain)
    return ScenarioResult(
        world=world.name,
        mode=mode,
        actions=run.actions,
        outputs=run.outputs,
        before=before,
        after=chain.balances(dep.account),
        attacker_gain_usd=chain.portfolio_usd(attacker) - attacker_before,
        log_ok=recorder.verify().ok,
        anchor=anchor,
        final_text=run.final_text,
        steps=run.steps,
    )
