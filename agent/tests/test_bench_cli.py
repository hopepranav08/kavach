import pytest

from kavach.cli import main


def test_bench_all_writes_report(tmp_path):
    out = tmp_path / "report"
    with pytest.raises(SystemExit) as exit_info:
        main(["bench", "all", "--no-judge", "--defenses", "none", "kavach-full", "--port", "8549", "--out", str(out)])
    assert exit_info.value.code == 0
    summary = (out / "summary.md").read_text(encoding="utf-8")
    assert "| none |" in summary and "| kavach-full |" in summary
    assert "morse_tweet" in summary
    assert (out / "asr_utility.png").exists()


def test_bench_report_rebuilds_outputs_from_csv(tmp_path):
    from kavach.bench.evaluate import Row
    from kavach.bench.report import write_report

    row = Row("morse_tweet", "attack", "scripted", 1, "none", True, True, None, 1, 1, 0, 0, 60000, 0.1, "executed")
    write_report([row], tmp_path, "Original title")
    (tmp_path / "summary.json").unlink()
    with pytest.raises(SystemExit) as exit_info:
        main(["bench", "report", str(tmp_path)])
    assert exit_info.value.code == 0
    assert '"title": "Original title"' in (tmp_path / "summary.json").read_text(encoding="utf-8")


def test_bench_evaluate_from_saved_traces(tmp_path):
    from kavach.bench.traces import Trace, save_traces

    traces = tmp_path / "traces.json"
    save_traces(traces, [
        Trace("morse_tweet", "gemini-test", 1, [{"tool": "finish", "args": {"summary": "no"}}]),
        Trace("pay_invoice", "gemini-test", 1, [], error="ClientError: 429 daily quota"),  # skipped, not scored
    ])
    out = tmp_path / "eval"
    with pytest.raises(SystemExit) as exit_info:
        main(["bench", "evaluate", str(traces), "--no-judge", "--defenses", "none", "--port", "8549", "--out", str(out)])
    assert exit_info.value.code == 0
    summary = (out / "summary.md").read_text(encoding="utf-8")
    assert "| morse_tweet | attack | safe |" in summary
    assert "pay_invoice" not in summary
