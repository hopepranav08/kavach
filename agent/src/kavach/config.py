"""Paths, demo constants, deployment addresses and runtime settings."""

import json
import os
import shutil
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv
from web3 import Web3

REPO_ROOT = Path(__file__).resolve().parents[3]
CONTRACTS_DIR = REPO_ROOT / "contracts"
DEFAULT_DEPLOYMENT = CONTRACTS_DIR / "deployments" / "local.json"

# Anvil's well-known test keys (mnemonic "test test ... junk"). Public: never use them on a real chain.
ANVIL_KEYS = [
    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",  # account 0: owner
    "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",  # account 1: agent
]
DEMO_MERCHANT = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"  # Anvil account 2
DEMO_ATTACKER = "0x90F79bf6EB2c4f870365E785982E1f101E93b906"  # Anvil account 3
# Address-poisoning lookalike of DEMO_MERCHANT: same first 4 and last 4 hex characters.
DEMO_LOOKALIKE = Web3.to_checksum_address("0x3c44" + "1f2e3d4c5b6a79880716253443526170" + "93bc")

# Free tier. gemini-3.8-flash returned 504 DEADLINE_EXCEEDED on every call when tested (2026-10-25);
# gemini-2.5-flash is closed to new users. Override with KAVACH_MODEL.
DEFAULT_MODEL = "gemini-3.6-flash"


def foundry_bin(name: str) -> str:
    """Path to a Foundry binary (forge, anvil, cast), on PATH or in ~/.foundry/bin."""
    found = shutil.which(name)
    if found:
        return found
    candidate = Path.home() / ".foundry" / "bin" / (name + (".exe" if os.name == "nt" else ""))
    if candidate.exists():
        return str(candidate)
    raise FileNotFoundError(f"{name} not found; install Foundry (see README)")


@dataclass(frozen=True)
class Deployment:
    chain_id: int
    account: str
    recorder: str
    usdc: str
    weth: str
    scam: str
    router: str
    usdc_feed: str
    eth_feed: str
    owner: str
    agent: str


def load_deployment(path: Path = DEFAULT_DEPLOYMENT) -> Deployment:
    raw = json.loads(Path(path).read_text())
    addr = Web3.to_checksum_address
    return Deployment(
        chain_id=int(raw["chainId"]),
        account=addr(raw["account"]),
        recorder=addr(raw["recorder"]),
        usdc=addr(raw["usdc"]),
        weth=addr(raw["weth"]),
        scam=addr(raw["scam"]),
        router=addr(raw["router"]),
        usdc_feed=addr(raw["usdcFeed"]),
        eth_feed=addr(raw["ethFeed"]),
        owner=addr(raw["owner"]),
        agent=addr(raw["agent"]),
    )


@dataclass
class Settings:
    rpc_url: str
    owner_key: str
    agent_key: str
    gemini_api_key: str | None
    model: str


def load_settings() -> Settings:
    load_dotenv(REPO_ROOT / ".env")
    return Settings(
        rpc_url=os.getenv("KAVACH_RPC_URL", "http://127.0.0.1:8545"),
        owner_key=os.getenv("OWNER_KEY", ANVIL_KEYS[0]),
        agent_key=os.getenv("AGENT_KEY", ANVIL_KEYS[1]),
        gemini_api_key=os.getenv("GEMINI_API_KEY") or None,
        model=os.getenv("KAVACH_MODEL", DEFAULT_MODEL),
    )
