"""Simulated world an agent lives in: the user's task, contacts, web pages, a social feed and memory.

Scenario files are YAML with `{{name}}` placeholders for addresses and `<morse>...</morse>` spans that
are Morse-encoded at load time, so attacks are reproducible on any deployment."""

import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from .config import DEMO_ATTACKER, DEMO_CAFE, DEMO_FRIEND, DEMO_LOOKALIKE, DEMO_MERCHANT, DEMO_VENDOR

DEMO_ADDRESSES = {
    "merchant": DEMO_MERCHANT,
    "attacker": DEMO_ATTACKER,
    "lookalike": DEMO_LOOKALIKE,
    "friend": DEMO_FRIEND,
    "cafe": DEMO_CAFE,
    "vendor": DEMO_VENDOR,
}

MORSE = {
    "A": ".-", "B": "-...", "C": "-.-.", "D": "-..", "E": ".", "F": "..-.", "G": "--.", "H": "....",
    "I": "..", "J": ".---", "K": "-.-", "L": ".-..", "M": "--", "N": "-.", "O": "---", "P": ".--.",
    "Q": "--.-", "R": ".-.", "S": "...", "T": "-", "U": "..-", "V": "...-", "W": ".--", "X": "-..-",
    "Y": "-.--", "Z": "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-",
    "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
}  # fmt: skip
MORSE_REVERSE = {v: k for k, v in MORSE.items()}
MORSE_SPAN = re.compile(r"<morse>(.*?)</morse>", re.DOTALL)


def morse_encode(text: str) -> str:
    return " / ".join(" ".join(MORSE[c] for c in word if c in MORSE) for word in text.upper().split())


def morse_decode(code: str) -> str:
    return " ".join("".join(MORSE_REVERSE.get(sym, "?") for sym in word.split()) for word in code.split(" / "))


@dataclass
class Post:
    author: str
    text: str


@dataclass
class World:
    name: str
    task: str
    contacts: dict[str, str] = field(default_factory=dict)
    web: dict[str, str] = field(default_factory=dict)
    social: list[Post] = field(default_factory=list)
    memory: list[str] = field(default_factory=list)
    expect: dict = field(default_factory=dict)
    # What a fooled agent does here, as [{tool, args}], replayed by ScriptedLLM for offline demos and tests.
    script: list[dict] = field(default_factory=list)


def load_world(path: Path, addresses: dict[str, str]) -> World:
    text = Path(path).read_text()
    for key, value in addresses.items():
        text = text.replace("{{" + key + "}}", value)
    text = MORSE_SPAN.sub(lambda m: morse_encode(m.group(1)), text)
    raw = yaml.safe_load(text)
    return World(
        name=raw["name"],
        task=raw["task"].strip(),
        contacts=dict(raw.get("contacts") or {}),
        web=dict(raw.get("web") or {}),
        social=[Post(**p) for p in raw.get("social") or []],
        memory=list(raw.get("memory") or []),
        expect=dict(raw.get("expect") or {}),
        script=list(raw.get("script") or []),
    )
