// Cover page and front matter (certificate ... list of abbreviations).
// The cover and certificate follow the institute's format (logo band, emblem, certificate wording).
const fs = require("fs");
const { d, p, runs, h1, table, chapter, path, CONTENT } = require("../lib");

const TITLE = "Kavach: Outcome-Bound On-Chain Guardrails for Autonomous AI Agents that Hold Crypto Assets";

const STUDENT = { name: "Pranav Santosh Swami", roll: "71" };
const GUIDE = "Mrs. Tejaswini Zope";
const COURSE = { name: "Seminar", code: "ELC342CSE", cls: "T.E.", semester: "V", year: "2026–2027" };
const DEPT = "Computer Science and Engineering";
const SOCIETY = "Nutan Maharashtra Vidya Prasarak Mandal’s";
const INSTITUTE = "NUTAN MAHARASHTRA INSTITUTE OF ENGINEERING AND TECHNOLOGY";
const ADDRESS = "Samarth Vidya Sankul Vishnupuri, Talegaon Dabhade, Pune-410 507";
const RED = "E00000";

const ASSETS = path.join(__dirname, "..", "assets");
const image = (file, widthIn, heightIn, name) =>
  new d.ImageRun({ type: "jpg", data: fs.readFileSync(path.join(ASSETS, file)),
    transformation: { width: Math.round(widthIn * 96), height: Math.round(heightIn * 96) },
    altText: { title: name, description: name, name } });

// one centered line; size in half-points
const line = (text, size = 24, { bold = false, italics = false, underline = false, color, after = 0, before = 0, line: ls = 276 } = {}) =>
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { before, after, line: ls }, keepNext: true,
    children: [new d.TextRun({ text, size, bold, italics, color, underline: underline ? {} : undefined })] });
const gap = (pt) => new d.Paragraph({ spacing: { before: 0, after: 0, line: Math.max(pt * 20, 20), lineRule: d.LineRuleType.EXACT }, children: [] });

// Institute band: logo | society + institute name | society logo, in a ruled table (as on the manual's pages).
function band() {
  const border = { style: d.BorderStyle.SINGLE, size: 6, color: "000000" };
  const borders = { top: border, bottom: border, left: border, right: border };
  const side = 1500;
  const cols = [side, CONTENT - 2 * side, side];
  const cell = (i, children) => new d.TableCell({ width: { size: cols[i], type: d.WidthType.DXA }, borders,
    verticalAlign: d.VerticalAlign.CENTER, margins: { top: 80, bottom: 80, left: 80, right: 80 }, children });
  const logo = (file, w, h, name) => new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 0, line: 240 },
    children: [image(file, w, h, name)] });
  return new d.Table({
    width: { size: CONTENT, type: d.WidthType.DXA },
    columnWidths: cols,
    rows: [new d.TableRow({ cantSplit: true, children: [
      cell(0, [logo("nmiet_logo.jpg", 0.92, 0.92, "NMIET logo")]),
      cell(1, [
        line(SOCIETY, 24, { bold: true, line: 252 }),
        line(INSTITUTE, 28, { bold: true, color: RED, line: 252 }),
        line("An Autonomous Institution", 28, { bold: true, color: RED, line: 252 }),
      ]),
      cell(2, [logo("nmvpm_logo.jpg", 0.86, 0.92, "Nutan Maharashtra Vidya Prasarak Mandal logo")]),
    ] })],
  });
}

const emblem = (heightIn) => new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { before: 0, after: 0, line: 240 },
  keepNext: true, children: [image("nmiet_emblem_2026_27.jpg", (heightIn * 556) / 465, heightIn, "NMIET emblem, Academic Year 2026–2027")] });

// Borderless two-column block: "Submitted by" on the left, "Under the guidance of" on the right.
function byline() {
  const half = CONTENT / 2;
  const none = { style: d.BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const borders = { top: none, bottom: none, left: none, right: none };
  const cell = (lines) => new d.TableCell({ width: { size: half, type: d.WidthType.DXA }, borders,
    children: lines.map(([text, size, bold]) => new d.Paragraph({ alignment: d.AlignmentType.CENTER,
      spacing: { after: 40, line: 276 }, children: [new d.TextRun({ text, size, bold })] })) });
  return new d.Table({
    width: { size: CONTENT, type: d.WidthType.DXA },
    columnWidths: [half, half],
    borders: d.TableBorders.NONE,
    rows: [new d.TableRow({ cantSplit: true, children: [
      cell([["Submitted by", 24, false], [STUDENT.name, 28, true], [`Roll No. ${STUDENT.roll}`, 24, false]]),
      cell([["Under the guidance of", 24, false], [GUIDE, 28, true], ["Seminar Guide", 24, false]]),
    ] })],
  });
}

function cover() {
  return [
    band(),
    gap(34),
    line("Department of", 36, { bold: true }),
    line(DEPT, 36, { bold: true, underline: true, after: 200 }),
    emblem(2.05),
    gap(20),
    line("SEMINAR REPORT", 44, { bold: true, after: 60 }),
    line("on", 24, { italics: true, after: 60 }),
    line(`“${TITLE}”`, 30, { bold: true, line: 300, after: 80 }),
    line("Domain: Cybersecurity and Blockchain", 24, { italics: true }),
    gap(34),
    byline(),
    gap(30),
    line(`SUBJECT: ${COURSE.name.toUpperCase()}`, 26, { bold: true, after: 100 }),
    line(`COURSE CODE: ${COURSE.code}`, 24, { bold: true, after: 100 }),
    line(`CLASS: ${COURSE.cls} CSE  (SEMESTER ${COURSE.semester})`, 24, { bold: true, after: 100 }),
    line(`YEAR: ${COURSE.year}`, 24, { bold: true }),
  ];
}

// Certificate wording follows the institute's certificate; filled-in values are bold.
function certificate() {
  const blocks = [
    band(),
    gap(14),
    line(SOCIETY, 26),
    line("NUTAN MAHARASHTRA INSTITUTE OF ENGINEERING & TECHNOLOGY", 30, { bold: true }),
    line(ADDRESS, 22, { after: 120 }),
    emblem(1.45),
    gap(10),
    // a Heading 1 so it appears in the table of contents; shown in capitals like the institute's format
    h1("Certificate", { numbered: false, center: true, pageBreak: false, run: { size: 52, allCaps: true } }),
  ];
  const body = (text) => new d.Paragraph({ alignment: d.AlignmentType.JUSTIFIED, spacing: { line: 432, after: 0 },
    children: runs(text) });
  blocks.push(body(
    `This is to certify that **${STUDENT.name}**, Roll No. **${STUDENT.roll}** and Examination Seat No. ………………………… ` +
    `of Class **${COURSE.cls}**, Branch **${DEPT}**, has satisfactorily completed the seminar entitled ` +
    `**“${TITLE}”** in the Subject **${COURSE.name} (${COURSE.code})** during Semester **${COURSE.semester}** ` +
    `for the Academic Year **${COURSE.year}**, under my guidance, as prescribed by the Department of ${DEPT}.`,
  ));
  blocks.push(gap(64));

  const third = Math.round(CONTENT / 3);
  const cols = [third, third, CONTENT - 2 * third];
  const sign = (i, title, under) => new d.TableCell({ width: { size: cols[i], type: d.WidthType.DXA },
    children: [
      new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 0, line: 276 },
        children: [new d.TextRun({ text: title, bold: true })] }),
      new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 0, line: 276 },
        children: [new d.TextRun({ text: under, size: 22 })] }),
    ] });
  blocks.push(new d.Table({
    width: { size: CONTENT, type: d.WidthType.DXA },
    columnWidths: cols,
    borders: d.TableBorders.NONE,
    rows: [new d.TableRow({ cantSplit: true, children: [
      sign(0, "SEMINAR GUIDE", `(${GUIDE})`),
      sign(1, "H.O.D.", "(Dept. of CSE)"),
      sign(2, "PRINCIPAL", "(NMIET)"),
    ] })],
  }));
  blocks.push(new d.Paragraph({ spacing: { before: 480, after: 0, line: 276 }, children: [new d.TextRun("Place: Talegaon Dabhade, Pune")] }));
  blocks.push(new d.Paragraph({ spacing: { after: 0, line: 276 }, children: [new d.TextRun("Date: ____ / ____ / 2026")] }));
  return blocks;
}

function frontMatter() {
  const blocks = [...certificate()];

  blocks.push(h1("Acknowledgement", { numbered: false, center: true }));
  blocks.push(p(`I take this opportunity to express my sincere gratitude to my seminar guide, **${GUIDE}**, for the constant guidance, encouragement and valuable suggestions throughout this seminar. That guidance helped me move from a broad domain, cybersecurity and blockchain, to a focused problem with a working implementation and a measurable evaluation.`));
  blocks.push(p(`I am thankful to the **Head of the Department of ${DEPT}** and to the **Principal, Nutan Maharashtra Institute of Engineering and Technology**, Talegaon Dabhade, for providing the facilities and the academic environment that made this work possible, and to all the faculty members of the department for their support.`));
  blocks.push(p("I also thank the open-source communities behind Foundry, OpenZeppelin, Chainlink, web3.py and the Gemini API, whose tools and documentation this work builds on, and the researchers whose 2025–26 papers on agent security shaped its design."));
  blocks.push(p("Finally, I thank my family and friends for their support and patience during the course of this seminar."));
  const sig = (text, bold = false, before = 0) => new d.Paragraph({ alignment: d.AlignmentType.RIGHT, spacing: { before, after: 0, line: 276 },
    children: [new d.TextRun({ text, bold })] });
  blocks.push(sig(STUDENT.name, true, 720));
  blocks.push(sig(`Roll No. ${STUDENT.roll}`));
  blocks.push(sig(`${COURSE.cls} ${DEPT}`));

  blocks.push(h1("Abstract", { numbered: false, center: true }));
  blocks.push(p("Autonomous AI agents increasingly hold cryptocurrency wallets and move money on their own, and attackers have learned to hide instructions in the content these agents read. In 2026 a Morse-code message made an AI agent transfer tokens worth roughly US$150,000–200,000 (Grok/Bankrbot), and researchers found web pages whose CSS-hidden text told AI agents to pay attacker wallets. Recent research argues that language models cannot be made fully immune to such prompt injection, and that a second model acting as a judge inherits the same poisoned evidence."));
  blocks.push(p("This seminar presents **Kavach** (Sanskrit for *armour*), an outcome-bound security layer that does not try to make the model injection-proof. The wallet owner signs an EIP-712 *outcome mandate* (a loss budget, a payment budget, approved payees and callable contracts), and a smart account executes the agent's transaction batch and then checks what actually happened to the owner's assets using Chainlink-style price oracles. Value that leaves the account without reaching an approved payee counts as loss; exceeding a budget, leaving a token approval open or calling a forbidden function reverts the whole transaction atomically. A Gemini-powered agent runtime adds a provenance gate that traces every recipient address to its source and asks a human about untrusted or model-invented recipients, and a hash-chained flight recorder whose decision hashes ride inside the transactions."));
  blocks.push(p("I built the complete system and evaluated it on 12 attacks modelled on real 2025–26 incidents and 6 normal tasks. Assuming the agent is fooled every time, attacks succeeded 100% of the time with no defense, 83% with a spend-cap policy engine, 33% with an LLM judge and **8% (1 of 12) with Kavach**, which completed 4 of 6 normal tasks; its two refusals are deliberate. A real Gemini model fell for a poisoned-memory attack in a live test, and Kavach blocked the same action. The guard costs about 140,000 extra gas per action and no extra model calls."));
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

module.exports = { cover, frontMatter, TITLE, STUDENT, COURSE };
