// Cover page and front matter (certificate ... list of abbreviations), laid out like the department's
// reference seminar report.
const fs = require("fs");
const { d, p, runs, h1, grid, registry, path, CONTENT, LINE_15 } = require("../lib");

const TITLE = "Kavach: Outcome-Bound On-Chain Guardrails for Autonomous AI Agents that Hold Crypto Assets";
const TITLE_LINES = ["KAVACH: OUTCOME-BOUND ON-CHAIN GUARDRAILS", "FOR AUTONOMOUS AI AGENTS", "THAT HOLD CRYPTO ASSETS"];

const STUDENT = { name: "Pranav Santosh Swami", roll: "71", prn: "" }; // PRN left blank to fill in
const GUIDE = "Prof. Tejaswini Zope";
const HOD = "Dr. Mahesh Wankhede";
const PRINCIPAL = "Dr. Pramod Patil";
const YEAR = "2026-2027";
const PRN = STUDENT.prn || "____________";

const ASSETS = path.join(__dirname, "..", "assets");

// one centered cover line; size in points; before in points
const line = (text, size, { bold = false, italics = false, before = 0, spacing = 240 } = {}) =>
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { before: before * 20, after: 0, line: spacing },
    children: [new d.TextRun({ text, size: size * 2, bold, italics })] });
const lines = (texts, size, { bold = false, before = 0, spacing = LINE_15 } = {}) =>
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { before: before * 20, after: 0, line: spacing },
    children: texts.map((t, i) => new d.TextRun({ text: t, size: size * 2, bold, break: i ? 1 : 0 })) });

function cover() {
  return [
    line("A SEMINAR REPORT", 14, { bold: true, before: 25 }),
    line("ON", 12, { bold: true, before: 16 }),
    lines(TITLE_LINES, 15, { bold: true, before: 18 }),
    line("SUBMITTED TO THE", 12, { bold: true, before: 18 }),
    line("SAVITRIBAI PHULE PUNE UNIVERSITY, PUNE", 13, { bold: true, before: 7 }),
    lines(["IN THE PARTIAL FULFILLMENT OF THE REQUIREMENTS FOR THE AWARD OF", "THE DEGREE OF"], 12, { before: 9 }),
    line("THIRD YEAR COMPUTER SCIENCE AND ENGINEERING", 13, { bold: true, before: 8 }),
    line("BY", 12, { bold: true, before: 20 }),
    line(STUDENT.name.toUpperCase(), 13, { bold: true, before: 20 }),
    line(`Roll No: ${STUDENT.roll}   |  PRN NO: ${PRN}`, 12, { before: 11 }),
    line("UNDER THE GUIDANCE OF", 12, { bold: true, before: 26 }),
    line(GUIDE.toUpperCase(), 13, { bold: true, before: 12 }),
    line("Nutan Maharashtra Vidya Prasarak Mandal’s", 12, { italics: true, before: 30 }),
    lines(["NUTAN MAHARASHTRA INSTITUTE OF ENGINEERING &", "TECHNOLOGY, PUNE"], 13, { bold: true, before: 5 }),
    new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { before: 60, after: 0, line: 240 },
      children: [new d.ImageRun({ type: "jpg", data: fs.readFileSync(path.join(ASSETS, "nmiet_emblem_2026_27.jpg")),
        transformation: { width: 74, height: 62 }, altText: { title: "NMIET emblem", description: "NMIET emblem", name: "NMIET emblem" } })] }),
    line("Samarth Vidya Sankul, Vishnupuri, Talegaon Dabhade, Maharashtra 410507", 12, { before: 8 }),
    line(`ACADEMIC YEAR : ${YEAR}`, 12, { bold: true, before: 30 }),
  ];
}

const body = (text, after = 120) => new d.Paragraph({ alignment: d.AlignmentType.JUSTIFIED, spacing: { line: LINE_15, after },
  children: runs(text) });
const right = (text, before = 0) => new d.Paragraph({ alignment: d.AlignmentType.RIGHT, spacing: { before, after: 0, line: LINE_15 },
  children: [new d.TextRun(text)] });
const left = (text, before = 0) => new d.Paragraph({ spacing: { before, after: 0, line: LINE_15 }, children: [new d.TextRun(text)] });

function certificate() {
  const third = Math.round(CONTENT / 3);
  const cols = [third, third, CONTENT - 2 * third];
  const sign = (i, name, role) => new d.TableCell({ width: { size: cols[i], type: d.WidthType.DXA }, children: [
    new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 0, line: LINE_15 }, children: [new d.TextRun({ text: name, bold: true })] }),
    new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 0, line: LINE_15 }, children: [new d.TextRun(role)] }),
  ] });
  return [
    h1("Certificate", { numbered: false, pageBreak: false, caps: true, before: 260 }),
    body(`This is to certify that the seminar entitled **“${TITLE.toUpperCase()}”** submitted by **${STUDENT.name}**, ` +
      `Roll No. **${STUDENT.roll}**, Exam Seat No. / PRN **${PRN}**, is a bonafide work carried out by the student under the ` +
      `supervision of **${GUIDE}**, and it is approved for the partial fulfillment of the requirement of Savitribai Phule ` +
      `Pune University, Pune for the award of the degree of **Third Year Computer Science and Engineering**.`),
    body("The seminar work has not been earlier submitted to any other institute or university for the award of degree."),
    new d.Paragraph({ spacing: { before: 2600, after: 0 }, children: [] }),
    new d.Table({
      width: { size: CONTENT, type: d.WidthType.DXA },
      columnWidths: cols,
      borders: d.TableBorders.NONE,
      rows: [new d.TableRow({ cantSplit: true, children: [
        sign(0, GUIDE, "(Seminar Guide)"), sign(1, HOD, "HOD"), sign(2, PRINCIPAL, "Principal"),
      ] })],
    }),
    left("Place : Pune", 2600),
    left("Date :"),
  ];
}

function acknowledgement() {
  return [
    h1("Acknowledgement", { numbered: false, caps: true }),
    body(`I take this opportunity to express my sincere gratitude to my seminar guide, **${GUIDE}**, for her valuable guidance, constant encouragement and helpful suggestions throughout the preparation of this seminar on “${TITLE}”.`),
    body(`I am thankful to the Head of the Department of Computer Science and Engineering, **${HOD}**, and to the Principal of Nutan Maharashtra Institute of Engineering & Technology, Talegaon, **${PRINCIPAL}**, for providing the facilities and the academic environment needed to complete this work. I also thank the Subject Incharge and all the teaching and non-teaching staff of the department for their support.`),
    body("I am grateful to the researchers whose publications formed the basis of this study, and to the open-source communities behind Foundry, OpenZeppelin, Chainlink and the Gemini API, whose tools made the implementation possible. Finally, I am grateful to my parents and friends for their motivation and support during the preparation of this report."),
    right(STUDENT.name, 1100),
    right(`Roll No: ${STUDENT.roll}`),
    right("Third Year Computer Science and Engineering"),
  ];
}

function abstract() {
  return [
    h1("Abstract", { numbered: false, caps: true }),
    body("Autonomous AI agents increasingly hold cryptocurrency wallets and move money without a human approving each step. Attackers have learned to hide instructions in the content these agents read: in 2026 a Morse-code message made an AI agent transfer tokens worth about US$150,000–200,000, and web pages with hidden text told AI agents to pay attacker wallets. Recent research argues that language models cannot be made fully immune to such prompt injection, and that a second model acting as a judge inherits the same poisoned evidence."),
    body("This seminar presents Kavach (Sanskrit for armour), an outcome-bound security layer that does not try to make the model injection-proof. The wallet owner signs an EIP-712 outcome mandate that fixes a loss budget, a payment budget, the approved payees and the contracts the agent may call. A smart account executes the agent's transactions and then checks what actually happened to the owner's assets using Chainlink price oracles; any violation reverts the whole transaction. A Gemini-based agent runtime adds a provenance gate that traces every recipient address to its source, and a hash-chained flight recorder links every transaction to the decision behind it."),
    body("The system was built and evaluated on 12 attacks modelled on real 2025–26 incidents and 6 normal tasks. Assuming the agent is fooled every time, attacks succeeded in 100% of cases with no defense, 83% with a spend-cap policy, 33% with an LLM judge and only 8% (1 of 12) with Kavach. A live Gemini model fell for a poisoned-memory attack, and Kavach blocked the same action. The main goal is to show that the final decision on moving money can rest on deterministic, verifiable code rather than on the judgement of a model that can be deceived."),
    body("**Keywords:** AI Agent Security, Prompt Injection, Blockchain, Smart Contract Wallet, EIP-712, Outcome Verification, Provenance Tracking, Chainlink Oracles."),
  ];
}

// List of Figures / List of Tables as ruled tables whose page numbers are Word PAGEREF fields.
function listTable(kind, items) {
  const cols = [1560, 5650, CONTENT - 1560 - 5650];
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: "000000" };
  const borders = { top: border, bottom: border, left: border, right: border };
  const cell = (i, children, header) => new d.TableCell({ width: { size: cols[i], type: d.WidthType.DXA }, borders,
    shading: header ? { type: d.ShadingType.CLEAR, color: "auto", fill: "DEEAF6" } : undefined,
    margins: { top: 30, bottom: 60, left: 80, right: 80 }, children });
  const para = (children, align = d.AlignmentType.LEFT) => new d.Paragraph({ alignment: align, spacing: { line: 240, after: 0 }, children });
  const head = (text, i) => cell(i, [para([new d.TextRun({ text, bold: true, size: 28 })], d.AlignmentType.CENTER)], true);
  return new d.Table({
    width: { size: CONTENT, type: d.WidthType.DXA },
    columnWidths: cols,
    rows: [
      new d.TableRow({ tableHeader: true, children: [head(`${kind} No`, 0), head("Name", 1), head("Page no", 2)] }),
      ...items.map((it) => new d.TableRow({ cantSplit: true, children: [
        cell(0, [para([new d.TextRun(it.label)])]),
        cell(1, [para([new d.TextRun(it.caption)])]),
        cell(2, [para([new d.PageReference(it.bookmark)], d.AlignmentType.CENTER)]),
      ] })),
    ],
  });
}

function abbreviations() {
  const rows = [
    ["AI", "Artificial Intelligence"], ["AP2", "Agent Payments Protocol"], ["API", "Application Programming Interface"],
    ["ASR", "Attack Success Rate"], ["CaMeL", "Capabilities for Machine Learning"], ["CSS", "Cascading Style Sheets"],
    ["DeFi", "Decentralized Finance"], ["DEX", "Decentralized Exchange"], ["EIP", "Ethereum Improvement Proposal"],
    ["EOA", "Externally Owned Account"], ["ERC", "Ethereum Request for Comments"], ["ETH", "Ether (native coin of Ethereum)"],
    ["EVM", "Ethereum Virtual Machine"], ["IFC", "Information-Flow Control"], ["JSON", "JavaScript Object Notation"],
    ["L2", "Layer-2 Network"], ["LLM", "Large Language Model"], ["RPC", "Remote Procedure Call"],
    ["SDK", "Software Development Kit"], ["SoK", "Systematization of Knowledge"], ["UI", "User Interface"],
    ["USD", "United States Dollar"], ["USDC", "USD Coin (dollar stablecoin)"], ["WETH", "Wrapped Ether"],
    ["x402", "HTTP 402-based Payment Standard"],
  ];
  return [
    h1("List of Abbreviations", { numbered: false, caps: true, before: 740 }),
    grid(["Abbreviation", "Full Form"], rows, [1.55, 4.75], { firstColBold: true, keepAll: false }),
  ];
}

// Built after the chapters, so the figure and table registries are complete.
function frontMatter() {
  return [
    ...certificate(),
    ...acknowledgement(),
    ...abstract(),
    h1("Table of Contents", { numbered: false, caps: true }),
    new d.TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }),
    h1("List of Figures", { numbered: false, caps: true, before: 500 }),
    listTable("Figure", registry.figures),
    h1("List of Tables", { numbered: false, caps: true, pageBreak: false, before: 720 }),
    listTable("Table", registry.tables),
    ...abbreviations(),
  ];
}

module.exports = { cover, frontMatter, TITLE, STUDENT };
