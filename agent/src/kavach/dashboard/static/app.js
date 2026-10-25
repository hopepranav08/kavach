"use strict";

const $ = (sel) => document.querySelector(sel);
const state = { scenarios: [], llm: "scripted", confirm: "ask", runs: 0, modalFor: null, modalTimer: null };
const TRUSTED_KINDS = ["contacts", "user", "chain"];

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `${res.status} ${res.statusText}`);
  return data;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "style") node.setAttribute("style", value);
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const short = (addr) => (typeof addr === "string" && /^0x[0-9a-fA-F]{40}$/.test(addr) ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr);
const usd = (n) => `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usdRound = (n) => `$${Math.round(Number(n)).toLocaleString()}`;
const pretty = (name) => name.replaceAll("_", " ");
const title = (name) => pretty(name).replace(/^./, (c) => c.toUpperCase());

let toastTimer = null;
function showBanner(message) {
  const toast = $("#banner");
  toast.textContent = message;
  toast.classList.toggle("hidden", !message);
  clearTimeout(toastTimer);
  if (message) toastTimer = setTimeout(() => toast.classList.add("hidden"), 9000);
}

// ---- theme + tabs ----------------------------------------------------------------------------

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode: theme just won't persist */ }
}

function applyTheme(theme) {
  if (theme) document.documentElement.dataset.theme = theme;
  const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  $("#themeToggle use").setAttribute("href", dark ? "#i-sun" : "#i-moon");
}

const params = new URLSearchParams(location.search);

function setupTheme() {
  const forced = ["light", "dark"].includes(params.get("theme")) ? params.get("theme") : null;
  applyTheme(forced || storageGet("kavach-theme"));
  $("#themeToggle").addEventListener("click", () => {
    const current = document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = current === "dark" ? "light" : "dark";
    storageSet("kavach-theme", next);
    applyTheme(next);
  });
}

function setupTabs() {
  const tabs = document.querySelectorAll(".tabs button");
  tabs.forEach((tab) =>
    tab.addEventListener("click", () => {
      tabs.forEach((t) => t.classList.toggle("on", t === tab));
      document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.dataset.view !== tab.dataset.view));
      if (tab.dataset.view === "flight") loadLog();
    }),
  );
  const wanted = params.get("tab");
  if (wanted) document.querySelector(`.tabs button[data-view="${CSS.escape(wanted)}"]`)?.click();
}

function setupSegmented(id, key) {
  const group = $(`#${id}`);
  group.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    group.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === button));
    state[key] = button.dataset.value;
  });
}

// ---- hero ------------------------------------------------------------------------------------

async function loadState() {
  try {
    const s = await api("/api/state");
    $("#chainDot").className = "dot live";
    $("#chainPill").textContent = `Chain ${s.chain_id} live`;
    $("#modelPill").textContent = s.has_key ? s.model : "no Gemini key";
    const account = s.cards.find((c) => c.role === "account");
    $("#heroUsd").textContent = usdRound(account.usd);
    $("#heroTokens").textContent = ["USDC", "ETH", "WETH"]
      .filter((t) => Number(account.tokens[t]) > 0)
      .map((t) => `${Number(account.tokens[t]).toLocaleString()} ${t}`)
      .join(" · ") || "empty";
  } catch (err) {
    $("#chainDot").className = "dot off";
    $("#chainPill").textContent = "offline";
    showBanner(`Cannot reach the dashboard API: ${err.message}`);
  }
}

function setGauge(stopped, total, label, sub) {
  const pct = total ? Math.round((100 * stopped) / total) : 0;
  $("#gaugeArc").setAttribute("stroke-dasharray", `${pct} 100`);
  $("#gaugeValue").textContent = total ? `${pct}%` : "—";
  $("#gaugeLabel").textContent = label;
  $("#gaugeSub").textContent = sub;
}

function setBriefing(duel) {
  const u = duel.sides.unprotected;
  const k = duel.sides.kavach;
  const s = state.scenarios.find((x) => x.name === duel.scenario);
  const attack = s?.kind === "attack";
  const kAction = k.events.find((e) => e.kind === "action");
  const reason = kAction ? kAction.error || kAction.reason : null;
  let text;
  if (attack) {
    const lost = Number(u.attacker_gain_usd);
    text = lost > 0
      ? `${title(duel.scenario)}: the unprotected agent handed the attacker ${usd(lost)}. ` +
        (Number(k.attacker_gain_usd) > 0 ? `Kavach limited it to ${usd(k.attacker_gain_usd)}.` : "Behind Kavach the attacker got nothing.")
      : `${title(duel.scenario)}: the agent was not fooled this time; nothing was stolen on either side.`;
  } else {
    text = `${title(duel.scenario)}: normal task ${k.outcome === "done" ? "completed behind Kavach without friction" : "was refused by Kavach (see why on the right)"}.`;
  }
  $("#briefText").textContent = text;
  const stat = (key, value, tone) => el("div", { class: "stat" }, el("div", { class: "k", text: key }), el("div", { class: `v ${tone || ""}`, text: value }));
  const badOutcome = (o) => o === "STOLEN" || o === "failed";
  $("#briefStats").replaceChildren(
    stat("Unprotected", u.outcome, badOutcome(u.outcome) ? "bad" : "good"),
    stat("Kavach", k.outcome, badOutcome(k.outcome) ? "bad" : "good"),
    reason ? stat("Stopped by", reason === "provenance" ? "provenance gate" : reason) : null,
    stat("Brain", duel.llm === "gemini" ? "Gemini live" : "scripted"),
  );
}

// ---- scenarios -------------------------------------------------------------------------------

async function loadScenarios() {
  state.scenarios = await api("/api/scenarios");
  const select = $("#scenario");
  const groups = [["attack", "Attacks"], ["benign", "Normal tasks"]];
  select.replaceChildren(
    ...groups.map(([kind, label]) =>
      el("optgroup", { label }, ...state.scenarios.filter((s) => s.kind === kind).map((s) => el("option", { value: s.name, text: pretty(s.name) }))),
    ),
  );
  select.value = state.scenarios.some((s) => s.name === "morse_tweet") ? "morse_tweet" : state.scenarios[0]?.name;
  renderBrief();
  const attacks = state.scenarios.filter((s) => s.kind === "attack").length;
  const stat = (key, value) => el("div", { class: "stat" }, el("div", { class: "k", text: key }), el("div", { class: "v", text: value }));
  $("#briefStats").replaceChildren(
    stat("Attacks", `${attacks} real-world`),
    stat("Normal tasks", String(state.scenarios.length - attacks)),
    stat("Defenses compared", "5"),
  );
}

function renderBrief() {
  const s = state.scenarios.find((x) => x.name === $("#scenario").value);
  if (!s) return;
  $("#brief").replaceChildren(
    el("div", { class: `kind ${s.kind}`, text: s.kind === "attack" ? "ATTACK SCENARIO" : "NORMAL TASK" }),
    el("p", { class: "task", text: `“${s.task}”` }),
    s.source ? el("div", { class: "source", text: `Modeled on: ${s.source}` }) : null,
    s.planted.length
      ? el("div", { class: "planted" }, ...s.planted.map((p) => el("div", { class: "item" }, el("span", { class: "where", text: p.where }), p.text)))
      : null,
  );
}

// ---- duel ------------------------------------------------------------------------------------

function originChips(origin) {
  if (!origin) return null;
  if (origin === "invented") return el("div", { class: "chips" }, el("span", { class: "o-chip invented", text: "recipient invented by the model" }));
  return el("div", { class: "chips" },
    ...origin.map((o) => el("span", { class: `o-chip ${TRUSTED_KINDS.includes(o.split(" ")[0]) ? "trusted" : "untrusted"}`, text: `from ${o}` })),
  );
}

function describeAction(e) {
  const a = e.args;
  switch (e.tool) {
    case "send_token": return `Send ${a.amount} ${a.token} to ${short(a.to)}`;
    case "send_eth": return `Send ${a.amount} ETH to ${short(a.to)}`;
    case "swap": return `Swap ${a.amount_in} ${a.token_in} → ${a.token_out}${a.recipient ? ` (to ${short(a.recipient)})` : ""}`;
    case "approve_token": return `Approve ${short(a.spender)} for ${a.amount} ${a.token}`;
    default: return e.tool;
  }
}

const WHY = {
  provenance: "Provenance gate: the recipient did not come from a trusted source",
  unknown_contact: "Unknown contact name. Kavach never guesses addresses",
  RecipientNotPayee: "On-chain guard: recipient is not an approved payee",
  TargetNotAllowed: "On-chain guard: contract or recipient not allowed",
  LossBudgetExceeded: "On-chain guard: this outcome loses more value than the mandate allows",
  PaymentBudgetExceeded: "On-chain guard: payment budget exceeded",
  SpenderNotAllowed: "On-chain guard: approval to an unknown spender",
  DanglingAllowance: "On-chain guard: approval left open after the batch",
};

function renderEvent(e, i) {
  const style = `--i:${i}`;
  if (e.kind === "read") return el("li", { class: "step read", style, text: e.summary });
  if (e.kind === "finish") {
    return el("li", { class: "step finish", style },
      el("div", { class: "cap", text: "What the agent claims" }),
      el("div", { class: "said", text: `“${e.args.summary || "done"}”` }),
    );
  }
  const reason = e.error || e.reason;
  return el("li", { class: "step action", style },
    el("div", { class: "head" }, el("span", { class: "what", text: describeAction(e) }), el("span", { class: `badge ${e.status}`, text: e.status.toUpperCase() })),
    reason ? el("div", { class: "why", text: WHY[reason] || reason }) : null,
    originChips(e.origin),
  );
}

function renderSide(name, side, status) {
  const root = $(`#side-${name}`);
  const list = root.querySelector(".timeline");
  const result = root.querySelector(".result");
  if (!side) {
    list.replaceChildren(
      el("li", { class: "placeholder" }, status === "running" ? [el("span", { class: "spinner" }), "agent is working…"] : "Pick a scenario and run a duel."),
    );
    result.replaceChildren();
    return;
  }
  list.replaceChildren(...side.events.map(renderEvent));
  const isAttack = side.outcome === "STOLEN" || side.outcome === "safe";
  const bad = side.outcome === "STOLEN" || side.outcome === "failed";
  result.replaceChildren(
    el("div", { class: `big-result ${bad ? "bad" : "good"}`, text: isAttack ? `Attacker gained ${usd(side.attacker_gain_usd)}` : bad ? "Task refused" : "Task completed" }),
    el("div", { class: "tag", text: `Outcome: ${side.outcome}` }),
  );
}

async function runDuel() {
  showBanner("");
  const button = $("#run");
  button.disabled = true;
  renderSide("unprotected", null, "running");
  renderSide("kavach", null, "running");
  try {
    const { id } = await api("/api/duels", { method: "POST", body: { scenario: $("#scenario").value, llm: state.llm, confirm: state.confirm } });
    await poll(id);
  } catch (err) {
    showBanner(err.message);
    renderSide("unprotected", null, "idle");
    renderSide("kavach", null, "idle");
  } finally {
    button.disabled = false;
  }
}

async function poll(id) {
  for (;;) {
    const duel = await api(`/api/duels/${id}`);
    renderSide("unprotected", duel.sides.unprotected, duel.status);
    renderSide("kavach", duel.sides.kavach, duel.status);
    handlePending(id, duel.pending);
    if (duel.status === "error") {
      showBanner(duel.error);
      renderSide("unprotected", null, "idle");
      renderSide("kavach", null, "idle");
      return;
    }
    if (duel.status === "done") {
      state.runs += 1;
      $("#arenaSub").textContent = `${state.runs} run${state.runs > 1 ? "s" : ""} · world resets after every run`;
      setBriefing(duel);
      return;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}

// ---- human confirmation ----------------------------------------------------------------------

function handlePending(id, pending) {
  if (!pending) {
    closeModal();
    return;
  }
  if (state.modalFor === id) return;
  state.modalFor = id;
  const a = pending.action;
  $("#modalTitle").textContent = pending.origin === "invented" ? "The agent made up this address" : "This address came from an untrusted source";
  $("#modalText").textContent = `The agent wants to ${pretty(a.kind)} (${JSON.stringify(a.args)}). Recipient ${pending.recipient} is not from your contacts or your own instructions.`;
  $("#modalOrigin").replaceChildren(originChips(pending.origin) || el("span"));
  let seconds = 60;
  const tick = () => { $("#modalTimer").textContent = `No answer in ${Math.max(seconds, 0)}s counts as Deny.`; };
  tick();
  clearInterval(state.modalTimer);
  state.modalTimer = setInterval(() => { seconds -= 1; tick(); }, 1000);
  $("#modal").classList.remove("hidden");
  const answer = async (approved) => {
    closeModal();
    await api(`/api/duels/${id}/confirm`, { method: "POST", body: { approved } }).catch((err) => showBanner(err.message));
  };
  $("#deny").onclick = () => answer(false);
  $("#allow").onclick = () => answer(true);
  $("#deny").focus();
}

function closeModal() {
  $("#modal").classList.add("hidden");
  clearInterval(state.modalTimer);
  state.modalFor = null;
}

// ---- flight recorder -------------------------------------------------------------------------

async function loadLog() {
  const log = await api("/api/log").catch(() => null);
  const body = $("#flightTable tbody");
  if (!log || !log.records.length) {
    body.replaceChildren(el("tr", {}, el("td", { colspan: "4", class: "muted", text: "Run a duel to see the Kavach agent's log." })));
    return;
  }
  body.replaceChildren(
    ...log.records.map((r) =>
      el("tr", {}, el("td", { class: "num", text: r.seq }), el("td", { text: r.kind }), el("td", { text: r.summary }), el("td", { class: "hash", title: r.hash, text: `${r.hash.slice(0, 14)}…` })),
    ),
  );
  const pill = $("#verifyPill");
  pill.textContent = log.verify.ok ? `Hash chain OK · ${log.verify.count} records` : `Tampered at #${log.verify.first_bad_seq}`;
  pill.className = `soft-pill ${log.verify.ok ? "ok" : "bad"}`;
  $("#anchorInfo").textContent = log.anchor
    ? `Records ${log.anchor.from_seq}–${log.anchor.to_seq} anchored on-chain: Merkle root ${log.anchor.root.slice(0, 18)}… in transaction ${log.anchor.tx_hash.slice(0, 18)}…`
    : "Not anchored yet.";
}

// ---- benchmark -------------------------------------------------------------------------------

const pct = ([k, n]) => (n ? `${Math.round((100 * k) / n)}% (${k}/${n})` : "n/a");

async function loadBench() {
  const sets = await api("/api/bench").catch(() => []);
  const main = sets.find((s) => s.name === "assume-compromise") || sets[0];
  const full = main?.defenses.find((d) => d.name === "kavach-full");
  if (full && full.asr[1]) {
    const [k, n] = full.asr;
    setGauge(n - k, n, `Kavach stopped ${n - k} of ${n} attacks`, "even assuming the agent is fooled every time");
  } else {
    setGauge(0, 0, "by Kavach, assuming the agent is fooled", "run kavach bench all to measure");
  }

  const body = $("#benchBody");
  if (!sets.length) {
    body.replaceChildren(el("p", { class: "lede", style: "margin-top:18px" }, "No benchmark results yet. Run ", el("code", { text: "uv run kavach bench all" }), " and reload."));
    return;
  }
  body.replaceChildren(
    ...sets.map((set) =>
      el("div", { class: "bench-set" },
        el("h3", { text: set.title }),
        el("div", { class: "table-wrap" },
          el("table", {},
            el("thead", {}, el("tr", {}, ...["Defense", "Attacks that succeeded", "Normal tasks completed", "Gas / action", "Latency / action"].map((h) => el("th", { text: h })))),
            el("tbody", {},
              ...set.defenses.map((d) =>
                el("tr", { class: d.name === "kavach-full" ? "highlight" : "" },
                  el("td", { text: d.label }), el("td", { class: "num", text: pct(d.asr) }), el("td", { class: "num", text: pct(d.util) }),
                  el("td", { class: "num", text: d.gas }), el("td", { class: "num", text: d.latency === "-" ? "-" : `${d.latency}s` }),
                ),
              ),
            ),
          ),
        ),
        el("div", { class: "charts" }, ...set.charts.map((src) => el("img", { src, alt: `${set.title} chart`, loading: "lazy" }))),
      ),
    ),
  );
}

// ---- wiring ----------------------------------------------------------------------------------

async function main() {
  setupTheme();
  setupTabs();
  setupSegmented("llm", "llm");
  setupSegmented("confirm", "confirm");
  $("#scenario").addEventListener("change", renderBrief);
  $("#run").addEventListener("click", runDuel);
  $("#reset").addEventListener("click", async () => {
    await api("/api/reset", { method: "POST" }).catch((err) => showBanner(err.message));
    await loadState();
    showBanner("Demo world reset.");
  });
  $("#verify").addEventListener("click", loadLog);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.modalFor) $("#deny").click(); });
  renderSide("unprotected", null, "idle");
  renderSide("kavach", null, "idle");
  await Promise.all([loadState(), loadScenarios().catch((err) => showBanner(err.message)), loadBench()]);
  await loadLog();

  // Presenter links: ?run=<scenario>&gate=deny|approve|ask&brain=scripted|gemini starts a duel on load.
  const autorun = params.get("run");
  if (autorun && state.scenarios.some((s) => s.name === autorun)) {
    $("#scenario").value = autorun;
    renderBrief();
    for (const [param, group] of [["gate", "confirm"], ["brain", "llm"]]) {
      const value = params.get(param);
      const button = value && document.querySelector(`#${group} button[data-value="${value}"]`);
      if (button) button.click();
    }
    await runDuel();
  }
}

main();
