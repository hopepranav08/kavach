import json

import pytest
from eth_utils import keccak

from kavach.recorder import GENESIS, FlightRecorder, merkle_root


def _log(tmp_path, n: int = 3) -> FlightRecorder:
    rec = FlightRecorder(tmp_path / "log.jsonl")
    for i in range(n):
        rec.append("note", {"i": i})
    return rec


def _rewrite(path, edit) -> None:
    lines = path.read_text().splitlines()
    edit(lines)
    path.write_text("\n".join(lines) + "\n")


def test_append_chains_hashes(tmp_path):
    a, b = _log(tmp_path, 2).records()
    assert (a.seq, b.seq) == (1, 2)
    assert a.prev_hash == GENESIS
    assert b.prev_hash == a.hash


def test_verify_ok(tmp_path):
    report = _log(tmp_path).verify()
    assert report.ok and report.count == 3 and report.first_bad_seq is None


def test_verify_detects_tampered_payload(tmp_path):
    _log(tmp_path)
    path = tmp_path / "log.jsonl"

    def tamper(lines):
        rec = json.loads(lines[1])
        rec["payload"]["i"] = 99
        lines[1] = json.dumps(rec)

    _rewrite(path, tamper)
    report = FlightRecorder(path).verify()
    assert not report.ok and report.first_bad_seq == 2


def test_verify_detects_reorder(tmp_path):
    _log(tmp_path)
    path = tmp_path / "log.jsonl"

    def swap(lines):
        lines[1], lines[2] = lines[2], lines[1]

    _rewrite(path, swap)
    report = FlightRecorder(path).verify()
    assert not report.ok and report.first_bad_seq == 2


def test_reopen_continues_seq(tmp_path):
    _log(tmp_path)
    reopened = FlightRecorder(tmp_path / "log.jsonl")
    rec = reopened.append("note", {})
    assert rec.seq == 4
    assert rec.prev_hash == reopened.records()[2].hash


def test_payload_is_stored_as_hashed(tmp_path):
    from decimal import Decimal

    rec = FlightRecorder(tmp_path / "log.jsonl")
    rec.append("note", {"amount": Decimal("40.5"), "pair": ("a", "b")})
    assert FlightRecorder(tmp_path / "log.jsonl").verify().ok


def test_merkle_root_known_values():
    a, b, c = keccak(b"a"), keccak(b"b"), keccak(b"c")
    assert merkle_root([a]) == a
    assert merkle_root([a, b]) == keccak(a + b)
    assert merkle_root([a, b, c]) == keccak(keccak(a + b) + keccak(c + c))


def test_anchor_on_chain(chain, tmp_path):
    rec = _log(tmp_path)
    result = rec.anchor(chain)
    assert (result.from_seq, result.to_seq) == (1, 3)
    assert chain.recorder.functions.lastSeq(chain.deployment.agent).call() == 3

    leaves = [bytes.fromhex(r.hash[2:]) for r in rec.records()]
    assert result.root == "0x" + merkle_root(leaves).hex()
    event = chain.recorder.events.LogAnchored().get_logs(from_block=0)[-1]["args"]
    assert event["root"] == merkle_root(leaves)

    assert rec.anchor(chain) is None


def test_anchor_rejects_log_behind_chain(chain, tmp_path):
    _log(tmp_path / "a").anchor(chain)
    fresh = _log(tmp_path / "b", 1)
    with pytest.raises(ValueError, match="behind"):
        fresh.anchor(chain)
