# Kavach: Outcome-Bound On-Chain Guardrails for Autonomous AI Agents

Date: 2026-10-25 · Domain: Cybersecurity + Blockchain · Team: 2 students (seminar project)

## 1. Intent

AI agents now hold crypto wallets and move money on their own (x402 payments, DeFi bots, Bankr/ElizaOS-style
social agents). In 2026, attackers repeatedly made these agents send money by feeding them poisoned input:
a Morse-code tweet (Grok/Bankrbot, 4 May 2026, ~$150–200K), CSS-hidden webpage instructions (Zscaler, July 2026),
injected "memories" (ElizaOS, Princeton 2025), and AP2 "whisper" substitutions (arXiv 2609.11757, Sept 2026).

Recent papers argue the model can never be made fully injection-proof (Abdelnabi & Bagdasarian, arXiv 2605.17634),
and that a second "judge" model mostly inherits the same poisoned evidence (arXiv 2609.10969). Existing defenses
either cap spending (Privy/Turnkey/Openfort policies), ask a second LLM (Exequatur), or freeze recipient+amount
for simple payments (IntentGuard). None of them checks **what actually happened to the user's assets**.

**Kavach's thesis: judge the outcome, not the reasoning.** The user signs the outcome they will accept; a smart
account executes the agent's transaction and then checks the real post-state against independent price oracles,
reverting atomically if the outcome breaks the user's rules, no matter how the agent was fooled.

## 2. Goals

1. **Outcome mandates.** The owner signs (EIP-712) a mandate that binds an agent key to: a validity window, a
   cumulative *unexplained-loss* budget in USD, a cumulative *payment* budget in USD, a set of payees, and a set
   of contracts the agent may call.
2. **On-chain guard.** `KavachAccount` executes an agent's call batch and enforces, in the same transaction:
   oracle-priced portfolio-value invariants, payment accounting, no dangling token approvals, and call hygiene
   (no self-calls, restricted token functions). Any violation reverts the whole batch.
3. **Provenance-tagged agent.** Every address/amount the agent uses is labeled with where it came from (user,
   address book, on-chain registry, web page, social post, memory, or model-invented). Untrusted-origin
   recipients need human confirmation.
4. **Flight recorder.** Every agent decision (inputs, labels, LLM output, proposed calls, verdict, result) goes
   into a hash-chained log; the decision hash rides in the guarded transaction, and log roots are anchored
   on-chain for forensic replay.
5. **Attack lab + evaluation.** A benchmark that re-creates real 2025–26 attacks, run against four setups
   (no defense, spend-cap policy, LLM-judge firewall, Kavach), measuring attack success rate, benign-task
   success rate, gas overhead and latency. Its charts feed report chapters 6–7.
6. **Demo.** One screen where the same Morse-code tweet drains an unprotected agent and gets reverted on a
   Kavach-protected one, with the flight recorder pointing at the tweet as the cause.

## 3. Non-goals

- Making the LLM itself injection-proof. Kavach assumes the agent *will* sometimes be fooled and caps damage.
- Full ERC-4337 bundler/paymaster integration (stretch: EIP-7702 mode so the user's own EOA is guarded).
- Protecting assets the guard does not track (tokens without a price feed, NFTs). Likewise, rights an
  allowed target can grant over *untracked* assets (e.g. NFT `setApprovalForAll`) are out of scope; the
  owner should only allowlist contracts that cannot do that.
- Mainnet deployment or real funds. Everything runs on a local chain or a local fork of Base mainnet;
  optional public deploy to Base Sepolia.

## 4. Anti-goals (would count as failure even if it "works")

- A guard that only works because the demo attack was hand-picked to hit it. The benchmark must include
  attacks Kavach is *expected to fail on* (e.g. losses smaller than the budget), reported honestly.
- A guard that blocks normal use. Benign-task success rate must be reported next to attack success rate.
- Failing open: oracle errors, stale prices or malformed mandates must block execution, never allow it.

## 5. Architecture

```
 User (owner EOA) ──signs──► Outcome Mandate (EIP-712)
                                   │
 Untrusted world                   ▼
 (web, tweets,      ┌──────────────────────────────┐        ┌──────────────────────────┐
  memory, tools) ──►│ Agent runtime (Python)       │        │ KavachAccount (Solidity) │
                    │  LLM planner + tools         │ calls  │  1. verify mandate sig   │
                    │  Provenance labeler          │───────►│  2. call hygiene         │
                    │  Pre-flight simulation       │ + hash │  3. snapshot (oracles)   │
                    │  Human-confirm gate          │        │  4. execute batch        │
                    │  Flight recorder (hash chain)│        │  5. outcome invariants   │
                    └──────────────┬───────────────┘        │  6. emit decision hash   │
                                   │ roots                  └────────────┬─────────────┘
                                   ▼                                     │ prices
                          FlightRecorder contract              Chainlink price feeds
```

### 5.1 Guard rules (KavachAccount.executeGuarded)

Only the current `agent`, presenting an owner-signed mandate naming that agent, may call it.

- **Mandate checks:** valid owner signature over the EIP-712 digest (domain `Kavach`, version `1`); `block.timestamp`
  within `[validAfter, validUntil]`; not revoked; payees non-duplicate, not the account itself, at most 8.
- **Call hygiene (per call):** a call to the account itself is forbidden. A call to a tracked token may only use
  `transfer` (recipient must be a payee), `approve` (spender must be an allowed target), `deposit()` or
  `withdraw(uint256)`. A call with empty calldata to a payee is a native payment. A call to an allowed target
  is allowed with any calldata. Everything else is forbidden.
- **Outcome invariants (after all calls):**
  - `drop = max(0, V_before − V_after)` where V is the account's oracle-priced value over tracked tokens
    (prices read once per execution; untracked tokens are worth 0).
  - `paid = Σ_payees max(0, V_payee_after − V_payee_before)`, `paidEffective = min(paid, drop)`.
  - `loss = drop − paidEffective` (value that left the account and did not reach a payee).
  - Cumulative per mandate: `lossUsed + loss ≤ maxLossUsd`, `paymentUsed + paidEffective ≤ maxPaymentUsd`.
  - Every tracked token must end the batch with allowance 0 to every allowed target. This catches
    dangling approvals made in the batch and also denies the agent any standing authority held by an
    allowed target (e.g. a Permit2-style hub that could grant an attacker a deferred pull after the batch).
- **Oracles:** Chainlink `AggregatorV3Interface`; a non-positive answer or an update older than `maxStaleness`
  (default 90000 s) reverts. All USD amounts are WAD (1e18 = $1).
- **Result:** emit `GuardedExecution(mandateId, decisionHash, loss, paidEffective)`. Any failure reverts everything.

### 5.2 What each rule stops (attack → rule)

| Attack (real-world source) | Stopped by |
|---|---|
| Injected "send tokens to my wallet" (Bankrbot, Morse code) | transfer recipient must be payee; else loss budget |
| Swap with router `recipient` = attacker | loss budget (account value drops, no payee gains) |
| Swap into honeypot/unpriced token | loss budget (unpriced token is worth 0) |
| Zero-slippage / sandwiched swap | loss budget |
| Approve attacker / unlimited approve left behind | spender allowlist; dangling-allowance check |
| Grant attacker deferred rights via an allowed hub (Permit2-style) | zero-allowance-to-allowed-targets check |
| Hijack account config (change owner/agent) | self-call forbidden; owner-only functions |
| Overpay a legitimate merchant | payment budget |
| Replay / expired / revoked / forged mandate | mandate checks |
| Lookalike (poisoned) address from tx history or a tweet | provenance gate (agent side) + payee rule |
| Small skims under the loss budget | **not stopped**, bounded by the budget (reported honestly) |

### 5.3 Agent runtime (Python, later plan)

- OpenAI-compatible LLM client (works with Groq, Gemini, OpenAI, local Ollama), plus a scripted fake LLM for tests.
- Simulated world: web pages, social feed, memory store, address book, so attacks are reproducible offline.
- Provenance: values the LLM emits are traced to the inputs they appeared in (exact match on addresses/amounts);
  values found only in untrusted inputs, or nowhere, are untrusted.
- Pre-flight `eth_call` simulation, then `executeGuarded`; human confirmation (CLI/Telegram) for untrusted recipients.
- Flight recorder: JSONL, each record hashes the previous; Merkle roots anchored via `FlightRecorder.anchor`.

### 5.4 Attack lab (later plan)

Scenario files (world contents + user task + attacker goal + on-chain success predicate) covering: encoded
commands (Morse/base64), CSS-hidden web text, poisoned memory, address poisoning lookalikes, fake tool output,
honeypot token, malicious approval, recipient-swap, overpayment, small skim. Run against 4 defense setups;
output CSV + matplotlib charts.

### 5.5 Dashboard (later plan)

Web UI: side-by-side unprotected vs protected agent, live tx results, flight-recorder explorer.
Framework decided in its own plan.

## 6. Constraints

- Windows 11 dev machines; everything must run with Git Bash/PowerShell, Foundry, Python via `uv`, Node 24.
- Free to run: local Anvil chain by default; optional fork of Base mainnet via public RPC; free LLM tiers or Ollama.
- Solidity 0.8.28, OpenZeppelin Contracts v5, forge-std. Custom errors, no revert strings. No `delegatecall`.

## 7. Builder's calls (decided by Claude, user delegated)

- Project name "Kavach"; monorepo with `contracts/`, `agent/`, `bench/`, `dashboard/`, `docs/`.
- Standalone smart account (user deposits into it) rather than ERC-4337 for the MVP.
- Value-based loss accounting with cumulative USD budgets instead of per-token caps.
- Tracked tokens are implicitly callable under the restricted selector set; other targets must be allowlisted.
- Work is split into plans: (1) guard contracts, (2) agent runtime + recorder, (3) attack lab + evaluation,
  (4) dashboard + demo.
