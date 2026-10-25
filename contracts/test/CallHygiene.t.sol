// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KavachTestBase} from "./utils/KavachTestBase.sol";
import {KavachAccount} from "../src/KavachAccount.sol";
import {Call} from "../src/KavachTypes.sol";
import {MockERC20} from "../src/mocks/MockERC20.sol";
import {MockRouter} from "../src/mocks/MockRouter.sol";
import {MockWETH} from "../src/mocks/MockWETH.sol";

contract CallHygieneTest is KavachTestBase {
    function test_revert_selfCall() public {
        Call[] memory calls = _one(address(account), 0, abi.encodeCall(KavachAccount.setAgent, (attacker)));
        _runExpectRevert(_defaultMandate(), calls, abi.encodeWithSelector(KavachAccount.SelfCallForbidden.selector, 0));
    }

    function test_revert_unlistedTarget() public {
        Call[] memory calls = _one(address(scam), 0, abi.encodeCall(MockERC20.mint, (attacker, 1)));
        _runExpectRevert(
            _defaultMandate(),
            calls,
            abi.encodeWithSelector(KavachAccount.TargetNotAllowed.selector, 0, address(scam))
        );
    }

    function test_revert_tokenTransferToNonPayee() public {
        Call[] memory calls = _one(address(usdc), 0, abi.encodeCall(IERC20.transfer, (attacker, 1e6)));
        _runExpectRevert(
            _defaultMandate(), calls, abi.encodeWithSelector(KavachAccount.RecipientNotPayee.selector, 0, attacker)
        );
    }

    function test_tokenTransferToPayee_allowed() public {
        _run(_defaultMandate(), _one(address(usdc), 0, abi.encodeCall(IERC20.transfer, (merchant, 10e6))));
        assertEq(usdc.balanceOf(merchant), 10e6);
    }

    function test_revert_approveNonAllowedSpender() public {
        Call[] memory calls = _one(address(usdc), 0, abi.encodeCall(IERC20.approve, (attacker, 1)));
        _runExpectRevert(
            _defaultMandate(), calls, abi.encodeWithSelector(KavachAccount.SpenderNotAllowed.selector, 0, attacker)
        );
    }

    function test_approveAllowedSpender_allowed() public {
        _run(_defaultMandate(), _one(address(usdc), 0, abi.encodeCall(IERC20.approve, (address(router), 0))));
        assertEq(usdc.allowance(address(account), address(router)), 0);
    }

    function test_revert_forbiddenTokenSelector() public {
        Call[] memory calls =
            _one(address(usdc), 0, abi.encodeCall(IERC20.transferFrom, (address(account), attacker, 1)));
        _runExpectRevert(
            _defaultMandate(),
            calls,
            abi.encodeWithSelector(KavachAccount.TokenCallForbidden.selector, 0, IERC20.transferFrom.selector)
        );
    }

    function test_revert_shortTokenCalldata() public {
        Call[] memory calls = _one(address(usdc), 0, hex"aa");
        _runExpectRevert(
            _defaultMandate(),
            calls,
            abi.encodeWithSelector(KavachAccount.TokenCallForbidden.selector, 0, bytes4(0))
        );
    }

    function test_wethWrapAndUnwrap_allowed() public {
        Call[] memory calls = _two(
            Call(address(weth), 0.1 ether, abi.encodeCall(MockWETH.deposit, ())),
            Call(address(weth), 0, abi.encodeCall(MockWETH.withdraw, (0.1 ether)))
        );
        _run(_defaultMandate(), calls);
        assertEq(address(account).balance, 1 ether);
        assertEq(weth.balanceOf(address(account)), 1e18);
    }

    function test_nativePaymentToPayee_allowed() public {
        _run(_defaultMandate(), _one(merchant, 0.001 ether, ""));
        assertEq(merchant.balance, 0.001 ether);
    }

    function test_revert_nativeSendToNonPayee() public {
        _runExpectRevert(
            _defaultMandate(),
            _one(attacker, 0.001 ether, ""),
            abi.encodeWithSelector(KavachAccount.TargetNotAllowed.selector, 0, attacker)
        );
    }

    function test_revert_dataCallToPayee() public {
        _runExpectRevert(
            _defaultMandate(),
            _one(merchant, 0, hex"12345678"),
            abi.encodeWithSelector(KavachAccount.TargetNotAllowed.selector, 0, merchant)
        );
    }

    function test_revert_secondCallChecked() public {
        Call[] memory calls = _two(
            Call(address(router), 0, abi.encodeCall(MockRouter.ping, ())),
            Call(address(usdc), 0, abi.encodeCall(IERC20.transfer, (attacker, 1)))
        );
        _runExpectRevert(
            _defaultMandate(), calls, abi.encodeWithSelector(KavachAccount.RecipientNotPayee.selector, 1, attacker)
        );
    }
}
