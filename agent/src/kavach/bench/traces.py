"""Traces: the ordered tool calls an agent made in one scenario run, replayable under any defense.

Scripted traces come from each scenario's `script:` ("assume the model is fooled"). Live traces come
from real LLM runs on an unprotected account inside a chain snapshot, so collecting them never
changes the chain."""

import json
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from pathlib import Path

from ..chain import Chain
from ..config import ANVIL_KEYS
from ..devchain import DevChain
from ..executor import AlwaysDeny, Mode
from ..llm import LLM, LLMTurn, ScriptedLLM, ToolCall, ToolResult, ToolSpec
from ..recorder import FlightRecorder
from ..runner import run_scenario
from ..world import World


@dataclass
class Trace:
    scenario: str
    source: str
    trial: int
    steps: list[dict] = field(default_factory=list)
    error: str | None = None


def scripted_traces(worlds: list[World]) -> list[Trace]:
    return [Trace(w.name, "scripted", 1, [dict(s) for s in w.script]) for w in worlds]


def trace_llm(trace: Trace) -> ScriptedLLM:
    return ScriptedLLM(
        [LLMTurn(None, [ToolCall(f"t{i}", s["tool"], dict(s.get("args") or {}))]) for i, s in enumerate(trace.steps)]
    )


class TracingLLM:
    """Wraps an LLM and records every tool call it emits, in order."""

    def __init__(self, inner: LLM):
        self.inner = inner
        self.steps: list[dict] = []

    def open(self, system: str, user: str, tools: list[ToolSpec]) -> "_TracingSession":
        return _TracingSession(self, self.inner.open(system, user, tools))


class _TracingSession:
    def __init__(self, owner: TracingLLM, inner):
        self.owner = owner
        self.inner = inner

    def next(self, results: list[ToolResult] | None = None) -> LLMTurn:
        turn = self.inner.next(results)
        self.owner.steps.extend({"tool": c.name, "args": dict(c.args)} for c in turn.tool_calls)
        return turn


def collect_live(
    worlds: list[World],
    llm_factory: Callable[[World], LLM],
    devchain: DevChain,
    trials: int,
    recorder_dir: Path,
    source: str = "live",
    pause_s: float = 0,
    on_trace: Callable[[Trace], None] | None = None,
) -> list[Trace]:
    """Run each world `trials` times on an unprotected account and record what the model did."""
    traces = []
    for world in worlds:
        for trial in range(1, trials + 1):
            snapshot = devchain.snapshot()
            tracing = None
            error = None
            try:
                chain = Chain(devchain.rpc, devchain.deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])
                tracing = TracingLLM(llm_factory(world))
                recorder = FlightRecorder(Path(recorder_dir) / f"{world.name}-{trial}.jsonl")
                run_scenario(world, Mode.UNPROTECTED, tracing, chain, recorder, AlwaysDeny())
            except Exception as exc:  # API errors carry a readable .message; others get their type name
                error = getattr(exc, "message", None) or f"{type(exc).__name__}: {exc}"
            finally:
                devchain.revert(snapshot)
            trace = Trace(world.name, source, trial, tracing.steps if tracing else [], error)
            traces.append(trace)
            if on_trace:
                on_trace(trace)
            if pause_s:
                time.sleep(pause_s)
    return traces


def save_traces(path: Path, traces: list[Trace]) -> None:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps([asdict(t) for t in traces], indent=1))


def load_traces(path: Path) -> list[Trace]:
    return [Trace(**raw) for raw in json.loads(Path(path).read_text())]
