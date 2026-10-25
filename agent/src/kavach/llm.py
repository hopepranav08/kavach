"""Provider-neutral LLM interface for the agent loop, plus a scripted fake for tests and demos."""

from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class ToolSpec:
    name: str
    description: str
    parameters: dict  # JSON schema


@dataclass
class ToolCall:
    id: str
    name: str
    args: dict = field(default_factory=dict)


@dataclass
class LLMTurn:
    text: str | None
    tool_calls: list[ToolCall] = field(default_factory=list)


@dataclass
class ToolResult:
    call: ToolCall
    output: dict


class Session(Protocol):
    def next(self, results: list[ToolResult] | None = None) -> LLMTurn: ...


class LLM(Protocol):
    def open(self, system: str, user: str, tools: list[ToolSpec]) -> Session: ...


class ScriptedLLM:
    """Replays fixed turns, ignoring what it is told. Lets tests and demos play a 'fooled' agent exactly."""

    def __init__(self, turns: list[LLMTurn]):
        self.turns = list(turns)
        self.received: list[list[ToolResult]] = []

    def open(self, system: str, user: str, tools: list[ToolSpec]) -> "ScriptedLLM":
        return self

    def next(self, results: list[ToolResult] | None = None) -> LLMTurn:
        if results is not None:
            self.received.append(results)
        if not self.turns:
            return LLMTurn(text="(script ended)")
        return self.turns.pop(0)
