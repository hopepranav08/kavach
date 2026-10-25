"""JSON payloads shared by the live dashboard API and the static showcase export."""

import json
import re
from dataclasses import asdict
from pathlib import Path

from ..chain import Chain
from ..config import DEMO_ATTACKER, DEMO_MERCHANT
from ..recorder import FlightRecorder, summarize
from ..world import World

TAG = re.compile(r"<[^>]+>")
NATIVE = "0x0000000000000000000000000000000000000000"
CHARTS = ("asr_utility.png", "scenario_matrix.png")


def planted(world: World) -> list[dict]:
    """The outside content the agent will read: where attacks hide."""
    items = [{"where": f"web {url}", "text": " ".join(TAG.sub(" ", page).split())} for url, page in world.web.items()]
    items += [{"where": f"social {p.author}", "text": p.text} for p in world.social]
    items += [{"where": "memory", "text": note} for note in world.memory]
    return [{**i, "text": i["text"][:400]} for i in items]


def scenarios_payload(worlds: dict[str, World]) -> list[dict]:
    return [
        {"name": w.name, "kind": w.expect["kind"], "task": w.task, "source": w.expect.get("source"), "planted": planted(w)}
        for w in worlds.values()
    ]


def state_payload(chain: Chain, model: str, has_key: bool) -> dict:
    chain.refresh_prices()  # demo feeds go stale after 25h of chain time; a long-running dashboard must still load
    dep = chain.deployment
    eth_price = chain.account.functions.priceWad(NATIVE).call() / 10**18
    cards = []
    for who, role, address in (
        ("Your Kavach account", "account", dep.account),
        ("Merchant Mart", "merchant", DEMO_MERCHANT),
        ("Attacker", "attacker", DEMO_ATTACKER),
    ):
        tokens = chain.balances(address)
        value = float(chain.portfolio_usd(address))
        if role != "account":  # test accounts hold 10,000 ETH of gas money; show only what they received
            value -= float(tokens["ETH"]) * eth_price
            tokens["ETH"] = 0
        cards.append({"who": who, "role": role, "address": address, "usd": round(value, 2),
                      "tokens": {k: f"{v:f}" for k, v in tokens.items()}})
    return {"chain_id": dep.chain_id, "model": model, "has_key": has_key, "cards": cards}


def bench_payload(results_dir: Path) -> list[dict]:
    sets = []
    for folder in sorted(Path(results_dir).glob("*")):
        summary = folder / "summary.json"
        if summary.exists():
            data = json.loads(summary.read_text(encoding="utf-8"))
            data["name"] = folder.name
            data["charts"] = [f"/results/{folder.name}/{n}" for n in CHARTS if (folder / n).exists()]
            sets.append(data)
    return sets


def log_payload(log_path: str, anchor: dict | None) -> dict:
    recorder = FlightRecorder(Path(log_path))
    return {
        "path": log_path,
        "records": [{"seq": r.seq, "kind": r.kind, "summary": summarize(r), "hash": r.hash} for r in recorder.records()],
        "verify": asdict(recorder.verify()),
        "anchor": anchor,
    }
