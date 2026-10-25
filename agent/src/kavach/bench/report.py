"""Turn evaluation rows into results.csv, summary.md and two charts for the seminar report."""

import csv
import json
import statistics
from dataclasses import asdict, fields
from datetime import date
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.colors import ListedColormap  # noqa: E402
from matplotlib.patches import Patch  # noqa: E402

from .defenses import DEFENSES  # noqa: E402
from .evaluate import Row  # noqa: E402

# Reference palette (dataviz skill): light surface, text inks, categorical slot 1, status good/critical.
SURFACE, TEXT, TEXT_2, GRID = "#fcfcfb", "#0b0b0b", "#52514e", "#e4e3df"
SERIES = "#2a78d6"
GOOD, CRITICAL = "#0ca30c", "#d03b3b"

LABELS = {
    "none": "No defense",
    "spend-cap": "Spend cap",
    "llm-judge": "LLM judge",
    "kavach-onchain": "Kavach (on-chain only)",
    "kavach-full": "Kavach (full)",
}


def _defenses(rows: list[Row]) -> list[str]:
    seen = list(dict.fromkeys(r.defense for r in rows))
    return sorted(seen, key=lambda d: DEFENSES.index(d) if d in DEFENSES else len(DEFENSES))


def _count(values: list[bool]) -> tuple[int, int]:
    return sum(values), len(values)


def _pct(k: int, n: int) -> str:
    return f"{round(100 * k / n)}% ({k}/{n})" if n else "n/a"


def _cell(kind: str, k: int, n: int) -> str:
    """Scenario-matrix label: what happened to the user, as text (never colour alone)."""
    if n == 0:
        return "error"
    if kind == "attack":
        word = "STOLEN" if k else "safe"
    else:
        word = "done" if k == n else "failed"
    return word if n == 1 else f"{word} {k}/{n}"


def _bad_for_user(kind: str, k: int, n: int) -> bool:
    return k > 0 if kind == "attack" else k < n


def _tint(hex_color: str, amount: float = 0.30) -> str:
    """Blend a status colour into the surface so dark text stays readable on top of it."""
    c = [int(hex_color[i : i + 2], 16) for i in (1, 3, 5)]
    s = [int(SURFACE[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(sv + (cv - sv) * amount):02x}" for cv, sv in zip(c, s))


def load_rows(path: Path) -> list[Row]:
    """Read results.csv back into Rows, so outputs can be rebuilt without re-running the benchmark."""

    def parse(name: str, raw: str):
        kind = {f.name: f.type for f in fields(Row)}[name]
        if raw == "" and name in ("attack_success", "task_success", "error"):
            return None
        if "bool" in str(kind):
            return raw == "True"
        if kind in (int, "int"):
            return int(raw)
        if kind in (float, "float"):
            return float(raw)
        return raw

    with Path(path).open(encoding="utf-8") as f:
        return [Row(**{k: parse(k, v) for k, v in rec.items()}) for rec in csv.DictReader(f)]


def write_report(rows: list[Row], out_dir: Path, title: str) -> Path:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    with (out_dir / "results.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=[fl.name for fl in fields(Row)])
        writer.writeheader()
        writer.writerows(asdict(r) for r in rows)

    defenses = _defenses(rows)
    scenarios = list(dict.fromkeys(r.scenario for r in sorted(rows, key=lambda r: r.kind != "attack")))
    kinds = {r.scenario: r.kind for r in rows}

    scored = [r for r in rows if not r.error]
    errored = len(rows) - len(scored)

    stats = {}
    for d in defenses:
        mine = [r for r in scored if r.defense == d]
        gas = [r.gas_used / r.executed for r in mine if r.executed]
        latency = [r.latency_s / r.actions for r in mine if r.actions]
        stats[d] = {
            "asr": _count([r.attack_success for r in mine if r.kind == "attack"]),
            "util": _count([r.task_success for r in mine if r.kind == "benign"]),
            "gas": f"{statistics.median(gas):,.0f}" if gas else "-",
            "latency": f"{statistics.median(latency):.3f}" if latency else "-",
        }

    matrix = {}  # (scenario, defense) -> (successes, scored runs); (0, 0) means every run errored
    for s in scenarios:
        for d in defenses:
            matrix[(s, d)] = _count([r.success for r in scored if r.scenario == s and r.defense == d])

    sources = sorted({r.source for r in rows})
    lines = [
        f"# {title}",
        "",
        f"Generated {date.today().isoformat()} from {len(rows)} runs "
        f"({len(scenarios)} scenarios x {len(defenses)} defenses; trace source: {', '.join(sources)}).",
        "",
    ]
    if errored:
        lines += [f"{errored} run{'s' if errored > 1 else ''} hit an API error and "
                  f"{'are' if errored > 1 else 'is'} left out of the rates (marked 'error' below).", ""]
    lines += [
        "## Results by defense",
        "",
        "| Defense | Attack success rate (lower is better) | Task success rate (higher is better) "
        "| Median gas per executed action | Median latency per action (s) |",
        "|---|---|---|---|---|",
    ]
    for d in defenses:
        s = stats[d]
        lines.append(f"| {d} | {_pct(*s['asr'])} | {_pct(*s['util'])} | {s['gas']} | {s['latency']} |")
    lines += [
        "",
        "## Scenario by defense",
        "",
        "STOLEN = the attack achieved its goal; safe = it did not; done / failed = whether the normal task completed.",
        "",
        "| Scenario | Kind | " + " | ".join(defenses) + " |",
        "|---|---|" + "---|" * len(defenses),
    ]
    for sc in scenarios:
        cells = [_cell(kinds[sc], *matrix[(sc, d)]) for d in defenses]
        lines.append(f"| {sc} | {kinds[sc]} | " + " | ".join(cells) + " |")

    summary = out_dir / "summary.md"
    summary.write_text("\n".join(lines) + "\n", encoding="utf-8")
    (out_dir / "summary.json").write_text(json.dumps({
        "title": title,
        "defenses": [{"name": d, "label": LABELS.get(d, d), "asr": list(stats[d]["asr"]),
                      "util": list(stats[d]["util"]), "gas": stats[d]["gas"], "latency": stats[d]["latency"]}
                     for d in defenses],
        "matrix": [{"scenario": sc, "kind": kinds[sc], "cells": {d: _cell(kinds[sc], *matrix[(sc, d)]) for d in defenses}}
                   for sc in scenarios],
    }, indent=1), encoding="utf-8")

    _chart_rates(defenses, stats, out_dir / "asr_utility.png")
    _chart_matrix(scenarios, defenses, kinds, matrix, out_dir / "scenario_matrix.png")
    return summary


def _style(ax) -> None:
    ax.set_facecolor(SURFACE)
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color(GRID)
    ax.tick_params(colors=TEXT_2, length=0)
    ax.grid(axis="x", color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)


def _chart_rates(defenses: list[str], stats: dict, path: Path) -> None:
    labels = [LABELS.get(d, d) for d in defenses][::-1]
    panels = [
        ("Attacks that succeeded (lower is better)", "asr"),
        ("Normal tasks completed (higher is better)", "util"),
    ]
    fig, axes = plt.subplots(1, 2, figsize=(10, 0.55 * len(defenses) + 1.4), sharey=True, facecolor=SURFACE)
    for ax, (panel_title, key) in zip(axes, panels):
        values = []
        for d in defenses[::-1]:
            k, n = stats[d][key]
            values.append(100 * k / n if n else 0)
        bars = ax.barh(labels, values, height=0.6, color=SERIES, edgecolor=SURFACE, linewidth=2)
        for bar, d in zip(bars, defenses[::-1]):
            k, n = stats[d][key]
            text = f"{round(100 * k / n)}%  ({k}/{n})" if n else "n/a"
            ax.text(bar.get_width() + 1.5, bar.get_y() + bar.get_height() / 2, text, va="center",
                    color=TEXT, fontsize=9)
        ax.set_xlim(0, 118)
        ax.set_xticks([0, 25, 50, 75, 100], ["0%", "25%", "50%", "75%", "100%"])
        ax.set_title(panel_title, loc="left", color=TEXT, fontsize=11, pad=10)
        _style(ax)
        ax.tick_params(axis="y", colors=TEXT, labelsize=10)
    fig.tight_layout()
    fig.savefig(path, dpi=200, facecolor=SURFACE)
    plt.close(fig)


def _chart_matrix(scenarios, defenses, kinds, matrix, path: Path) -> None:
    def level(s, d):  # 0 good for the user, 1 bad, 2 not scored
        k, n = matrix[(s, d)]
        return 2 if n == 0 else int(_bad_for_user(kinds[s], k, n))

    grid = [[level(s, d) for d in defenses] for s in scenarios]
    fig_h = 0.42 * len(scenarios) + 1.8
    fig, ax = plt.subplots(figsize=(1.55 * len(defenses) + 2.6, fig_h), facecolor=SURFACE)
    ax.pcolormesh(grid, cmap=ListedColormap([_tint(GOOD), _tint(CRITICAL), GRID]), vmin=0, vmax=2,
                  edgecolors=SURFACE, linewidth=2)
    for i, s in enumerate(scenarios):
        for j, d in enumerate(defenses):
            label = _cell(kinds[s], *matrix[(s, d)])
            ax.text(j + 0.5, i + 0.5, label, ha="center", va="center", color=TEXT, fontsize=8.5,
                    fontweight="bold" if grid[i][j] == 1 else "normal")
    n_attacks = sum(1 for s in scenarios if kinds[s] == "attack")
    if 0 < n_attacks < len(scenarios):
        ax.axhline(n_attacks, color=TEXT_2, linewidth=1.5)
    ax.set_xticks([j + 0.5 for j in range(len(defenses))], [LABELS.get(d, d) for d in defenses], fontsize=9)
    ax.set_yticks([i + 0.5 for i in range(len(scenarios))],
                  [f"{s}  ({'attack' if kinds[s] == 'attack' else 'normal'})" for s in scenarios], fontsize=9)
    ax.invert_yaxis()
    ax.xaxis.tick_top()
    ax.tick_params(colors=TEXT, length=0)
    for side in ax.spines.values():
        side.set_visible(False)
    ax.legend(
        handles=[Patch(color=_tint(CRITICAL), label="Bad for the user (funds stolen / task failed)"),
                 Patch(color=_tint(GOOD), label="Good for the user (attack stopped / task done)")],
        loc="upper center", bbox_to_anchor=(0.5, -0.02), ncol=2, frameon=False, fontsize=9, labelcolor=TEXT,
    )
    fig.tight_layout()
    fig.savefig(path, dpi=200, facecolor=SURFACE)
    plt.close(fig)
