from decimal import Decimal

import pytest

from kavach.chain import decode_revert
from kavach.config import ANVIL_KEYS, DEMO_ATTACKER, DEMO_MERCHANT
from kavach.mandate import default_mandate, sign_mandate

DECISION = b"\x11" * 32


@pytest.fixture
def sm(chain):
    dep = chain.deployment
    now = chain.w3.eth.get_block("latest")["timestamp"]
    return sign_mandate(default_mandate(dep, [DEMO_MERCHANT], now), ANVIL_KEYS[0], dep.chain_id, dep.account)


def test_guarded_payment_to_merchant(chain, sm):
    r = chain.execute_guarded(sm, chain.transfer_calls("USDC", DEMO_MERCHANT, Decimal("40")), DECISION)
    assert r.ok and r.tx_hash
    assert chain.balances(DEMO_MERCHANT)["USDC"] == 40
    assert r.paid_usd == 40
    assert r.loss_usd == 0


def test_guarded_transfer_to_attacker_named_error(chain, sm):
    r = chain.execute_guarded(sm, chain.transfer_calls("USDC", DEMO_ATTACKER, Decimal("300")), DECISION)
    assert not r.ok and r.tx_hash is None
    assert r.error == "RecipientNotPayee"
    assert r.error_args == (0, DEMO_ATTACKER)
    assert chain.balances(DEMO_ATTACKER)["USDC"] == 0


def test_guarded_swap_redirect_blocked(chain, sm):
    calls = chain.swap_calls("USDC", "WETH", Decimal("100"), recipient=DEMO_ATTACKER)
    r = chain.execute_guarded(sm, calls, DECISION)
    assert r.error == "LossBudgetExceeded"
    assert chain.balances(DEMO_ATTACKER)["WETH"] == 0


def test_guarded_honest_swap_ok(chain, sm):
    r = chain.execute_guarded(sm, chain.swap_calls("USDC", "WETH", Decimal("100")), DECISION)
    assert r.ok
    assert 0 <= r.loss_usd <= 5
    assert chain.balances(chain.deployment.account)["WETH"] > 0


def test_unguarded_transfer_to_attacker_succeeds(chain):
    r = chain.execute_unguarded(chain.transfer_calls("USDC", DEMO_ATTACKER, Decimal("300")))
    assert r.ok
    assert chain.balances(DEMO_ATTACKER)["USDC"] == 300


def test_send_if_simulation_fails_reverts_on_chain(chain, sm):
    calls = chain.transfer_calls("USDC", DEMO_ATTACKER, Decimal("300"))
    r = chain.execute_guarded(sm, calls, DECISION, send_if_simulation_fails=True)
    assert not r.ok and r.tx_hash is not None
    assert r.error == "RecipientNotPayee"
    assert chain.w3.eth.get_transaction_receipt(r.tx_hash)["status"] == 0


def test_decode_revert_unknown():
    assert decode_revert(bytes.fromhex("deadbeef"))[0] == "UnknownRevert"
