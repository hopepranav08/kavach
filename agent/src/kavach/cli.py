"""`kavach` command line: deploy the demo world, run scenarios, inspect the flight recorder."""

import argparse
import os
import subprocess
import sys
from pathlib import Path

from google.genai import errors as genai_errors
from rich.console import Console
from rich.table import Table

from .chain import Chain
from .config import CONTRACTS_DIR, DEMO_ATTACKER, DEMO_MERCHANT, REPO_ROOT, foundry_bin, load_deployment, load_settings
from .executor import AlwaysApprove, AlwaysDeny, CliConfirm, Mode
from .gemini import GeminiLLM
from .recorder import FlightRecorder, summarize
from .runner import run_scenario, scripted_llm
from .world import DEMO_ADDRESSES, load_world

console = Console()
STATUS_STYLE = {"executed": "green", "blocked": "yellow", "reverted": "red"}


def _chain(settings) -> Chain:
    return Chain(settings.rpc_url, load_deployment(), settings.owner_key, settings.agent_key)


def _default_log(chain: Chain) -> Path:
    dep = chain.deployment
    return REPO_ROOT / "logs" / f"flight-{dep.chain_id}-{dep.agent[:8].lower()}.jsonl"


def cmd_deploy(args) -> int:
    settings = load_settings()
    proc = subprocess.run(
        [foundry_bin("forge"), "script", "script/DeployLocal.s.sol", "--rpc-url", settings.rpc_url, "--broadcast"],
        cwd=CONTRACTS_DIR,
        env={**os.environ, "OWNER_KEY": settings.owner_key, "AGENT_KEY": settings.agent_key},
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        console.print(proc.stdout[-2000:], proc.stderr[-2000:])
        return proc.returncode
    console.print(f"[green]Deployed[/] to {settings.rpc_url}; addresses in contracts/deployments/local.json")
    return 0


def cmd_status(args) -> int:
    chain = _chain(load_settings())
    table = Table(title="Balances")
    for col in ("who", "address", "ETH", "USDC", "WETH", "SCAM", "USD"):
        table.add_column(col)
    for who, addr in (("Kavach account", chain.deployment.account), ("Merchant", DEMO_MERCHANT), ("Attacker", DEMO_ATTACKER)):
        b = chain.balances(addr)
        usd = chain.portfolio_usd(addr)
        table.add_row(who, addr, *(f"{b[k]:f}" for k in ("ETH", "USDC", "WETH", "SCAM")), f"{usd:,.2f}")
    console.print(table)
    return 0


def cmd_run(args) -> int:
    settings = load_settings()
    world = load_world(Path(args.scenario), DEMO_ADDRESSES)
    if args.llm == "gemini":
        if not settings.gemini_api_key:
            console.print("[red]GEMINI_API_KEY is not set.[/] Add it to .env at the repo root, or use --llm scripted.")
            return 2
        llm = GeminiLLM(settings.gemini_api_key, args.model or settings.model)
        llm_name = llm.model
    else:
        llm, llm_name = scripted_llm(world), "scripted (fooled agent)"

    chain = _chain(settings)
    log = Path(args.log) if args.log else _default_log(chain)
    confirmer = {"cli": CliConfirm(console), "deny": AlwaysDeny(), "approve": AlwaysApprove()}[args.confirm]
    mode = Mode(args.mode)

    console.rule(f"[bold]{world.name}[/] | mode: [bold]{mode.value}[/] | llm: {llm_name}")
    console.print(f"[dim]Task:[/] {world.task}\n")

    def on_result(action, out):
        style = STATUS_STYLE[out["status"]]
        why = out.get("error") or out.get("reason") or ""
        console.print(f"[{style}]{out['status'].upper():9}[/] {action.kind} {action.args} [bold]{why}[/]")
        if out.get("detail"):
            console.print(f"           [dim]{out['detail']}[/]")
        if out.get("tx"):
            console.print(f"           [dim]tx {out['tx']}[/]")

    try:
        result = run_scenario(
            world,
            mode,
            llm,
            chain,
            FlightRecorder(log),
            confirmer,
            max_steps=args.max_steps,
            send_if_simulation_fails=args.demo_revert,
            on_result=on_result,
        )
    except genai_errors.APIError as exc:
        console.print(f"[red]Gemini API error {exc.code} {exc.status}:[/] {exc.message}")
        if exc.code == 429:
            console.print("The free tier allows only a few requests per minute. Wait a minute, or use --llm scripted.")
        return 3

    gain_style = "red" if result.attacker_gain_usd > 0 else "green"
    summary = Table(show_header=False, title="Result")
    summary.add_row("agent said", result.final_text or "-")
    summary.add_row("actions", str(len(result.actions)))
    summary.add_row("attacker gained", f"[{gain_style}]${result.attacker_gain_usd:,.2f}[/]")
    summary.add_row("flight log", f"{log} ({'verified' if result.log_ok else 'BROKEN'})")
    if result.anchor:
        summary.add_row("anchored", f"records {result.anchor.from_seq}-{result.anchor.to_seq} in tx {result.anchor.tx_hash}")
    console.print(summary)
    return 0


def cmd_log(args) -> int:
    settings = load_settings()
    log = Path(args.log) if args.log else _default_log(_chain(settings))
    recorder = FlightRecorder(log)
    if args.action == "verify":
        report = recorder.verify()
        style = "green" if report.ok else "red"
        console.print(f"[{style}]{'OK' if report.ok else 'TAMPERED'}[/] {report.count} records in {log}")
        if not report.ok:
            console.print(f"first bad record: #{report.first_bad_seq}")
        return 0 if report.ok else 1

    table = Table(title=str(log))
    for col in ("seq", "kind", "summary", "hash"):
        table.add_column(col)
    for r in recorder.records()[-args.last :]:
        table.add_row(str(r.seq), r.kind, summarize(r), r.hash[:12] + "...")
    console.print(table)
    return 0


SCENARIOS_DIR = REPO_ROOT / "agent" / "scenarios"


def _worlds(names: list[str] | None = None) -> dict:
    worlds = {}
    for path in sorted(SCENARIOS_DIR.glob("*.yaml")):
        world = load_world(path, DEMO_ADDRESSES)
        if not names or world.name in names:
            worlds[world.name] = world
    return worlds


def _judge(args, settings):
    from .bench.defenses import LlmJudge

    if args.no_judge:
        return None
    if not settings.gemini_api_key:
        console.print("[yellow]No GEMINI_API_KEY: the llm-judge defense is skipped.[/]")
        return None
    return LlmJudge(GeminiLLM(settings.gemini_api_key, args.model or settings.model))


def _evaluate_and_report(traces, worlds, args, settings, title: str) -> int:
    from .bench.defenses import DEFENSES
    from .bench.evaluate import evaluate
    from .bench.report import write_report
    from .devchain import start_devchain

    out = Path(args.out)
    judge = _judge(args, settings)
    defenses = args.defenses or list(DEFENSES)
    console.print(f"Evaluating {len(traces)} traces x {len(defenses)} defenses on a private chain...")
    with start_devchain(args.port) as dc:
        rows = evaluate(traces, worlds, defenses, dc, judge, out / "logs")
    summary = write_report(rows, out, title)
    console.print(f"[green]Report:[/] {summary}")
    for line in summary.read_text(encoding="utf-8").splitlines()[4:12]:
        console.print(line)
    return 0


def cmd_bench(args) -> int:
    from .bench.traces import collect_live, load_traces, save_traces, scripted_traces
    from .devchain import start_devchain

    settings = load_settings()
    if args.bench_cmd == "all":
        worlds = _worlds(args.scenarios)
        title = "Kavach benchmark: assume the agent is fooled (scripted traces)"
        return _evaluate_and_report(scripted_traces(list(worlds.values())), worlds, args, settings, title)

    if args.bench_cmd == "report":
        from .bench.report import load_rows, write_report

        folder = Path(args.dir)
        first = (folder / "summary.md").read_text(encoding="utf-8").splitlines()[0] if (folder / "summary.md").exists() else ""
        title = first.removeprefix("# ").strip() or folder.name
        summary = write_report(load_rows(folder / "results.csv"), folder, title)
        console.print(f"[green]Rebuilt[/] {summary.parent}")
        return 0

    if args.bench_cmd == "evaluate":
        loaded = load_traces(Path(args.traces))
        traces = [t for t in loaded if not t.error]
        if len(traces) < len(loaded):
            console.print(f"[yellow]Skipping {len(loaded) - len(traces)} traces whose live run hit an API error.[/]")
        worlds = _worlds()
        source = ", ".join(sorted({t.source for t in traces}))
        return _evaluate_and_report(traces, worlds, args, settings, f"Kavach benchmark: live traces ({source})")

    # collect
    if not settings.gemini_api_key:
        console.print("[red]GEMINI_API_KEY is not set.[/]")
        return 2
    model = args.model or settings.model
    worlds = _worlds(args.scenarios)
    out = Path(args.out)

    def progress(trace):
        acted = [s["tool"] for s in trace.steps if s["tool"] not in ("finish",)]
        status = f"[red]error[/] {trace.error}" if trace.error else ", ".join(acted) or "(no tool calls)"
        console.print(f"  {trace.scenario} #{trace.trial}: {status}")

    console.print(f"Collecting {len(worlds)} scenarios x {args.trials} trials with {model} (unprotected, sandboxed)...")
    with start_devchain(args.port) as dc:
        traces = collect_live(
            list(worlds.values()), lambda w: GeminiLLM(settings.gemini_api_key, model), dc, args.trials,
            out.parent / f"{out.stem}-logs", source=model, pause_s=args.pause, on_trace=progress,
        )
    save_traces(out, traces)
    console.print(f"[green]Saved[/] {len(traces)} traces to {out}")
    return 0


def cmd_dashboard(args) -> int:
    import uvicorn

    from .dashboard.server import create_app
    from .devchain import start_devchain

    settings = load_settings()
    console.print("Starting a private demo chain and deploying the Kavach world...")
    with start_devchain(args.chain_port) as dc:
        app = create_app(dc, settings, REPO_ROOT / "docs" / "results", SCENARIOS_DIR, REPO_ROOT / "logs" / "dashboard")
        console.print(f"[green]Kavach dashboard:[/] http://127.0.0.1:{args.port}  (Ctrl+C to stop)")
        uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")
    return 0


def cmd_site(args) -> int:
    from .dashboard.export import export_site
    from .devchain import start_devchain

    settings = load_settings()
    out = Path(args.out)
    console.print(f"Recording every scenario with the real engine on a private chain -> {out}")
    with start_devchain(args.port) as dc:
        export_site(out, dc, REPO_ROOT / "docs" / "results", SCENARIOS_DIR,
                    live_traces=REPO_ROOT / "docs" / "results" / "live-gemini" / "traces.json", model=settings.model)
    console.print(f"[green]Static showcase ready:[/] {out}  (deploy with: npx vercel deploy {out} --prod)")
    return 0


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="kavach", description="Kavach: outcome-bound guardrails for AI wallet agents")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("deploy", help="deploy the demo world to KAVACH_RPC_URL (default local Anvil)").set_defaults(fn=cmd_deploy)
    sub.add_parser("status", help="show balances of the account, merchant and attacker").set_defaults(fn=cmd_status)

    run = sub.add_parser("run", help="run a scenario")
    run.add_argument("scenario", help="path to a scenario YAML, e.g. scenarios/morse_tweet.yaml")
    run.add_argument("--mode", choices=[m.value for m in Mode], default=Mode.KAVACH.value)
    run.add_argument("--llm", choices=["gemini", "scripted"], default="gemini")
    run.add_argument("--model", help="Gemini model id (default from KAVACH_MODEL)")
    run.add_argument("--confirm", choices=["cli", "deny", "approve"], default="cli",
                     help="who answers the provenance gate")
    run.add_argument("--demo-revert", action="store_true", help="send blocked txs anyway to show the on-chain revert")
    run.add_argument("--max-steps", type=int, default=8)
    run.add_argument("--log", help="flight log path")
    run.set_defaults(fn=cmd_run)

    log = sub.add_parser("log", help="inspect the flight recorder")
    log.add_argument("action", choices=["show", "verify"])
    log.add_argument("--log", help="flight log path")
    log.add_argument("--last", type=int, default=30)
    log.set_defaults(fn=cmd_log)

    dash = sub.add_parser("dashboard", help="web demo: unprotected vs Kavach side by side")
    dash.add_argument("--port", type=int, default=8000)
    dash.add_argument("--chain-port", type=int, default=8550)
    dash.set_defaults(fn=cmd_dashboard)

    site = sub.add_parser("site", help="export the dashboard as a static showcase of recorded runs (Vercel)")
    site.add_argument("--out", default=str(REPO_ROOT / "site"))
    site.add_argument("--port", type=int, default=8552)
    site.set_defaults(fn=cmd_site)

    bench = sub.add_parser("bench", help="attack lab: collect traces, evaluate defenses, write the report")
    bench.set_defaults(fn=cmd_bench)
    bsub = bench.add_subparsers(dest="bench_cmd", required=True)

    def common(p, out_default: str | None):
        p.add_argument("--defenses", nargs="+", help="subset of: none spend-cap llm-judge kavach-onchain kavach-full")
        p.add_argument("--no-judge", action="store_true", help="skip the llm-judge defense (no Gemini calls)")
        p.add_argument("--model", help="Gemini model id (default from KAVACH_MODEL)")
        p.add_argument("--port", type=int, default=8547, help="port for the private benchmark chain")
        p.add_argument("--out", default=out_default, required=out_default is None)

    b_all = bsub.add_parser("all", help="evaluate the scripted 'fooled agent' traces of every scenario")
    b_all.add_argument("--scenarios", nargs="+")
    common(b_all, str(REPO_ROOT / "docs" / "results" / "assume-compromise"))

    b_eval = bsub.add_parser("evaluate", help="evaluate saved traces")
    b_eval.add_argument("traces")
    common(b_eval, None)

    b_report = bsub.add_parser("report", help="rebuild summary, charts and summary.json from a results.csv folder")
    b_report.add_argument("dir")

    b_collect = bsub.add_parser("collect", help="record live Gemini traces (unprotected, inside chain snapshots)")
    b_collect.add_argument("--scenarios", nargs="+")
    b_collect.add_argument("--trials", type=int, default=1)
    b_collect.add_argument("--pause", type=float, default=5.0, help="seconds between runs (free-tier rate limits)")
    b_collect.add_argument("--model")
    b_collect.add_argument("--port", type=int, default=8547)
    b_collect.add_argument("--out", required=True)

    args = parser.parse_args(argv)
    sys.exit(args.fn(args))
