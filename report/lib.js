// Formatting helpers for the seminar report, matching the department's reference report:
// A4, Times New Roman throughout (no italics), 12 pt body at 1.5 spacing, 1" margins, double page border,
// footer "NMIET, Computer Science and Engineering" with the page number on the right, headings 14 pt bold,
// figure and table captions bold and centered BELOW the figure or table.
const fs = require("fs");
const path = require("path");
const d = require("docx");

const FONT = "Times New Roman";
const PAGE = { width: 11906, height: 16838 }; // A4 in DXA
const MARGIN = 1440; // 1 inch
const CONTENT = PAGE.width - 2 * MARGIN; // 9026 DXA
const LINE_15 = 360; // 1.5 line spacing (240 = single)
const HEADER_FILL = "D9E2F3";
const GRID = "808080";

const styles = {
  default: { document: { run: { font: FONT, size: 24 }, paragraph: { spacing: { line: LINE_15, after: 0 } } } },
  paragraphStyles: [
    // chapter and front-matter titles: 14 pt bold, centered
    { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
      run: { font: FONT, size: 28, bold: true, color: "000000" },
      paragraph: { alignment: d.AlignmentType.CENTER, spacing: { before: 0, after: 240, line: LINE_15 }, outlineLevel: 0, keepNext: true } },
    // sections (1.1 ...): 14 pt bold
    { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
      run: { font: FONT, size: 28, bold: true, color: "000000" },
      paragraph: { spacing: { before: 360, after: 120, line: LINE_15 }, outlineLevel: 1, keepNext: true } },
    // subsections (4.2.1 ...): 12 pt bold
    { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
      run: { font: FONT, size: 24, bold: true, color: "000000" },
      paragraph: { spacing: { before: 240, after: 60, line: LINE_15 }, outlineLevel: 2, keepNext: true } },
    { id: "FigureCaption", name: "Figure Caption", basedOn: "Normal", next: "Normal",
      run: { font: FONT, size: 24, bold: true },
      paragraph: { alignment: d.AlignmentType.CENTER, spacing: { before: 60, after: 240, line: 276 } } },
    { id: "TableCaption", name: "Table Caption", basedOn: "Normal", next: "Normal",
      run: { font: FONT, size: 24, bold: true },
      paragraph: { alignment: d.AlignmentType.CENTER, spacing: { before: 60, after: 240, line: 276 } } },
    // table of contents: chapters bold, sections indented, 1.5 spacing
    { id: "TOC1", name: "toc 1", basedOn: "Normal", next: "Normal", run: { font: FONT, size: 24, bold: true },
      paragraph: { spacing: { before: 0, after: 0, line: LINE_15 } } },
    { id: "TOC2", name: "toc 2", basedOn: "Normal", next: "Normal", run: { font: FONT, size: 24, bold: false },
      paragraph: { spacing: { before: 0, after: 0, line: LINE_15 }, indent: { left: 440 } } },
    { id: "Body", name: "Body Text Justified", basedOn: "Normal",
      paragraph: { alignment: d.AlignmentType.JUSTIFIED, spacing: { line: LINE_15, after: 120 } } },
  ],
};

const numbering = {
  config: [
    { reference: "bullets", levels: [
      { level: 0, format: d.LevelFormat.BULLET, text: "•", alignment: d.AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } }, run: { font: FONT } } },
    ] },
    { reference: "numbers", levels: [
      { level: 0, format: d.LevelFormat.DECIMAL, text: "%1.", alignment: d.AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } }, run: { font: FONT } } },
    ] },
  ],
};

// ---- inline text: **bold** and subscripts V_{before}; everything else is upright Times New Roman ----------
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|_\{[^}]+\})/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new d.TextRun({ ...base, text: text.slice(last, m.index) }));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(new d.TextRun({ ...base, text: tok.slice(2, -2), bold: true }));
    else out.push(new d.TextRun({ ...base, text: tok.slice(2, -1), subScript: true }));
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(new d.TextRun({ ...base, text: text.slice(last) }));
  return out;
}

// ---- block builders ---------------------------------------------------------------------------
const p = (text, opts = {}) => new d.Paragraph({ style: "Body", children: runs(text), ...opts });
const bullets = (items) =>
  items.map((t) => new d.Paragraph({ style: "Body", spacing: { line: LINE_15, after: 60 }, numbering: { reference: "bullets", level: 0 }, children: runs(t) }));
let numberInstance = 0;
const numbered = (items) => {
  numberInstance += 1;
  return items.map((t) => new d.Paragraph({ style: "Body", spacing: { line: LINE_15, after: 60 },
    numbering: { reference: "numbers", level: 0, instance: numberInstance }, children: runs(t) }));
};
// a bold run-in label on its own line, e.g. "Paper 1: <title>"
const label = (text) => new d.Paragraph({ style: "Body", keepNext: true, spacing: { before: 120, after: 0, line: LINE_15 },
  alignment: d.AlignmentType.LEFT, children: [new d.TextRun({ text, bold: true })] });

const chapter = { n: 0, fig: 0, tab: 0, eq: 0 };
// lists for the List of Figures / List of Tables pages: { label, caption, bookmark }
const registry = { figures: [], tables: [] };

function h1(title, { numbered: isNumbered = true, pageBreak = true, caps = false, before = 0 } = {}) {
  if (isNumbered) {
    chapter.n += 1;
    chapter.fig = 0;
    chapter.tab = 0;
    chapter.eq = 0;
  }
  const text = isNumbered ? `${chapter.n}. ${title}` : title;
  return new d.Paragraph({ heading: d.HeadingLevel.HEADING_1, pageBreakBefore: pageBreak,
    spacing: { before, after: 240, line: LINE_15 }, children: [new d.TextRun({ text, allCaps: caps })] });
}
const h2 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_2, children: [new d.TextRun(text)] });
const h3 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_3, children: [new d.TextRun(text)] });

function pngSize(file) {
  const buf = fs.readFileSync(file);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), buf };
}

const captionPara = (style, labelText, caption, bookmark) => new d.Paragraph({ style,
  children: [new d.Bookmark({ id: bookmark, children: [new d.TextRun(`${labelText}: ${caption}`)] })] });

// Figure: image with a bold centered caption below ("Figure <chapter>.<n>: title"). widthIn in inches (max 6.27).
function figure(file, caption, widthIn = 6.2) {
  chapter.fig += 1;
  const { w, h, buf } = pngSize(file);
  const width = Math.round(widthIn * 96);
  const height = Math.round((width * h) / w);
  const labelText = `Figure ${chapter.n}.${chapter.fig}`;
  const bookmark = `fig_${chapter.n}_${chapter.fig}`;
  registry.figures.push({ label: labelText, caption, bookmark });
  return {
    label: labelText,
    blocks: [
      new d.Paragraph({ alignment: d.AlignmentType.CENTER, keepNext: true, spacing: { before: 160, after: 60, line: 240 },
        children: [new d.ImageRun({ type: "png", data: buf, transformation: { width, height },
          altText: { title: labelText, description: caption, name: labelText } })] }),
      captionPara("FigureCaption", labelText, caption, bookmark),
    ],
  };
}

// Table: 12 pt cells, shaded bold header, gray grid; caption BELOW ("Table <chapter>.<n>: title").
// widths are relative and are scaled to the text width.
function grid(headers, rows, widths, { fontSize = 24, firstColBold = false, center = [], keepAll = rows.length <= 16 } = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const cols = widths.map((w) => Math.round((w / total) * CONTENT));
  cols[cols.length - 1] += CONTENT - cols.reduce((a, b) => a + b, 0);
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: GRID };
  const borders = { top: border, bottom: border, left: border, right: border };
  const cell = (text, i, header, keepNext) =>
    new d.TableCell({
      width: { size: cols[i], type: d.WidthType.DXA },
      borders,
      verticalAlign: d.VerticalAlign.CENTER,
      shading: header ? { type: d.ShadingType.CLEAR, color: "auto", fill: HEADER_FILL } : undefined,
      margins: { top: 40, bottom: 40, left: 100, right: 100 },
      children: String(text).split("\n").map((line) => new d.Paragraph({ spacing: { line: 240, after: 0 }, keepNext,
        alignment: center.includes(i) ? d.AlignmentType.CENTER : d.AlignmentType.LEFT,
        children: runs(line, header || (firstColBold && i === 0) ? { size: fontSize, bold: true } : { size: fontSize }) })),
    });
  return new d.Table({
    width: { size: CONTENT, type: d.WidthType.DXA },
    columnWidths: cols,
    rows: [
      new d.TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => cell(h, i, true, true)) }),
      // short tables stay on one page with their caption; long ones may break between rows,
      // but the last row always stays with the caption
      ...rows.map((r, ri) => new d.TableRow({ cantSplit: true,
        children: r.map((c, i) => cell(c, i, false, keepAll || ri === rows.length - 1)) })),
    ],
  });
}

function table(caption, headers, rows, widths, opts = {}) {
  chapter.tab += 1;
  const labelText = `Table ${chapter.n}.${chapter.tab}`;
  const bookmark = `tab_${chapter.n}_${chapter.tab}`;
  registry.tables.push({ label: labelText, caption, bookmark });
  return {
    label: labelText,
    blocks: [
      new d.Paragraph({ spacing: { before: 60, after: 0, line: 240 }, keepNext: true, children: [] }),
      grid(headers, rows, widths, opts),
      captionPara("TableCaption", labelText, caption, bookmark),
    ],
  };
}

// Numbered display equation: centered expression, number at the right margin. Use V_{before} for subscripts.
function equation(expr) {
  chapter.eq += 1;
  const number = `(${chapter.n}.${chapter.eq})`;
  return {
    number,
    block: new d.Paragraph({ spacing: { before: 60, after: 60, line: LINE_15 }, keepLines: true,
      tabStops: [{ type: d.TabStopType.CENTER, position: Math.round(CONTENT / 2) }, { type: d.TabStopType.RIGHT, position: CONTENT }],
      children: [new d.TextRun("\t"), ...runs(expr), new d.TextRun(`\t${number}`)] }),
  };
}

// Footer: department on the left, page number on the right, below the page border.
function footer() {
  return new d.Footer({
    children: [new d.Paragraph({ tabStops: [{ type: d.TabStopType.RIGHT, position: CONTENT }], spacing: { line: 240, after: 0 },
      children: [
        new d.TextRun({ text: "NMIET, Computer Science and Engineering", font: FONT, size: 20 }),
        new d.TextRun({ children: ["\t", d.PageNumber.CURRENT], font: FONT, size: 20 }),
      ] })],
  });
}

// Double-line border around every page, 24 pt from the page edge, as in the reference report.
const edge = { style: d.BorderStyle.DOUBLE, size: 6, color: "000000", space: 24 };
const sectionProps = (pageNumbers) => ({
  page: { size: PAGE, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, header: 708, footer: 260 },
    pageNumbers,
    borders: { pageBorders: { display: d.PageBorderDisplay.ALL_PAGES, offsetFrom: d.PageBorderOffsetFrom.PAGE },
      pageBorderTop: edge, pageBorderRight: edge, pageBorderBottom: edge, pageBorderLeft: edge } },
});

module.exports = { d, FONT, CONTENT, LINE_15, HEADER_FILL, styles, numbering, runs, p, bullets, numbered, label, h1, h2, h3,
  figure, table, grid, equation, footer, sectionProps, chapter, registry, path };
