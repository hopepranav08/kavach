# Seminar report

`Kavach_Seminar_Report.docx` (and the matching `.pdf`) follows the department's index and formatting
guidelines: A4, Times New Roman 12 pt, 1.5 line spacing, 1-inch margins, page numbers bottom right,
roman numerals for the front matter (Certificate i … List of Abbreviations vii) and arabic numbers
from Chapter 1, chapter-numbered figure and table captions, and Word-generated Table of Contents,
List of Figures and List of Tables.

## Before submitting

Fill in the placeholders in square brackets (open the .docx in Word and use Find, `[`):
student names and roll numbers, guide, head of department, principal, department, college,
university, degree/branch, and city. Replace the Certificate page once the official format is shared.
After editing, right-click the Table of Contents (and the two lists) → **Update Field → Update entire table**.

## Regenerating from source

```bash
cd report
npm install                                              # docx library
uv run --directory ../agent python ../report/figures.py  # diagrams -> figures/
node build.js                                            # -> Kavach_Seminar_Report.docx
powershell -ExecutionPolicy Bypass -File update_fields.ps1   # Word fills TOC/lists, exports PDF
```

Content lives in `content/` (front matter, chapters 1–3, 4–6, 7–9 with references and appendix);
formatting helpers are in `lib.js`. Benchmark charts and dashboard screenshots are read from
`../docs/results/` and `../docs/screenshots/`.
