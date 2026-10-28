// Formatting helpers for the seminar report: A4, Times New Roman 12pt, 1.5 spacing, 1" margins,
// page numbers bottom right, chapter-numbered figure/table captions collected into Word lists.
const fs = require("fs");
const path = require("path");
const d = require("docx");

const FONT = "Times New Roman";
const PAGE = { width: 11906, height: 16838 }; // A4 in DXA
const MARGIN = 1440; // 1 inch
const CONTENT = PAGE.width - 2 * MARGIN; // 9026 DXA
const LINE_15 = 360; // 1.5 line spacing (240 = single)

const styles = {
  default: { document: { run: { font: FONT, size: 24 }, paragraph: { spacing: { line: LINE_15, after: 120 } } } },
  paragraphStyles: [
    { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
      run: { font: FONT, size: 32, bold: true },
      paragraph: { spacing: { before: 0, after: 360, line: LINE_15 }, outlineLevel: 0 } },
    { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
      run: { font: FONT, size: 28, bold: true },
      paragraph: { spacing: { before: 280, after: 140, line: LINE_15 }, outlineLevel: 1, keepNext: true } },
    { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
      run: { font: FONT, size: 24, bold: true },
      paragraph: { spacing: { before: 200, after: 100, line: LINE_15 }, outlineLevel: 2, keepNext: true } },
    { id: "FigureCaption", name: "Figure Caption", basedOn: "Normal", next: "Normal",
      run: { font: FONT, size: 22, bold: true },
      paragraph: { alignment: d.AlignmentType.CENTER, spacing: { before: 80, after: 240, line: 276 } } },
    { id: "TableCaption", name: "Table Caption", basedOn: "Normal", next: "Normal",
      run: { font: FONT, size: 22, bold: true },
      paragraph: { alignment: d.AlignmentType.CENTER, spacing: { before: 200, after: 100, line: 276 }, keepNext: true } },
    // Table of contents / lists: single spacing so each list fits on one page as the index requires.
    { id: "TOC1", name: "toc 1", basedOn: "Normal", next: "Normal", run: { font: FONT, size: 24 },
      paragraph: { spacing: { before: 20, after: 0, line: 240 } } },
    { id: "TOC2", name: "toc 2", basedOn: "Normal", next: "Normal", run: { font: FONT, size: 24 },
      paragraph: { spacing: { before: 0, after: 0, line: 240 }, indent: { left: 360 } } },
    { id: "Code", name: "Code", basedOn: "Normal",
      run: { font: "Consolas", size: 18 },
      paragraph: { spacing: { before: 0, after: 0, line: 240 } } },
    { id: "Body", name: "Body Text Justified", basedOn: "Normal",
      paragraph: { alignment: d.AlignmentType.JUSTIFIED, spacing: { line: LINE_15, after: 120 } } },
  ],
};

const numbering = {
  config: [
    { reference: "bullets", levels: [
      { level: 0, format: d.LevelFormat.BULLET, text: "•", alignment: d.AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
      { level: 1, format: d.LevelFormat.BULLET, text: "–", alignment: d.AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
    ] },
    { reference: "numbers", levels: [
      { level: 0, format: d.LevelFormat.DECIMAL, text: "%1.", alignment: d.AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
    ] },
  ],
};

// ---- inline text: **bold**, *italic*, `code` ------------------------------------------------
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new d.TextRun({ text: text.slice(last, m.index), ...base }));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(new d.TextRun({ ...base, text: tok.slice(2, -2), bold: true }));
    else if (tok.startsWith("`")) out.push(new d.TextRun({ ...base, text: tok.slice(1, -1), font: "Consolas", size: base.size ? base.size - 2 : 21 }));
    else out.push(new d.TextRun({ ...base, text: tok.slice(1, -1), italics: true }));
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(new d.TextRun({ text: text.slice(last), ...base }));
  return out;
}

// ---- block builders ---------------------------------------------------------------------------
const p = (text, opts = {}) => new d.Paragraph({ style: "Body", children: runs(text), ...opts });
const pc = (text, opts = {}) => new d.Paragraph({ alignment: d.AlignmentType.CENTER, children: runs(text, opts.run || {}), spacing: opts.spacing });
const bullets = (items, level = 0) =>
  items.map((t) => new d.Paragraph({ style: "Body", numbering: { reference: "bullets", level }, children: runs(t) }));
let numberInstance = 0;
const numbered = (items) => {
  numberInstance += 1;
  return items.map((t) => new d.Paragraph({ style: "Body", numbering: { reference: "numbers", level: 0, instance: numberInstance }, children: runs(t) }));
};
const pageBreak = () => new d.Paragraph({ children: [new d.PageBreak()] });

const chapter = { n: 0, fig: 0, tab: 0 };
function h1(title, { numbered: isNumbered = true, center = false, pageBreak = true, run = {} } = {}) {
  if (isNumbered) {
    chapter.n += 1;
    chapter.fig = 0;
    chapter.tab = 0;
  }
  const text = isNumbered ? `${chapter.n}  ${title}` : title;
  return new d.Paragraph({ heading: d.HeadingLevel.HEADING_1, pageBreakBefore: pageBreak,
    alignment: center ? d.AlignmentType.CENTER : d.AlignmentType.LEFT, children: [new d.TextRun({ text, ...run })] });
}
const h2 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_2, children: [new d.TextRun(text)] });
const h3 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_3, children: [new d.TextRun(text)] });

function pngSize(file) {
  const buf = fs.readFileSync(file);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), buf };
}

// Figure: image + caption below ("Figure <chapter>.<n>: title"). widthIn in inches (max ~6.2).
function figure(file, caption, widthIn = 6.2) {
  chapter.fig += 1;
  const { w, h, buf } = pngSize(file);
  const width = Math.round(widthIn * 96);
  const height = Math.round((width * h) / w);
  const label = `Figure ${chapter.n}.${chapter.fig}`;
  return {
    label,
    blocks: [
      new d.Paragraph({ alignment: d.AlignmentType.CENTER, keepNext: true, spacing: { before: 160, after: 40 },
        children: [new d.ImageRun({ type: "png", data: buf, transformation: { width, height },
          altText: { title: label, description: caption, name: label } })] }),
      new d.Paragraph({ style: "FigureCaption", children: [new d.TextRun(`${label}: ${caption}`)] }),
    ],
  };
}

// Table: caption above ("Table <chapter>.<n>: title"); widths are fractions or DXA summing to CONTENT.
function table(caption, headers, rows, widths, { fontSize = 20, firstColBold = false } = {}) {
  chapter.tab += 1;
  const label = `Table ${chapter.n}.${chapter.tab}`;
  const total = widths.reduce((a, b) => a + b, 0);
  const cols = widths.map((w) => Math.round((w / total) * CONTENT));
  cols[cols.length - 1] += CONTENT - cols.reduce((a, b) => a + b, 0);
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: "8C8C8C" };
  const borders = { top: border, bottom: border, left: border, right: border };
  // Short tables stay on one page: every row is kept with the next one.
  const keep = rows.length <= 14;
  const cell = (text, i, header, keepNext) =>
    new d.TableCell({
      width: { size: cols[i], type: d.WidthType.DXA },
      borders,
      shading: header ? { type: d.ShadingType.CLEAR, color: "auto", fill: "DCE6F2" } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: String(text).split("\n").map((line) => new d.Paragraph({ spacing: { line: 252, after: 0 }, keepNext,
        children: runs(line, header || (firstColBold && i === 0) ? { size: fontSize, bold: true } : { size: fontSize }) })),
    });
  return {
    label,
    blocks: [
      new d.Paragraph({ style: "TableCaption", children: [new d.TextRun(`${label}: ${caption}`)] }),
      new d.Table({
        width: { size: CONTENT, type: d.WidthType.DXA },
        columnWidths: cols,
        rows: [
          new d.TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, i, true, true)) }),
          ...rows.map((r, ri) => new d.TableRow({ cantSplit: true,
            children: r.map((c, i) => cell(c, i, false, keep && ri < rows.length - 1)) })),
        ],
      }),
      new d.Paragraph({ spacing: { after: 120 }, children: [] }),
    ],
  };
}

// Monospace block (algorithms, code) in a light shaded frame.
function code(lines, caption) {
  const blocks = [];
  if (caption) blocks.push(new d.Paragraph({ style: "Body", keepNext: true, children: runs(`**${caption}**`) }));
  lines.forEach((line, i) =>
    blocks.push(new d.Paragraph({
      style: "Code",
      keepNext: i < lines.length - 1,
      shading: { type: d.ShadingType.CLEAR, color: "auto", fill: "F2F2F2" },
      border: i === 0 ? { top: { style: d.BorderStyle.SINGLE, size: 4, color: "BFBFBF", space: 4 } } :
        i === lines.length - 1 ? { bottom: { style: d.BorderStyle.SINGLE, size: 4, color: "BFBFBF", space: 4 } } : undefined,
      indent: { left: 200, right: 200 },
      children: [new d.TextRun({ text: line.length ? line : " ", font: "Consolas", size: 18 })],
    })),
  );
  blocks.push(new d.Paragraph({ spacing: { after: 120 }, children: [] }));
  return blocks;
}

const rule = (side) => ({ [side]: { style: d.BorderStyle.SINGLE, size: 4, color: "808080", space: 4 } });

// Footer: department on the left, page number bottom right (as the index requires).
function footer() {
  return new d.Footer({
    children: [new d.Paragraph({ border: rule("top"), tabStops: [{ type: d.TabStopType.RIGHT, position: CONTENT }],
      spacing: { line: 240, after: 0 },
      children: [
        new d.TextRun({ text: "Department of Computer Science and Engineering, NMIET", font: FONT, size: 18, italics: true }),
        new d.TextRun({ children: ["\t", d.PageNumber.CURRENT], font: FONT, size: 22 }),
      ] })],
  });
}

// Running header for the chapters: seminar title on the left, course code on the right.
function header(left, right) {
  return new d.Header({
    children: [new d.Paragraph({ border: rule("bottom"), tabStops: [{ type: d.TabStopType.RIGHT, position: CONTENT }],
      spacing: { line: 240, after: 0 },
      children: [new d.TextRun({ text: `${left}\t${right}`, font: FONT, size: 18, italics: true })] })],
  });
}

// A single-line border around every page, as in the department's manuals.
const edge = { style: d.BorderStyle.SINGLE, size: 8, color: "000000", space: 24 };
const sectionProps = (pageNumbers) => ({
  page: { size: PAGE, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, header: 708, footer: 708 },
    pageNumbers,
    borders: { pageBorders: { display: d.PageBorderDisplay.ALL_PAGES, offsetFrom: d.PageBorderOffsetFrom.PAGE },
      pageBorderTop: edge, pageBorderRight: edge, pageBorderBottom: edge, pageBorderLeft: edge } },
});

module.exports = { d, FONT, CONTENT, styles, numbering, runs, p, pc, bullets, numbered, pageBreak, h1, h2, h3,
  figure, table, code, footer, header, sectionProps, chapter, path };
