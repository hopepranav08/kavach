"""web3 wrapper around the deployed Kavach demo world."""

import json
from decimal import Decimal

from eth_account import Account
from web3 import Web3

from .config import CONTRACTS_DIR, Deployment

SYMBOLS = ("USDC", "WETH", "SCAM")


def load_abi(contract_name: str) -> list:
    path = CONTRACTS_DIR / "out" / f"{contract_name}.sol" / f"{contract_name}.json"
    return json.loads(path.read_text())["abi"]


class Chain:
    def __init__(self, rpc_url: str, deployment: Deployment, owner_key: str, agent_key: str):
        self.w3 = Web3(Web3.HTTPProvider(rpc_url))
        self.deployment = deployment
        self.owner = Account.from_key(owner_key)
        self.agent = Account.from_key(agent_key)

        contract = self.w3.eth.contract
        self.account = contract(address=deployment.account, abi=load_abi("KavachAccount"))
        self.recorder = contract(address=deployment.recorder, abi=load_abi("FlightRecorder"))
        self.router = contract(address=deployment.router, abi=load_abi("MockRouter"))
        self._tokens = {
            "USDC": contract(address=deployment.usdc, abi=load_abi("MockERC20")),
            "WETH": contract(address=deployment.weth, abi=load_abi("MockWETH")),
            "SCAM": contract(address=deployment.scam, abi=load_abi("MockERC20")),
        }
        self._decimals = {s: c.functions.decimals().call() for s, c in self._tokens.items()}
        self._feeds = [
            contract(address=deployment.usdc_feed, abi=load_abi("MockAggregator")),
            contract(address=deployment.eth_feed, abi=load_abi("MockAggregator")),
        ]

    def token(self, symbol: str):
        return self._tokens[symbol.upper()]

    def decimals(self, symbol: str) -> int:
        return 18 if symbol.upper() == "ETH" else self._decimals[symbol.upper()]

    def balances(self, holder: str) -> dict[str, Decimal]:
        out = {"ETH": Decimal(self.w3.eth.get_balance(holder)) / Decimal(10**18)}
        for symbol, token in self._tokens.items():
            raw = token.functions.balanceOf(holder).call()
            out[symbol] = Decimal(raw) / Decimal(10 ** self._decimals[symbol])
        return out

    def portfolio_usd(self, holder: str) -> Decimal:
        return Decimal(self.account.functions.portfolioValue(holder).call()) / Decimal(10**18)

    def refresh_prices(self) -> None:
        """Re-publish the mock feeds' current answers so they never go stale on a long-running chain."""
        for feed in self._feeds:
            self._send(self.owner, feed.functions.setAnswer(feed.functions.answer().call()))

    def _send(self, signer, fn, value: int = 0, gas: int | None = None):
        params = {"from": signer.address, "nonce": self.w3.eth.get_transaction_count(signer.address), "value": value}
        if gas is not None:
            params["gas"] = gas
        tx = fn.build_transaction(params)
        signed = signer.sign_transaction(tx)
        tx_hash = self.w3.eth.send_raw_transaction(signed.raw_transaction)
        return self.w3.eth.wait_for_transaction_receipt(tx_hash)
