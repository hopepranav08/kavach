// Chapters 1-3: Introduction, Literature Survey, Overview of Kavach.
const path = require("path");
const { p, bullets, numbered, label, h1, h2, figure, table } = require("../lib");

const FIG = (name) => path.join(__dirname, "..", "figures", name);

function chapter1() {
  const b = [];
  b.push(h1("Introduction"));

  b.push(h2("1.1 Background"));
  b.push(p("Large Language Models (LLMs) have moved from chat assistants to agents: programs that read information, decide what to do and call tools on their own. In 2025–26 such agents started to hold cryptocurrency wallets and to pay for services, trade tokens and settle invoices without a human approving each step. Blockchains make this practical because they offer programmable money that a program controls through a private key."));
  b.push(p("An agent that can move money is also a target. Its core weakness is prompt injection: an LLM cannot reliably tell the instructions of its user apart from instructions that an attacker has hidden in the data it reads. Recent incidents show the pattern:"));
  b.push(...bullets([
    "**Grok and Bankrbot (May 2026):** a Morse-code message, decoded by an AI assistant, made a trading bot send tokens worth about US$150,000–200,000 to the attacker.",
    "**Hidden web instructions (July 2026):** web pages hid text that told AI agents to pay a “developer API fee” to an attacker's wallet, and several tested models paid it.",
    "**Fake memories (2025):** Patlan et al. showed that a crypto agent can be made to store a fake instruction in its memory and later send funds to an attacker.",
  ]));

  b.push(h2("1.2 Motivation"));
  b.push(p("Making the model resistant to injected instructions is necessary but not sufficient. Defenses that separate data from instructions can be bypassed by manipulating context, a second model that reviews each action reads the same poisoned inputs, and spending limits check the size of a request rather than its effect. Blockchains, however, offer atomic transactions: either every step takes effect or none does. A smart contract can therefore execute an agent's actions, check the resulting balances against what the owner agreed to, and undo everything if the outcome is wrong. Using this property of blockchains to solve the cybersecurity problem of prompt injection is the motivation for this seminar."));

  b.push(h2("1.3 Problem Statement"));
  b.push(p("An AI agent that controls a crypto wallet can be manipulated through the content it reads into sending its owner's funds to an attacker, and existing wallets cannot tell a manipulated request from a genuine one. The problem addressed in this seminar is the design and evaluation of a mechanism that prevents unauthorized loss of funds even when the agent's model is fully manipulated, while keeping normal tasks usable and recording why every transaction was made."));

  b.push(h2("1.4 Objectives"));
  b.push(p("The main objectives of this seminar are as follows:"));
  b.push(...bullets([
    "Analysis of recent attacks on AI agents that control wallets, and of the gaps in current defenses.",
    "Design of an owner-signed outcome mandate that states the outcome the owner will accept.",
    "Implementation of a smart account that checks the oracle-priced outcome of every agent transaction.",
    "Development of an agent runtime with a provenance gate and a tamper-evident flight recorder.",
    "Evaluation of Kavach against existing defenses using attacks modelled on real incidents.",
  ]));

  b.push(h2("1.5 Scope of the Seminar"));
  b.push(p("The seminar covers EVM-compatible blockchains, ERC-20 tokens and ETH valued through Chainlink price feeds, and agent actions that send tokens, swap on an exchange and approve token spending. The agent uses the Google Gemini API and is evaluated on a local blockchain and on a copy of the Base mainnet. Making language models injection-proof, NFTs and deployment with real funds are outside the scope of this report."));
  return b;
}

function chapter2() {
  const b = [];
  b.push(h1("Literature Survey"));

  b.push(h2("2.1 Existing Work and Related Studies"));
  b.push(p("Defenses against prompt injection, such as CaMeL, Agent-Sentry and Parallax, control how data flows into an agent's actions, while Choi et al. and Abdelnabi et al. show that injection cannot be fully prevented. Studies of AI agents in blockchain and agentic commerce, by Romandini et al., Patlan et al., Zhang et al., Louck et al. and Xiong et al., map the attacks on agents that hold assets. Tsuchiya et al. show how often wallet users are tricked into paying look-alike addresses."));

  b.push(h2("2.2 Summary of Research Papers"));
  b.push(p("Table 2.1 lists the eight papers studied; a short summary of each follows."));
  b.push(...table("Summary of the research papers reviewed", ["No.", "Paper", "Year / Venue", "Key idea"], [
    ["1", "Patlan et al.", "2025, arXiv", "Fake memories make Web3 agents pay attackers"],
    ["2", "Debenedetti et al.", "2025, arXiv", "CaMeL: privileged and quarantined LLMs"],
    ["3", "Romandini et al.", "2025, BCCA", "SoK of AI agents for blockchain"],
    ["4", "Zhang et al.", "2026, arXiv", "SoK of agent-to-agent payments"],
    ["5", "Sequeira et al.", "2026, arXiv", "Agent-Sentry: argument provenance"],
    ["6", "Fokou", "2026, arXiv", "Parallax: separate thinking from acting"],
    ["7", "Xiong et al.", "2026, arXiv", "Measurement of the ERC-8004 registry"],
    ["8", "Louck et al.", "2026, arXiv", "Whisper attacks on AP2 payments"],
  ], [0.55, 1.75, 1.35, 3.25], { keepAll: false }).blocks);

  const papers = [
    ["Real AI Agents with Fake Memories: Fatal Context Manipulation Attacks on Web3 Agents",
      "Patlan et al. show that an attacker can plant a fake instruction in a crypto agent's stored memory through an ordinary message, and the agent later obeys it.",
      "memory must be treated as untrusted input."],
    ["Defeating Prompt Injections by Design",
      "Debenedetti et al. propose CaMeL, in which a privileged model plans from the user's query and a quarantined model reads untrusted data without tool access.",
      "Kavach applies this data-tracking idea to the recipient of a transaction."],
    ["SoK: Security and Privacy of AI Agents for Blockchain",
      "Romandini et al. systematize AI systems for blockchain and their security and privacy risks.",
      "it confirms that defenses for agents that control assets are an open area."],
    ["SoK: Blockchain Agent-to-Agent Payments",
      "Zhang et al. study agent payments and list misuse under valid authorization and limited accountability as open problems.",
      "Kavach targets both of these problems."],
    ["Agent-Sentry: Bounding LLM Agents via Execution Provenance",
      "Sequeira et al. learn an agent's normal behaviour from the origin of each function argument and block 94.3% of injections.",
      "it inspired the provenance gate of Kavach."],
    ["Parallax: Why AI Agents That Think Must Never Act",
      "Fokou separates reasoning from execution and evaluates defenses by assuming the model is already compromised.",
      "this seminar uses the same assume-compromise evaluation."],
    ["Can Trustless Agents Be Trusted? An Empirical Study of the ERC-8004 Decentralized AI Agent Ecosystem",
      "Xiong et al. measure about 173,000 registered agents and find that their reputation scores are cheap to manipulate.",
      "reputation alone cannot stop an agent from paying the wrong party."],
    ["Signing the Transaction but Not the Decision: Whisper Attacks and a Binding Defense for AP2",
      "Louck et al. show that product text can steer a shopping agent into a validly signed but wrong purchase.",
      "Kavach's payment budget bounds such attacks."],
  ];
  papers.forEach(([title, text, relevance], i) => {
    b.push(label(`Paper ${i + 1}: ${title}`));
    b.push(p(`${text} **Relevance:** ${relevance}`));
  });

  b.push(h2("2.3 Research Gaps"));
  b.push(...bullets([
    "**Request checked, not result:** current defenses examine a transaction before it runs, not its actual outcome.",
    "**Reviewers inherit poisoned input:** a second model that reads the same evidence shares its mistakes.",
    "**Provenance not applied to payments:** data-tracking techniques are not tied to transaction recipients.",
    "**Limited accountability:** agent logs can be edited after the fact.",
  ]));
  return b;
}

function chapter3() {
  const b = [];
  b.push(h1("Overview of Kavach: Outcome-Bound On-Chain Guardrails"));

  b.push(h2("3.1 Definition and Concept"));
  b.push(p("**Kavach** (Sanskrit for armour) is a security layer for AI agents that control crypto assets. Its central idea is: judge the outcome, not the reasoning. Kavach accepts that the agent's model may be fooled and makes sure that a fooled agent cannot produce an outcome the owner did not agree to. It is built on the following concepts:"));
  b.push(...bullets([
    "**Outcome mandate:** an owner-signed message that sets a loss budget, a payment budget, the approved payees and the contracts the agent may call.",
    "**Loss:** value that leaves the account without reaching an approved payee.",
    "**Provenance verdict:** whether a recipient address came from a trusted source, an untrusted source, or nowhere (invented by the model).",
    "**Flight recorder:** a hash-chained log in which any later edit is detectable.",
  ]));
  b.push(p("**Security goal:** even if the agent's model is fully manipulated, the value lost never exceeds the loss budget, payments never exceed the payment budget, and every violation reverts the whole transaction."));

  b.push(h2("3.2 Architecture / Block Diagram"));
  b.push(p("Figure 3.1 shows the components of Kavach and the flow of a request."));
  b.push(...figure(FIG("architecture.png"), "Block diagram of Kavach", 5.3).blocks);
  b.push(...numbered([
    "The owner signs an outcome mandate and gives it to the agent runtime.",
    "The agent's LLM (Gemini) reads web pages, posts and memory; the provenance tracker records the source of every text.",
    "An action with an untrusted or invented recipient is shown to a human for confirmation.",
    "KavachAccount executes the calls and checks the oracle-priced outcome; any violation reverts everything.",
    "The decision log is hash-chained and its root is anchored on-chain.",
  ]));

  b.push(h2("3.3 Key Components and Technologies"));
  b.push(...table("Key components of Kavach", ["Component", "Role", "Technology"], [
    ["KavachAccount", "Holds funds and enforces the mandate", "Solidity, OpenZeppelin"],
    ["PriceRegistry", "Values assets in US dollars", "Chainlink price feeds"],
    ["Outcome mandate", "Owner-signed budgets and payees", "EIP-712 signatures"],
    ["Agent runtime", "LLM tool loop with read and action tools", "Python, Google Gemini"],
    ["Provenance gate", "Classifies recipients; asks the human", "Python, web3.py"],
    ["Flight recorder", "Hash-chained decision log", "Keccak-256, Merkle tree"],
    ["Attack lab and dashboard", "Replays attacks; shows results", "Python, FastAPI, JavaScript"],
  ], [1.85, 2.85, 2.2], { firstColBold: true }).blocks);
  return b;
}

module.exports = { chapter1, chapter2, chapter3 };
