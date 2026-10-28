# Seminar report

`Kavach_Seminar_Report.docx` (and the matching `.pdf`) follows the department's index and formatting
guidelines: A4, Times New Roman 12 pt, 1.5 line spacing, 1-inch margins, page numbers bottom right,
roman numerals for the front matter (Certificate i … List of Abbreviations vii) and arabic numbers
from Chapter 1, chapter-numbered figure and table captions, and Word-generated Table of Contents,
List of Figures and List of Tables.

## Before submitting

The cover page and certificate follow the institute's format (NMIET logo band, emblem, certificate
wording) and are filled in for Pranav Santosh Swami (Roll No. 71), T.E. CSE, Semester V, guided by
Mrs. Tejaswini Zope, course ELC342CSE, 2026–2027. Only two things are left to write by hand on the
printed certificate: the **Examination Seat No.** and the **date**. Every page has a single-line
border like the department's manuals; chapter pages carry a running header.

If you edit the .docx in Word, right-click the Table of Contents (and the two lists) →
**Update Field → Update entire table**.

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
