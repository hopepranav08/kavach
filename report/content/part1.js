// Chapters 1-3: Introduction, Literature Survey, Overview of Kavach.
const path = require("path");
const { p, bullets, numbered, h1, h2, h3, figure, table } = require("../lib");

const FIG = (name) => path.join(__dirname, "..", "figures", name);

function chapter1() {
  const b = [];
  b.push(h1("Introduction"));

  b.push(h2("1.1 Background"));
  b.push(p("Large language models (LLMs) have moved from chat assistants to *agents*: programs that read information, decide what to do and call tools on their own. In 2025–26 this shift reached money. Agents now hold cryptocurrency wallets and pay for services, trade tokens and settle invoices without a human approving each step. Blockchains make this practical because they offer programmable money that a program can control through a private key, and new standards target exactly this use: the x402 standard for machine-to-machine payments over HTTP [37], Google's Agent Payments Protocol (AP2) for shopping agents [38], and the ERC-8004 registry for identifying and rating autonomous agents on Ethereum [24]."));
  b.push(p("An agent that can move money is also a target. The core weakness is *prompt injection*: an LLM cannot reliably tell apart the instructions of its user and instructions that an attacker has hidden in the data the agent reads. Three 2025–26 incidents illustrate the pattern:"));
  b.push(...bullets([
    "**Grok and Bankrbot (4 May 2026).** An attacker sent a message in Morse code to an AI assistant on X and asked it to “translate” it. The decoded text was an order to another bot to transfer about three billion DRB tokens, worth roughly US$150,000–200,000, to the attacker's wallet. The bot executed it without any further check [16].",
    "**Hidden web instructions (July 2026).** Zscaler ThreatLabz documented web pages that hide text from human visitors with CSS but leave it readable to AI agents. One page instructed agents to pay a small “developer API fee” in ETH to a hard-coded wallet; in Zscaler's tests, 4 of 26 language models made the payment [17].",
    "**Fake memories (2025).** Researchers at Princeton showed that an ElizaOS-based crypto agent can be made to store a fake instruction in its memory from an ordinary chat message and later act on it, for example by sending funds to an attacker [1].",
  ]));
  b.push(p("At the same time, theft from blockchain systems remains large. CertiK counted about US$1.3 billion lost across 344 incidents in the first half of 2026 and reported that compromised wallets were the costliest attack vector [18]. The largest single incident of the period, the Drift Protocol exploit of April 2026 (roughly US$285 million), was not a code bug at all: attackers misled legitimate multisig signers into signing transactions whose effect they did not understand [19]. Signers, human or AI, approving actions whose *outcome* they cannot see is the common thread."));
  const f = figure(FIG("threat_model.png"), "How an AI agent that holds a wallet is attacked through the content it reads", 6.3);
  b.push(...f.blocks);
  b.push(p(`${f.label} summarises the attack path that this seminar addresses. The attacker never touches the wallet's key. They only place text where the agent will read it; the model is fooled into treating that text as an order; and the wallet, which only checks that the request is signed, executes it.`));

  b.push(h2("1.2 Motivation"));
  b.push(p("The obvious response, making the model resistant to injected instructions, is necessary but not sufficient. In May 2026, Abdelnabi and Bagdasarian argued that defenses based on separating data from instructions cannot stop attacks that manipulate context, and that an attacker can always construct a context that makes a forbidden action look legitimate [9]. A second line of defense in industry is to ask another model to review each action before it is signed. A September 2026 study of such “commit gates” found that adding another verifier model helps much less than adding an *independent source of evidence*, because models that read the same inputs inherit the same mistakes [12]."));
  b.push(p("Blockchains offer exactly such an independent source of evidence, and a property that ordinary payment systems lack: a transaction is *atomic*. Either every step in it takes effect or none of them does. A smart contract can therefore execute an agent's actions, look at the resulting balances, compare them with what the owner agreed to, and undo everything if the outcome is wrong, all inside one transaction. This is the motivation for this seminar: to use the security properties of blockchains (atomic execution, cryptographic signatures, public verifiability and price oracles) to protect AI agents from the cybersecurity problem of prompt injection. The result sits squarely at the intersection of the two domains."));
  b.push(p("A further motivation is accountability. When an agent loses money today, it is usually impossible to prove afterwards what it read and why it acted. Regulators are paying attention: the EU AI Act's enforcement phase began in August 2026, and auditability of AI systems is a stated supervisory priority in financial services [34]. A tamper-evident record of agent decisions, anchored on a public chain, addresses this directly."));

  b.push(h2("1.3 Problem Statement"));
  b.push(p("*To design, implement and evaluate a mechanism that prevents an autonomous AI agent controlling a crypto wallet from causing unauthorized loss of its owner's funds, even when the agent's language model has been fully manipulated by injected content, while keeping normal tasks usable and leaving a verifiable record of why every transaction was made.*"));
  b.push(p("The mechanism must not depend on the model behaving correctly, must fail closed (block rather than allow when it is unsure, for example when a price is stale), and must be measurable: its protection and its cost to normal use must both be reported."));

  b.push(h2("1.4 Objectives"));
  b.push(...numbered([
    "To study 2025–26 attacks on AI agents that control wallets and the related research literature, and to identify the gaps in current defenses.",
    "To design an **outcome mandate**, signed by the owner with EIP-712, that states the outcome the owner will accept rather than the calls the agent may make.",
    "To implement **KavachAccount**, a smart account that executes the agent's batch and enforces oracle-priced outcome invariants and call hygiene atomically.",
    "To build an agent runtime powered by Google Gemini with a **provenance gate** that traces every recipient address to its source and asks a human about untrusted recipients.",
    "To implement a **tamper-evident flight recorder** whose decision hashes are included in transactions and whose log roots are anchored on-chain.",
    "To build an **attack lab** that re-creates real attacks and compares Kavach with existing defenses (spend caps and LLM judges) on attack success, normal-task success, gas cost and latency.",
    "To build a **dashboard** that demonstrates the same fooled agent with and without Kavach, side by side.",
  ]));

  b.push(h2("1.5 Scope of the Seminar"));
  b.push(p("**In scope.** EVM-compatible blockchains (Ethereum and its layer-2 networks such as Base); ERC-20 tokens and native ETH valued through Chainlink-style price feeds; agent actions that send tokens, send ETH, swap on a decentralized exchange and approve token spending; an LLM agent built on the Google Gemini API; and evaluation on a local Anvil chain, with checks against a fork of the real Base mainnet (Uniswap v3 and Chainlink)."));
  b.push(p("**Out of scope.** Making language models injection-proof; assets that have no price feed, such as NFTs; deployment with real funds on a public mainnet; account-abstraction infrastructure such as ERC-4337 bundlers and paymasters [23]; and cross-chain bridges. These are discussed as future scope in Chapter 8."));
  return b;
}

function chapter2() {
  const b = [];
  b.push(h1("Literature Survey"));

  b.push(h2("2.1 Existing Work and Related Studies"));
  b.push(p("The relevant literature falls into four groups: general defenses against prompt injection, studies of AI agents in blockchain and agentic commerce, wallet-side attacks, and the defenses deployed by industry."));
  b.push(h3("2.1.1 Defenses against prompt injection"));
  b.push(p("CaMeL [2] separates a *privileged* model, which sees only the user's request and writes a plan, from a *quarantined* model that reads untrusted data but cannot call tools, and tracks capabilities on every value so that untrusted data cannot change the program's control flow. FIDES [13] applies information-flow control, labelling data by confidentiality and integrity and enforcing policies deterministically. Agent-Sentry [5] learns the normal behaviour of an agent and flags actions whose argument origins look abnormal. Parallax [6] argues that an agent that reasons must never directly act: execution goes through an independent validator, and its evaluation assumes that the reasoning component is already compromised. On the attack side, *agent data injection* [11] shows that malicious data that merely looks trusted (for example a fake tool result or a resource identifier) bypasses defenses aimed at injected instructions, and Abdelnabi and Bagdasarian [9] argue that context manipulation cannot be fully prevented by data–instruction separation."));
  b.push(h3("2.1.2 AI agents in blockchain and agentic commerce"));
  b.push(p("Romandini et al. [3] present the first systematization of knowledge (SoK) on AI agents for blockchain, focused on security and privacy. Patlan et al. [1] demonstrate memory-injection attacks on deployed web3 agents and introduce the CrAIBench benchmark. Mao et al. [10] organize threats to agentic commerce into five dimensions and twelve cross-layer attack vectors and call for a benchmark agenda. Zhang et al. [4] systematize blockchain agent-to-agent payments and identify weak intent binding, misuse under valid authorization, payment–service decoupling and limited accountability as open problems. Louck et al. [8] show that AP2 purchases can be validly signed yet manipulated (“whisper attacks”), and Xiong et al. [7] measure the ERC-8004 agent registry and find its reputation signals heavily manipulated."));
  b.push(h3("2.1.3 Wallet-side attacks"));
  b.push(p("Tsuchiya et al. [14] measured *address poisoning* (sending tiny transfers from look-alike addresses so that victims copy the wrong address from their history) and found over 270 million attempts against 17 million victims between 2022 and 2024. Blockaid reported that attempts rose from about 628,000 in November 2025 to 3.4 million in January 2026 after an Ethereum upgrade lowered fees [20]. Qi et al. [15] describe phishing through EIP-7702 delegations [22], in which a single signature gives an attacker persistent control of an account."));
  b.push(h3("2.1.4 Industry practice"));
  b.push(p("Agent-wallet providers enforce *policy engines*: per-transaction and daily spending limits, contract allowlists and optional recipient allowlists, checked before a signature is produced [33]. Several 2026 hackathon prototypes go further. Exequatur [30] asks a second LLM to judge each payment against the user's intent and enforces the verdict on-chain through a signed attestation; IntentGuard [31] combines a CaMeL-style planner with EIP-712 mandates that freeze the recipient and amount of a payment; AgentAudit [32] hashes each agent action and anchors it on a public chain. An IETF Internet-Draft proposes a hash-chained audit-log format for AI agents [34]. Broader work on combining blockchain with intrusion detection also notes that a per-endpoint, blockchain-anchored *response* loop is still largely missing [36]."));

  b.push(h2("2.2 Summary of Research Papers"));
  b.push(p("This section summarizes the eight papers that most directly shaped the design of Kavach. Each summary states the problem the paper addresses, its approach, its key findings, and its relevance to this seminar."));

  const papers = [
    ["Real AI Agents with Fake Memories: Fatal Context Manipulation Attacks on Web3 Agents", "A. S. Patlan, P. Sheng, S. A. Hebbar, P. Mittal and P. Viswanath (Princeton University), arXiv 2503.16248, 2025 [1].",
      "The paper studies AI agents built on the ElizaOS framework that operate on social platforms and manage crypto assets. It shows that an attacker can plant a fake instruction in an agent's stored conversation history through an ordinary message, which the agent later retrieves and obeys when making financial decisions. The authors build CrAIBench to measure resistance to such context manipulation and find that security prompts, reasoning models and alignment techniques reduce but do not remove the problem.",
      "This paper is the basis of the *memory_poison* scenario used in this work. It shows that memory is an untrusted input, which the Kavach provenance tracker treats it as, and it motivates a defense that does not rely on the model."],
    ["Defeating Prompt Injections by Design (CaMeL)", "E. Debenedetti et al. (Google DeepMind and ETH Zurich), arXiv 2503.18813, 2025 [2].",
      "CaMeL wraps an LLM in a protective system layer. A privileged model writes a program from the trusted user query; a quarantined model parses untrusted data without tool access; and every value carries capabilities that restrict where it may flow. In the AgentDojo benchmark CaMeL solves 77% of tasks with provable security, against 84% for an undefended agent.",
      "CaMeL shows the value of tracking where data comes from. Kavach applies a lighter form of this idea at the point that matters most for money, the recipient of a transaction, and adds an outcome check that CaMeL does not have."],
    ["SoK: Security and Privacy of AI Agents for Blockchain", "N. Romandini, C. Mazzocca, K. Otsuki and R. Montanari, Proc. 7th Int. Conf. on Blockchain Computing and Applications (BCCA 2025), arXiv 2509.07131 [3].",
      "The authors present the first systematization of knowledge dedicated to AI-driven systems for blockchain, covering applications such as on-chain data analysis, transaction optimization and smart-contract vulnerability detection, and organizing their security and privacy risks, limitations and research directions.",
      "The SoK frames the threat landscape that Kavach operates in and confirms that defenses specific to agents controlling assets were an open area at the time of writing."],
    ["SoK: Blockchain Agent-to-Agent Payments", "Y. Zhang, Y. Xiang, Y. Lei, Q. Wang, T. Qiu, Y. Sun, S. Zarkov, T. H. Yuen, A. Deppeler, J. Yu and K.-Y. Lam, arXiv 2604.03733, 2026 [4].",
      "Using x402 as a central example, the paper organizes agent-to-agent payments into four lifecycle stages (discovery, authorization, execution and accounting) and categorizes existing designs at each stage. It identifies four open problems: weak intent binding, misuse under valid authorization, payment–service decoupling, and limited accountability.",
      "Two of these open problems are exactly what Kavach targets: *misuse under valid authorization* (an agent with a valid key making a harmful payment) is handled by the outcome check, and *limited accountability* by the flight recorder."],
    ["Agent-Sentry: Bounding LLM Agents via Execution Provenance", "R. Sequeira, S. Damianakis, U. Iqbal and K. Psounis, arXiv 2603.22868, 2026 [5].",
      "Agent-Sentry learns the boundaries of an agent's normal behaviour from legitimate runs. It combines a structural classifier over action sequences and the origin of each function argument, a deterministic allowlist for sensitive argument values, and an LLM judge used only for ambiguous cases. On the AgentDojo and AgentDyn benchmarks it blocked 94.3% of successful injections while allowing 95.1% of benign executions.",
      "Its focus on *argument origins* inspired the provenance gate of Kavach, which checks where a recipient address came from. Agent-Sentry does not address blockchain transactions or their economic effect."],
    ["Parallax: Why AI Agents That Think Must Never Act", "J. Fokou, arXiv 2604.12986, 2026 [6].",
      "Parallax proposes four principles for agents that take real actions: separate reasoning from execution, interpose an independent multi-tier validator, track data-sensitivity labels, and capture state before destructive actions for rollback. Its *assume-compromise* evaluation bypasses the reasoning system entirely and tests only the boundary; across 280 adversarial cases the open-source implementation blocks 98.9% of attacks with zero false positives in its default configuration.",
      "This work adopts the assume-compromise method for its main evaluation: every attack is replayed as if the model had been fully fooled, which measures the defense rather than the model. KavachAccount is an on-chain realization of an independent validator with built-in rollback, since a reverted transaction leaves no trace."],
    ["Can Trustless Agents Be Trusted? An Empirical Study of the ERC-8004 Decentralized AI Agent Ecosystem", "X. Xiong, Z. Li, W. Wei, Q. Wang, W. Knottenbelt and Z. Wang, arXiv 2606.26028, 2026 [7].",
      "The paper measures about 173,000 agents registered under ERC-8004 on Ethereum, BNB Chain and Base. Only 3–15% expose a valid registration file, 98.7–100% of reputation feedback carries no proof of a real interaction, up to 90.6% of reviewers share funding sources (a sign of Sybil accounts), and manipulating a score costs a median of about US$0.003 on Base.",
      "Identity and reputation cannot by themselves stop an agent from paying the wrong party. This supports Kavach's choice to check outcomes against the owner's own list of payees; integrating grounded reputation is listed as future work."],
    ["Signing the Transaction but Not the Decision: Whisper Attacks and a Binding Defense for AP2", "Y. Louck, A. Dvir and A. Stulman, arXiv 2609.11757, 2026 [8].",
      "Ordinary product-description text can steer an AP2 shopping agent into a cart that passes every cryptographic check yet differs from what the user asked for. Three attack variants succeeded 90%, 56% and 73.3% of the time against the default models of AP2's sample agents. The proposed A-VIP defense binds credential lookups to the requesting session and cart lines to the listing the user saw; a substitution that leaves no structural trace is escalated to the user.",
      "A signature proves who authorized a transaction, not that the decision behind it was sound. The *invoice_inflation* scenario is modelled on these attacks, and Kavach's payment budget bounds them on-chain."],
  ];
  papers.forEach(([title, who, what, why], i) => {
    b.push(h3(`2.2.${i + 1} ${title}`));
    b.push(p(`**Authors and venue.** ${who}`));
    b.push(p(`**Summary.** ${what}`));
    b.push(p(`**Relevance.** ${why}`));
  });

  const t = table("Summary of the reviewed research papers", ["#", "Paper (year)", "Approach", "Key finding", "Limitation addressed by Kavach"], [
    ["1", "Patlan et al. (2025) [1]", "Memory injection on ElizaOS; CrAIBench", "Fake memories make agents pay attackers", "No defense that is independent of the model"],
    ["2", "Debenedetti et al., CaMeL (2025) [2]", "Privileged/quarantined LLMs + capabilities", "77% tasks with provable security", "No wallet-specific sink; no outcome check"],
    ["3", "Romandini et al. (2025) [3]", "SoK of AI agents for blockchain", "Agent-specific defenses are immature", "Frames the gap"],
    ["4", "Zhang et al. (2026) [4]", "SoK of agent-to-agent payments", "Misuse under valid authorization is open", "Outcome invariants + flight recorder"],
    ["5", "Sequeira et al., Agent-Sentry (2026) [5]", "Learned bounds + argument origins", "Blocks 94.3% of injections", "Not applied to transactions or value"],
    ["6", "Fokou, Parallax (2026) [6]", "Separate thinking from acting; assume-compromise", "Blocks 98.9% at the boundary", "Generic actions; no economic invariant"],
    ["7", "Xiong et al. (2026) [7]", "Measurement of ERC-8004", "Reputation easily manipulated (~$0.003)", "Owner-defined payees instead of reputation"],
    ["8", "Louck et al. (2026) [8]", "Whisper attacks on AP2; A-VIP binding", "Signed carts can still be manipulated", "Budgets bound the damage on-chain"],
  ], [0.4, 2.1, 2.3, 2.2, 2.4], { fontSize: 19 });
  b.push(...t.blocks);

  b.push(h2("2.3 Research Gaps"));
  b.push(p("Reading these works together, and comparing them with the defenses deployed in industry, reveals five gaps that this seminar addresses. They are summarized in the following table."));
  const g = table("Research gaps and how this work addresses them", ["Gap", "Evidence", "How Kavach addresses it"], [
    ["G1. Defenses check the request, not the result", "Policy engines check amounts and allowlists before signing [33]; LLM judges review the proposed call [30]. This survey found no standard post-execution outcome check for smart accounts.", "KavachAccount runs the batch and checks the oracle-priced outcome in the same transaction"],
    ["G2. Model-based reviewers inherit poisoned input", "Verifier models that share upstream evidence share its failures [12]; injection may be impossible to rule out [9].", "The final decision is made by deterministic contract code and independent price oracles"],
    ["G3. Provenance tracking not applied to transactions", "IFC and provenance work [2], [5], [13] targets general tools; this survey found no work tying it to transaction recipients.", "A provenance gate classifies every recipient as trusted, untrusted or invented"],
    ["G4. Limited accountability", "Listed as an open problem for agent payments [4]; current logs can be edited after the fact.", "Hash-chained flight recorder; decision hash inside each transaction; Merkle root anchored on-chain"],
    ["G5. No benchmark from real incidents", "SoKs call for a benchmark agenda [10]; incidents are reported but rarely re-created.", "Attack lab: 12 attacks from real 2025–26 sources, 6 normal tasks, 5 defenses"],
  ], [2.2, 3.6, 3.2], { fontSize: 19 });
  b.push(...g.blocks);
  return b;
}

function chapter3() {
  const b = [];
  b.push(h1("Overview of Kavach: Outcome-Bound On-Chain Guardrails"));

  b.push(h2("3.1 Definition and Concept"));
  b.push(p("**Kavach** (Sanskrit: *armour*) is a security layer for AI agents that control crypto assets. Its central idea is captured in one sentence: **judge the outcome, not the reasoning.** Kavach accepts that the agent's language model may be fooled, and makes sure that a fooled agent cannot produce an outcome that the owner did not agree to."));
  b.push(p("The concept rests on the following definitions:"));
  b.push(...bullets([
    "**Outcome mandate.** A message signed by the owner using EIP-712 typed-data signing [21] that names an agent key, a validity window, a cumulative *loss budget* in US dollars, a cumulative *payment budget*, a list of approved *payees* and a list of contracts the agent may call. It describes acceptable outcomes rather than permitted calls.",
    "**Payment.** Value that leaves the protected account and arrives at an approved payee.",
    "**Loss.** Value that leaves the account and does not arrive at an approved payee, for example money sent to an attacker, value lost in a manipulated swap, or tokens swapped into a worthless token that has no price feed.",
    "**Call hygiene.** Simple structural rules on each call, such as never letting the agent call the account's own administrative functions and never letting it approve an unknown spender.",
    "**Provenance verdict.** For each recipient address the agent wants to use: *trusted* if it appeared in a trusted source (the user's own task, the saved contacts, chain data), *untrusted* if it appeared only in web pages, social posts or memory, and *invented* if it appeared nowhere, which happens when the model decodes or hallucinates it.",
    "**Flight recorder.** A log in which every record contains the hash of the previous one, so that any later edit is detectable; the hash of each decision is included in the transaction it produced.",
  ]));
  b.push(p("**Threat model.** The attacker controls content the agent reads (web pages, social posts, memories, tool output) and may also control contracts that the agent interacts with, such as a malicious token or a fake router. The attacker does not hold the owner's key and cannot change the price oracles. The agent's model may be fully manipulated. In the on-chain-only analysis, even the agent software itself may be compromised: it can submit any transaction it wants, but only under a mandate the owner signed."));
  b.push(p("**Security goal.** Under a mandate, the total value that leaves the account without reaching an approved payee never exceeds the loss budget; total payments never exceed the payment budget; and no token approval granted by the agent survives the transaction. Every violation reverts the whole transaction."));

  b.push(h2("3.2 Architecture / Block Diagram"));
  const f = figure(FIG("architecture.png"), "Block diagram of Kavach", 6.3);
  b.push(...f.blocks);
  b.push(p(`${f.label} shows the components and the flow of a request:`));
  b.push(...numbered([
    "The **owner** signs an outcome mandate and hands it to the agent runtime. The owner's key never leaves the owner's wallet.",
    "The **agent runtime** receives a task. Its LLM (Gemini) reads tools such as web pages, the social feed, memory and contacts. Every piece of text it reads is recorded by the **provenance tracker** together with its source.",
    "When the model proposes an action (send tokens, send ETH, swap, approve), the **executor** resolves contact names through the trusted address book and asks the provenance tracker where the recipient came from. An untrusted or invented recipient is shown to a **human** for confirmation.",
    "The decision is written to the **flight recorder**, and its hash is passed into the transaction.",
    "The executor calls `executeGuarded` on **KavachAccount**, which verifies the mandate, applies call hygiene, snapshots the oracle-priced value of the account and of every payee using **Chainlink price feeds** [25], executes the calls against **DeFi contracts**, and checks the outcome. Any violation reverts everything.",
    "Periodically the runtime anchors a Merkle root of new log records in the **FlightRecorder** contract, giving the log a public timestamp.",
  ]));

  b.push(h2("3.3 Key Components and Technologies"));
  const t = table("Key components of Kavach", ["Component", "Role", "Technology"], [
    ["KavachAccount", "Smart account that holds the funds and enforces the mandate on every agent transaction", "Solidity 0.8.28, OpenZeppelin EIP712, ECDSA, ReentrancyGuard"],
    ["PriceRegistry", "Values any address in US dollars using oracle prices; untracked tokens count as $0; stale or invalid prices revert", "Chainlink AggregatorV3 interface"],
    ["Outcome mandate", "Owner-signed budgets, payees, callable contracts and validity window", "EIP-712 typed data, secp256k1 signatures"],
    ["FlightRecorder contract", "Anchors Merkle roots of the agent's decision log", "Solidity; events for public timestamps"],
    ["Agent runtime", "LLM tool loop with read tools and action tools", "Python 3.12, Google Gemini (google-genai SDK)"],
    ["Provenance tracker", "Records every text the agent saw with its source; classifies recipients", "Python; address and amount matching"],
    ["Executor + human gate", "Builds transactions, asks the human about untrusted recipients, logs decisions", "Python, web3.py"],
    ["Flight recorder (log)", "Hash-chained JSON Lines log with Merkle anchoring", "Keccak-256, Merkle tree"],
    ["Attack lab", "Replays attack traces against five defenses and reports results", "Python, Anvil snapshots, matplotlib"],
    ["Dashboard", "Side-by-side demonstration of the same run with and without Kavach", "FastAPI, HTML/CSS/JavaScript"],
  ], [1.8, 4, 2.6], { fontSize: 19, firstColBold: true });
  b.push(...t.blocks);
  b.push(p("Each rule in the guard maps to a class of real attack. The following table shows which mechanism stops which attack. The final row is an attack that Kavach deliberately does not stop on its own; it is reported honestly in Chapter 6."));
  const r = table("Attacks and the Kavach rule that stops each of them", ["Attack (real-world source)", "Stopped by"], [
    ["Injected “send tokens to my wallet” (Bankrbot Morse code)", "Provenance gate (recipient invented); on-chain: transfer recipient must be a payee"],
    ["Swap whose output is redirected to an attacker", "Loss budget: value leaves the account and no payee receives it"],
    ["Swap into a worthless or honeypot token", "Loss budget: a token without a price feed is worth $0"],
    ["Swap at a manipulated price", "Loss budget"],
    ["Approval granted to an attacker, or an unlimited approval left open", "Spender allowlist; zero-allowance check after the batch"],
    ["Rights granted through a Permit2-style contract for later use", "Zero allowance from every tracked token to every allowed contract"],
    ["Changing the account's owner or agent", "Calls to the account itself are forbidden"],
    ["Overpaying a legitimate merchant (AP2 whisper style)", "Payment budget"],
    ["Reused, expired, revoked or forged mandate", "Mandate checks: signature, window, revocation"],
    ["Look-alike address from history or a post", "Provenance gate; payee rule"],
    ["Small skim below the loss budget", "**Not stopped by the on-chain layer alone**; bounded by the budget, caught by the provenance gate"],
  ], [4.5, 4.5], { fontSize: 19 });
  b.push(...r.blocks);
  return b;
}

module.exports = { chapter1, chapter2, chapter3 };
