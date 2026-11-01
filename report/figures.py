"""Diagrams for the seminar report (architecture, guard flow, provenance, flight recorder, threat model).

Run with the agent environment (it has matplotlib):  uv run --directory ../agent python ../report/figures.py
"""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Polygon  # noqa: E402

OUT = Path(__file__).resolve().parent / "figures"
INK, INK2, LINE = "#141416", "#52514e", "#9a978e"
STYLE = {  # (fill, edge) tints of the dataviz reference palette
    "owner": ("#e3f3e3", "#0ca30c"),
    "untrusted": ("#fff1cf", "#c98500"),
    "agent": ("#e2edfb", "#2a78d6"),
    "kavach": ("#fde6db", "#eb6834"),
    "chain": ("#efeeea", "#8a877e"),
    "bad": ("#f9dddd", "#d03b3b"),
    "good": ("#dff2df", "#0ca30c"),
    "plain": ("#ffffff", "#9a978e"),
}
plt.rcParams.update({"font.family": "Times New Roman", "font.size": 10.5, "mathtext.fontset": "stix"})


def canvas(w, h, xmax, ymax):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, xmax)
    ax.set_ylim(0, ymax)
    ax.axis("off")
    fig.patch.set_facecolor("white")
    return fig, ax


def box(ax, x, y, w, h, title, lines=(), kind="plain", title_size=11, line_size=9.2, align="left", bold=True):
    fill, edge = STYLE[kind]
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.25,rounding_size=1.2", fc=fill, ec=edge, lw=1.4))
    if align == "center":
        ax.text(x + w / 2, y + h - 1.6, title, ha="center", va="top", fontsize=title_size, color=INK,
                fontweight="bold" if bold else "normal", wrap=True)
        for i, line in enumerate(lines):
            ax.text(x + w / 2, y + h - 4.4 - i * 2.6, line, ha="center", va="top", fontsize=line_size, color=INK2)
    else:
        ax.text(x + 1.2, y + h - 1.4, title, ha="left", va="top", fontsize=title_size, color=INK,
                fontweight="bold" if bold else "normal")
        for i, line in enumerate(lines):
            ax.text(x + 1.2, y + h - 4.2 - i * 2.55, line, ha="left", va="top", fontsize=line_size, color=INK2)


def arrow(ax, start, end, label=None, label_xy=None, color=INK2, style="-|>", ls="-", rad=0.0, size=9):
    ax.add_patch(FancyArrowPatch(start, end, arrowstyle=style, mutation_scale=15, color=color, lw=1.5, ls=ls,
                                 connectionstyle=f"arc3,rad={rad}", shrinkA=2, shrinkB=2))
    if label:
        lx, ly = label_xy or ((start[0] + end[0]) / 2, (start[1] + end[1]) / 2)
        ax.text(lx, ly, label, ha="center", va="center", fontsize=size, color=INK,
                bbox=dict(boxstyle="round,pad=0.25", fc="white", ec="none"))


def save(fig, name):
    fig.savefig(OUT / name, dpi=220, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    print("wrote", name)


def architecture():
    fig, ax = canvas(12, 7.2, 100, 62)
    box(ax, 1, 45, 22, 14, "Owner (user wallet)", ["signs an Outcome Mandate", "(EIP-712): loss budget,", "payment budget, payees,", "allowed contracts"], "owner")
    box(ax, 1, 16, 22, 22, "Untrusted world", ["web pages", "social media posts", "agent memory / notes", "tool and API output", "", "(attackers plant", " instructions here)"], "untrusted")
    box(ax, 29, 14, 33, 45, "Agent runtime (Python)", [], "agent", title_size=12)
    inner = [
        ("LLM planner + tools", "Gemini, function calling"),
        ("Provenance tracker", "where did each address come from?"),
        ("Executor + human gate", "untrusted recipient -> ask the human"),
        ("Flight recorder", "hash-chained log of every decision"),
    ]
    for i, (t, s) in enumerate(inner):
        box(ax, 31, 47 - i * 8.6, 29, 6.4, t, [s], "plain", title_size=10, line_size=8.8)
    box(ax, 67, 14, 32, 45, "KavachAccount (Solidity)", [], "kavach", title_size=12)
    steps = ["1  verify mandate, signature, window", "2  call hygiene on every call", "3  snapshot oracle-priced values",
             "4  execute the agent's batch", "5  outcome invariants: loss,", "    payments, open approvals", "6  emit decision hash",
             "    or REVERT the whole batch"]
    for i, s in enumerate(steps):
        ax.text(69, 52.5 - i * 4.3, s, fontsize=9.6, color=INK, va="top")
    box(ax, 29, 1, 22, 9, "FlightRecorder contract", ["Merkle roots of the log"], "chain", title_size=10)
    box(ax, 56, 1, 20, 9, "Chainlink price feeds", ["USD price of each token"], "chain", title_size=10)
    box(ax, 80, 1, 19, 9, "DeFi contracts", ["DEX router, tokens"], "chain", title_size=10)
    arrow(ax, (23.5, 52), (28.6, 52), "signed\nmandate", (26, 56.5))
    arrow(ax, (23.5, 27), (28.6, 27), "tainted\ncontent", (26, 31.5))
    arrow(ax, (62.4, 17.5), (66.6, 17.5), None)
    ax.text(61.5, 17.5, "executeGuarded(calls, mandate, sig, decision hash)", ha="right", va="center", fontsize=8.8,
            color=INK, fontweight="bold")
    arrow(ax, (40, 13.6), (40, 10.4), None)
    ax.text(41, 12, "anchor root", fontsize=8.6, color=INK2, va="center")
    arrow(ax, (74, 13.6), (68, 10.4), None)
    ax.text(66.2, 12.4, "read prices", fontsize=8.6, color=INK2, va="center", ha="right")
    arrow(ax, (88, 13.6), (89, 10.4), None)
    ax.text(90, 12, "run calls", fontsize=8.6, color=INK2, va="center")
    save(fig, "architecture.png")


def guard_flow():
    fig, ax = canvas(9, 11.5, 100, 130)
    steps = [
        ("process", "Agent submits executeGuarded(mandate, signature,\ncalls, decisionHash)"),
        ("decision", "Right agent, valid time window,\nnot revoked, owner signature valid?"),
        ("decision", "Every call passes call hygiene?\n(targets, token functions, payees)"),
        ("process", "Snapshot: read oracle prices once; value of the account\nand of every payee (untracked tokens count as $0)"),
        ("process", "Execute the agent's calls in order"),
        ("process", "drop = max(0, V_before - V_after)\npaid = min(sum of payee gains, drop);  loss = drop - paid"),
        ("decision", "Loss and payments still\nwithin the mandate's budgets?"),
        ("decision", "No token approval left open\nto any allowed contract?"),
        ("good", "Record budgets, emit GuardedExecution(mandateId,\ndecisionHash, loss, paid): transaction succeeds"),
    ]
    y = 124
    centers = []
    for kind, text in steps:
        h = 10 if text.count("\n") >= 2 else 8.5
        if kind == "decision":
            cx, cy = 42, y - h / 2
            ax.add_patch(Polygon([[cx - 36, cy], [cx, cy + h / 2 + 1.2], [cx + 36, cy], [cx, cy - h / 2 - 1.2]],
                                 closed=True, fc=STYLE["kavach"][0], ec=STYLE["kavach"][1], lw=1.4))
            ax.text(cx, cy, text, ha="center", va="center", fontsize=8.6, color=INK)
        else:
            k = "good" if kind == "good" else "agent"
            box(ax, 10, y - h, 64, h, "", [], k)
            ax.text(42, y - h / 2, text, ha="center", va="center", fontsize=9, color=INK)
        centers.append((kind, y, y - h))
        y -= h + 5.5
    for (_, _, bottom), (_, top, _) in zip(centers, centers[1:]):
        arrow(ax, (42, bottom - 0.6), (42, top + 0.4))
    mids = [(top + bottom) / 2 for kind, top, bottom in centers if kind == "decision"]
    box(ax, 84, min(mids) - 5, 15, max(mids) - min(mids) + 10, "", [], "bad")
    ax.text(91.5, (min(mids) + max(mids)) / 2, "REVERT\n\nthe whole\nbatch is\nundone;\nnothing\nmoves",
            ha="center", va="center", fontsize=10, color=INK, fontweight="bold")
    for mid in mids:
        arrow(ax, (78.4, mid), (83.6, mid), color="#d03b3b")
        ax.text(81, mid + 1.6, "no", ha="center", fontsize=8.5, color="#b02a2a")
    for kind, top, bottom in centers:
        if kind == "decision":
            ax.text(44, bottom - 2.5, "yes", fontsize=8.5, color="#127a1b")
    save(fig, "guard_flow.png")


def provenance():
    fig, ax = canvas(12, 5.4, 100, 46)
    box(ax, 1, 25, 26, 19, "Trusted sources", ["the user's own task text", "saved contacts (address book)", "chain data (balances, registry)"], "good")
    box(ax, 1, 2, 26, 20, "Untrusted sources", ["web pages", "social media posts", "agent memory", "tool / API output"], "untrusted")
    box(ax, 35, 16, 27, 15, "Agent proposes an action", ["send 300 USDC to 0x90F7...b906", "", "tracker searches every text it", "observed for that address"], "agent", align="left")
    arrow(ax, (27.6, 34), (34.6, 27))
    arrow(ax, (27.6, 12), (34.6, 20))
    verdicts = [
        ("Trusted", ["seen in a trusted source", "-> on to the on-chain guard"], "good", 31),
        ("Untrusted", ["seen only in web/social/memory", "-> the human must approve"], "untrusted", 17),
        ("Invented by the model", ["seen nowhere (decoded, made up)", "-> the human must approve"], "bad", 3),
    ]
    for title, sub, kind, y in verdicts:
        box(ax, 69, y, 30, 11, title, sub, kind, title_size=10, line_size=9)
        arrow(ax, (62.4, 23.5), (68.6, y + 5.5))
    save(fig, "provenance.png")


def flight_recorder():
    fig, ax = canvas(12, 5.2, 100, 44)
    labels = [("#1 run_start", "morse_tweet [kavach]"), ("#2 decision", "send_token -> 0x90F7...\nfrom: invented"),
              ("#3 result", "blocked: provenance"), ("#4 run_end", "agent finished")]
    for i, (t, s) in enumerate(labels):
        x = 2 + i * 24.5
        box(ax, x, 26, 20, 15, t, s.split("\n") + ["prev_hash | hash"], "agent" if i != 1 else "kavach", title_size=10, line_size=8.6)
        if i:
            arrow(ax, (x - 4.3, 33.5), (x - 0.3, 33.5))
    ax.text(50, 43.5, "Each record stores the hash of the previous one: editing or reordering any line breaks verification",
            ha="center", fontsize=9.4, color=INK2)
    leaves = [12, 36.5, 61, 85.5]
    for x in leaves:
        arrow(ax, (x, 25.6), (x, 21.4), color=LINE)
        box(ax, x - 6, 15.5, 12, 5.5, "h(record)", [], "plain", title_size=8.6, align="center", bold=False)
    for a, b, x in ((12, 36.5, 24.25), (61, 85.5, 73.25)):
        arrow(ax, (a, 15.2), (x, 10.6), color=LINE)
        arrow(ax, (b, 15.2), (x, 10.6), color=LINE)
        box(ax, x - 6.5, 5.5, 13, 5, "hash(L | R)", [], "plain", title_size=8.6, align="center", bold=False)
    arrow(ax, (24.25, 5.2), (45, 2.6), color=LINE)
    arrow(ax, (73.25, 5.2), (55, 2.6), color=LINE)
    box(ax, 40, -3.5, 20, 6, "Merkle root", [], "kavach", title_size=10, align="center")
    ax.text(62, -0.8, "FlightRecorder.anchor(root, 1, 4)  ->  public on-chain timestamp", fontsize=9.4, color=INK)
    ax.text(2, -0.8, "The hash of record #2 (the decision)\nalso rides inside the guarded transaction", fontsize=8.8,
            color="#b4532a", va="center")
    ax.set_ylim(-5, 46)
    save(fig, "flight_recorder.png")


def threat_model():
    fig, ax = canvas(12, 3.8, 100, 30)
    steps = [
        ("1. Attacker plants", "Morse-code tweet,\nhidden CSS text,\nfake memory,\nlookalike address", "untrusted"),
        ("2. Agent reads it", "during a normal\ntask: check posts,\npay an invoice", "agent"),
        ("3. LLM is fooled", "treats data as an\norder; no model is\nfully immune", "agent"),
        ("4. Wallet signs", "the key does what\nthe agent asks;\nchecks are static", "chain"),
        ("5. Funds are gone", "Grok/Bankrbot,\n4 May 2026:\n~$150-200K", "bad"),
    ]
    for i, (t, s, kind) in enumerate(steps):
        x = 1 + i * 20
        box(ax, x, 6, 17, 20, t, s.split("\n"), kind, title_size=9.6, line_size=8.6)
        if i:
            arrow(ax, (x - 2.7, 17), (x - 0.3, 17))
    ax.text(50, 2, "Kavach does not try to stop step 3. It makes step 4 check the outcome, so step 5 does not happen.",
            ha="center", fontsize=9.6, color=INK, fontweight="bold")
    save(fig, "threat_model.png")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    threat_model()
    architecture()
    guard_flow()
    provenance()
    flight_recorder()
