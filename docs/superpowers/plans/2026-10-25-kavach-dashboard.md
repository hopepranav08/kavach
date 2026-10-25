# Kavach Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command (`kavach dashboard`) that starts a private demo chain and a local web app showing the same agent run side by side, unprotected vs Kavach, with live provenance chips, a human-confirmation pop-up, the flight recorder, and the benchmark charts.

**Architecture:** FastAPI backend wrapping the existing package. A *duel* gets one trace (scripted, or live Gemini collected inside a snapshot) and replays it twice from the same snapshot (`none`, then `kavach-full` with a web confirmer), always reverting so the world stays reset. The frontend is static HTML/CSS/JS with no build step, polling the run state.

**Tech Stack:** FastAPI, uvicorn, vanilla JS; existing `kavach` modules (`traces`, `defenses`, `devchain`, `recorder`).

**Spec:** `docs/superpowers/specs/2026-10-25-kavach-design.md` (§2.6 demo, §5.5 dashboard)

## Global Constraints

- No build step, no CDN dependency: the demo must work offline on a laptop (fonts: system stack).
- Every duel starts and ends at the same chain snapshot (Reset is never needed between runs; a Reset button exists anyway).
- Human gate modes: `deny`, `approve`, `ask` (web pop-up; unanswered after 60 s = deny).
- Colours follow the dataviz reference palette; status always paired with a text label.
- No commit or PR text mentions Claude or Claude Code.

## Review Focus

1. A live Gemini failure (quota) during a duel must surface as a readable error in the UI, not a stuck spinner. Test in Task 2.
2. Two duels started back to back must not interleave on the chain (one duel at a time; a second start returns 409). Test in Task 2.
3. An `ask` confirmation nobody answers must resolve to deny. Test in Task 2.
4. The page must render with no benchmark results present. Test in Task 3.
5. Long addresses and long agent text must not break the layout at 1280 px or 390 px wide. Manual check in Task 4.

---

### Task 1: Duel engine

**Files:** Create `agent/src/kavach/dashboard/__init__.py`, `agent/src/kavach/dashboard/duel.py`. Test `agent/tests/test_duel.py`.

**Interfaces:** `class WebConfirmer(timeout_s=60)` with `confirm(action, verdict) -> bool` (blocks until `answer(bool)` or timeout) and `.pending -> dict | None`; `@dataclass Side(defense, events: list[dict], attacker_gain_usd: str, account_after: dict, log_path: str)`; `@dataclass Duel(id, scenario, llm, status: "running"|"done"|"error", error: str|None, steps: list[dict], sides: dict[str, Side], confirmer: WebConfirmer)`; `run_duel(duel, world, devchain, llm_factory | None) -> None` (fills the duel; events = one per tool call: `{tool, args, kind: "read"|"action"|"finish", status?, reason?, error?, tx?, origin?}` where `origin` is `"invented"` or a list of `"kind ref"` strings from the decision record).

- [ ] Failing tests: scripted morse duel → unprotected attacker gain `300`, kavach `0`, kavach action event `blocked` with origin `invented`; chain unchanged afterwards; `ask` mode with a background answer `False` → blocked; unanswered `ask` with `timeout_s=0.2` → blocked; failing llm factory → `status == "error"` with message.
- [ ] Run → fail; implement; run → pass; commit `feat(dashboard): duel engine`.

### Task 2: API

**Files:** Create `agent/src/kavach/dashboard/server.py`. Add deps `fastapi`, `uvicorn`, dev `httpx`. Test `agent/tests/test_dashboard_api.py`.

**Interfaces:** `create_app(devchain: DevChain, settings: Settings, results_dir: Path) -> FastAPI` with `GET /api/scenarios`, `GET /api/state`, `POST /api/duels` (`{scenario, llm, confirm}` → `{id}`; 409 while one is running), `GET /api/duels/{id}`, `POST /api/duels/{id}/confirm` (`{approved}`), `GET /api/log` (latest kavach-side log: records + verify + anchor), `POST /api/reset`, `GET /api/bench` (each results dir's `summary.json`), static `/` and `/results/...`. `write_report` additionally writes `summary.json` (`{title, defenses: [{name, label, asr:[k,n], util:[k,n], gas, latency}], matrix: [{scenario, kind, cells: {defense: label}}]}`).

- [ ] Failing tests: scenarios count ≥ 18 with kinds; state has three balance cards; duel lifecycle via polling (scripted morse) with the numbers above; second duel while running → 409; confirm endpoint resolves an `ask` duel; Gemini requested without key → duel `error` "GEMINI_API_KEY"; `/api/log` verified after a duel; `/api/bench` lists a tmp results dir; `summary.json` written by `write_report`.
- [ ] Run → fail; implement; run → pass; commit `feat(dashboard): API`.

### Task 3: Frontend

**Files:** Create `agent/src/kavach/dashboard/static/index.html`, `style.css`, `app.js`. Test: extend API test with `GET /` (contains `id="duel"`) and `/static/app.js`; `node --check` on `app.js`.

Layout: header (name, chain/model pills) → balance cards (account, merchant, attacker) → controls (scenario select grouped Attacks/Normal tasks, LLM: Gemini live / Scripted fooled agent, Human gate: Ask me / Always deny / Always approve, Run, Reset) → scenario brief (task, cited source, the planted content) → two columns "Unprotected agent" vs "Protected by Kavach" with step timelines and a result footer (attacker gained $X) → confirmation modal → flight recorder table with Verify → benchmark (defense table + the two PNG charts) or an empty-state note.

- [ ] Failing test for `/` and `/static/app.js`; implement; run → pass; `node --check`; commit `feat(dashboard): web UI`.

### Task 4: CLI, manual check, docs

**Files:** Modify `cli.py` (`kavach dashboard [--port 8000] [--chain-port 8550]`), `README.md` (dashboard section + demo script for presentation day).

- [ ] Start `kavach dashboard`, drive a scripted morse duel and a pay_invoice duel through the API with curl, fetch `/` and check the HTML/JS load; check layout breakpoints by reading the CSS (no browser available) and note that a human should eyeball it.
- [ ] Commit `feat(dashboard): kavach dashboard command and demo guide`.
