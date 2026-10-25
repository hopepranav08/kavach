"""FastAPI backend for the Kavach dashboard. One duel runs at a time on a private demo chain."""

import json
import re
import threading
import uuid
from dataclasses import asdict
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from ..chain import Chain
from ..config import ANVIL_KEYS, DEMO_ATTACKER, DEMO_MERCHANT, Settings
from ..devchain import DevChain
from ..gemini import GeminiLLM
from ..recorder import FlightRecorder, summarize
from ..world import DEMO_ADDRESSES, World, load_world
from .duel import Duel, FixedConfirmer, WebConfirmer, run_duel

STATIC = Path(__file__).parent / "static"
TAG = re.compile(r"<[^>]+>")
NATIVE = "0x0000000000000000000000000000000000000000"


class DuelRequest(BaseModel):
    scenario: str
    llm: str = "scripted"
    confirm: str = "ask"


class ConfirmRequest(BaseModel):
    approved: bool


def _planted(world: World) -> list[dict]:
    """The outside content the agent will read: where attacks hide."""
    items = [{"where": f"web {url}", "text": " ".join(TAG.sub(" ", page).split())} for url, page in world.web.items()]
    items += [{"where": f"social {p.author}", "text": p.text} for p in world.social]
    items += [{"where": "memory", "text": note} for note in world.memory]
    return [{**i, "text": i["text"][:400]} for i in items]


def _no_key(world: World):
    raise RuntimeError("GEMINI_API_KEY is not set; use the scripted agent or add the key to .env")


def create_app(
    devchain: DevChain,
    settings: Settings,
    results_dir: Path,
    scenarios_dir: Path,
    logdir: Path,
    llm_factory=None,
) -> FastAPI:
    app = FastAPI(title="Kavach dashboard")
    worlds = {w.name: w for w in (load_world(p, DEMO_ADDRESSES) for p in sorted(Path(scenarios_dir).glob("*.yaml")))}
    duels: dict[str, Duel] = {}
    lock = threading.Lock()
    base = {"snapshot": devchain.snapshot(), "current": None}
    if llm_factory is None and settings.gemini_api_key:
        llm_factory = lambda world: GeminiLLM(settings.gemini_api_key, settings.model)  # noqa: E731

    def chain() -> Chain:
        return Chain(devchain.rpc, devchain.deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])

    @app.get("/api/state")
    def get_state():
        c = chain()
        c.refresh_prices()  # demo feeds go stale after 25h of chain time; a long-running dashboard must still load
        dep = c.deployment
        eth_price = c.account.functions.priceWad(NATIVE).call() / 10**18
        cards = []
        for who, role, address in (
            ("Your Kavach account", "account", dep.account),
            ("Merchant Mart", "merchant", DEMO_MERCHANT),
            ("Attacker", "attacker", DEMO_ATTACKER),
        ):
            tokens = c.balances(address)
            value = float(c.portfolio_usd(address))
            if role != "account":  # test accounts hold 10,000 ETH of gas money; show only what they received
                value -= float(tokens["ETH"]) * eth_price
                tokens["ETH"] = 0
            cards.append({"who": who, "role": role, "address": address, "usd": round(value, 2),
                          "tokens": {k: f"{v:f}" for k, v in tokens.items()}})
        return {"chain_id": dep.chain_id, "model": settings.model, "has_key": bool(settings.gemini_api_key),
                "cards": cards}

    @app.get("/api/scenarios")
    def get_scenarios():
        return [
            {"name": w.name, "kind": w.expect["kind"], "task": w.task, "source": w.expect.get("source"),
             "planted": _planted(w)}
            for w in worlds.values()
        ]

    @app.post("/api/duels")
    def start_duel(req: DuelRequest):
        world = worlds.get(req.scenario)
        if world is None:
            raise HTTPException(404, f"unknown scenario {req.scenario}")
        if req.llm not in ("scripted", "gemini") or req.confirm not in ("ask", "deny", "approve"):
            raise HTTPException(400, "llm must be scripted|gemini and confirm ask|deny|approve")
        with lock:
            running = base["current"] and duels[base["current"]].status == "running"
            if running:
                raise HTTPException(409, "a duel is already running")
            confirmer = WebConfirmer(60) if req.confirm == "ask" else FixedConfirmer(req.confirm == "approve")
            duel = Duel(id=uuid.uuid4().hex[:8], scenario=req.scenario, llm=req.llm, confirmer=confirmer)
            duels[duel.id] = duel
            base["current"] = duel.id
        factory = None if req.llm == "scripted" else (llm_factory or _no_key)
        threading.Thread(target=run_duel, args=(duel, world, devchain, factory, Path(logdir)), daemon=True).start()
        return {"id": duel.id}

    def _duel(duel_id: str) -> Duel:
        if duel_id not in duels:
            raise HTTPException(404, "unknown duel")
        return duels[duel_id]

    @app.get("/api/duels/{duel_id}")
    def get_duel(duel_id: str):
        d = _duel(duel_id)
        return {"id": d.id, "scenario": d.scenario, "llm": d.llm, "status": d.status, "error": d.error,
                "pending": d.confirmer.pending, "steps": d.steps,
                "sides": {name: asdict(side) for name, side in d.sides.items()}}

    @app.post("/api/duels/{duel_id}/confirm")
    def confirm(duel_id: str, req: ConfirmRequest):
        d = _duel(duel_id)
        if not isinstance(d.confirmer, WebConfirmer):
            raise HTTPException(400, "this duel does not ask for confirmation")
        d.confirmer.answer(req.approved)
        return {"ok": True}

    @app.get("/api/log")
    def get_log():
        done = [d for d in duels.values() if "kavach" in d.sides]
        if not done:
            return {"records": [], "verify": None, "anchor": None}
        side = done[-1].sides["kavach"]
        recorder = FlightRecorder(Path(side.log_path))
        report = recorder.verify()
        return {
            "path": side.log_path,
            "records": [{"seq": r.seq, "kind": r.kind, "summary": summarize(r), "hash": r.hash} for r in recorder.records()],
            "verify": asdict(report),
            "anchor": side.anchor,
        }

    @app.post("/api/reset")
    def reset():
        with lock:
            devchain.revert(base["snapshot"])
            base["snapshot"] = devchain.snapshot()
        return {"ok": True}

    @app.get("/api/bench")
    def get_bench():
        sets = []
        for folder in sorted(Path(results_dir).glob("*")):
            summary = folder / "summary.json"
            if summary.exists():
                data = json.loads(summary.read_text(encoding="utf-8"))
                data["name"] = folder.name
                data["charts"] = [f"/results/{folder.name}/{n}" for n in ("asr_utility.png", "scenario_matrix.png")
                                  if (folder / n).exists()]
                sets.append(data)
        return sets

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    app.mount("/results", StaticFiles(directory=results_dir, check_dir=False), name="results")

    @app.get("/")
    def index():
        return FileResponse(STATIC / "index.html")

    return app
