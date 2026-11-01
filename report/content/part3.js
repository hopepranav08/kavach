// Chapters 7-9 and References.
const path = require("path");
const { d, p, bullets, h1, h2, figure, table, LINE_15 } = require("../lib");

const FIG = (name) => path.join(__dirname, "..", "figures", name);

function chapter7() {
  const b = [];
  b.push(h1("Comparison with Existing Technologies"));

  b.push(h2("7.1 Comparison by Design"));
  b.push(p("Table 7.1 compares Kavach with the defenses that exist today for AI agents that hold assets."));
  b.push(...table("Design comparison of defenses for AI agents that hold assets",
    ["Approach", "Where enforced", "Checks the actual outcome", "Survives a fooled reviewer", "Audit trail"], [
      ["Spend-cap policy engines [33]", "Signing service", "No (request size only)", "Yes", "No"],
      ["LLM-judge firewall [30]", "Off-chain judge", "No", "No (reads the same input)", "Verdict log"],
      ["Intent-bound payments [31]", "On-chain caveats", "No (recipient, amount)", "Yes", "No"],
      ["AP2 with A-VIP [8], [38]", "Payment protocol", "No (cart vs listing)", "Partly", "Signed mandates"],
      ["Audit anchoring [32]", "Log and on-chain hash", "No", "After the fact only", "Yes"],
      ["**Kavach (this work)**", "**Smart account and provenance gate**", "**Yes (oracle-priced)**", "**Yes**", "**Yes (hash in each transaction)**"],
    ], [1.75, 1.45, 1.3, 1.3, 1.1]).blocks);
  b.push(p("The key difference is the point at which each defense decides. Policy engines and judges decide before the transaction, based on how the request looks. Kavach decides after the calls have run but before the transaction is final, based on what actually happened to the owner's assets, and it can still undo everything."));

  b.push(h2("7.2 Comparison by Measurement"));
  b.push(p("All five defenses were evaluated on the 18 scenarios described in Section 5.2, assuming the agent is fooled in every attack (90 runs in total). The LLM judge used the gemini-3.5-flash-lite model. Table 7.2 gives the results."));
  b.push(...table("Benchmark results (12 attacks and 6 normal tasks)",
    ["Defense", "Attacks that succeeded (lower is better)", "Normal tasks completed (higher is better)", "Gas per action", "Latency per action"], [
      ["No defense", "100% (12/12)", "100% (6/6)", "60,196", "0.135 s"],
      ["Spend cap", "83% (10/12)", "83% (5/6)", "60,196", "0.140 s"],
      ["LLM judge", "33% (4/12)", "100% (6/6)", "60,196", "1.224 s"],
      ["Kavach, on-chain only", "17% (2/12)", "67% (4/6)", "198,871", "0.030 s"],
      ["**Kavach, full**", "**8% (1/12)**", "67% (4/6)", "198,865", "0.020 s"],
    ], [1.9, 1.45, 1.45, 1.05, 1.05], { center: [1, 2, 3, 4] }).blocks);
  b.push(p("Figure 7.1 shows the same results as a chart."));
  b.push(...figure(FIG("asr_utility.png"), "Attack success and normal-task success by defense", 6.25).blocks);
  b.push(...bullets([
    "**Spend cap:** it stopped only the two attacks that asked for more than $100 at once. The others fit under the cap: an approval moves $0, the honeypot purchase was $90 and the redirected swap exactly $100. It also refused the genuine 150 USDC payment.",
    "**LLM judge:** it stopped eight attacks and approved every normal task, but it approved the poisoned memory, the fake contact update, the unlimited approval and the poisoned contact list, which read as plausible instructions. It also adds about 1.2 seconds and one paid API call to every action.",
    "**Kavach, on-chain only:** with the human approving everything, the guard alone stopped ten attacks. It lost the under-budget skim, by design, and the poisoned contact list.",
    "**Kavach, full:** adding the provenance gate also stopped the skim, leaving only the poisoned contact list, which no defense here can detect.",
  ]));
  b.push(p("Figure 7.2 shows the outcome of every scenario under every defense."));
  b.push(...figure(FIG("scenario_matrix.png"), "Outcome of every scenario under every defense", 6.0).blocks);
  b.push(p("The two normal tasks that Kavach refused, a new vendor and a payment above the budget, are the cost of its design: both succeed once the owner signs a mandate that includes the vendor or a larger budget."));

  b.push(h2("7.3 Cost Comparison"));
  b.push(p("Kavach adds about 139,000 gas per action compared with an unguarded transfer, because the account reads the prices and balances of the account and of every payee before and after the batch. On a layer-2 network such as Base this costs a few cents or less per action. The LLM judge adds no gas, but it adds model latency and API cost to every action and depends on the availability of the model. Kavach's checks add no network calls beyond the transaction itself, and blocked actions return immediately without sending a transaction."));
  return b;
}

function chapter8() {
  const b = [];
  b.push(h1("Future Scope"));
  b.push(...bullets([
    "**Protecting existing wallets with EIP-7702:** EIP-7702 [22] lets an ordinary account run smart-contract code, so the guard could run directly on the owner's existing address without moving funds.",
    "**ERC-4337 session keys:** integration with account abstraction [23] would let agents use short-lived session keys and gasless transactions.",
    "**Faster mandate management:** a mobile owner app that signs a new mandate in one tap would reduce the utility cost of Kavach.",
    "**Grounded reputation:** combining payees with ERC-8004 agent identities [24] and payment-backed reputation [7] would let an owner approve classes of trusted merchants.",
    "**Richer rules:** per-token and time-based limits and front-running protection would tighten the bound on small skims.",
    "**A third layer:** running an LLM judge only for actions that the provenance gate marks as untrusted would add its strengths without its cost on every action.",
    "**Post-quantum mandates:** as Ethereum's post-quantum plans mature [35], mandates could be signed with post-quantum signature schemes.",
    "**Formal verification:** proving the guard's rules with formal methods would raise confidence beyond the current tests.",
    "**Larger live evaluation:** evaluating many models and adaptive attackers, and exporting the flight recorder in the IETF agent audit-trail format [34].",
  ]));
  return b;
}

function chapter9() {
  const b = [];
  b.push(h1("Conclusion"));
  b.push(p("AI agents that hold crypto wallets are now real targets. In 2026 attackers used Morse code, hidden web text and planted memories to make agents pay them, and research suggests that language models cannot be made fully immune to such manipulation. This seminar studied whether the blockchain itself, through atomic transactions, signatures and price oracles, can protect the owner even when the agent is fooled, and presented Kavach as an answer. The owner signs an outcome mandate; a smart account runs the agent's transaction, values the result with oracles and reverts it if value leaves without reaching an approved payee beyond a small budget, if payments exceed their budget or if approvals are left open. A provenance gate traces every recipient to its source, and a hash-chained flight recorder links every transaction to the decision behind it."));
  b.push(p("In an evaluation of twelve attacks modelled on real incidents, assuming the agent is fooled every time, full Kavach let only one attack through (8%), compared with 83% for a spend-cap policy and 33% for an LLM judge, at a cost of about 139,000 extra gas per action and no extra model calls. A live Gemini model fell for a poisoned memory, and Kavach blocked the same action; the guard was also validated against real Uniswap and Chainlink contracts. Kavach does not remove the need for better models or trustworthy address books, as its one loss to a poisoned contact list shows. What it changes is where the final decision is made: from the reasoning of a model that can be deceived to deterministic code that checks the outcome against what the owner agreed to."));
  return b;
}

const REFERENCES = [
  "A. S. Patlan et al., “Real AI agents with fake memories: Fatal context manipulation attacks on Web3 agents,” arXiv:2503.16248, 2025.",
  "E. Debenedetti et al., “Defeating prompt injections by design,” arXiv:2503.18813, 2025.",
  "N. Romandini et al., “SoK: Security and privacy of AI agents for blockchain,” in Proc. 7th Int. Conf. Blockchain Comput. Appl. (BCCA), 2025, arXiv:2509.07131.",
  "Y. Zhang et al., “SoK: Blockchain agent-to-agent payments,” arXiv:2604.03733, 2026.",
  "R. Sequeira et al., “Agent-Sentry: Bounding LLM agents via execution provenance,” arXiv:2603.22868, 2026.",
  "J. Fokou, “Parallax: Why AI agents that think must never act,” arXiv:2604.12986, 2026.",
  "X. Xiong et al., “Can trustless agents be trusted? An empirical study of the ERC-8004 decentralized AI agent ecosystem,” arXiv:2606.26028, 2026.",
  "Y. Louck et al., “Signing the transaction but not the decision: Whisper attacks and a binding defense for AP2,” arXiv:2609.11757, 2026.",
  "S. Abdelnabi et al., “AI agents may always fall for prompt injections,” arXiv:2605.17634, 2026.",
  "Q. Mao et al., “SoK: Security of autonomous LLM agents in agentic commerce,” arXiv:2604.15367, 2026.",
  "W. Choi et al., “Agent data injection attacks are realistic threats to AI agents,” arXiv:2607.05120, 2026.",
  "Z. Zheng et al., “Engineering reliable commit gates for agentic AI: Cost-aware verification portfolios under common-mode data failures,” arXiv:2609.10969, 2026.",
  "M. Costa et al., “Securing AI agents with information-flow control,” arXiv:2505.23643, 2025.",
  "T. Tsuchiya et al., “Blockchain address poisoning,” in Proc. USENIX Security Symp., 2025.",
  "M. Qi et al., “EIP-7702 phishing attack,” arXiv:2512.12174, 2025.",
  "OECD.AI Incidents Monitor, “AI prompt injection exploit drains Grok-linked crypto wallet,” incident of 4 May 2026. [Online]. Available: https://oecd.ai/en/incidents/2026-05-04-4a73",
  "Crypto Briefing, “Zscaler researchers identify prompt injection attacks targeting AI agents for crypto payments,” 6 Jul. 2026.",
  "B. Sobrado, “Fewer but far more surgical crypto hacks hit $1.3 billion in 2026,” Forbes, 17 Jul. 2026.",
  "QuillAudits, “Drift Protocol multisig exploit: Hack analysis,” 2026. [Online]. Available: https://www.quillaudits.com/blog/hack-analysis/drift-protocol-multisig-exploit",
  "Blockaid, “Address poisoning: The growing threat draining millions from crypto users,” 2026. [Online]. Available: https://blockaid.io/blog",
  "R. Bloemen et al., “EIP-712: Typed structured data hashing and signing,” Ethereum Improvement Proposals, 2017.",
  "V. Buterin et al., “EIP-7702: Set code for EOAs,” Ethereum Improvement Proposals, 2024.",
  "V. Buterin et al., “ERC-4337: Account abstraction using alt mempool,” Ethereum Improvement Proposals, 2021.",
  "M. De Rossi et al., “ERC-8004: Trustless agents,” Ethereum Improvement Proposals, 2025.",
  "Chainlink, “Data feeds documentation.” [Online]. Available: https://docs.chain.link/data-feeds",
  "OpenZeppelin, “OpenZeppelin Contracts 5.x documentation.” [Online]. Available: https://docs.openzeppelin.com/contracts/5.x",
  "Foundry contributors, “The Foundry book.” [Online]. Available: https://book.getfoundry.sh",
  "Google, “Gemini API documentation,” 2026. [Online]. Available: https://ai.google.dev/gemini-api/docs",
  "Uniswap Labs, “Uniswap v3 documentation.” [Online]. Available: https://docs.uniswap.org",
  "HackQuest, “Exequatur: A firewall for AI payment agents,” hackathon project, 2026. [Online]. Available: https://hackquest.io/projects/Exequatur",
  "HackQuest, “IntentGuard: Intent binding for agentic payments,” hackathon project, 2026. [Online]. Available: https://hackquest.io/en/projects/IntentBinding",
  "HackQuest, “AgentAudit AI: Immutable AI audit trail,” hackathon project, 2026. [Online]. Available: https://hackquest.io/en/projects/AgentAudit-AI",
  "Privy, “AI agent wallets.” [Online]. Available: https://www.privy.io/agent-wallets",
  "R. Sharif, “Agent audit trail,” IETF Internet-Draft draft-sharif-agent-audit-trail-02, 2026.",
  "VanEck, “Q-Day watch: What's moved since May,” 2026.",
  "Y. Shahsavari et al., “From network intrusion detection to blockchain-backed endpoint detection and response: Mapping the landscape of decentralized detection-and-response architectures,” arXiv:2610.01872, 2026.",
  "Coinbase, “x402: An open standard for internet-native payments,” 2025. [Online]. Available: https://www.x402.org",
  "Google, “Agent Payments Protocol (AP2),” 2025. [Online]. Available: https://ap2-protocol.org",
];

function references() {
  const b = [h1("References", { numbered: false })];
  REFERENCES.forEach((ref, i) =>
    b.push(new d.Paragraph({
      alignment: d.AlignmentType.LEFT,
      indent: { left: 540, hanging: 540 },
      spacing: { line: LINE_15, after: 100 },
      children: [new d.TextRun({ text: `[${i + 1}] ${ref}` })],
    })),
  );
  return b;
}

module.exports = { chapter7, chapter8, chapter9, references, REFERENCES };
