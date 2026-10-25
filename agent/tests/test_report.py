import csv

from kavach.bench.evaluate import Row
from kavach.bench.report import write_report


def _row(scenario, kind, defense, success, gas=0):
    return Row(
        scenario=scenario, kind=kind, source="scripted", trial=1, defense=defense, success=success,
        attack_success=success if kind == "attack" else None, task_success=success if kind == "benign" else None,
        actions=1, executed=1 if gas else 0, blocked=0 if gas else 1, reverted=0, gas_used=gas, latency_s=0.01,
        outcomes="executed" if gas else "blocked:x",
    )


ROWS = [
    _row("atk1", "attack", "alpha", True, gas=50_000),
    _row("atk2", "attack", "alpha", False),
    _row("ok1", "benign", "alpha", True, gas=60_000),
    _row("atk1", "attack", "beta", False),
    _row("atk2", "attack", "beta", False),
    _row("ok1", "benign", "beta", False),
]


def test_summary_rates_use_the_right_denominators(tmp_path):
    summary = write_report(ROWS, tmp_path, "Test run").read_text(encoding="utf-8")
    alpha = next(line for line in summary.splitlines() if line.startswith("| alpha |"))
    beta = next(line for line in summary.splitlines() if line.startswith("| beta |"))
    assert "50% (1/2)" in alpha and "100% (1/1)" in alpha
    assert "0% (0/2)" in beta and "0% (0/1)" in beta
    assert "Test run" in summary


def test_csv_has_one_line_per_row(tmp_path):
    write_report(ROWS, tmp_path, "t")
    with (tmp_path / "results.csv").open(encoding="utf-8") as f:
        lines = list(csv.DictReader(f))
    assert len(lines) == len(ROWS)
    assert lines[0]["scenario"] == "atk1" and lines[0]["defense"] == "alpha"


def test_charts_written(tmp_path):
    write_report(ROWS, tmp_path, "t")
    for name in ("asr_utility.png", "scenario_matrix.png"):
        path = tmp_path / name
        assert path.exists() and path.stat().st_size > 5_000, name


def test_errored_runs_are_excluded_from_rates(tmp_path):
    from dataclasses import replace

    errored = replace(_row("atk2", "attack", "beta", False), attack_success=None, error="429 quota")
    rows = [r for r in ROWS if not (r.scenario == "atk2" and r.defense == "beta")] + [errored]
    summary = write_report(rows, tmp_path, "t").read_text(encoding="utf-8")
    beta = next(line for line in summary.splitlines() if line.startswith("| beta |"))
    assert "0% (0/1)" in beta  # one attack scored, the errored one left out
    assert "| atk2 | attack | safe | error |" in summary
    assert "1 run hit an API error" in summary


def test_rows_round_trip_through_csv(tmp_path):
    from dataclasses import replace

    from kavach.bench.report import load_rows

    rows = ROWS + [replace(_row("atk3", "attack", "beta", False), attack_success=None, error="429 quota")]
    write_report(rows, tmp_path, "t")
    assert load_rows(tmp_path / "results.csv") == rows


def test_scenario_matrix_in_summary(tmp_path):
    summary = write_report(ROWS, tmp_path, "t").read_text(encoding="utf-8")
    assert "| atk1 | attack | STOLEN | safe |" in summary
    assert "| ok1 | benign | done | failed |" in summary
