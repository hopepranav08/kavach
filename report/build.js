// Builds the seminar report: node build.js  ->  Kavach_Seminar_Report.docx
// Then run update_fields.ps1 so Word fills in the table of contents and the page numbers of the
// List of Figures / List of Tables, and exports the PDF.
const fs = require("fs");
const path = require("path");
const { d, styles, numbering, footer, sectionProps } = require("./lib");
const { chapter1, chapter2, chapter3 } = require("./content/part1");
const { chapter4, chapter5, chapter6 } = require("./content/part2");
const { chapter7, chapter8, chapter9, references } = require("./content/part3");
const { cover, frontMatter, TITLE, STUDENT } = require("./content/front");

// chapters first: they fill the figure/table registry that the front matter lists
const body = [
  ...chapter1(), ...chapter2(), ...chapter3(), ...chapter4(), ...chapter5(), ...chapter6(),
  ...chapter7(), ...chapter8(), ...chapter9(), ...references(),
];

const doc = new d.Document({
  title: TITLE,
  subject: "Seminar report: Cybersecurity and Blockchain",
  creator: `${STUDENT.name} (Roll No. ${STUDENT.roll})`,
  description: "Kavach: outcome-bound on-chain guardrails for autonomous AI agents",
  styles,
  numbering,
  sections: [
    { properties: sectionProps(undefined), children: cover() },
    {
      properties: sectionProps({ start: 1, formatType: d.NumberFormat.UPPER_ROMAN }),
      footers: { default: footer() },
      children: frontMatter(),
    },
    {
      properties: sectionProps({ start: 1, formatType: d.NumberFormat.DECIMAL }),
      footers: { default: footer() },
      children: body,
    },
  ],
});

const out = path.join(__dirname, "Kavach_Seminar_Report.docx");
d.Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(out, buf);
  console.log(`wrote ${out} (${Math.round(buf.length / 1024)} KB)`);
});
