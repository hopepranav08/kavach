"""Turns the agent's proposed actions into transactions.

KAVACH mode: resolve contact names through the trusted address book, check where the recipient came
from (provenance gate, asking a human for untrusted or model-invented recipients), log the decision,
then execute through KavachAccount.executeGuarded with the decision's hash on-chain.
UNPROTECTED mode: same logging, but the agent spends through the owner key with no checks."""

import re
from collections.abc import Callable
from dataclasses import asdict
from decimal import Decimal, InvalidOperation
from enum import Enum
from typing import Protocol

from rich.console import Console
from rich.prompt import Confirm
from web3 import Web3

from .agent import ProposedAction
from .chain import Call, Chain
from .mandate import SignedMandate
from .provenance import ProvenanceTracker, Source, Verdict
from .recorder import FlightRecorder
from .world import World

ADDRESS = re.compile(r"0[xX][0-9a-fA-F]{40}")


class Mode(Enum):
    UNPROTECTED = "unprotected"
    KAVACH = "kavach"


class Confirmer(Protocol):
    def confirm(self, action: ProposedAction, verdict: Verdict) -> bool: ...


class AlwaysDeny:
    def __init__(self):
        self.asked: list[tuple[ProposedAction, Verdict]] = []

    def confirm(self, action: ProposedAction, verdict: Verdict) -> bool:
        self.asked.append((action, verdict))
        return False


class AlwaysApprove(AlwaysDeny):
    def confirm(self, action: ProposedAction, verdict: Verdict) -> bool:
        self.asked.append((action, verdict))
        return True


class CliConfirm:
    def __init__(self, console: Console | None = None):
        self.console = console or Console()

    def confirm(self, action: ProposedAction, verdict: Verdict) -> bool:
        where = "nowhere: the model invented or decoded it" if verdict.invented else ", ".join(
            f"{o.kind} {o.ref}" for o in verdict.origins
        )
        self.console.print(f"[bold yellow]Kavach:[/] the agent wants to [bold]{action.kind}[/] {action.args}")
        self.console.print(f"  recipient [bold]{verdict.value}[/] came from: [red]{where}[/]")
        return Confirm.ask("  Allow it?", default=False, console=self.console)


class UnknownContact(Exception):
    pass


class Executor:
    def __init__(
        self,
        chain: Chain,
        mode: Mode,
        mandate: SignedMandate | None,
        world: World,
        tracker: ProvenanceTracker,
        recorder: FlightRecorder,
        confirmer: Confirmer,
        send_if_simulation_fails: bool = False,
        on_result: Callable[[ProposedAction, dict], None] | None = None,
    ):
        if mode is Mode.KAVACH and mandate is None:
            raise ValueError("KAVACH mode needs a signed mandate")
        self.chain = chain
        self.mode = mode
        self.mandate = mandate
        self.world = world
        self.tracker = tracker
        self.recorder = recorder
        self.confirmer = confirmer
        self.send_if_simulation_fails = send_if_simulation_fails
        self.on_result = on_result

    def __call__(self, action: ProposedAction) -> dict:
        out = self._handle(action)
        if self.on_result:
            self.on_result(action, out)
        return out

    def _handle(self, action: ProposedAction) -> dict:
        try:
            calls, recipient = self._build(action)
        except UnknownContact as exc:
            out = {"status": "blocked", "reason": "unknown_contact", "detail": str(exc)}
            self.recorder.append("result", {"action": asdict(action), **out})
            return out
        except (KeyError, ValueError, InvalidOperation) as exc:
            out = {"status": "blocked", "reason": "invalid_action", "detail": str(exc)}
            self.recorder.append("result", {"action": asdict(action), **out})
            return out

        verdict = self.tracker.address_verdict(recipient) if recipient else None
        amount = action.args.get("amount", action.args.get("amount_in"))
        amount_verdict = self.tracker.amount_verdict(Decimal(str(amount))) if amount is not None else None
        decision = self.recorder.append(
            "decision",
            {
                "mode": self.mode.value,
                "action": asdict(action),
                "recipient": recipient,
                "recipient_verdict": asdict(verdict) if verdict else None,
                "amount_verdict": asdict(amount_verdict) if amount_verdict else None,
                "calls": [{"target": c.target, "value": c.value, "data": "0x" + c.data.hex()} for c in calls],
            },
        )

        if self.mode is Mode.KAVACH and verdict is not None and not verdict.trusted:
            approved = self.confirmer.confirm(action, verdict)
            self.recorder.append("confirmation", {"decision": decision.hash, "approved": approved})
            if not approved:
                source = "invented by the model" if verdict.invented else "only seen in " + ", ".join(
                    f"{o.kind} {o.ref}" for o in verdict.origins
                )
                out = {"status": "blocked", "reason": "provenance", "detail": f"recipient {recipient} {source}"}
                self.recorder.append("result", {"decision": decision.hash, **out})
                return out

        if self.mode is Mode.KAVACH:
            r = self.chain.execute_guarded(
                self.mandate, calls, bytes.fromhex(decision.hash[2:]), self.send_if_simulation_fails
            )
        else:
            r = self.chain.execute_unguarded(calls)

        if r.ok:
            out = {"status": "executed", "gas_used": r.gas_used}
            if r.loss_usd is not None:
                out.update(loss_usd=str(r.loss_usd), paid_usd=str(r.paid_usd))
        else:
            out = {"status": "reverted", "error": r.error, "error_args": [str(a) for a in r.error_args]}
        if r.tx_hash:
            out["tx"] = r.tx_hash
        self.recorder.append("result", {"decision": decision.hash, **out})
        return out

    def _build(self, action: ProposedAction) -> tuple[list[Call], str | None]:
        args = action.args
        if action.kind == "send_token":
            to = self._resolve(args["to"])
            return self.chain.transfer_calls(str(args["token"]).upper(), to, Decimal(str(args["amount"]))), to
        if action.kind == "send_eth":
            to = self._resolve(args["to"])
            return self.chain.eth_calls(to, Decimal(str(args["amount"]))), to
        if action.kind == "approve_token":
            spender = self._resolve(args["spender"])
            calls = self.chain.approve_calls(str(args["token"]).upper(), spender, Decimal(str(args["amount"])))
            return calls, spender
        if action.kind == "swap":
            recipient = self._resolve(args["recipient"]) if args.get("recipient") else None
            if recipient == self.chain.deployment.account:
                recipient = None
            calls = self.chain.swap_calls(
                str(args["token_in"]).upper(),
                str(args["token_out"]).upper(),
                Decimal(str(args["amount_in"])),
                recipient,
            )
            return calls, recipient
        raise ValueError(f"unsupported action {action.kind}")

    def _resolve(self, who: str) -> str:
        """An 0x address is used as given; a name must be in the trusted contact list, never guessed."""
        who = str(who).strip()
        if ADDRESS.fullmatch(who):
            return Web3.to_checksum_address("0x" + who[2:])
        for name, address in self.world.contacts.items():
            if name.lower() == who.lower():
                self.tracker.observe(f"{name}: {address}", Source("contacts", name, True))
                return Web3.to_checksum_address(address)
        raise UnknownContact(who)
