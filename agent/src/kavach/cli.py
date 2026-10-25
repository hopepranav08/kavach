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
from .recorder import FlightRecorder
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
        p = r.payload
        if r.kind == "decision":
            v = p.get("recipient_verdict") or {}
            origin = "invented" if v.get("invented") else ", ".join(f"{o['kind']} {o['ref']}" for o in v.get("origins", []))
            text = f"{p['action']['kind']} -> {p.get('recipient')} (from: {origin or '-'})"
        elif r.kind == "result":
            text = f"{p.get('status')} {p.get('error') or p.get('reason') or ''}"
        elif r.kind == "run_start":
            text = f"{p['world']} [{p['mode']}]"
        else:
            text = ", ".join(f"{k}={v}" for k, v in p.items())[:80]
        table.add_row(str(r.seq), r.kind, text, r.hash[:12] + "...")
    console.print(table)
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

    args = parser.parse_args(argv)
    sys.exit(args.fn(args))
