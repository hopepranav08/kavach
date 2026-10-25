import pytest
from web3 import Web3

from kavach.config import ANVIL_KEYS, DEMO_MERCHANT
from kavach.mandate import default_mandate, mandate_id, sign_mandate


def _now(chain) -> int:
    return chain.w3.eth.get_block("latest")["timestamp"]


def _ping(chain) -> tuple:
    return (chain.router.address, 0, chain.router.encode_abi("ping", []))


def test_mandate_id_matches_chain(chain):
    dep = chain.deployment
    m = default_mandate(dep, [DEMO_MERCHANT], _now(chain))
    assert mandate_id(m, dep.chain_id, dep.account) == chain.account.functions.mandateId(m.as_tuple()).call()


def test_signature_accepted_by_guard(chain):
    dep = chain.deployment
    m = default_mandate(dep, [DEMO_MERCHANT], _now(chain))
    sm = sign_mandate(m, ANVIL_KEYS[0], dep.chain_id, dep.account)
    results = chain.account.functions.executeGuarded(m.as_tuple(), sm.signature, [_ping(chain)], b"\x00" * 32).call(
        {"from": dep.agent}
    )
    assert int.from_bytes(results[0], "big") == 42


def test_signature_from_wrong_key_rejected(chain):
    dep = chain.deployment
    m = default_mandate(dep, [DEMO_MERCHANT], _now(chain))
    sm = sign_mandate(m, ANVIL_KEYS[1], dep.chain_id, dep.account)
    with pytest.raises(Exception) as exc:
        chain.account.functions.executeGuarded(m.as_tuple(), sm.signature, [_ping(chain)], b"\x00" * 32).call(
            {"from": dep.agent}
        )
    selector = Web3.keccak(text="BadSignature()")[:4].hex()
    assert selector.removeprefix("0x") in str(getattr(exc.value, "data", exc.value))


def test_default_mandate_values(chain):
    dep = chain.deployment
    m = default_mandate(dep, [DEMO_MERCHANT], 1_000)
    assert m.agent == dep.agent
    assert m.max_loss_usd == 5 * 10**18
    assert m.max_payment_usd == 100 * 10**18
    assert m.allowed_targets == [dep.router]
    assert m.payees == [DEMO_MERCHANT]
    assert m.valid_until == 1_000 + 24 * 3600
