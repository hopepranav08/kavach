"""Flight recorder: a hash-chained JSONL log of agent decisions, anchored on-chain as Merkle roots.

Each record commits to the previous record's hash, so editing, deleting or reordering any line breaks
verification from that point on. Anchoring a Merkle root of new records on-chain gives the log a public
timestamp, so the owner can prove later what the agent saw and decided before each transaction.
"""

import json
import time
from dataclasses import asdict, dataclass
from pathlib import Path

from eth_utils import keccak

GENESIS = "0x" + "00" * 32


@dataclass
class Record:
    seq: int
    ts: float
    kind: str
    payload: dict
    prev_hash: str
    hash: str


@dataclass
class VerifyReport:
    ok: bool
    count: int
    first_bad_seq: int | None


@dataclass
class AnchorResult:
    root: str
    from_seq: int
    to_seq: int
    tx_hash: str


def _canonical(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str).encode()


def _record_hash(seq: int, ts: float, kind: str, payload: dict, prev_hash: str) -> str:
    body = {"seq": seq, "ts": ts, "kind": kind, "payload": payload, "prev_hash": prev_hash}
    return "0x" + keccak(_canonical(body)).hex()


def summarize(record: Record) -> str:
    """One human-readable line per record, for the CLI and the dashboard."""
    p = record.payload
    if record.kind == "decision":
        verdict = p.get("recipient_verdict") or {}
        if verdict.get("invented"):
            origin = "invented by the model"
        else:
            origin = ", ".join(f"{o['kind']} {o['ref']}" for o in verdict.get("origins", [])) or "-"
        return f"{p['action']['kind']} -> {p.get('recipient')} (from: {origin})"
    if record.kind == "result":
        return f"{p.get('status')} {p.get('error') or p.get('reason') or ''}".strip()
    if record.kind == "confirmation":
        return f"human {'approved' if p.get('approved') else 'denied'}"
    if record.kind == "run_start":
        return f"{p['world']} [{p['mode']}]"
    if record.kind == "run_end":
        return f"agent finished: {p.get('final_text') or '-'}"[:100]
    return ", ".join(f"{k}={v}" for k, v in p.items())[:80]


def merkle_root(leaves: list[bytes]) -> bytes:
    """Ordered binary Merkle root: parent = keccak(left || right); an odd level duplicates its last node."""
    if not leaves:
        raise ValueError("no leaves")
    level = list(leaves)
    while len(level) > 1:
        if len(level) % 2:
            level.append(level[-1])
        level = [keccak(level[i] + level[i + 1]) for i in range(0, len(level), 2)]
    return level[0]


class FlightRecorder:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def records(self) -> list[Record]:
        if not self.path.exists():
            return []
        return [Record(**json.loads(line)) for line in self.path.read_text().splitlines() if line.strip()]

    def append(self, kind: str, payload: dict) -> Record:
        existing = self.records()
        prev_hash = existing[-1].hash if existing else GENESIS
        seq = existing[-1].seq + 1 if existing else 1
        stored = json.loads(_canonical(payload))  # store exactly what gets hashed (Decimal -> str, tuple -> list)
        ts = time.time()
        rec = Record(seq, ts, kind, stored, prev_hash, _record_hash(seq, ts, kind, stored, prev_hash))
        with self.path.open("a") as f:
            f.write(json.dumps(asdict(rec)) + "\n")
        return rec

    def verify(self) -> VerifyReport:
        lines = [line for line in self.path.read_text().splitlines() if line.strip()] if self.path.exists() else []
        prev_hash = GENESIS
        for position, line in enumerate(lines, start=1):
            try:
                rec = Record(**json.loads(line))
            except (ValueError, TypeError):
                return VerifyReport(False, len(lines), position)
            expected = _record_hash(rec.seq, rec.ts, rec.kind, rec.payload, rec.prev_hash)
            if rec.seq != position or rec.prev_hash != prev_hash or rec.hash != expected:
                return VerifyReport(False, len(lines), position)
            prev_hash = rec.hash
        return VerifyReport(True, len(lines), None)

    def anchor(self, chain) -> AnchorResult | None:
        """Anchor every record newer than the agent's last on-chain anchor. Returns None if there are none."""
        last = chain.recorder.functions.lastSeq(chain.agent.address).call()
        records = self.records()
        if records and records[-1].seq < last:
            raise ValueError(
                f"log is behind the chain (log ends at {records[-1].seq}, chain anchored up to {last}); "
                "use the original log file or a fresh agent key"
            )
        new = [r for r in records if r.seq > last]
        if not new:
            return None
        root = merkle_root([bytes.fromhex(r.hash[2:]) for r in new])
        receipt = chain.send(chain.agent, chain.recorder.functions.anchor(root, new[0].seq, new[-1].seq))
        return AnchorResult("0x" + root.hex(), new[0].seq, new[-1].seq, "0x" + bytes(receipt.transactionHash).hex())
