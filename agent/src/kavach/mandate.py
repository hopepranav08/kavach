"""EIP-712 outcome mandates, matching KavachAccount.mandateId exactly."""

from dataclasses import dataclass, field

from eth_account import Account
from eth_account.messages import encode_typed_data
from eth_utils import keccak

from .config import Deployment

USD = 10**18  # contracts use WAD dollars

MANDATE_FIELDS = [
    {"name": "agent", "type": "address"},
    {"name": "nonce", "type": "uint256"},
    {"name": "validAfter", "type": "uint64"},
    {"name": "validUntil", "type": "uint64"},
    {"name": "maxLossUsd", "type": "uint256"},
    {"name": "maxPaymentUsd", "type": "uint256"},
    {"name": "allowedTargets", "type": "address[]"},
    {"name": "payees", "type": "address[]"},
]
DOMAIN_FIELDS = [
    {"name": "name", "type": "string"},
    {"name": "version", "type": "string"},
    {"name": "chainId", "type": "uint256"},
    {"name": "verifyingContract", "type": "address"},
]


@dataclass
class Mandate:
    agent: str
    nonce: int
    valid_after: int
    valid_until: int
    max_loss_usd: int
    max_payment_usd: int
    allowed_targets: list[str] = field(default_factory=list)
    payees: list[str] = field(default_factory=list)

    def as_tuple(self) -> tuple:
        return (
            self.agent,
            self.nonce,
            self.valid_after,
            self.valid_until,
            self.max_loss_usd,
            self.max_payment_usd,
            list(self.allowed_targets),
            list(self.payees),
        )


@dataclass
class SignedMandate:
    mandate: Mandate
    signature: bytes
    id: bytes


def _signable(m: Mandate, chain_id: int, account: str):
    return encode_typed_data(
        full_message={
            "types": {"EIP712Domain": DOMAIN_FIELDS, "Mandate": MANDATE_FIELDS},
            "primaryType": "Mandate",
            "domain": {"name": "Kavach", "version": "1", "chainId": chain_id, "verifyingContract": account},
            "message": {
                "agent": m.agent,
                "nonce": m.nonce,
                "validAfter": m.valid_after,
                "validUntil": m.valid_until,
                "maxLossUsd": m.max_loss_usd,
                "maxPaymentUsd": m.max_payment_usd,
                "allowedTargets": list(m.allowed_targets),
                "payees": list(m.payees),
            },
        }
    )


def mandate_id(m: Mandate, chain_id: int, account: str) -> bytes:
    signable = _signable(m, chain_id, account)
    return keccak(b"\x19" + signable.version + signable.header + signable.body)


def sign_mandate(m: Mandate, owner_key: str, chain_id: int, account: str) -> SignedMandate:
    signed = Account.sign_message(_signable(m, chain_id, account), private_key=owner_key)
    return SignedMandate(mandate=m, signature=bytes(signed.signature), id=mandate_id(m, chain_id, account))


def default_mandate(dep: Deployment, payees: list[str], now: int, hours: int = 24) -> Mandate:
    return Mandate(
        agent=dep.agent,
        nonce=now,
        valid_after=0,
        valid_until=now + hours * 3600,
        max_loss_usd=5 * USD,
        max_payment_usd=100 * USD,
        allowed_targets=[dep.router],
        payees=list(payees),
    )
