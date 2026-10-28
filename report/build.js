// Builds the seminar report: node build.js  ->  Kavach_Seminar_Report.docx
// Then run update_fields.ps1 so Word fills in the table of contents and the lists of figures and tables.
const fs = require("fs");
const path = require("path");
const { d, styles, numbering, footer, header, sectionProps } = require("./lib");
const { cover, frontMatter, TITLE, STUDENT, COURSE } = require("./content/front");
const { chapter1, chapter2, chapter3 } = require("./content/part1");
const { chapter4, chapter5, chapter6 } = require("./content/part2");
const { chapter7, chapter8, chapter9, references, appendix } = require("./content/part3");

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
      properties: sectionProps({ start: 1, formatType: d.NumberFormat.LOWER_ROMAN }),
      footers: { default: footer() },
      children: frontMatter(),
    },
    {
      properties: sectionProps({ start: 1, formatType: d.NumberFormat.DECIMAL }),
      headers: { default: header("Kavach: Outcome-Bound Guardrails for AI Agents", `${COURSE.name} (${COURSE.code}), ${COURSE.year}`) },
      footers: { default: footer() },
      children: [
        ...chapter1(), ...chapter2(), ...chapter3(), ...chapter4(), ...chapter5(), ...chapter6(),
        ...chapter7(), ...chapter8(), ...chapter9(), ...references(), ...appendix(),
      ],
    },
  ],
});

const out = path.join(__dirname, "Kavach_Seminar_Report.docx");
d.Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(out, buf);
  console.log(`wrote ${out} (${Math.round(buf.length / 1024)} KB)`);
});
