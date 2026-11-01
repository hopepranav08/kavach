"""Benchmark charts for the report, redrawn in Times New Roman to match the report's font.

Reads docs/results/assume-compromise/results.csv and writes asr_utility.png and scenario_matrix.png to figures/.
Run with the agent environment:  uv run --directory ../agent python ../report/charts.py
"""

import shutil
import tempfile
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

plt.rcParams.update({"font.family": "Times New Roman"})

from kavach.bench.report import load_rows, write_report  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "report" / "figures"

rows = load_rows(ROOT / "docs" / "results" / "assume-compromise" / "results.csv")
with tempfile.TemporaryDirectory() as tmp:
    write_report(rows, Path(tmp), "Assume-compromise benchmark")
    for name in ("asr_utility.png", "scenario_matrix.png"):
        shutil.copy(Path(tmp) / name, OUT / name)
        print("wrote", OUT / name)
