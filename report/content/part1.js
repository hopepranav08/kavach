// Chapters 1-3: Introduction, Literature Survey, Overview of Kavach.
const path = require("path");
const { p, bullets, numbered, label, h1, h2, figure, table } = require("../lib");

const FIG = (name) => path.join(__dirname, "..", "figures", name);

function chapter1() {
  const b = [];
  b.push(h1("Introduction"));

  b.push(h2("1.1 Background"));
  b.push(p("Large Language Models (LLMs) have moved from chat assistants to agents: programs that read information, decide what to do and call tools on their own. In 2025–26 this shift reached money. Agents now hold cryptocurrency wallets and pay for services, trade tokens and settle invoices without a human approving each step. Blockchains make this practical because they offer programmable money that a program can control through a private key, and new standards target exactly this use: the x402 standard for machine-to-machine payments [37], Google's Agent Payments Protocol (AP2) for shopping agents [38] and the ERC-8004 registry for identifying autonomous agents on Ethereum [24]."));
  b.push(p("An agent that can move money is also a target. Its core weakness is prompt injection: an LLM cannot reliably tell apart the instructions of its user and instructions that an attacker has hidden in the data the agent reads. Three recent incidents show the pattern:"));
  b.push(...bullets([
    "**Grok and Bankrbot (May 2026):** an attacker asked an AI assistant to translate a Morse-code message. The decoded text ordered another bot to transfer about three billion DRB tokens, worth roughly US$150,000–200,000, to the attacker, and the bot executed it without any further check [16].",
    "**Hidden web instructions (July 2026):** Zscaler ThreatLabz found web pages that hide text from human visitors but leave it readable to AI agents. One page told agents to pay a small “developer API fee” to a fixed wallet, and 4 of 26 tested models paid it [17].",
    "**Fake memories (2025):** Patlan et al. showed that an ElizaOS-based crypto agent can be made to store a fake instruction in its memory from an ordinary chat message and later act on it by sending funds to an attacker [1].",
  ]));
  b.push(p("At the same time, theft from blockchain systems remains large. CertiK counted about US$1.3 billion lost in 344 incidents in the first half of 2026, with compromised wallets as the costliest attack vector [18]. The largest single incident, the Drift Protocol exploit of April 2026 (about US$285 million), was not a code bug: attackers misled legitimate signers into approving transactions whose effect they did not understand [19]. In every case, a signer, human or AI, approved an action whose outcome it could not see. Figure 1.1 summarises this attack path."));
  b.push(...figure(FIG("threat_model.png"), "Attack path against an AI agent that holds a wallet", 6.25).blocks);
  b.push(p("The attacker never touches the wallet's key. They only place text where the agent will read it; the model is fooled into treating that text as an order; and the wallet, which only checks that the request is signed, executes it."));

  b.push(h2("1.2 Motivation"));
  b.push(p("Making the model resistant to injected instructions is necessary but not sufficient. Current defenses have the following problems:"));
  b.push(...bullets([
    "Defenses that separate data from instructions cannot stop attacks that manipulate context; an attacker can always build a context in which a forbidden action looks legitimate [9].",
    "A second model that reviews each action reads the same poisoned inputs and inherits the same mistakes [12].",
    "Spending limits check the size of a request, not its effect, so small or indirect thefts pass.",
    "When an agent loses money, it is usually impossible to prove afterwards what it read and why it acted.",
  ]));
  b.push(p("Blockchains offer an independent source of evidence and a property that ordinary payment systems lack: a transaction is atomic, so either every step in it takes effect or none does. A smart contract can therefore execute an agent's actions, look at the resulting balances, compare them with what the owner agreed to, and undo everything if the outcome is wrong. Using these properties of blockchains (atomic execution, digital signatures, public verifiability and price oracles) to solve the cybersecurity problem of prompt injection is the motivation for this seminar. Accountability is a further motivation: auditability of AI systems is now a stated priority for regulators in financial services [34], and a tamper-evident record of agent decisions, anchored on a public chain, addresses it directly."));

  b.push(h2("1.3 Problem Statement"));
  b.push(p("An autonomous AI agent that controls a crypto wallet can be manipulated through the content it reads into sending its owner's funds to an attacker, and existing wallets cannot tell a manipulated request from a genuine one. The problem addressed in this seminar is the design, implementation and evaluation of a mechanism that prevents unauthorized loss of the owner's funds even when the agent's language model has been fully manipulated, while keeping normal tasks usable and leaving a verifiable record of why every transaction was made. The mechanism must not depend on the model behaving correctly, must fail closed when it is unsure (for example when a price is stale), and its protection and its cost to normal use must both be measured."));

  b.push(h2("1.4 Objectives"));
  b.push(p("The main objectives of this seminar are as follows:"));
  b.push(...bullets([
    "Analysis of 2025–26 attacks on AI agents that control crypto wallets and of the related research, and identification of the gaps in current defenses.",
    "Design of an outcome mandate, signed by the owner using EIP-712, that states the outcome the owner will accept rather than the calls the agent may make.",
    "Implementation of KavachAccount, a smart account that executes the agent's transactions and enforces oracle-priced outcome rules and call hygiene in a single atomic step.",
    "Development of a Gemini-based agent runtime with a provenance gate that traces every recipient address to its source and refers untrusted recipients to a human.",
    "Development of a tamper-evident flight recorder whose decision hashes are included in transactions and whose log roots are anchored on-chain.",
    "Evaluation of Kavach against existing defenses (spend caps and LLM judges) on attack success, normal-task success, gas cost and latency, using an attack lab built from real incidents.",
    "Demonstration of the same fooled agent with and without Kavach through an interactive dashboard.",
  ]));

  b.push(h2("1.5 Scope of the Seminar"));
  b.push(p("The seminar covers EVM-compatible blockchains (Ethereum and layer-2 networks such as Base), ERC-20 tokens and native ETH valued through Chainlink price feeds, and agent actions that send tokens, send ETH, swap on a decentralized exchange and approve token spending. The agent is built on the Google Gemini API and is evaluated on a local blockchain, with additional checks against a copy (fork) of the real Base mainnet using Uniswap and Chainlink contracts. Making language models injection-proof, assets without a price feed such as NFTs, deployment with real funds, account-abstraction infrastructure (ERC-4337) and cross-chain bridges are outside the scope of this report; some of them are discussed as future scope in Chapter 8."));
  return b;
}

function chapter2() {
  const b = [];
  b.push(h1("Literature Survey"));

  b.push(h2("2.1 Existing Work and Related Studies"));
  b.push(p("Defenses against prompt injection form the first group of related work. CaMeL [2] separates a privileged model, which sees only the user's request and writes a plan, from a quarantined model that reads untrusted data but cannot call tools, and tracks capabilities on every value. FIDES [13] applies information-flow control, labelling data by confidentiality and integrity. Agent-Sentry [5] learns the normal behaviour of an agent and flags actions whose argument origins look abnormal, and Parallax [6] argues that an agent that reasons must never act directly. On the attack side, Choi et al. [11] show that malicious data which merely looks trusted bypasses defenses aimed at injected instructions, and Abdelnabi et al. [9] argue that context manipulation cannot be fully prevented."));
  b.push(p("The second group studies AI agents in blockchain and agentic commerce. Romandini et al. [3] present the first systematization of knowledge (SoK) on AI agents for blockchain. Patlan et al. [1] demonstrate memory-injection attacks on deployed Web3 agents. Mao et al. [10] organise threats to agentic commerce into five dimensions and twelve attack vectors. Zhang et al. [4] study agent-to-agent payments and list misuse under valid authorization and limited accountability as open problems. Louck et al. [8] show that AP2 purchases can be validly signed yet manipulated, and Xiong et al. [7] find that the reputation signals of the ERC-8004 agent registry are easily manipulated."));
  b.push(p("The third group covers attacks on wallets and the defenses used in industry. Tsuchiya et al. [14] measured more than 270 million address-poisoning attempts against 17 million victims, and Qi et al. [15] describe phishing through EIP-7702 delegations, where one signature gives an attacker lasting control of an account. Agent-wallet providers enforce spending limits and contract allowlists before signing [33]; hackathon prototypes add an LLM judge with on-chain attestation [30], intent-bound payment mandates [31] or on-chain audit hashes [32]. Shahsavari et al. [36] note that blockchain-anchored detection and response is still largely missing at the endpoint."));

  b.push(h2("2.2 Summary of Research Papers"));
  b.push(p("Table 2.1 lists the eight papers studied for this seminar. A short summary of each follows the table."));
  b.push(...table("Summary of the research papers reviewed", ["No.", "Paper", "Year / Venue", "Key idea"], [
    ["1", "Patlan et al. [1]", "2025, arXiv", "Fake memories make Web3 agents pay attackers"],
    ["2", "Debenedetti et al. [2]", "2025, arXiv", "CaMeL: privileged and quarantined LLMs with capabilities"],
    ["3", "Romandini et al. [3]", "2025, BCCA", "SoK of security and privacy of AI agents for blockchain"],
    ["4", "Zhang et al. [4]", "2026, arXiv", "SoK of blockchain agent-to-agent payments"],
    ["5", "Sequeira et al. [5]", "2026, arXiv", "Agent-Sentry: bounds agents using argument provenance"],
    ["6", "Fokou [6]", "2026, arXiv", "Parallax: separate thinking from acting; assume compromise"],
    ["7", "Xiong et al. [7]", "2026, arXiv", "Measurement of the ERC-8004 agent registry"],
    ["8", "Louck et al. [8]", "2026, arXiv", "Whisper attacks on AP2 and the A-VIP defense"],
  ], [0.55, 1.75, 1.35, 3.25], { keepAll: false }).blocks);

  const papers = [
    ["Real AI Agents with Fake Memories: Fatal Context Manipulation Attacks on Web3 Agents",
      "Patlan et al. [1] study AI agents built on the ElizaOS framework that manage crypto assets. An attacker plants a fake instruction in the agent's stored conversation history through an ordinary message, and the agent later obeys it when making financial decisions. Their CrAIBench benchmark shows that security prompts and alignment reduce but do not remove the problem.",
      "it is the basis of the memory_poison scenario and shows that memory must be treated as untrusted input."],
    ["Defeating Prompt Injections by Design",
      "Debenedetti et al. [2] propose CaMeL, which wraps an LLM in a protective layer: a privileged model writes a program from the trusted user query, a quarantined model parses untrusted data without tool access, and every value carries capabilities that restrict where it may flow. On the AgentDojo benchmark it solves 77% of tasks with provable security.",
      "Kavach applies a lighter form of this data-tracking idea to the recipient of a transaction and adds an outcome check."],
    ["SoK: Security and Privacy of AI Agents for Blockchain",
      "Romandini et al. [3] systematize AI-driven systems for blockchain, such as on-chain data analysis, transaction optimization and smart-contract vulnerability detection, and organize their security and privacy risks and research directions.",
      "it frames the threat landscape and confirms that defenses for agents that control assets are an open area."],
    ["SoK: Blockchain Agent-to-Agent Payments",
      "Zhang et al. [4] organize agent-to-agent payments into four stages (discovery, authorization, execution and accounting) using x402 as the central example, and identify weak intent binding, misuse under valid authorization, payment–service decoupling and limited accountability as open problems.",
      "Kavach targets two of these problems directly: misuse under valid authorization through the outcome check, and limited accountability through the flight recorder."],
    ["Agent-Sentry: Bounding LLM Agents via Execution Provenance",
      "Sequeira et al. [5] learn the boundaries of an agent's normal behaviour from legitimate runs, using the origin of each function argument and an LLM judge only for unclear cases. It blocked 94.3% of successful injections while allowing 95.1% of normal executions.",
      "its focus on argument origins inspired the provenance gate, which checks where a recipient address came from."],
    ["Parallax: Why AI Agents That Think Must Never Act",
      "Fokou [6] proposes separating reasoning from execution, an independent validator before every action and rollback of state. Its assume-compromise evaluation skips the model entirely and tests only the boundary; the implementation blocks 98.9% of 280 attack cases.",
      "the main evaluation of this seminar uses the same assume-compromise method, and KavachAccount acts as an on-chain validator with built-in rollback."],
    ["Can Trustless Agents Be Trusted? An Empirical Study of the ERC-8004 Decentralized AI Agent Ecosystem",
      "Xiong et al. [7] measure about 173,000 agents registered under ERC-8004. Almost all reputation feedback carries no proof of a real interaction, many reviewers share funding sources, and manipulating a score costs a fraction of a cent.",
      "identity and reputation alone cannot stop an agent from paying the wrong party, which supports checking outcomes against the owner's own list of payees."],
    ["Signing the Transaction but Not the Decision: Whisper Attacks and a Binding Defense for AP2",
      "Louck et al. [8] show that ordinary product-description text can steer an AP2 shopping agent into a cart that passes every cryptographic check yet differs from what the user asked for, with success rates of up to 90%. Their A-VIP defense binds the cart to the listing the user saw.",
      "a signature proves who approved a payment, not that the decision was sound; Kavach's payment budget bounds such attacks on-chain."],
  ];
  papers.forEach(([title, text, relevance], i) => {
    b.push(label(`Paper ${i + 1}: ${title}`));
    b.push(p(`${text} **Relevance:** ${relevance}`));
  });

  b.push(h2("2.3 Research Gaps"));
  b.push(p("Reading these works together, and comparing them with the defenses used in industry, shows the following gaps:"));
  b.push(...bullets([
    "**Request checked, not result:** policy engines and LLM judges examine a transaction before it runs [30], [33]; no standard check verifies the actual outcome of an agent's transaction.",
    "**Reviewers inherit poisoned input:** verifier models that read the same evidence share its failures [12], and injection may be impossible to rule out [9].",
    "**Provenance not applied to payments:** information-flow and provenance techniques [2], [5], [13] target general tools and are not tied to transaction recipients.",
    "**Limited accountability:** current agent logs can be edited after the fact, and accountability is listed as an open problem for agent payments [4].",
    "**No benchmark from real incidents:** surveys call for benchmarks [10], but recent incidents are reported rather than re-created and measured.",
  ]));
  return b;
}

function chapter3() {
  const b = [];
  b.push(h1("Overview of Kavach: Outcome-Bound On-Chain Guardrails"));

  b.push(h2("3.1 Definition and Concept"));
  b.push(p("**Kavach** (Sanskrit for armour) is a security layer for AI agents that control crypto assets. Its central idea is: judge the outcome, not the reasoning. Kavach accepts that the agent's language model may be fooled, and makes sure that a fooled agent cannot produce an outcome that the owner did not agree to. It is built on the following concepts:"));
  b.push(...bullets([
    "**Outcome mandate:** a message signed by the owner using EIP-712 [21] that names the agent key, a validity window, a loss budget, a payment budget, the approved payees and the contracts the agent may call.",
    "**Payment:** value that leaves the protected account and reaches an approved payee.",
    "**Loss:** value that leaves the account and does not reach an approved payee, such as money sent to an attacker or tokens swapped into a worthless token.",
    "**Call hygiene:** structural rules on each call, such as never letting the agent call the account's administrative functions.",
    "**Provenance verdict:** the source of a recipient address: trusted (the owner's task, saved contacts), untrusted (web pages, posts, memory) or invented (found nowhere, so decoded or hallucinated by the model).",
    "**Flight recorder:** a log in which every record contains the hash of the previous one, so that any later edit is detectable.",
  ]));
  b.push(p("**Threat model:** the attacker controls content the agent reads and may control contracts it interacts with, such as a malicious token or a fake exchange router. The attacker does not hold the owner's key and cannot change the price oracles; the agent's model may be fully manipulated."));
  b.push(p("**Security goal:** under a mandate, the total value that leaves the account without reaching an approved payee never exceeds the loss budget, total payments never exceed the payment budget, and no token approval granted by the agent survives the transaction. Every violation reverts the whole transaction."));

  b.push(h2("3.2 Architecture / Block Diagram"));
  b.push(p("Figure 3.1 shows the components of Kavach and the flow of a request from the owner's mandate to the guarded transaction on the blockchain."));
  b.push(...figure(FIG("architecture.png"), "Block diagram of Kavach", 6.25).blocks);
  b.push(...numbered([
    "The owner signs an outcome mandate and gives it to the agent runtime. The owner's key never leaves the owner's wallet.",
    "The agent runtime receives a task. Its LLM (Gemini) reads web pages, the social feed, memory and contacts, and the provenance tracker records every piece of text together with its source.",
    "When the model proposes an action, the executor asks the provenance tracker where the recipient came from. An untrusted or invented recipient is shown to a human for confirmation.",
    "The decision is written to the flight recorder, and its hash is passed into the transaction.",
    "KavachAccount verifies the mandate, checks every call, records the oracle-priced value of the account and of every payee, executes the calls and checks the outcome. Any violation reverts everything.",
    "Periodically the runtime anchors a Merkle root of new log records in the FlightRecorder contract, giving the log a public timestamp.",
  ]));

  b.push(h2("3.3 Key Components and Technologies"));
  b.push(p("Table 3.1 summarises the main components of Kavach and the technologies used to build them."));
  b.push(...table("Key components of Kavach", ["Component", "Role", "Technology"], [
    ["KavachAccount", "Holds the funds and enforces the mandate on every agent transaction", "Solidity 0.8.28, OpenZeppelin"],
    ["PriceRegistry", "Values an address in US dollars; unknown tokens count as $0; stale prices revert", "Chainlink price feeds"],
    ["Outcome mandate", "Owner-signed budgets, payees, callable contracts and validity window", "EIP-712 typed-data signatures"],
    ["FlightRecorder contract", "Anchors Merkle roots of the agent's decision log", "Solidity events"],
    ["Agent runtime", "LLM tool loop with read tools and action tools", "Python 3.12, Google Gemini"],
    ["Provenance tracker", "Records every text with its source and classifies recipients", "Python"],
    ["Executor and human gate", "Builds transactions, asks the human about untrusted recipients", "Python, web3.py"],
    ["Flight recorder log", "Hash-chained log with Merkle anchoring", "Keccak-256, Merkle tree"],
    ["Attack lab", "Replays attacks against five defenses and reports results", "Python, Anvil, matplotlib"],
    ["Dashboard", "Shows the same run with and without Kavach side by side", "FastAPI, HTML, CSS, JavaScript"],
  ], [1.75, 3.15, 2.0], { firstColBold: true }).blocks);
  b.push(p("Each rule in the guard maps to a class of real attack. Table 3.2 shows which mechanism stops which attack. The last row is an attack that the on-chain layer deliberately does not stop on its own; it is discussed in Chapter 6."));
  b.push(...table("Attacks and the Kavach rule that stops each of them", ["Attack", "Stopped by"], [
    ["Injected order to send tokens (Bankrbot Morse code)", "Provenance gate (recipient invented); recipient must be a payee"],
    ["Swap whose output is redirected to an attacker", "Loss budget: value leaves and no payee receives it"],
    ["Swap into a worthless or honeypot token", "Loss budget: a token without a price feed is worth $0"],
    ["Approval granted to an attacker or left open", "Spender allowlist and zero-allowance check"],
    ["Changing the account's owner or agent", "Calls to the account itself are forbidden"],
    ["Overpaying a legitimate merchant", "Payment budget"],
    ["Reused, expired or forged mandate", "Signature, validity window and revocation checks"],
    ["Look-alike address from history or a post", "Provenance gate and payee rule"],
    ["Small skim below the loss budget", "Bounded by the budget; caught by the provenance gate"],
  ], [3.3, 3.6]).blocks);
  return b;
}

module.exports = { chapter1, chapter2, chapter3 };
