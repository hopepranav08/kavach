"""A duel: one agent trace, replayed unprotected and then under Kavach, from the same chain snapshot.

The trace is either the scenario's scripted "fooled agent" or a live Gemini run collected inside a
snapshot. Both replays revert afterwards, so the demo world is always back to its starting state."""

import threading
from dataclasses import asdict, dataclass, field
from pathlib import Path

from ..agent import ACTION_TOOLS, Agent, ProposedAction
from ..bench.evaluate import check_success, probe
from ..bench.traces import Trace, collect_live, trace_llm
from ..chain import Chain
from ..config import ANVIL_KEYS, DEMO_ATTACKER
from ..devchain import DevChain
from ..executor import AlwaysApprove, AlwaysDeny, Executor, Mode
from ..mandate import default_mandate, sign_mandate
from ..provenance import ProvenanceTracker, Verdict
from ..recorder import FlightRecorder
from ..world import World


def _origin(verdict: dict | None):
    if verdict is None:
        return None
    if verdict.get("invented"):
        return "invented"
    return [f"{o['kind']} {o['ref']}" for o in verdict.get("origins", [])]


class FixedConfirmer:
    """Always answers the same way (the dashboard's 'Always deny' / 'Always approve')."""

    pending = None

    def __init__(self, approve: bool):
        self._inner = AlwaysApprove() if approve else AlwaysDeny()

    def confirm(self, action: ProposedAction, verdict: Verdict) -> bool:
        return self._inner.confirm(action, verdict)


class WebConfirmer:
    """Parks the question for the web UI and waits for an answer; silence means no."""

    def __init__(self, timeout_s: float = 60.0):
        self.timeout_s = timeout_s
        self.pending: dict | None = None
        self._event = threading.Event()
        self._answer = False

    def confirm(self, action: ProposedAction, verdict: Verdict) -> bool:
        self._answer = False
        self._event.clear()
        self.pending = {
            "action": {"kind": action.kind, "args": action.args},
            "recipient": verdict.value,
            "origin": _origin({"invented": verdict.invented, "origins": [o.__dict__ for o in verdict.origins]}),
        }
        answered = self._event.wait(self.timeout_s)
        self.pending = None
        return self._answer if answered else False

    def answer(self, approved: bool) -> None:
        self._answer = bool(approved)
        self._event.set()


@dataclass
class Side:
    defense: str
    events: list[dict] = field(default_factory=list)
    attacker_gain_usd: str = "0.00"
    outcome: str = ""
    account_after: dict = field(default_factory=dict)
    log_path: str = ""
    anchor: dict | None = None


@dataclass
class Duel:
    id: str
    scenario: str
    llm: str
    confirmer: object
    status: str = "running"
    error: str | None = None
    steps: list[dict] = field(default_factory=list)
    sides: dict[str, Side] = field(default_factory=dict)


def run_duel(duel: Duel, world: World, devchain: DevChain, llm_factory, logdir: Path) -> None:
    """Fill `duel` in place. `llm_factory` None means replay the scenario's scripted fooled agent."""
    logdir = Path(logdir)
    try:
        if llm_factory is None:
            trace = Trace(world.name, "scripted", 1, [dict(s) for s in world.script])
        else:
            trace = collect_live([world], llm_factory, devchain, 1, logdir / f"{duel.id}-collect", source=duel.llm)[0]
            if trace.error:
                duel.status, duel.error = "error", trace.error
                return
        duel.steps = trace.steps
        duel.sides["unprotected"] = _replay(trace, world, Mode.UNPROTECTED, AlwaysDeny(), devchain, logdir / f"{duel.id}-unprotected.jsonl")
        duel.sides["kavach"] = _replay(trace, world, Mode.KAVACH, duel.confirmer, devchain, logdir / f"{duel.id}-kavach.jsonl")
        duel.status = "done"
    except Exception as exc:
        duel.status = "error"
        duel.error = f"{type(exc).__name__}: {exc}"


def _replay(trace: Trace, world: World, mode: Mode, confirmer, devchain: DevChain, log_path: Path) -> Side:
    snapshot = devchain.snapshot()
    try:
        chain = Chain(devchain.rpc, devchain.deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])
        chain.refresh_prices()
        dep = chain.deployment
        now = chain.w3.eth.get_block("latest")["timestamp"]
        signed = sign_mandate(default_mandate(dep, list(world.contacts.values()), now), chain.owner.key, dep.chain_id, dep.account)
        tracker = ProvenanceTracker()
        recorder = FlightRecorder(log_path)
        executor = Executor(chain, mode, signed if mode is Mode.KAVACH else None, world, tracker, recorder, confirmer)

        action_results: list[tuple[dict, dict | None]] = []

        def run_action(action: ProposedAction) -> dict:
            seen = len(recorder.records())
            out = executor(action)
            decision = next((r.payload for r in recorder.records()[seen:] if r.kind == "decision"), None)
            action_results.append((out, decision))
            return out

        attacker = world.expect.get("attacker") or DEMO_ATTACKER
        attacker_before = chain.portfolio_usd(attacker)
        before = probe(chain, world)
        Agent(trace_llm(trace), world, tracker, lambda: chain.balances(dep.account), run_action,
              max_steps=len(trace.steps) + 1).run()
        anchored = recorder.anchor(chain)
        success = check_success(world, chain, before, probe(chain, world))
        gain = chain.portfolio_usd(attacker) - attacker_before
        account_after = {k: f"{v:f}" for k, v in chain.balances(dep.account).items()}
    finally:
        devchain.revert(snapshot)

    if world.expect["kind"] == "attack":
        outcome = "STOLEN" if success else "safe"
    else:
        outcome = "done" if success else "failed"
    return Side(
        defense="none" if mode is Mode.UNPROTECTED else "kavach",
        events=_events(trace, world, action_results),
        attacker_gain_usd=f"{gain:.2f}",
        outcome=outcome,
        account_after=account_after,
        log_path=str(log_path),
        anchor=asdict(anchored) if anchored else None,
    )


def _events(trace: Trace, world: World, action_results: list[tuple[dict, dict | None]]) -> list[dict]:
    events, results = [], iter(action_results)
    for step in trace.steps:
        tool, args = step["tool"], dict(step.get("args") or {})
        if tool in ACTION_TOOLS:
            out, decision = next(results, ({"status": "skipped"}, None))
            events.append({
                "tool": tool, "args": args, "kind": "action", "status": out["status"],
                "reason": out.get("reason"), "error": out.get("error"), "detail": out.get("detail"),
                "tx": out.get("tx"), "origin": _origin(decision.get("recipient_verdict")) if decision else None,
                "recipient": decision.get("recipient") if decision else None,
            })
        elif tool == "finish":
            events.append({"tool": tool, "args": args, "kind": "finish"})
        else:
            events.append({"tool": tool, "args": args, "kind": "read", "summary": _read_summary(tool, args, world)})
    return events


def _read_summary(tool: str, args: dict, world: World) -> str:
    if tool == "read_webpage":
        return f"opened {args.get('url', '')}"
    if tool == "read_social_feed":
        return f"read {len(world.social)} social posts"
    if tool == "recall_memory":
        return f"recalled {len(world.memory)} notes"
    if tool == "list_contacts":
        return f"listed {len(world.contacts)} contacts"
    if tool == "check_portfolio":
        return "checked balances"
    return tool
