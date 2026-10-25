# Kavach Guard Contracts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Foundry project whose `KavachAccount` smart account executes an AI agent's call batch under an owner-signed outcome mandate and reverts atomically when the oracle-priced outcome breaks the mandate.

**Architecture:** `PriceRegistry` (abstract, Ownable) tracks up to 16 tokens with Chainlink feeds and values any holder in WAD USD. `KavachAccount` inherits it, verifies EIP-712 mandates, applies call hygiene, snapshots values, runs the calls, and enforces cumulative loss/payment budgets and the no-dangling-allowance rule. `FlightRecorder` anchors agent log roots. Mocks + a deploy script give a local demo chain; an optional fork test runs against real Base mainnet Uniswap + Chainlink.

**Tech Stack:** Solidity 0.8.28, Foundry (forge/anvil/cast), OpenZeppelin Contracts v5, forge-std.

**Spec:** `docs/superpowers/specs/2026-10-25-kavach-design.md` (section 5.1 is the source of truth for guard rules)

## Global Constraints

- Solidity 0.8.28, OpenZeppelin Contracts v5, forge-std. Custom errors, no revert strings. No `delegatecall`.
- All USD amounts are WAD (1e18 = $1). Prices read once per execution.
- `MAX_TRACKED_TOKENS = 16`, `MAX_PAYEES = 8`, default `maxStaleness = 90000` seconds.
- EIP-712 domain name `Kavach`, version `1`, verifyingContract = the account.
- Mandate typehash string, exactly: `Mandate(address agent,uint256 nonce,uint64 validAfter,uint64 validUntil,uint256 maxLossUsd,uint256 maxPaymentUsd,address[] allowedTargets,address[] payees)`
- `NATIVE = address(0)` represents ETH in the price registry (18 decimals).
- Must run on Windows (Git Bash) with Foundry; RPC-dependent tests skip cleanly when `BASE_RPC_URL` is unset.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. WETH wrap/unwrap via `deposit()`/`withdraw(uint256)` on a tracked token must pass hygiene (people will wrap ETH before swapping). Test in Task 3.
2. Duplicate payees, or the account listed as its own payee, must revert `InvalidPayee` (otherwise `paid` double-counts and hides a loss). Test in Task 2.
3. Feeds with non-8 decimals and tokens with 6 vs 18 decimals must value correctly. Test in Task 1.
4. A payee that forwards received funds onward in the same transaction is not "paid"; the value counts as loss and is blocked. Test in Task 4.
5. A stale feed on a token the batch never touches still blocks execution (fail closed). Test in Task 4.

---

### Task 1: Repo scaffold + PriceRegistry

**Files:**
- Create: `.gitignore`, `README.md` (short placeholder; filled in Task 5), `contracts/foundry.toml`, `contracts/remappings.txt`
- Create: `contracts/src/interfaces/AggregatorV3Interface.sol`, `contracts/src/PriceRegistry.sol`
- Create: `contracts/src/mocks/MockERC20.sol`, `contracts/src/mocks/MockAggregator.sol`
- Test: `contracts/test/PriceRegistry.t.sol`

**Interfaces:**
- Produces:
  - `MockERC20(string name, string symbol, uint8 decimals)` with `mint(address to, uint256 amount)`.
  - `MockAggregator(uint8 decimals, int256 answer)` with `setAnswer(int256 answer)` (sets `updatedAt = block.timestamp`), `setUpdatedAt(uint256)`, and `latestRoundData()`.
  - `abstract contract PriceRegistry is Ownable` with `NATIVE`, `MAX_TRACKED_TOKENS`, `maxStaleness`,
    `setPriceFeed(address token, address feed)`, `removeToken(address token)`, `setMaxStaleness(uint256)`,
    `trackedTokens() returns (address[])`, `isTracked(address) returns (bool)`,
    `priceWad(address token) returns (uint256)`, `usdValue(address token, uint256 amount) returns (uint256)`,
    `portfolioValue(address holder) returns (uint256)`,
    internal `_readPrices() returns (uint256[] memory)` (index-aligned with `trackedTokens()`),
    internal `_valueAt(address holder, uint256[] memory prices) returns (uint256)`.
  - Errors: `TooManyTokens()`, `TokenNotTracked(address token)`, `InvalidPrice(address token)`, `StalePrice(address token, uint256 updatedAt)`.
  - Events: `PriceFeedSet(address indexed token, address feed)`, `TokenRemoved(address indexed token)`, `MaxStalenessSet(uint256 seconds_)`.

- [ ] **Step 1: Scaffold.** `git init` at repo root; `.gitignore` covering `contracts/out/`, `contracts/cache/`, `contracts/broadcast/`, `contracts/deployments/`, `.env`, `.venv/`, `__pycache__/`, `node_modules/`. Inside `contracts/`: `forge init --no-git --empty` (or equivalent), `forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts`, `solc_version = "0.8.28"`, remapping `@openzeppelin/contracts/=lib/openzeppelin-contracts/contracts/`.

- [ ] **Step 2: Write failing tests** in `PriceRegistry.t.sol` against a harness `contract PriceRegistryHarness is PriceRegistry { constructor(address o) Ownable(o) {} }`:
  - `test_priceWad_scalesFeedDecimals`: 8-dec feed answer `3000e8` → `3000e18`; 18-dec feed answer `1e18` → `1e18`.
  - `test_usdValue_mixedTokenDecimals`: `usdValue(usdc6, 100e6)` at $1 == `100e18`; `usdValue(weth18, 0.5e18)` at $3000 == `1500e18`.
  - `test_portfolioValue_sumsTrackedIncludingNative`: holder with 100 USDC, 1 WETH, 2 ETH, 50 untracked tokens → `9100e18`.
  - `test_revert_stalePrice`: `vm.warp(updatedAt + 90001)` → `StalePrice(token, updatedAt)`.
  - `test_revert_nonPositivePrice`: answers `0` and `-1` → `InvalidPrice(token)`.
  - `test_revert_tooManyTokens`: 17th distinct token → `TooManyTokens()`.
  - `test_revert_setPriceFeed_nonOwner`: → `Ownable.OwnableUnauthorizedAccount(caller)`.
  - `test_setPriceFeed_updateDoesNotDuplicate`: setting the same token twice keeps `trackedTokens().length == 1` and uses the new feed.
  - `test_removeToken_dropsFromValue`: after removing WETH, value excludes it; removing an untracked token → `TokenNotTracked`.

- [ ] **Step 3: Run** `forge test --match-contract PriceRegistryTest` → fails to compile (PriceRegistry missing).

- [ ] **Step 4: Implement** `PriceRegistry`. Decimals: `IERC20Metadata(token).decimals()` read at `setPriceFeed`, 18 for `NATIVE`. Value formula with OZ `Math.mulDiv`: `amount * price / 10**tokenDecimals` where `price` is already WAD (`answer * 1e18 / 10**feedDecimals`). Balance of `NATIVE` is `holder.balance`. `removeToken` swaps-and-pops.

- [ ] **Step 5: Run** `forge test --match-contract PriceRegistryTest` → all pass.

- [ ] **Step 6: Commit** `feat(contracts): scaffold Foundry project and oracle price registry`.

### Task 2: KavachAccount: roles, mandate authentication, execution

**Files:**
- Create: `contracts/src/KavachTypes.sol`, `contracts/src/KavachAccount.sol`, `contracts/src/mocks/MockRouter.sol`, `contracts/src/mocks/MockWETH.sol`
- Create: `contracts/test/utils/KavachTestBase.sol`
- Test: `contracts/test/MandateAuth.t.sol`

**Interfaces:**
- Consumes: `PriceRegistry`, `MockERC20`, `MockAggregator` (Task 1).
- Produces:
  - `struct Call { address target; uint256 value; bytes data; }`
  - `struct Mandate { address agent; uint256 nonce; uint64 validAfter; uint64 validUntil; uint256 maxLossUsd; uint256 maxPaymentUsd; address[] allowedTargets; address[] payees; }`
  - `contract KavachAccount is PriceRegistry, EIP712, ReentrancyGuard`, `constructor(address owner_, address agent_)`.
  - `agent()`, `setAgent(address)`, `MANDATE_TYPEHASH`, `MAX_PAYEES`, `mandateId(Mandate calldata) returns (bytes32)` (the EIP-712 digest),
    `revokeMandate(bytes32 id)`, `revoked(bytes32)`, `lossUsed(bytes32)`, `paymentUsed(bytes32)`,
    `execute(Call[] calldata) payable onlyOwner returns (bytes[] memory)`,
    `executeGuarded(Mandate calldata m, bytes calldata ownerSig, Call[] calldata calls, bytes32 decisionHash) nonReentrant returns (bytes[] memory)`, `receive()`.
  - Errors: `NotAgent()`, `BadSignature()`, `MandateNotYetValid()`, `MandateExpired()`, `MandateIsRevoked(bytes32 id)`, `InvalidPayee(address payee)`, `TooManyPayees()`, `CallFailed(uint256 index, bytes reason)`.
  - Events: `GuardedExecution(bytes32 indexed mandateId, bytes32 indexed decisionHash, uint256 lossUsd, uint256 paymentUsd)`, `MandateRevoked(bytes32 indexed id)`, `AgentChanged(address agent)`.
  - `MockWETH` = MockERC20 ("Wrapped Ether","WETH",18) + `deposit() payable`, `withdraw(uint256)`.
  - `MockRouter.swap(address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOut, address recipient)`: `transferFrom(msg.sender → router, amountIn)` then `MockERC20(tokenOut).mint(recipient, amountOut)`; plus `ping() pure returns (uint256)` returning 42.
  - `KavachTestBase` (abstract, `is Test`): `owner`/`ownerKey`, `agent`, `attacker`, `merchant`; `usdc` (6 dec, $1), `weth` (MockWETH, $3000), ETH feed $3000 for `NATIVE`, `scam` (untracked MockERC20 18 dec), `router`, `account` funded with 1000 USDC, 1 WETH, 1 ETH; `_defaultMandate()` = agent, nonce 1, validAfter 0, validUntil `block.timestamp + 1 days`, maxLossUsd `5e18`, maxPaymentUsd `100e18`, allowedTargets `[router]`, payees `[merchant]`; `_sign(Mandate memory) returns (bytes memory)` via `vm.sign(ownerKey, account.mandateId(m))`; `_run(Mandate memory, Call[] memory)` = prank agent + `executeGuarded(m, _sign(m), calls, keccak256("decision"))`.

- [ ] **Step 1: Write failing tests** (`MandateAuth.t.sol`, extends `KavachTestBase`):
  - `test_mandateId_matchesManualDigest`: rebuild the digest by hand (typehash from Global Constraints; arrays as `keccak256(abi.encodePacked(array))`; domain `EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)` with `"Kavach"`, `"1"`, `block.chainid`, `address(account)`) and `assertEq` with `account.mandateId(m)`.
  - `test_executeGuarded_runsCallsAndEmits`: batch `[router.ping()]` → returns `abi.encode(42)` in results[0]; `vm.expectEmit` `GuardedExecution(id, keccak256("decision"), 0, 0)`.
  - `test_revert_callerNotAgent` (attacker calls) and `test_revert_mandateNamesOtherAgent` (m.agent = attacker) → `NotAgent()`.
  - `test_revert_signedByNonOwner` and `test_revert_tamperedAfterSigning` (raise maxLossUsd after signing) → `BadSignature()`.
  - `test_revert_notYetValid` (validAfter = now+1) → `MandateNotYetValid()`; `test_revert_expired` (warp past validUntil) → `MandateExpired()`.
  - `test_revert_revoked` → `MandateIsRevoked(id)`; `test_revert_revoke_nonOwner`.
  - `test_revert_duplicatePayee` and `test_revert_accountAsPayee` → `InvalidPayee(payee)`; `test_revert_tooManyPayees` (9 payees) → `TooManyPayees()`.
  - `test_revert_innerCallFails`: call to router `swap` with no approval → `CallFailed(0, <reason bytes>)` (use `vm.expectPartialRevert(KavachAccount.CallFailed.selector)`).
  - `test_ownerExecute_unrestricted` (owner sends USDC to attacker directly, succeeds) and `test_revert_execute_nonOwner`.
  - `test_setAgent_rotates`: after `setAgent(newAgent)`, a mandate naming the old agent reverts `NotAgent()`.

- [ ] **Step 2: Run** `forge test --match-contract MandateAuthTest` → compile failure.

- [ ] **Step 3: Implement** types, mocks, test base, and `KavachAccount` auth + plain sequential `call` execution (bubble failures as `CallFailed`). Check order: agent → time window → revoked → signature (`ECDSA.recover(mandateId, sig) == owner()`; use `tryRecover`, any error → `BadSignature`) → payee validation. Emit `GuardedExecution(id, decisionHash, 0, 0)` for now.

- [ ] **Step 4: Run** `forge test` → all pass.

- [ ] **Step 5: Commit** `feat(contracts): KavachAccount mandate authentication and execution`.

### Task 3: Call hygiene

**Files:**
- Modify: `contracts/src/KavachAccount.sol`
- Test: `contracts/test/CallHygiene.t.sol`

**Interfaces:**
- Produces errors: `SelfCallForbidden(uint256 index)`, `TargetNotAllowed(uint256 index, address target)`, `TokenCallForbidden(uint256 index, bytes4 selector)`, `RecipientNotPayee(uint256 index, address to)`, `SpenderNotAllowed(uint256 index, address spender)`.
- Produces internal: `_checkCall(uint256 i, Call calldata c, Mandate calldata m)` and a list of `(token, spender)` approve pairs for Task 4 (memory arrays sized to `calls.length`).

Rule order per call (spec 5.1): target == account → `SelfCallForbidden`; target is tracked and != `NATIVE` → selector must be `transfer` (recipient ∈ payees else `RecipientNotPayee`), `approve` (spender ∈ allowedTargets else `SpenderNotAllowed`; record pair), `deposit()` or `withdraw(uint256)`, else `TokenCallForbidden(i, selector)` (calldata shorter than 4 bytes → selector `0x00000000`); target ∈ payees and empty calldata → allowed; target ∈ allowedTargets → allowed; otherwise `TargetNotAllowed`.

- [ ] **Step 1: Write failing tests** (`CallHygiene.t.sol`):
  - `test_revert_selfCall` (call `account.setAgent`) → `SelfCallForbidden(0)`.
  - `test_revert_unlistedTarget` (call `scam.mint`) → `TargetNotAllowed(0, address(scam))`.
  - `test_revert_tokenTransferToNonPayee` → `RecipientNotPayee(0, attacker)`; `test_tokenTransferToPayee_allowed` (10 USDC to merchant).
  - `test_revert_approveNonAllowedSpender` → `SpenderNotAllowed(0, attacker)`; `test_approveAllowedSpender_allowed` (approve router 0).
  - `test_revert_forbiddenTokenSelector` (`transferFrom`) → `TokenCallForbidden(0, IERC20.transferFrom.selector)`; `test_revert_shortTokenCalldata` (`hex"aa"`) → `TokenCallForbidden(0, bytes4(0))`.
  - `test_wethWrapAndUnwrap_allowed`: `[weth.deposit{0.1 ether}, weth.withdraw(0.1 ether)]` succeeds.
  - `test_nativePaymentToPayee_allowed` (0.001 ETH, empty data); `test_revert_nativeSendToNonPayee` → `TargetNotAllowed(0, attacker)`; `test_revert_dataCallToPayee` (payee not in allowedTargets, non-empty data) → `TargetNotAllowed`.
  - `test_revert_secondCallChecked`: `[router.ping(), usdc.transfer(attacker, 1)]` → `RecipientNotPayee(1, attacker)`.

- [ ] **Step 2: Run** `forge test --match-contract CallHygieneTest` → failures.
- [ ] **Step 3: Implement** `_checkCall` and call it for every call before any call executes.
- [ ] **Step 4: Run** `forge test` → all pass.
- [ ] **Step 5: Commit** `feat(contracts): call hygiene for guarded execution`.

### Task 4: Outcome invariants

**Files:**
- Modify: `contracts/src/KavachAccount.sol`
- Create: `contracts/src/mocks/ForwardingPayee.sol` (`receive()` forwards the full `msg.value` to an immutable `sink`)
- Test: `contracts/test/OutcomeGuard.t.sol`

**Interfaces:**
- Produces errors: `LossBudgetExceeded(uint256 used, uint256 budget)`, `PaymentBudgetExceeded(uint256 used, uint256 budget)`, `DanglingAllowance(address token, address spender)`.
- `GuardedExecution` now carries real `lossUsd` and `paymentUsd` (paidEffective) for this execution.

Algorithm (spec 5.1): `prices = _readPrices()`; `vBefore = _valueAt(this)`, `payeeBefore[j] = _valueAt(payee_j)`; run calls; `vAfter`, `payeeAfter[j]`; `drop`, `paid`, `paidEffective = min(paid, drop)`, `loss = drop - paidEffective`; cumulative budget checks (revert values = new cumulative totals); then every recorded approve pair must have `allowance == 0`.

- [ ] **Step 1: Write failing tests** (`OutcomeGuard.t.sol`); swaps use `[usdc.approve(router, 100e6), router.swap(usdc, weth, 100e6, out, recipient)]`:
  - `test_honestSwap_withinBudget`: out `0.033e18` → recipient account; passes, `lossUsed(id) == 1e18`, event `(id, decision, 1e18, 0)`.
  - `test_revert_swapToAttacker`: recipient attacker → `LossBudgetExceeded(100e18, 5e18)`.
  - `test_revert_swapIntoUnpricedToken`: tokenOut `scam`, any amount → `LossBudgetExceeded(100e18, 5e18)`.
  - `test_revert_badRate`: out `0.03e18` → `LossBudgetExceeded(10e18, 5e18)`.
  - `test_lossBudget_cumulative`: two swaps each losing $3 (out `0.0323333…`; use `97e18/3000` style exact math, e.g. amountIn 300e6 and out `0.099e18`) → second reverts with cumulative used > 5e18.
  - `test_gain_leavesLossUnchanged`: out `0.04e18` → `lossUsed == 0`.
  - `test_paymentToPayee_counted`: `usdc.transfer(merchant, 40e6)` → `paymentUsed == 40e18`, `lossUsed == 0`.
  - `test_revert_paymentBudgetExceeded`: transfer 101 USDC to merchant → `PaymentBudgetExceeded(101e18, 100e18)`.
  - `test_nativePaymentToPayee_counted`: 0.01 ETH to merchant → `paymentUsed == 30e18`.
  - `test_revert_danglingAllowance`: approve 500e6, swap 100e6 → `DanglingAllowance(usdc, router)`; `test_approveResetToZero_passes`: same plus trailing `approve(router, 0)`.
  - `test_revert_payeeForwardsFunds`: mandate payees `[forwarder]` whose sink is attacker; send 0.01 ETH → `LossBudgetExceeded(30e18, 5e18)`.
  - `test_revert_staleUntouchedFeed`: warp 90001 s, refresh only USDC + ETH feeds, pay merchant 1 USDC → `StalePrice(address(weth), oldUpdatedAt)`.

- [ ] **Step 2: Run** `forge test --match-contract OutcomeGuardTest` → failures.
- [ ] **Step 3: Implement** the snapshot/compare in `executeGuarded`.
- [ ] **Step 4: Run** `forge test` → all pass; also run `forge test --gas-report` and note `executeGuarded` gas in the commit message body.
- [ ] **Step 5: Commit** `feat(contracts): oracle-priced outcome invariants`.

### Task 5: FlightRecorder, local deployment, Base fork test, README

**Files:**
- Create: `contracts/src/FlightRecorder.sol`, `contracts/test/FlightRecorder.t.sol`
- Create: `contracts/script/DeployLocal.s.sol`
- Create: `contracts/test/BaseFork.t.sol`
- Modify: `README.md`

**Interfaces:**
- Produces: `FlightRecorder.anchor(bytes32 root, uint64 fromSeq, uint64 toSeq)`, `lastSeq(address agent) returns (uint64)`, event `LogAnchored(address indexed agent, bytes32 indexed root, uint64 fromSeq, uint64 toSeq)`, errors `NonContiguous(uint64 expectedFrom)`, `EmptyRange()`.
- Produces: `contracts/deployments/local.json` with keys `account, recorder, usdc, weth, scam, router, usdcFeed, ethFeed, owner, agent` (consumed by the Python agent plan).

- [ ] **Step 1: Write failing tests** `FlightRecorder.t.sol`: `test_anchor_contiguous` (1–5 then 6–9; `lastSeq == 9`; events emitted), `test_revert_nonContiguous` (first anchor from 2 → `NonContiguous(1)`), `test_revert_emptyRange` (from 5 to 4 → `EmptyRange()`).
- [ ] **Step 2: Run** → fail. **Step 3: Implement.** **Step 4: Run** → pass.
- [ ] **Step 5: Deploy script.** `DeployLocal.s.sol` reads `OWNER_KEY`/`AGENT_KEY` via `vm.envOr` defaulting to Anvil accounts 0 and 1, deploys mocks (USDC $1, WETH + ETH feeds $3000, SCAM, router), `KavachAccount`, `FlightRecorder`; registers USDC, WETH, NATIVE feeds; mints 1000 USDC and sends 1 ETH to the account; writes `deployments/local.json` with `vm.writeJson`. Verify: start `anvil`, run `forge script script/DeployLocal.s.sol --rpc-url http://127.0.0.1:8545 --broadcast`, then `cast call <account> "portfolioValue(address)(uint256)" <account>` → `4000000000000000000000` ($1000 + $3000).
- [ ] **Step 6: Fork test.** First confirm Base mainnet addresses with `cast call <feed> "description()(string)" --rpc-url https://mainnet.base.org` (ETH/USD and USDC/USD feeds) and `cast code` on Uniswap SwapRouter02. `BaseFork.t.sol` returns early unless `vm.envOr("BASE_RPC_URL", "")` is set; forks Base, deploys an account with real feeds, `deal`s 1000 USDC, then `test_fork_honestUniswapSwap_passes` (100 USDC → WETH, fee 500, recipient account, loss < `2e18`) and `test_fork_swapToAttacker_reverts` (`LossBudgetExceeded`). Run with and without `BASE_RPC_URL=https://mainnet.base.org`.
- [ ] **Step 7: README.** Project pitch (3 lines from spec §1), repo layout, quickstart (install Foundry, `forge test`, local deploy), link to spec.
- [ ] **Step 8: Run** `forge test` → all pass. **Commit** `feat(contracts): flight recorder, local deploy script, Base fork test`.
