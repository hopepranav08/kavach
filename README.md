# Kavach

**Outcome-bound on-chain guardrails for autonomous AI agents.**

AI agents that hold crypto wallets keep getting tricked into sending money: a Morse-code tweet
(Grok/Bankrbot, May 2026), instructions hidden in web pages with CSS (Zscaler, July 2026), fake
"memories" (ElizaOS). Research says the model itself can't be made fully injection-proof. Kavach
doesn't try. The user signs the *outcome* they will accept; a smart account runs the agent's
transaction, checks what actually happened to the user's assets against Chainlink prices, and
reverts the whole thing if the outcome breaks the rules, no matter how the agent was fooled.

Design: [`docs/superpowers/specs/2026-10-25-kavach-design.md`](docs/superpowers/specs/2026-10-25-kavach-design.md)

## Status

| Part | State |
|---|---|
| Guard contracts (`contracts/`) | done: 57 unit tests + 2 tests against real Base mainnet Uniswap/Chainlink |
| Agent runtime + provenance + flight recorder (`agent/`) | next |
| Attack lab + evaluation (`bench/`) | planned |
| Dashboard + demo (`dashboard/`) | planned |

## How the guard works

1. The owner signs an EIP-712 **mandate**: which agent key, valid time window, a USD **loss budget**,
   a USD **payment budget**, allowed **payees**, and contracts the agent may call.
2. The agent calls `KavachAccount.executeGuarded(mandate, signature, calls, decisionHash)`.
3. The account checks the signature and **call hygiene** (no calls to itself; on tokens only
   `transfer` to payees, `approve` to allowed contracts, `deposit`/`withdraw`).
4. It snapshots the oracle-priced value of the account and of each payee, runs the calls, and
   measures again. Value that left and reached a payee is **payment**; value that left and went
   anywhere else is **loss**. Tokens without a price feed count as worth $0, so swaps into scam
   tokens show up as loss.
5. Over budget, a dangling token approval, or a stale/invalid price → the entire transaction reverts.

## Quickstart (Windows, Git Bash)

```bash
# one-time: install Foundry
curl -L https://foundry.paradigm.xyz | bash
~/.foundry/bin/foundryup
export PATH="$HOME/.foundry/bin:$PATH"

git clone --recurse-submodules <repo-url> && cd seminar-project/contracts
# (already cloned without submodules? run: git submodule update --init --recursive)

forge test                                              # 57 unit tests (fork tests skip)
BASE_RPC_URL=https://mainnet.base.org forge test --mc BaseFork -vv   # real Uniswap + Chainlink
forge test --gas-report                                 # gas numbers for the report
```

Local demo chain:

```bash
anvil                                                   # terminal 1
forge script script/DeployLocal.s.sol --rpc-url http://127.0.0.1:8545 --broadcast   # terminal 2
cat deployments/local.json                              # addresses for the agent
```

The local chain uses mock price feeds. They go stale after 25 hours of chain time; refresh them
with `cast send <feed> "setAnswer(int256)" 300000000000 ...` or redeploy.

## Repo layout

```
contracts/            Foundry project
  src/KavachAccount.sol     guarded smart account (mandates, hygiene, outcome invariants)
  src/PriceRegistry.sol     Chainlink-priced portfolio valuation, fail-closed
  src/FlightRecorder.sol    on-chain anchor for agent decision logs
  src/mocks/                demo tokens, feeds, toy DEX
  test/                     unit tests + Base mainnet fork test
  script/DeployLocal.s.sol  local demo deployment
docs/superpowers/     design spec and implementation plans
```
