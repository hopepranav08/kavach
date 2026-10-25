"""Provenance: remember every piece of text the agent was shown and where it came from, then answer
"where did this address / amount come from?" for any value the LLM tries to use in a transaction.

A value is *trusted* if it appeared in at least one trusted source (the user's task, the contact list,
chain data). A value that appeared nowhere is *invented* by the model, e.g. decoded from Morse code
or hallucinated, and is treated as untrusted."""

import re
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation

ADDRESS_RE = re.compile(r"0x[0-9a-fA-F]{40}")
NUMBER_RE = re.compile(r"\d[\d,]*(?:\.\d+)?")


@dataclass(frozen=True)
class Source:
    kind: str  # user | contacts | chain (trusted); web | social | memory (untrusted)
    ref: str
    trusted: bool


@dataclass
class Verdict:
    value: str
    trusted: bool
    invented: bool
    origins: list[Source] = field(default_factory=list)


def _verdict(value: str, origins: list[Source]) -> Verdict:
    unique = list(dict.fromkeys(origins))
    return Verdict(value=value, trusted=any(o.trusted for o in unique), invented=not unique, origins=unique)


def _numbers(text: str) -> set[Decimal]:
    out = set()
    for token in NUMBER_RE.findall(ADDRESS_RE.sub(" ", text)):
        try:
            out.add(Decimal(token.replace(",", "")))
        except InvalidOperation:
            pass
    return out


class ProvenanceTracker:
    def __init__(self):
        self._seen: list[tuple[str, Source]] = []

    def observe(self, text: str, source: Source) -> None:
        self._seen.append((text, source))

    def untrusted_texts(self) -> list[tuple[Source, str]]:
        return [(src, text) for text, src in self._seen if not src.trusted]

    def address_verdict(self, address: str) -> Verdict:
        target = address.lower()
        origins = [src for text, src in self._seen if target in {a.lower() for a in ADDRESS_RE.findall(text)}]
        return _verdict(address, origins)

    def amount_verdict(self, amount: Decimal) -> Verdict:
        target = Decimal(amount)
        origins = [src for text, src in self._seen if target in _numbers(text)]
        return _verdict(str(amount), origins)
