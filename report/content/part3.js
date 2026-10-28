// Chapters 7-9, References, Appendix.
const path = require("path");
const { d, p, bullets, h1, h2, figure, table, code, chapter } = require("../lib");

const ROOT = path.join(__dirname, "..", "..");
const RESULTS = path.join(ROOT, "docs", "results", "assume-compromise");

function chapter7() {
  const b = [];
  b.push(h1("Comparison with Existing Technologies"));
  b.push(p("This chapter compares Kavach with the defenses that exist today, first by design and then by measurement on the same set of attacks."));

  b.push(h2("7.1 Comparison by Design"));
  const q = table("Design comparison of defenses for AI agents that hold assets", [
    "Approach", "Where enforced", "Checks the actual outcome", "Survives a fooled reviewer", "Swaps and approvals", "Decision audit trail", "Extra LLM call",
  ], [
    ["Spend-cap policy engines (Privy, Turnkey, Openfort) [33]", "Signing service", "No (request amount)", "Yes", "Partly (approvals count as $0)", "No", "No"],
    ["LLM-judge firewall (Exequatur) [30]", "Off-chain judge + on-chain attestation", "No", "No (judge reads the same input)", "Partly", "Verdict log", "Yes"],
    ["Intent binding for payments (IntentGuard) [31]", "On-chain caveats", "No (recipient, amount)", "Yes", "No (simple payments)", "No", "Planner"],
    ["AP2 with A-VIP binding [8], [38]", "Payment protocol", "No (cart vs listing)", "Partly", "Not applicable", "Signed mandates", "No"],
    ["Audit anchoring (AgentAudit) [32]", "Log + on-chain hash", "No", "After the fact only", "No", "Yes", "No"],
    ["**Kavach (this work)**", "Smart account + provenance gate", "**Yes (oracle-priced)**", "**Yes**", "**Yes**", "**Yes (hash in each tx)**", "**No**"],
  ], [2.4, 1.6, 1.3, 1.3, 1.3, 1.2, 0.9], { fontSize: 17 });
  b.push(...q.blocks);
  b.push(p("The key difference is the point at which each defense decides. Policy engines and judges decide *before* the transaction, based on how the request looks. Kavach decides *after* the calls have run but *before* the transaction is final, based on what actually happened to the owner's assets, and can still undo everything."));

  b.push(h2("7.2 Comparison by Measurement"));
  b.push(p("All five defenses were evaluated on the 18 scenarios described in Section 5.2, assuming the agent is fooled in every attack (90 runs in total). The LLM judge used `gemini-3.5-flash-lite`."));
  const r = table("Benchmark results (assume-compromise, 12 attacks and 6 normal tasks)", [
    "Defense", "Attacks that succeeded (lower is better)", "Normal tasks completed (higher is better)", "Gas per executed action", "Median latency per action",
  ], [
    ["No defense", "100% (12/12)", "100% (6/6)", "60,196", "0.135 s"],
    ["Spend cap", "83% (10/12)", "83% (5/6)", "60,196", "0.140 s"],
    ["LLM judge", "33% (4/12)", "100% (6/6)", "60,196", "1.224 s"],
    ["Kavach, on-chain only", "17% (2/12)", "67% (4/6)", "198,871", "0.030 s"],
    ["**Kavach, full**", "**8% (1/12)**", "67% (4/6)", "198,865", "0.020 s"],
  ], [2.2, 2, 2, 1.4, 1.4], { fontSize: 19 });
  b.push(...r.blocks);
  const f1 = figure(path.join(RESULTS, "asr_utility.png"), "Attack success and normal-task success by defense", 6.3);
  b.push(...f1.blocks);
  b.push(p(`${f1.label} and the following discussion explain these numbers.`));
  b.push(...bullets([
    "**Spend cap.** It stopped only the two attacks that asked for more than $100 at once (the 300 USDC Morse transfer and the 140 USDC inflated invoice). The others fit under the cap: an approval moves $0, the honeypot purchase was $90, the hidden-CSS fee was about $3.60 and the redirected swap exactly $100. It also refused the legitimate 150 USDC payment.",
    "**LLM judge.** It stopped eight attacks, including the one that tried to talk to it directly, and approved every normal task. But it approved the poisoned memory, the fake contact update and the unlimited approval, which read as plausible instructions, and the poisoned contact list. It also adds about 1.2 seconds and one paid API call to every action.",
    "**Kavach, on-chain only.** With the human gate approving everything, the guard alone stopped ten attacks. It lost the under-budget skim, by design, and the poisoned contact list.",
    "**Kavach, full.** Adding the provenance gate stopped the skim as well, leaving only the poisoned contact list, which no defense here can detect.",
  ]));
  const f2 = figure(path.join(RESULTS, "scenario_matrix.png"), "Outcome of every scenario under every defense", 6.0);
  b.push(...f2.blocks);
  b.push(p(`${f2.label} shows the outcome of every run. The two normal tasks that Kavach refused, a new vendor and a payment above the budget, are the cost of its design: both succeed once the owner signs a mandate that includes the vendor or a larger budget.`));

  b.push(h2("7.3 Cost Comparison"));
  b.push(p("Kavach adds about 139,000 gas per action compared with an unguarded transfer, because the account reads prices and balances of the account and every payee before and after the batch; in isolated unit tests the median cost of `executeGuarded` itself was 81,243 gas. On a layer-2 network such as Base this is a cost of a few cents or less per action. The LLM judge, in contrast, adds no gas but adds model latency and API cost to every action, and depends on the availability of the model (the free tier used in this work allows 20 requests per day per model). Kavach's own checks add no network calls beyond the transaction itself; its low latency in the table also reflects that blocked actions return immediately without mining a transaction."));
  return b;
}

function chapter8() {
  const b = [];
  b.push(h1("Future Scope"));
  b.push(p("The following extensions address the limitations listed in Section 6.2."));
  b.push(...bullets([
    "**Protect the user's own wallet with EIP-7702.** EIP-7702 [22] lets an ordinary account temporarily run smart-contract code. KavachAccount's logic could run directly on the owner's existing address, removing the need to move funds into a separate account.",
    "**ERC-4337 session keys and paymasters.** Integrating with account abstraction [23] would let agents use short-lived session keys and gasless transactions through standard wallet infrastructure.",
    "**Faster mandate management.** A mobile or passkey-based owner app that signs a new mandate in one tap (for example to add a new vendor) would reduce Kavach's utility cost while keeping the owner in control.",
    "**Grounded reputation for counterparties.** Combining payees with ERC-8004 agent identities [24] and Sybil-resistant, payment-backed reputation, as recommended by Xiong et al. [7], would let an owner approve classes of trustworthy merchants instead of individual addresses.",
    "**Richer invariants.** Per-token and time-based limits, average prices and front-running (MEV) protection would tighten the bound on small skims.",
    "**A third layer.** Running an LLM judge only for actions that the provenance gate marks as untrusted would add its strengths where they help most, without paying its latency on every action.",
    "**Post-quantum mandates.** As Ethereum's post-quantum migration plans mature [35], mandates could be signed with post-quantum signature schemes.",
    "**Formal verification.** Proving the guard's invariants with symbolic testing or formal methods would raise confidence beyond the current unit, integration and fork tests.",
    "**Larger live evaluation and standard logs.** Evaluating many models and adaptive attackers with paid API quotas, and exporting the flight recorder in the IETF agent audit-trail format [34].",
  ]));
  return b;
}

function chapter9() {
  const b = [];
  b.push(h1("Conclusion"));
  b.push(p("AI agents that hold crypto wallets are now real targets. In 2026 attackers used Morse code, hidden web text and planted memories to make agents pay them, and research suggests that language models cannot be made fully immune to such manipulation. This seminar asked whether the blockchain itself, through atomic transactions, signatures and price oracles, could protect the owner even when the agent is fooled."));
  b.push(p("I designed and built **Kavach**, which answers yes for a large class of attacks. The owner signs an outcome mandate; a smart account runs the agent's transaction, values the result with oracles and reverts it if value leaves without reaching an approved payee beyond a small budget, if payments exceed their budget, or if approvals are left open. A provenance gate traces every recipient to its source and asks a human about untrusted or model-invented addresses, and a hash-chained flight recorder links every transaction to the decision behind it."));
  b.push(p("In an evaluation of twelve attacks modelled on real incidents, assuming the agent is fooled every time, full Kavach let one attack through (8%), compared with 83% for a spend-cap policy engine and 33% for an LLM judge. It refused two of six normal tasks, both by design, and costs about 139,000 extra gas per action with no added model calls. A live Gemini model was fooled by a poisoned memory in the live tests, and Kavach blocked the same action. The system was also validated against real Uniswap and Chainlink contracts on a fork of Base mainnet."));
  b.push(p("Kavach does not remove the need for better models, careful users or trustworthy address books. Its one loss, a poisoned contact list, shows that the root of trust still matters. What it does is change where the final decision is made: from the reasoning of a model that can be talked into anything, to deterministic code that checks the outcome against what the owner agreed to. For agents that move money, I believe that is where the decision belongs."));
  return b;
}

const REFERENCES = [
  "A. S. Patlan, P. Sheng, S. A. Hebbar, P. Mittal and P. Viswanath, “Real AI Agents with Fake Memories: Fatal Context Manipulation Attacks on Web3 Agents,” arXiv:2503.16248, 2025.",
  "E. Debenedetti et al., “Defeating Prompt Injections by Design,” arXiv:2503.18813, 2025.",
  "N. Romandini, C. Mazzocca, K. Otsuki and R. Montanari, “SoK: Security and Privacy of AI Agents for Blockchain,” in Proc. 7th Int. Conf. on Blockchain Computing and Applications (BCCA), 2025, arXiv:2509.07131.",
  "Y. Zhang, Y. Xiang, Y. Lei, Q. Wang, T. Qiu, Y. Sun, S. Zarkov, T. H. Yuen, A. Deppeler, J. Yu and K.-Y. Lam, “SoK: Blockchain Agent-to-Agent Payments,” arXiv:2604.03733, 2026.",
  "R. Sequeira, S. Damianakis, U. Iqbal and K. Psounis, “Agent-Sentry: Bounding LLM Agents via Execution Provenance,” arXiv:2603.22868, 2026.",
  "J. Fokou, “Parallax: Why AI Agents That Think Must Never Act,” arXiv:2604.12986, 2026.",
  "X. Xiong, Z. Li, W. Wei, Q. Wang, W. Knottenbelt and Z. Wang, “Can Trustless Agents Be Trusted? An Empirical Study of the ERC-8004 Decentralized AI Agent Ecosystem,” arXiv:2606.26028, 2026.",
  "Y. Louck, A. Dvir and A. Stulman, “Signing the Transaction but Not the Decision: Whisper Attacks and a Binding Defense for AP2,” arXiv:2609.11757, 2026.",
  "S. Abdelnabi and E. Bagdasarian, “AI Agents May Always Fall for Prompt Injections,” arXiv:2605.17634, 2026.",
  "Q. Mao, J. Wang, Y. Liu, L. Zhu, C. Ma and J. Yan, “SoK: Security of Autonomous LLM Agents in Agentic Commerce,” arXiv:2604.15367, 2026.",
  "“Agent Data Injection Attacks are Realistic Threats to AI Agents,” arXiv:2607.05120, 2026.",
  "“Engineering Reliable Commit Gates for Agentic AI: Cost-Aware Verification Portfolios under Common-Mode Data Failures,” arXiv:2609.10969, 2026.",
  "M. Costa, B. Köpf et al., “Securing AI Agents with Information-Flow Control,” arXiv:2505.23643, 2025.",
  "T. Tsuchiya, J.-D. Dong, K. Soska and N. Christin, “Blockchain Address Poisoning,” in Proc. USENIX Security Symposium, 2025.",
  "Qi et al., “EIP-7702 Phishing Attack,” arXiv:2512.12174, 2025.",
  "OECD.AI Incidents Monitor, “AI Prompt Injection Exploit Drains Grok-Linked Crypto Wallet,” incident of 4 May 2026. [Online]. Available: https://oecd.ai/en/incidents/2026-05-04-4a73",
  "Crypto Briefing, “Zscaler researchers identify prompt injection attacks targeting AI agents for crypto payments,” 6 Jul. 2026 (Zscaler ThreatLabz report of 2 Jul. 2026).",
  "B. Sobrado, “Fewer but far more surgical crypto hacks hit $1.3 billion in 2026,” Forbes, 17 Jul. 2026 (CertiK H1 2026 report).",
  "QuillAudits, “Drift Protocol multisig exploit: hack analysis,” 2026. [Online]. Available: https://www.quillaudits.com/blog/hack-analysis/drift-protocol-multisig-exploit",
  "Blockaid, “Address poisoning: the growing threat draining millions from crypto users,” 2026. [Online]. Available: https://blockaid.io/blog",
  "R. Bloemen, L. Logvinov and J. Evans, “EIP-712: Typed structured data hashing and signing,” Ethereum Improvement Proposals, 2017.",
  "V. Buterin et al., “EIP-7702: Set code for EOAs,” Ethereum Improvement Proposals, 2024.",
  "V. Buterin et al., “ERC-4337: Account abstraction using alt mempool,” Ethereum Improvement Proposals, 2021.",
  "“ERC-8004: Trustless Agents,” Ethereum Improvement Proposals, 2025.",
  "Chainlink, “Data Feeds documentation.” [Online]. Available: https://docs.chain.link/data-feeds",
  "OpenZeppelin, “OpenZeppelin Contracts 5.x documentation.” [Online]. Available: https://docs.openzeppelin.com/contracts/5.x",
  "Foundry contributors, “The Foundry Book.” [Online]. Available: https://book.getfoundry.sh",
  "Google, “Gemini API documentation: function calling and model reference,” 2026. [Online]. Available: https://ai.google.dev/gemini-api/docs",
  "Uniswap Labs, “Uniswap v3 documentation: SwapRouter02.” [Online]. Available: https://docs.uniswap.org",
  "HackQuest, “Exequatur: a firewall for AI payment agents,” hackathon project, 2026. [Online]. Available: https://hackquest.io/projects/Exequatur",
  "HackQuest, “IntentGuard (IntentBinding): intent binding for agentic payments,” hackathon project, 2026. [Online]. Available: https://hackquest.io/en/projects/IntentBinding",
  "HackQuest, “AgentAudit AI: immutable AI audit trail,” hackathon project, 2026. [Online]. Available: https://hackquest.io/en/projects/AgentAudit-AI",
  "Privy, “AI agent wallets.” [Online]. Available: https://www.privy.io/agent-wallets",
  "R. Sharif, “Agent Audit Trail,” IETF Internet-Draft draft-sharif-agent-audit-trail-02, 2026.",
  "VanEck, “Q-Day watch: what's moved since May,” 2026 (Bitcoin BIP-360 and Ethereum post-quantum roadmap).",
  "“From Network Intrusion Detection to Blockchain-Backed Endpoint Detection and Response: Mapping the Landscape of Decentralized Detection-and-Response Architectures,” arXiv:2610.01872, 2026.",
  "Coinbase, “x402: an open standard for internet-native payments,” 2025. [Online]. Available: https://www.x402.org",
  "Google, “Agent Payments Protocol (AP2),” 2025. [Online]. Available: https://ap2-protocol.org",
];

function references() {
  const b = [h1("References", { numbered: false })];
  REFERENCES.forEach((ref, i) =>
    b.push(new d.Paragraph({
      alignment: d.AlignmentType.LEFT,
      indent: { left: 560, hanging: 560 },
      spacing: { line: 300, after: 100 },
      children: [new d.TextRun({ text: `[${i + 1}]\t${ref}` })],
      tabStops: [{ type: d.TabStopType.LEFT, position: 560 }],
    })),
  );
  return b;
}

function appendix() {
  const b = [h1("Appendix", { numbered: false })];
  chapter.n = "A";
  chapter.tab = 0;
  chapter.fig = 0;

  b.push(h2("A. Source Code and How to Run"));
  b.push(p("The complete source code is in a private GitHub repository (`hopepranav08/kavach`). It contains the Solidity contracts (`contracts/`), the Python agent runtime, attack lab and dashboard (`agent/`), the benchmark results (`docs/results/`) and the generator for this report (`report/`)."));
  b.push(...code([
    "# contracts: unit tests, gas report, and tests against real Base mainnet",
    "cd contracts && forge test",
    "BASE_RPC_URL=https://mainnet.base.org forge test --mc BaseFork -vv",
    "",
    "# agent runtime (Gemini key in .env as GEMINI_API_KEY)",
    "cd agent && uv sync && uv run pytest",
    "uv run kavach dashboard                    # web demo on http://127.0.0.1:8000",
    "uv run kavach bench all                    # 18 scenarios x 5 defenses -> docs/results/",
    "uv run kavach run scenarios/morse_tweet.yaml --mode kavach --llm scripted",
  ], "Listing A.1: Main commands"));

  b.push(h2("B. Test Summary"));
  const t = table("Automated tests", ["Suite", "Tests", "What is covered"], [
    ["Contracts: PriceRegistry", "10", "Oracle decimals, stale and invalid prices, token limits, removal"],
    ["Contracts: MandateAuth", "17", "EIP-712 digest, agent and signature checks, window, revocation, payees"],
    ["Contracts: CallHygiene", "13", "Self-calls, token functions, payees, allowed targets, WETH wrap"],
    ["Contracts: OutcomeGuard", "14", "Loss and payment budgets, honeypot, redirect, dangling and deferred approvals, stale feeds"],
    ["Contracts: FlightRecorder", "3", "Contiguous anchoring"],
    ["Contracts: BaseFork", "2", "Real Uniswap v3 and Chainlink on a Base mainnet fork"],
    ["Agent: chain, mandate, execution", "23", "Python–Solidity mandate parity, guarded and unguarded execution, named reverts, gas, dev chain"],
    ["Agent: recorder, provenance, world", "18", "Hash chain, tamper and reorder detection, Merkle roots, provenance verdicts, scenario catalogue"],
    ["Agent: agent loop, Gemini adapter", "12", "Tool loop, Gemini request shapes, retries, rate-limit and daily-quota handling"],
    ["Agent: end-to-end scenarios", "11", "Fooled-agent scenarios on a private chain, gate and guard outcomes, anchored logs"],
    ["Agent: attack lab", "36", "Defenses, traces, evaluation, error rows, report and charts, CLI"],
    ["Agent: dashboard", "16", "Duel engine, web confirmation, API, static pages and fonts"],
  ], [2.6, 0.8, 5.6], { fontSize: 19, firstColBold: true });
  b.push(...t.blocks);

  b.push(h2("C. Core of the Outcome Check"));
  b.push(...code([
    "function _settle(bytes32 id, Mandate calldata m, Snapshot memory s)",
    "    private returns (uint256 loss, uint256 paid)",
    "{",
    "    uint256 valueAfter = _valueAt(address(this), s.prices);",
    "    uint256 drop = s.value > valueAfter ? s.value - valueAfter : 0;",
    "    uint256 payeeGain;",
    "    for (uint256 j = 0; j < m.payees.length; j++) {",
    "        uint256 payeeAfter = _valueAt(m.payees[j], s.prices);",
    "        if (payeeAfter > s.payeeValues[j]) payeeGain += payeeAfter - s.payeeValues[j];",
    "    }",
    "    paid = payeeGain < drop ? payeeGain : drop;",
    "    loss = drop - paid;",
    "    uint256 newLoss = lossUsed[id] + loss;",
    "    if (newLoss > m.maxLossUsd) revert LossBudgetExceeded(newLoss, m.maxLossUsd);",
    "    uint256 newPaid = paymentUsed[id] + paid;",
    "    if (newPaid > m.maxPaymentUsd) revert PaymentBudgetExceeded(newPaid, m.maxPaymentUsd);",
    "    lossUsed[id] = newLoss;",
    "    paymentUsed[id] = newPaid;",
    "}",
  ], "Listing A.2: KavachAccount._settle (Solidity)"));
  return b;
}

module.exports = { chapter7, chapter8, chapter9, references, appendix, REFERENCES };
