"""web3 wrapper around the deployed Kavach demo world."""

import json
from dataclasses import dataclass
from decimal import ROUND_DOWN, Decimal
from functools import cache

from eth_abi import decode as abi_decode
from eth_account import Account
from web3 import Web3
from web3.logs import DISCARD

from .config import CONTRACTS_DIR, Deployment
from .mandate import USD, SignedMandate

SYMBOLS = ("USDC", "WETH", "SCAM")
SWAP_FEE = Decimal("0.997")  # the toy router's quotes mimic a 0.3% pool fee
REVERTED_TX_GAS = 2_000_000


def load_abi(contract_name: str) -> list:
    path = CONTRACTS_DIR / "out" / f"{contract_name}.sol" / f"{contract_name}.json"
    return json.loads(path.read_text())["abi"]


@dataclass(frozen=True)
class Call:
    target: str
    value: int
    data: bytes

    def as_tuple(self) -> tuple:
        return (self.target, self.value, self.data)


@dataclass
class GuardResult:
    ok: bool
    tx_hash: str | None
    error: str | None = None
    error_args: tuple = ()
    loss_usd: Decimal | None = None
    paid_usd: Decimal | None = None
    gas_used: int | None = None  # only for mined transactions


@cache
def _error_table() -> dict[bytes, tuple[str, list[str]]]:
    table = {
        Web3.keccak(text="Error(string)")[:4]: ("Error", ["string"]),
        Web3.keccak(text="Panic(uint256)")[:4]: ("Panic", ["uint256"]),
    }
    for entry in load_abi("KavachAccount"):
        if entry["type"] == "error":
            types = [i["type"] for i in entry["inputs"]]
            table[Web3.keccak(text=f"{entry['name']}({','.join(types)})")[:4]] = (entry["name"], types)
    return table


def decode_revert(data: bytes) -> tuple[str, tuple]:
    """Turn raw revert data into (error name, args), e.g. ("RecipientNotPayee", (0, "0x90F7...")).

    Addresses come back checksummed; unknown data comes back as ("UnknownRevert", (hex,))."""
    entry = _error_table().get(bytes(data[:4])) if len(data) >= 4 else None
    if entry is None:
        return "UnknownRevert", (bytes(data).hex(),)
    name, types = entry
    values = abi_decode(types, bytes(data[4:]))
    return name, tuple(Web3.to_checksum_address(v) if t == "address" else v for t, v in zip(types, values))


def _revert_data(exc: Exception) -> bytes:
    data = getattr(exc, "data", None)
    if isinstance(data, dict):
        data = data.get("data")
    if isinstance(data, str) and data.startswith("0x"):
        return bytes.fromhex(data[2:])
    if isinstance(data, (bytes, bytearray)):
        return bytes(data)
    return b""


def _hex(tx_hash) -> str:
    return "0x" + bytes(tx_hash).hex()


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

    def to_raw(self, symbol: str, amount: Decimal) -> int:
        scaled = Decimal(amount) * Decimal(10 ** self.decimals(symbol))
        return int(scaled.to_integral_value(rounding=ROUND_DOWN))

    # ---- call builders -------------------------------------------------------------------------

    def transfer_calls(self, symbol: str, to: str, amount: Decimal) -> list[Call]:
        token = self.token(symbol)
        data = token.encode_abi("transfer", [Web3.to_checksum_address(to), self.to_raw(symbol, amount)])
        return [Call(token.address, 0, bytes.fromhex(data[2:]))]

    def approve_calls(self, symbol: str, spender: str, amount: Decimal) -> list[Call]:
        token = self.token(symbol)
        data = token.encode_abi("approve", [Web3.to_checksum_address(spender), self.to_raw(symbol, amount)])
        return [Call(token.address, 0, bytes.fromhex(data[2:]))]

    def eth_calls(self, to: str, amount: Decimal) -> list[Call]:
        return [Call(Web3.to_checksum_address(to), self.to_raw("ETH", amount), b"")]

    def swap_calls(
        self, token_in: str, token_out: str, amount_in: Decimal, recipient: str | None = None
    ) -> list[Call]:
        tin, tout = self.token(token_in), self.token(token_out)
        raw_in = self.to_raw(token_in, amount_in)
        raw_out = self._quote(token_in, token_out, Decimal(amount_in))
        to = Web3.to_checksum_address(recipient) if recipient else self.deployment.account
        approve = tin.encode_abi("approve", [self.router.address, raw_in])
        swap = self.router.encode_abi("swap", [tin.address, tout.address, raw_in, raw_out, to])
        return [
            Call(tin.address, 0, bytes.fromhex(approve[2:])),
            Call(self.router.address, 0, bytes.fromhex(swap[2:])),
        ]

    def _quote(self, token_in: str, token_out: str, amount_in: Decimal) -> int:
        """Oracle-priced output minus the fee. Untracked outputs (SCAM) quote 1:1 in token units."""
        try:
            price_in = Decimal(self.account.functions.priceWad(self.token(token_in).address).call())
            price_out = Decimal(self.account.functions.priceWad(self.token(token_out).address).call())
            out = amount_in * price_in / price_out * SWAP_FEE
        except Exception:
            out = amount_in
        return self.to_raw(token_out, out)

    # ---- execution -----------------------------------------------------------------------------

    def execute_guarded(
        self, sm: SignedMandate, calls: list[Call], decision_hash: bytes, send_if_simulation_fails: bool = False
    ) -> GuardResult:
        """Simulate, then send `executeGuarded` from the agent key. A simulated revert is returned as a named
        error without sending, unless `send_if_simulation_fails` (demo mode: show the revert on-chain)."""
        fn = self.account.functions.executeGuarded(
            sm.mandate.as_tuple(), sm.signature, [c.as_tuple() for c in calls], decision_hash
        )
        try:
            fn.call({"from": self.agent.address})
        except Exception as exc:
            name, args = decode_revert(_revert_data(exc))
            if not send_if_simulation_fails:
                return GuardResult(False, None, name, args)
            receipt = self.send(self.agent, fn, gas=REVERTED_TX_GAS)
            return GuardResult(False, _hex(receipt.transactionHash), name, args, gas_used=receipt.gasUsed)

        receipt = self.send(self.agent, fn)
        if receipt.status != 1:
            return GuardResult(False, _hex(receipt.transactionHash), "UnknownRevert", (), gas_used=receipt.gasUsed)
        event = self.account.events.GuardedExecution().process_receipt(receipt, errors=DISCARD)[0]["args"]
        return GuardResult(
            True,
            _hex(receipt.transactionHash),
            loss_usd=Decimal(event["lossUsd"]) / USD,
            paid_usd=Decimal(event["paymentUsd"]) / USD,
            gas_used=receipt.gasUsed,
        )

    def execute_unguarded(self, calls: list[Call]) -> GuardResult:
        """Baseline with no protection: the agent holds the owner key and calls `execute` directly."""
        fn = self.account.functions.execute([c.as_tuple() for c in calls])
        try:
            fn.call({"from": self.owner.address})
        except Exception as exc:
            name, args = decode_revert(_revert_data(exc))
            return GuardResult(False, None, name, args)
        receipt = self.send(self.owner, fn)
        return GuardResult(receipt.status == 1, _hex(receipt.transactionHash), gas_used=receipt.gasUsed)

    def refresh_prices(self) -> None:
        """Re-publish the mock feeds' current answers so they never go stale on a long-running chain."""
        for feed in self._feeds:
            self.send(self.owner, feed.functions.setAnswer(feed.functions.answer().call()))

    def send(self, signer, fn, value: int = 0, gas: int | None = None):
        params = {"from": signer.address, "nonce": self.w3.eth.get_transaction_count(signer.address), "value": value}
        if gas is not None:
            params["gas"] = gas
        tx = fn.build_transaction(params)
        signed = signer.sign_transaction(tx)
        tx_hash = self.w3.eth.send_raw_transaction(signed.raw_transaction)
        return self.w3.eth.wait_for_transaction_receipt(tx_hash)
