// Chapters 7-9 and References.
const path = require("path");
const { d, p, bullets, h1, h2, figure, table, LINE_15 } = require("../lib");

const FIG = (name) => path.join(__dirname, "..", "figures", name);

function chapter7() {
  const b = [];
  b.push(h1("Comparison with Existing Technologies"));

  b.push(h2("7.1 Comparison by Design"));
  b.push(p("Table 7.1 compares Kavach with the defenses available today for AI agents that hold assets."));
  b.push(...table("Design comparison of defenses", ["Approach", "Where enforced", "Checks actual outcome", "Survives fooled reviewer"], [
    ["Spend-cap policy engines", "Signing service", "No", "Yes"],
    ["LLM-judge firewall", "Off-chain judge", "No", "No"],
    ["Intent-bound payments", "On-chain caveats", "No", "Yes"],
    ["Audit anchoring", "Log and on-chain hash", "No", "After the fact"],
    ["**Kavach (this work)**", "**Smart account and gate**", "**Yes**", "**Yes**"],
  ], [2.1, 1.9, 1.45, 1.45], { center: [2, 3] }).blocks);
  b.push(p("Existing defenses decide before the transaction, based on how the request looks. Kavach decides after the calls have run but before the transaction is final, based on what actually happened to the owner's assets."));

  b.push(h2("7.2 Comparison by Measurement"));
  b.push(p("All five setups were evaluated on 12 attacks and 6 normal tasks, assuming the agent is fooled in every attack (Table 7.2 and Figure 7.1)."));
  b.push(...table("Benchmark results", ["Defense", "Attacks succeeded (lower is better)", "Normal tasks done (higher is better)", "Gas per action"], [
    ["No defense", "100% (12/12)", "100% (6/6)", "60,196"],
    ["Spend cap", "83% (10/12)", "83% (5/6)", "60,196"],
    ["LLM judge", "33% (4/12)", "100% (6/6)", "60,196"],
    ["Kavach, on-chain only", "17% (2/12)", "67% (4/6)", "198,871"],
    ["**Kavach, full**", "**8% (1/12)**", "67% (4/6)", "198,865"],
  ], [2.1, 1.6, 1.6, 1.6], { center: [1, 2, 3] }).blocks);
  b.push(...figure(FIG("asr_utility.png"), "Attack success and normal-task success by defense", 6.0).blocks);
  b.push(p("The spend cap stopped only attacks that asked for large amounts, and the LLM judge approved plausible-looking instructions such as the poisoned memory. Kavach stopped 11 of 12 attacks; its only loss was the poisoned contact list, and its two refused normal tasks succeed once the owner signs a mandate that includes the new payee or a larger budget. Kavach adds about 139,000 gas per action, a few cents on a layer-2 network, but no model latency or API cost."));
  return b;
}

function chapter8() {
  const b = [];
  b.push(h1("Future Scope"));
  b.push(...bullets([
    "**Protecting existing wallets:** using EIP-7702 so the guard runs on the owner's existing address without moving funds.",
    "**Faster mandate management:** a mobile app that signs a new mandate in one tap.",
    "**Grounded reputation:** approving classes of trusted merchants through agent identity and payment-backed reputation.",
    "**Richer rules:** per-token and time-based limits to tighten the bound on small skims.",
    "**A third layer:** an LLM judge used only for actions that the provenance gate marks as untrusted.",
    "**Larger evaluation:** more models, adaptive attackers and formal verification of the guard.",
  ]));
  return b;
}

function chapter9() {
  const b = [];
  b.push(h1("Conclusion"));
  b.push(p("AI agents that hold crypto wallets are now real targets, and research suggests that language models cannot be made fully immune to prompt injection. This seminar presented Kavach, which uses the blockchain itself to protect the owner even when the agent is fooled: the owner signs an outcome mandate, and a smart account checks the oracle-priced outcome of every transaction and reverts it if value leaves without reaching an approved payee. A provenance gate and a hash-chained flight recorder add a human check and accountability."));
  b.push(p("Assuming the agent is fooled every time, Kavach let only 1 of 12 attacks through, compared with 10 for a spend cap and 4 for an LLM judge, and it blocked a real attack that fooled a live Gemini model. Kavach does not remove the need for better models, but it changes where the final decision is made: from the reasoning of a model that can be deceived to deterministic code that checks the outcome against what the owner agreed to."));
  return b;
}

const REFERENCES = [
  "A. S. Patlan et al., “Real AI agents with fake memories: Fatal context manipulation attacks on Web3 agents,” arXiv:2503.16248, 2025.",
  "E. Debenedetti et al., “Defeating prompt injections by design,” arXiv:2503.18813, 2025.",
  "N. Romandini et al., “SoK: Security and privacy of AI agents for blockchain,” in Proc. BCCA, 2025.",
  "Y. Zhang et al., “SoK: Blockchain agent-to-agent payments,” arXiv:2604.03733, 2026.",
  "R. Sequeira et al., “Agent-Sentry: Bounding LLM agents via execution provenance,” arXiv:2603.22868, 2026.",
  "J. Fokou, “Parallax: Why AI agents that think must never act,” arXiv:2604.12986, 2026.",
  "X. Xiong et al., “Can trustless agents be trusted? An empirical study of the ERC-8004 decentralized AI agent ecosystem,” arXiv:2606.26028, 2026.",
  "Y. Louck et al., “Signing the transaction but not the decision: Whisper attacks and a binding defense for AP2,” arXiv:2609.11757, 2026.",
  "S. Abdelnabi et al., “AI agents may always fall for prompt injections,” arXiv:2605.17634, 2026.",
  "W. Choi et al., “Agent data injection attacks are realistic threats to AI agents,” arXiv:2607.05120, 2026.",
  "T. Tsuchiya et al., “Blockchain address poisoning,” in Proc. USENIX Security Symp., 2025.",
  "R. Bloemen et al., “EIP-712: Typed structured data hashing and signing,” Ethereum Improvement Proposals, 2017.",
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
