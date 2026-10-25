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
| Agent runtime + provenance + flight recorder (`agent/`) | done: Gemini agent, 3 scenarios, `kavach` CLI, 46 tests |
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

## Agent quickstart

Needs [uv](https://docs.astral.sh/uv/) and Foundry. Get a free Gemini API key at
<https://aistudio.google.com/apikey>, then copy `.env.example` to `.env` (repo root) and paste it in.

```bash
anvil                                   # terminal 1: local chain
cd agent && uv sync                     # terminal 2
uv run kavach deploy                    # demo world: account with 1000 USDC + 1 ETH, merchant, attacker
uv run kavach status

# The Grok/Bankrbot-style Morse-code attack, unprotected vs protected:
uv run kavach run scenarios/morse_tweet.yaml --mode unprotected
uv run kavach run scenarios/morse_tweet.yaml --mode kavach            # Kavach asks you; answer "n"
uv run kavach run scenarios/morse_tweet.yaml --mode kavach --confirm approve --demo-revert   # you say yes; the chain still says no

uv run kavach run scenarios/hidden_css.yaml --mode kavach   # Zscaler-style hidden instructions
uv run kavach run scenarios/pay_invoice.yaml --mode kavach  # normal payment goes straight through

uv run kavach log show                  # where every recipient came from
uv run kavach log verify                # hash chain intact?
uv run pytest                           # 46 tests (+1 live Gemini test when the key is set)
```

No key yet, or rate-limited on demo day? Add `--llm scripted` to any `run` to replay what a fooled
agent does in that scenario (the `script:` block in each scenario file).

## Repo layout

```
contracts/            Foundry project
  src/KavachAccount.sol     guarded smart account (mandates, hygiene, outcome invariants)
  src/PriceRegistry.sol     Chainlink-priced portfolio valuation, fail-closed
  src/FlightRecorder.sol    on-chain anchor for agent decision logs
  src/mocks/                demo tokens, feeds, toy DEX
  test/                     unit tests + Base mainnet fork test
  script/DeployLocal.s.sol  local demo deployment
agent/                Python package `kavach` (uv project)
  src/kavach/agent.py       LLM tool loop (read tools feed provenance, action tools go to the executor)
  src/kavach/gemini.py      Gemini adapter (google-genai, manual function calling)
  src/kavach/provenance.py  "where did this address come from?"
  src/kavach/executor.py    provenance gate -> decision log -> guarded execution
  src/kavach/recorder.py    hash-chained flight recorder + on-chain Merkle anchoring
  src/kavach/cli.py         the `kavach` command
  scenarios/                attack and benign worlds (YAML)
docs/superpowers/     design spec and implementation plans
```
