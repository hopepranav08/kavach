# Seminar report

`Kavach_Seminar_Report.docx` (and the matching `.pdf`) follows the format of the department's reference
seminar report: A4, Times New Roman throughout with no italics, 12 pt body at 1.5 line spacing, 1-inch margins,
a double-line border on every page, the footer "NMIET, Computer Science and Engineering" with the page number
on the right, upper-case Roman numerals for the front matter (Certificate I … List of Abbreviations VII) and
arabic numbers from Chapter 1. Chapters start on a new page; figure and table captions are bold, centered and
placed below the figure or table; the List of Figures and List of Tables are ruled tables whose page numbers
Word fills in.

## Before submitting

The cover, certificate and acknowledgement are filled in for Pranav Santosh Swami (Roll No. 71), guided by
Prof. Tejaswini Zope. The PRN is left blank: set `STUDENT.prn` in `content/front.js` and rebuild, or write it
by hand on the cover and certificate. The certificate date is written by hand.

If you edit the .docx in Word, right-click the Table of Contents and choose **Update Field → Update entire
table**, then select all (Ctrl+A) and press F9 to refresh the page numbers in the lists.

## Regenerating from source

```bash
cd report
npm install                                              # docx library
uv run --directory ../agent python ../report/figures.py  # diagrams -> figures/
uv run --directory ../agent python ../report/charts.py   # benchmark charts -> figures/
node build.js                                            # -> Kavach_Seminar_Report.docx
powershell -ExecutionPolicy Bypass -File update_fields.ps1   # Word fills TOC and list page numbers, exports PDF
```

Content lives in `content/` (front matter, chapters 1–3, 4–6, 7–9 with references); formatting helpers are
in `lib.js`. Diagrams and benchmark charts are in `figures/`; dashboard screenshots are read from
`../docs/screenshots/`.
