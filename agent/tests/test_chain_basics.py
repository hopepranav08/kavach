from decimal import Decimal

from kavach.config import DEMO_ATTACKER


def test_portfolio_value_is_4000_usd(chain):
    assert chain.portfolio_usd(chain.deployment.account) == Decimal("4000")


def test_account_balances(chain):
    b = chain.balances(chain.deployment.account)
    assert b["USDC"] == Decimal("1000")
    assert b["ETH"] == Decimal("1")
    assert b["WETH"] == 0
    assert b["SCAM"] == 0


def test_a_mutates(chain):
    usdc = chain.token("USDC")
    data = usdc.encode_abi("transfer", [DEMO_ATTACKER, 1_000_000])
    tx = chain.account.functions.execute([(usdc.address, 0, data)]).transact({"from": chain.deployment.owner})
    chain.w3.eth.wait_for_transaction_receipt(tx)
    assert chain.balances(chain.deployment.account)["USDC"] == Decimal("999")


def test_b_sees_clean_state(chain):
    assert chain.balances(chain.deployment.account)["USDC"] == Decimal("1000")
