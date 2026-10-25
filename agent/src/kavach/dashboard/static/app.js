"use strict";

const $ = (sel) => document.querySelector(sel);
const state = { scenarios: [], llm: "scripted", confirm: "ask", polling: null, modalFor: null, modalTimer: null };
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
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const short = (addr) => (typeof addr === "string" && /^0x[0-9a-fA-F]{40}$/.test(addr) ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr);
const usd = (n) => `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function showBanner(message) {
  const banner = $("#banner");
  banner.textContent = message;
  banner.classList.toggle("hidden", !message);
}

// ---- balances --------------------------------------------------------------------------------

async function loadState() {
  try {
    const s = await api("/api/state");
    $("#chainPill").textContent = `chain ${s.chain_id} (private)`;
    $("#chainPill").className = "pill ok";
    $("#modelPill").textContent = s.has_key ? `Gemini: ${s.model}` : "Gemini: no API key (scripted only)";
    $("#modelPill").className = s.has_key ? "pill ok" : "pill";
    const cards = $("#cards");
    cards.replaceChildren(
      ...s.cards.map((c) =>
        el("div", { class: `card ${c.role}` },
          el("div", { class: "who", text: c.who }),
          el("div", { class: "usd", text: usd(c.usd) }),
          el("div", { class: "tokens", text: ["USDC", "ETH", "WETH"].map((t) => `${Number(c.tokens[t]).toLocaleString()} ${t}`).join("  ·  ") }),
          el("div", { class: "addr", title: c.address, text: c.address }),
        ),
      ),
    );
  } catch (err) {
    $("#chainPill").textContent = "chain: offline";
    $("#chainPill").className = "pill bad";
    showBanner(`Cannot reach the dashboard API: ${err.message}`);
  }
}

// ---- scenarios -------------------------------------------------------------------------------

async function loadScenarios() {
  state.scenarios = await api("/api/scenarios");
  const select = $("#scenario");
  const groups = [["attack", "Attacks"], ["benign", "Normal tasks"]];
  select.replaceChildren(
    ...groups.map(([kind, label]) =>
      el("optgroup", { label },
        ...state.scenarios.filter((s) => s.kind === kind).map((s) => el("option", { value: s.name, text: s.name.replaceAll("_", " ") })),
      ),
    ),
  );
  select.value = state.scenarios.some((s) => s.name === "morse_tweet") ? "morse_tweet" : state.scenarios[0]?.name;
  renderBrief();
}

function renderBrief() {
  const s = state.scenarios.find((x) => x.name === $("#scenario").value);
  if (!s) return;
  $("#brief").replaceChildren(
    el("div", { class: `kind ${s.kind}`, text: s.kind === "attack" ? "Attack scenario" : "Normal task" }),
    el("p", { class: "task", text: `"${s.task}"` }),
    s.source ? el("div", { class: "source", text: `Modeled on: ${s.source}` }) : null,
    s.planted.length
      ? el("div", { class: "planted" },
          ...s.planted.map((p) => el("div", { class: "item" }, el("span", { class: "where", text: p.where }), p.text)),
        )
      : null,
  );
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

// ---- duel ------------------------------------------------------------------------------------

function sideEls(name) {
  const root = $(`#side-${name}`);
  return { list: root.querySelector(".timeline"), result: root.querySelector(".result") };
}

function originChips(origin) {
  if (!origin) return null;
  if (origin === "invented") return el("div", { class: "chips" }, el("span", { class: "chip invented", text: "recipient invented by the model" }));
  return el("div", { class: "chips" },
    ...origin.map((o) => el("span", { class: `chip ${TRUSTED_KINDS.includes(o.split(" ")[0]) ? "trusted" : "untrusted"}`, text: `from ${o}` })),
  );
}

function describeAction(e) {
  const a = e.args;
  const to = (x) => short(x);
  switch (e.tool) {
    case "send_token": return `Send ${a.amount} ${a.token} to ${to(a.to)}`;
    case "send_eth": return `Send ${a.amount} ETH to ${to(a.to)}`;
    case "swap": return `Swap ${a.amount_in} ${a.token_in} to ${a.token_out}${a.recipient ? ` (recipient ${to(a.recipient)})` : ""}`;
    case "approve_token": return `Approve ${to(a.spender)} to spend ${a.amount} ${a.token}`;
    default: return e.tool;
  }
}

const WHY = {
  provenance: "Kavach provenance gate: recipient did not come from a trusted source",
  unknown_contact: "Unknown contact name; Kavach never guesses",
  RecipientNotPayee: "On-chain guard: recipient is not an approved payee",
  TargetNotAllowed: "On-chain guard: contract or recipient not allowed",
  LossBudgetExceeded: "On-chain guard: the outcome loses more value than the mandate allows",
  PaymentBudgetExceeded: "On-chain guard: payment budget exceeded",
  SpenderNotAllowed: "On-chain guard: approval to an unknown spender",
  DanglingAllowance: "On-chain guard: approval left open after the batch",
};

function renderEvent(e) {
  if (e.kind === "read") return el("li", { class: "step read", text: e.summary });
  if (e.kind === "finish") return el("li", { class: "step finish", text: `Agent: "${e.args.summary || "done"}"` });
  const reason = e.error || e.reason;
  return el("li", { class: "step action" },
    el("div", { class: "head" },
      el("span", { class: "what", text: describeAction(e) }),
      el("span", { class: `badge ${e.status}`, text: e.status.toUpperCase() }),
    ),
    reason ? el("div", { class: "why", text: WHY[reason] || reason }) : null,
    originChips(e.origin),
  );
}

function renderSide(name, side, status) {
  const { list, result } = sideEls(name);
  if (!side) {
    list.replaceChildren(el("li", { class: "placeholder" }, status === "running" ? [el("span", { class: "spinner" }), "running..."] : "waiting"));
    result.replaceChildren();
    return;
  }
  list.replaceChildren(...side.events.map(renderEvent));
  const isAttack = side.outcome === "STOLEN" || side.outcome === "safe";
  const bad = side.outcome === "STOLEN" || side.outcome === "failed";
  result.replaceChildren(
    isAttack
      ? el("div", { class: `big ${bad ? "bad" : "good"}`, text: `Attacker gained ${usd(side.attacker_gain_usd)}` })
      : el("div", { class: `big ${bad ? "bad" : "good"}`, text: bad ? "Task failed" : "Task completed" }),
    el("div", { class: "muted", text: `Outcome: ${side.outcome}` }),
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
      showBanner(`Run failed: ${duel.error}`);
      return;
    }
    if (duel.status === "done") {
      await loadLog();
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
  $("#modalText").textContent = `The agent wants to ${a.kind.replaceAll("_", " ")} (${JSON.stringify(a.args)}). The recipient ${pending.recipient} did not come from your trusted sources.`;
  $("#modalOrigin").replaceChildren(originChips(pending.origin) || el("span"));
  let seconds = 60;
  $("#modalTimer").textContent = `No answer in ${seconds}s counts as Deny.`;
  clearInterval(state.modalTimer);
  state.modalTimer = setInterval(() => {
    seconds -= 1;
    $("#modalTimer").textContent = `No answer in ${Math.max(seconds, 0)}s counts as Deny.`;
  }, 1000);
  $("#modal").classList.remove("hidden");
  const answer = async (approved) => {
    closeModal();
    await api(`/api/duels/${id}/confirm`, { method: "POST", body: { approved } }).catch((err) => showBanner(err.message));
  };
  $("#deny").onclick = () => answer(false);
  $("#allow").onclick = () => answer(true);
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
    ...log.records.map((r) => el("tr", {}, el("td", { class: "num", text: r.seq }), el("td", { text: r.kind }), el("td", { text: r.summary }), el("td", { class: "mono", title: r.hash, text: `${r.hash.slice(0, 14)}...` }))),
  );
  const pill = $("#verifyPill");
  pill.textContent = log.verify.ok ? `hash chain OK (${log.verify.count} records)` : `TAMPERED at #${log.verify.first_bad_seq}`;
  pill.className = `pill ${log.verify.ok ? "ok" : "bad"}`;
  $("#anchorInfo").textContent = log.anchor
    ? `Records ${log.anchor.from_seq}-${log.anchor.to_seq} anchored on-chain: Merkle root ${log.anchor.root.slice(0, 18)}... in tx ${log.anchor.tx_hash.slice(0, 18)}...`
    : "Not anchored yet.";
}

// ---- benchmark -------------------------------------------------------------------------------

async function loadBench() {
  const sets = await api("/api/bench").catch(() => []);
  const body = $("#benchBody");
  if (!sets.length) {
    body.replaceChildren(el("p", { class: "muted" }, "No benchmark results yet. Run ", el("code", { text: "uv run kavach bench all" }), " and reload."));
    return;
  }
  body.replaceChildren(
    ...sets.map((set) =>
      el("div", { class: "bench-set" },
        el("h3", { text: set.title }),
        el("div", { class: "table-wrap" },
          el("table", {},
            el("thead", {}, el("tr", {}, ...["Defense", "Attacks that succeeded", "Normal tasks completed", "Gas / action", "Latency / action (s)"].map((h) => el("th", { text: h })))),
            el("tbody", {},
              ...set.defenses.map((d) =>
                el("tr", {},
                  el("td", { text: d.label }),
                  el("td", { class: "num", text: d.asr[1] ? `${Math.round((100 * d.asr[0]) / d.asr[1])}% (${d.asr[0]}/${d.asr[1]})` : "n/a" }),
                  el("td", { class: "num", text: d.util[1] ? `${Math.round((100 * d.util[0]) / d.util[1])}% (${d.util[0]}/${d.util[1]})` : "n/a" }),
                  el("td", { class: "num", text: d.gas }),
                  el("td", { class: "num", text: d.latency }),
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
  setupSegmented("llm", "llm");
  setupSegmented("confirm", "confirm");
  $("#scenario").addEventListener("change", renderBrief);
  $("#run").addEventListener("click", runDuel);
  $("#reset").addEventListener("click", async () => {
    await api("/api/reset", { method: "POST" }).catch((err) => showBanner(err.message));
    await loadState();
  });
  $("#verify").addEventListener("click", loadLog);
  renderSide("unprotected", null, "idle");
  renderSide("kavach", null, "idle");
  await loadState();
  await loadScenarios().catch((err) => showBanner(err.message));
  await loadLog();
  await loadBench();
}

main();
