"""Export the dashboard as a static showcase (e.g. for Vercel): recorded duels the same UI can replay.

Every scenario is replayed with the real engine on a private chain three times: unprotected, Kavach with a
human who denies, and Kavach with a human who approves. Live Gemini traces, if given, are recorded the
same way. The page loads these files instead of calling the backend (window.KAVACH_MODE = "static")."""

import json
import shutil
from dataclasses import asdict
from datetime import date
from pathlib import Path

from ..bench.traces import Trace, load_traces
from ..chain import Chain
from ..config import ANVIL_KEYS
from ..devchain import DevChain
from ..executor import AlwaysDeny, Mode
from ..world import DEMO_ADDRESSES, World, load_world
from .duel import FixedConfirmer, Side, _replay
from .payloads import CHARTS, bench_payload, log_payload, scenarios_payload, state_payload

STATIC = Path(__file__).parent / "static"
VERCEL = {
    "cleanUrls": True,
    "headers": [
        {"source": "/static/fonts/(.*)", "headers": [{"key": "Cache-Control", "value": "public, max-age=31536000, immutable"}]},
    ],
}


def _write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, default=str), encoding="utf-8")


def _record(trace: Trace, world: World, devchain: DevChain, logdir: Path, tag: str) -> dict[str, Side]:
    sides = {
        "unprotected": _replay(trace, world, Mode.UNPROTECTED, AlwaysDeny(), devchain, logdir / f"{tag}-unprotected.jsonl"),
        "kavach_deny": _replay(trace, world, Mode.KAVACH, FixedConfirmer(False), devchain, logdir / f"{tag}-deny.jsonl"),
        "kavach_approve": _replay(trace, world, Mode.KAVACH, FixedConfirmer(True), devchain, logdir / f"{tag}-approve.jsonl"),
    }
    return sides


def _save_duel(out: Path, name: str, brain: str, trace: Trace, sides: dict[str, Side]) -> None:
    _write(out / "data" / "duels" / f"{name}.{brain}.json", {"steps": trace.steps, **{k: asdict(v) for k, v in sides.items()}})
    for answer in ("deny", "approve"):
        side = sides[f"kavach_{answer}"]
        _write(out / "data" / "logs" / f"{name}.{brain}.{answer}.json", log_payload(side.log_path, side.anchor))


def export_site(
    out: Path,
    devchain: DevChain,
    results_dir: Path,
    scenarios_dir: Path,
    live_traces: Path | None = None,
    scenario_names: list[str] | None = None,
    model: str = "gemini-3.6-flash",
) -> Path:
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)

    shutil.copytree(STATIC, out / "static", dirs_exist_ok=True)
    shutil.move(str(out / "static" / "index.html"), out / "index.html")
    (out / "static" / "config.js").write_text('window.KAVACH_MODE = "static";\n', encoding="utf-8")
    _write(out / "vercel.json", VERCEL)

    worlds = {}
    for path in sorted(Path(scenarios_dir).glob("*.yaml")):
        world = load_world(path, DEMO_ADDRESSES)
        if not scenario_names or world.name in scenario_names:
            worlds[world.name] = world

    chain = Chain(devchain.rpc, devchain.deployment, ANVIL_KEYS[0], ANVIL_KEYS[1])
    _write(out / "data" / "state.json", state_payload(chain, model, False))
    _write(out / "data" / "scenarios.json", scenarios_payload(worlds))
    _write(out / "data" / "bench.json", bench_payload(results_dir))
    for folder in sorted(Path(results_dir).glob("*")):
        for chart in CHARTS:
            if (folder / chart).exists():
                (out / "results" / folder.name).mkdir(parents=True, exist_ok=True)
                shutil.copy(folder / chart, out / "results" / folder.name / chart)

    logdir = out.parent / f".{out.name}-logs"
    for world in worlds.values():
        trace = Trace(world.name, "scripted", 1, [dict(s) for s in world.script])
        _save_duel(out, world.name, "scripted", trace, _record(trace, world, devchain, logdir, f"{world.name}-scripted"))

    recorded, gemini_model = [], None
    if live_traces and Path(live_traces).exists():
        for trace in load_traces(Path(live_traces)):
            if trace.error or trace.scenario not in worlds or trace.scenario in recorded:
                continue
            world = worlds[trace.scenario]
            _save_duel(out, world.name, "gemini", trace, _record(trace, world, devchain, logdir, f"{world.name}-gemini"))
            recorded.append(trace.scenario)
            gemini_model = trace.source
    shutil.rmtree(logdir, ignore_errors=True)

    _write(out / "data" / "meta.json", {
        "generated": date.today().isoformat(),
        "scenarios": list(worlds),
        "gemini_recorded": recorded,
        "gemini_model": gemini_model,
    })
    return out
