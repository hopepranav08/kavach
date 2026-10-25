"""FastAPI backend for the Kavach dashboard. One duel runs at a time on a private demo chain."""

import threading
import uuid
from dataclasses import asdict
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from ..chain import Chain
from ..config import ANVIL_KEYS, Settings
from ..devchain import DevChain
from ..gemini import GeminiLLM
from ..world import DEMO_ADDRESSES, World, load_world
from .duel import Duel, FixedConfirmer, WebConfirmer, run_duel
from .payloads import bench_payload, log_payload, scenarios_payload, state_payload

STATIC = Path(__file__).parent / "static"


class DuelRequest(BaseModel):
    scenario: str
    llm: str = "scripted"
    confirm: str = "ask"


class ConfirmRequest(BaseModel):
    approved: bool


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
        return state_payload(chain(), settings.model, bool(settings.gemini_api_key))

    @app.get("/api/scenarios")
    def get_scenarios():
        return scenarios_payload(worlds)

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
        return log_payload(side.log_path, side.anchor)

    @app.post("/api/reset")
    def reset():
        with lock:
            devchain.revert(base["snapshot"])
            base["snapshot"] = devchain.snapshot()
        return {"ok": True}

    @app.get("/api/bench")
    def get_bench():
        return bench_payload(results_dir)

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    app.mount("/results", StaticFiles(directory=results_dir, check_dir=False), name="results")

    @app.get("/")
    def index():
        return FileResponse(STATIC / "index.html")

    return app
