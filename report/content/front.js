// Cover page and front matter (certificate ... list of abbreviations).
const { d, p, pc, h1, table, chapter } = require("../lib");

const TITLE = "Kavach: Outcome-Bound On-Chain Guardrails for Autonomous AI Agents that Hold Crypto Assets";

function cover() {
  const gap = (pt) => new d.Paragraph({ spacing: { before: pt * 20 }, children: [] });
  const line = (text, size = 24, bold = false, italics = false) =>
    new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 60, line: 300 },
      children: [new d.TextRun({ text, size, bold, italics })] });
  return [
    gap(24),
    line("A Seminar Report on", 26),
    gap(6),
    line(TITLE, 34, true),
    gap(14),
    line("Domain: Cybersecurity and Blockchain", 24, false, true),
    gap(30),
    line("Submitted by", 24),
    line("[Student Name 1]  ([Roll No. / Seat No.])", 26, true),
    line("[Student Name 2]  ([Roll No. / Seat No.])", 26, true),
    gap(18),
    line("Under the guidance of", 24),
    line("[Prof. Guide Name]", 26, true),
    gap(36),
    line("Department of [Computer Engineering]", 26, true),
    line("[Name of the College / Institute]", 26, true),
    line("[University]", 24),
    gap(8),
    line("Academic Year 2026–27", 24),
  ];
}

function frontMatter() {
  const blocks = [];

  blocks.push(h1("Certificate", { numbered: false, center: true }));
  blocks.push(p("*(This page is a placeholder. Replace it with the official certificate format once it is shared by the department.)*"));
  blocks.push(p(`This is to certify that the seminar report entitled **“${TITLE}”** submitted by **[Student Name 1]** and **[Student Name 2]** is a bonafide record of the seminar work carried out by them under my supervision and guidance, in partial fulfilment of the requirements of the seminar course of [Degree / Program] in [Branch] of [University], during the academic year 2026–27.`));
  blocks.push(new d.Paragraph({ spacing: { before: 1600 }, children: [] }));
  blocks.push(new d.Table({
    width: { size: 9026, type: d.WidthType.DXA },
    columnWidths: [4513, 4513],
    borders: d.TableBorders.NONE,
    rows: [new d.TableRow({ children: [
      new d.TableCell({ width: { size: 4513, type: d.WidthType.DXA }, children: [
        new d.Paragraph({ children: [new d.TextRun("____________________")] }),
        new d.Paragraph({ children: [new d.TextRun({ text: "[Prof. Guide Name]", bold: true })] }),
        new d.Paragraph({ children: [new d.TextRun("Seminar Guide")] })] }),
      new d.TableCell({ width: { size: 4513, type: d.WidthType.DXA }, children: [
        new d.Paragraph({ alignment: d.AlignmentType.RIGHT, children: [new d.TextRun("____________________")] }),
        new d.Paragraph({ alignment: d.AlignmentType.RIGHT, children: [new d.TextRun({ text: "[Prof. HoD Name]", bold: true })] }),
        new d.Paragraph({ alignment: d.AlignmentType.RIGHT, children: [new d.TextRun("Head of Department")] })] }),
    ] })],
  }));
  blocks.push(new d.Paragraph({ spacing: { before: 600 }, children: [new d.TextRun("Place: [City]")] }));
  blocks.push(new d.Paragraph({ children: [new d.TextRun("Date: ____ / ____ / 2026")] }));

  blocks.push(h1("Acknowledgement", { numbered: false, center: true }));
  blocks.push(p("We take this opportunity to express our sincere gratitude to our seminar guide, **[Prof. Guide Name]**, for the constant guidance, encouragement and valuable suggestions throughout this seminar. The direction we received helped us move from a broad domain, cybersecurity and blockchain, to a focused problem with a working implementation and a measurable evaluation."));
  blocks.push(p("We are thankful to **[Prof. HoD Name]**, Head of the Department of [Computer Engineering], and to **[Principal Name]**, Principal, [Name of the College], for providing the facilities and the academic environment that made this work possible."));
  blocks.push(p("We also thank the open-source communities behind Foundry, OpenZeppelin, Chainlink, web3.py and the Gemini API, whose tools and documentation this work builds on, and the researchers whose 2025–26 papers on agent security shaped our design."));
  blocks.push(p("Finally, we thank our families and friends for their support and patience during the course of this seminar."));
  blocks.push(new d.Paragraph({ alignment: d.AlignmentType.RIGHT, spacing: { before: 600 }, children: [new d.TextRun({ text: "[Student Name 1]", bold: true })] }));
  blocks.push(new d.Paragraph({ alignment: d.AlignmentType.RIGHT, children: [new d.TextRun({ text: "[Student Name 2]", bold: true })] }));

  blocks.push(h1("Abstract", { numbered: false, center: true }));
  blocks.push(p("Autonomous AI agents increasingly hold cryptocurrency wallets and move money on their own, and attackers have learned to hide instructions in the content these agents read. In 2026 a Morse-code message made an AI agent transfer tokens worth roughly US$150,000–200,000 (Grok/Bankrbot), and researchers found web pages whose CSS-hidden text told AI agents to pay attacker wallets. Recent research argues that language models cannot be made fully immune to such prompt injection, and that a second model acting as a judge inherits the same poisoned evidence."));
  blocks.push(p("This seminar presents **Kavach** (Sanskrit for *armour*), an outcome-bound security layer that does not try to make the model injection-proof. The wallet owner signs an EIP-712 *outcome mandate* (a loss budget, a payment budget, approved payees and callable contracts), and a smart account executes the agent's transaction batch and then checks what actually happened to the owner's assets using Chainlink-style price oracles. Value that leaves the account without reaching an approved payee counts as loss; exceeding a budget, leaving a token approval open or calling a forbidden function reverts the whole transaction atomically. A Gemini-powered agent runtime adds a provenance gate that traces every recipient address to its source and asks a human about untrusted or model-invented recipients, and a hash-chained flight recorder whose decision hashes ride inside the transactions."));
  blocks.push(p("We built the complete system and evaluated it on 12 attacks modelled on real 2025–26 incidents and 6 normal tasks. Assuming the agent is fooled every time, attacks succeeded 100% of the time with no defense, 83% with a spend-cap policy engine, 33% with an LLM judge and **8% (1 of 12) with Kavach**, which completed 4 of 6 normal tasks; its two refusals are deliberate. A real Gemini model fell for a poisoned-memory attack in a live test, and Kavach blocked the same action. The guard costs about 140,000 extra gas per action and no extra model calls."));
  blocks.push(p("**Keywords:** AI agent security, prompt injection, blockchain, smart contract wallets, EIP-712, outcome verification, provenance, Chainlink oracles, tamper-evident logging."));

  blocks.push(h1("Table of Contents", { numbered: false, center: true }));
  blocks.push(new d.TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }));

  blocks.push(h1("List of Figures", { numbered: false, center: true }));
  blocks.push(new d.TableOfContents("List of Figures", { hyperlink: true, stylesWithLevels: [new d.StyleLevel("Figure Caption", 1)] }));

  blocks.push(h1("List of Tables", { numbered: false, center: true }));
  blocks.push(new d.TableOfContents("List of Tables", { hyperlink: true, stylesWithLevels: [new d.StyleLevel("Table Caption", 1)] }));

  blocks.push(h1("List of Abbreviations", { numbered: false, center: true }));
  const abbrev = [
    ["A-VIP", "AP2 Verified-Intent Protection"], ["AI", "Artificial Intelligence"], ["AP2", "Agent Payments Protocol"],
    ["API", "Application Programming Interface"], ["ASR", "Attack Success Rate"], ["CaMeL", "CApabilities for MachinE Learning (prompt-injection defense)"],
    ["CLI", "Command-Line Interface"], ["CSS", "Cascading Style Sheets"], ["DeFi", "Decentralized Finance"],
    ["DEX", "Decentralized Exchange"], ["DPRK", "Democratic People's Republic of Korea"], ["EIP", "Ethereum Improvement Proposal"],
    ["EOA", "Externally Owned Account"], ["ERC", "Ethereum Request for Comments"], ["ETH", "Ether, the native coin of Ethereum"],
    ["EVM", "Ethereum Virtual Machine"], ["IFC", "Information-Flow Control"], ["JSONL", "JSON Lines (one JSON record per line)"],
    ["L2", "Layer-2 network (e.g. Base)"], ["LLM", "Large Language Model"], ["RPC", "Remote Procedure Call"],
    ["SDK", "Software Development Kit"], ["SoK", "Systematization of Knowledge"], ["UI", "User Interface"],
    ["USD", "United States Dollar"], ["USDC", "USD Coin (a dollar stablecoin)"], ["WAD", "Fixed-point number with 18 decimals (1e18 = 1.0)"],
    ["WETH", "Wrapped Ether (ERC-20 form of ETH)"], ["x402", "HTTP 402-based payment standard for machine payments"],
  ];
  const t = table("Abbreviations used in this report", ["Abbreviation", "Full form"], abbrev, [1, 3], { fontSize: 21, firstColBold: true });
  // the abbreviations table is front matter: keep it out of the chapter-numbered List of Tables
  blocks.push(...t.blocks.slice(1));
  chapter.tab -= 1;
  return blocks;
}

module.exports = { cover, frontMatter, TITLE };
