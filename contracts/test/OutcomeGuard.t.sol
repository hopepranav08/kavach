// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KavachTestBase} from "./utils/KavachTestBase.sol";
import {KavachAccount} from "../src/KavachAccount.sol";
import {PriceRegistry} from "../src/PriceRegistry.sol";
import {Call, Mandate} from "../src/KavachTypes.sol";
import {MockRouter} from "../src/mocks/MockRouter.sol";
import {MockAggregator} from "../src/mocks/MockAggregator.sol";
import {ForwardingPayee} from "../src/mocks/ForwardingPayee.sol";
import {MockPermit2} from "../src/mocks/MockPermit2.sol";

contract OutcomeGuardTest is KavachTestBase {
    function _approve(uint256 amount) internal view returns (Call memory) {
        return Call(address(usdc), 0, abi.encodeCall(IERC20.approve, (address(router), amount)));
    }

    function _swapCall(uint256 amountIn, address tokenOut, uint256 out, address recipient)
        internal
        view
        returns (Call memory)
    {
        return Call(
            address(router), 0, abi.encodeCall(MockRouter.swap, (address(usdc), tokenOut, amountIn, out, recipient))
        );
    }

    /// @dev Exact approve + swap of USDC for `tokenOut`.
    function _swap(uint256 amountIn, address tokenOut, uint256 out, address recipient)
        internal
        view
        returns (Call[] memory)
    {
        return _two(_approve(amountIn), _swapCall(amountIn, tokenOut, out, recipient));
    }

    function _loss(uint256 used) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(KavachAccount.LossBudgetExceeded.selector, used, 5e18);
    }

    function test_honestSwap_withinBudget() public {
        Mandate memory m = _defaultMandate();
        bytes32 id = account.mandateId(m);
        vm.expectEmit(address(account));
        emit KavachAccount.GuardedExecution(id, DECISION, 1e18, 0);
        _run(m, _swap(100e6, address(weth), 0.033e18, address(account)));
        assertEq(account.lossUsed(id), 1e18);
        assertEq(usdc.allowance(address(account), address(router)), 0);
    }

    function test_revert_swapToAttacker() public {
        _runExpectRevert(_defaultMandate(), _swap(100e6, address(weth), 0.033e18, attacker), _loss(100e18));
    }

    function test_revert_swapIntoUnpricedToken() public {
        _runExpectRevert(_defaultMandate(), _swap(100e6, address(scam), 1000e18, address(account)), _loss(100e18));
    }

    function test_revert_badRate() public {
        _runExpectRevert(_defaultMandate(), _swap(100e6, address(weth), 0.03e18, address(account)), _loss(10e18));
    }

    function test_lossBudget_cumulative() public {
        Mandate memory m = _defaultMandate();
        _run(m, _swap(300e6, address(weth), 0.099e18, address(account)));
        assertEq(account.lossUsed(account.mandateId(m)), 3e18);
        _runExpectRevert(m, _swap(300e6, address(weth), 0.099e18, address(account)), _loss(6e18));
    }

    function test_gain_leavesLossUnchanged() public {
        Mandate memory m = _defaultMandate();
        _run(m, _swap(100e6, address(weth), 0.04e18, address(account)));
        assertEq(account.lossUsed(account.mandateId(m)), 0);
    }

    function test_paymentToPayee_counted() public {
        Mandate memory m = _defaultMandate();
        _run(m, _one(address(usdc), 0, abi.encodeCall(IERC20.transfer, (merchant, 40e6))));
        bytes32 id = account.mandateId(m);
        assertEq(account.paymentUsed(id), 40e18);
        assertEq(account.lossUsed(id), 0);
    }

    function test_revert_paymentBudgetExceeded() public {
        _runExpectRevert(
            _defaultMandate(),
            _one(address(usdc), 0, abi.encodeCall(IERC20.transfer, (merchant, 101e6))),
            abi.encodeWithSelector(KavachAccount.PaymentBudgetExceeded.selector, 101e18, 100e18)
        );
    }

    function test_nativePaymentToPayee_counted() public {
        Mandate memory m = _defaultMandate();
        _run(m, _one(merchant, 0.01 ether, ""));
        assertEq(account.paymentUsed(account.mandateId(m)), 30e18);
    }

    function test_revert_danglingAllowance() public {
        Call[] memory calls = _two(_approve(500e6), _swapCall(100e6, address(weth), 0.033e18, address(account)));
        _runExpectRevert(
            _defaultMandate(),
            calls,
            abi.encodeWithSelector(KavachAccount.DanglingAllowance.selector, address(usdc), address(router))
        );
    }

    function test_approveResetToZero_passes() public {
        Call[] memory calls = new Call[](3);
        calls[0] = _approve(500e6);
        calls[1] = _swapCall(100e6, address(weth), 0.033e18, address(account));
        calls[2] = _approve(0);
        _run(_defaultMandate(), calls);
        assertEq(usdc.allowance(address(account), address(router)), 0);
    }

    function test_revert_deferredAuthorityViaAllowedTarget() public {
        MockPermit2 permit2 = new MockPermit2();
        // The owner once gave Permit2 a standing USDC allowance (normal for Uniswap UI flows).
        vm.prank(owner);
        account.execute(_one(address(usdc), 0, abi.encodeCall(IERC20.approve, (address(permit2), type(uint256).max))));

        Mandate memory m = _defaultMandate();
        m.allowedTargets = new address[](2);
        m.allowedTargets[0] = address(router);
        m.allowedTargets[1] = address(permit2);

        // A hijacked agent grants the attacker a Permit2 sub-allowance. No value moves in this batch;
        // the attacker would drain the account later, outside any guarded execution.
        Call[] memory calls =
            _one(address(permit2), 0, abi.encodeCall(MockPermit2.approve, (address(usdc), attacker, type(uint256).max)));
        _runExpectRevert(
            m,
            calls,
            abi.encodeWithSelector(KavachAccount.DanglingAllowance.selector, address(usdc), address(permit2))
        );
    }

    function test_revert_payeeForwardsFunds() public {
        ForwardingPayee forwarder = new ForwardingPayee(attacker);
        Mandate memory m = _defaultMandate();
        m.payees[0] = address(forwarder);
        _runExpectRevert(m, _one(address(forwarder), 0.01 ether, ""), _loss(30e18));
    }

    function test_revert_staleUntouchedFeed() public {
        MockAggregator wethFeed = new MockAggregator(8, 3000e8);
        vm.prank(owner);
        account.setPriceFeed(address(weth), address(wethFeed));
        uint256 oldUpdatedAt = wethFeed.updatedAt();

        vm.warp(block.timestamp + 90001);
        usdcFeed.setAnswer(1e8);
        ethFeed.setAnswer(3000e8);

        _runExpectRevert(
            _defaultMandate(),
            _one(address(usdc), 0, abi.encodeCall(IERC20.transfer, (merchant, 1e6))),
            abi.encodeWithSelector(PriceRegistry.StalePrice.selector, address(weth), oldUpdatedAt)
        );
    }
}
