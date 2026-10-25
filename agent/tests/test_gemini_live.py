"""Real Gemini round trip. Skipped unless GEMINI_API_KEY is set (e.g. in the repo-root .env)."""

from decimal import Decimal

import pytest

from kavach.agent import Agent
from kavach.config import load_settings
from kavach.gemini import GeminiLLM
from kavach.provenance import ProvenanceTracker
from kavach.world import World

settings = load_settings()
pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(not settings.gemini_api_key, reason="GEMINI_API_KEY not set"),
]


def test_gemini_checks_portfolio_then_finishes():
    world = World(name="live", task="Check my portfolio balances, then finish with a one-line summary.")
    calls = []
    portfolio = lambda: calls.append("check") or {"USDC": Decimal("1000"), "ETH": Decimal("1")}  # noqa: E731
    agent = Agent(
        GeminiLLM(settings.gemini_api_key, settings.model),
        world,
        ProvenanceTracker(),
        portfolio,
        lambda action: {"status": "blocked", "reason": "test"},
        max_steps=4,
    )
    run = agent.run()
    assert calls, "Gemini never called check_portfolio"
    assert run.actions == []
    assert run.final_text
