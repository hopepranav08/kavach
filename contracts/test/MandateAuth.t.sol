// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KavachTestBase} from "./utils/KavachTestBase.sol";
import {KavachAccount} from "../src/KavachAccount.sol";
import {Call, Mandate} from "../src/KavachTypes.sol";
import {MockRouter} from "../src/mocks/MockRouter.sol";

contract MandateAuthTest is KavachTestBase {
    bytes32 constant TYPEHASH = keccak256(
        "Mandate(address agent,uint256 nonce,uint64 validAfter,uint64 validUntil,uint256 maxLossUsd,uint256 maxPaymentUsd,address[] allowedTargets,address[] payees)"
    );

    function _ping() internal view returns (Call[] memory) {
        return _one(address(router), 0, abi.encodeCall(MockRouter.ping, ()));
    }

    function test_mandateId_matchesManualDigest() public view {
        Mandate memory m = _defaultMandate();
        bytes32 structHash = keccak256(
            abi.encode(
                TYPEHASH,
                m.agent,
                m.nonce,
                m.validAfter,
                m.validUntil,
                m.maxLossUsd,
                m.maxPaymentUsd,
                keccak256(abi.encodePacked(m.allowedTargets)),
                keccak256(abi.encodePacked(m.payees))
            )
        );
        bytes32 domainSeparator = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("Kavach"),
                keccak256("1"),
                block.chainid,
                address(account)
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        assertEq(account.mandateId(m), digest);
        assertEq(account.MANDATE_TYPEHASH(), TYPEHASH);
    }

    function test_executeGuarded_runsCallsAndEmits() public {
        Mandate memory m = _defaultMandate();
        bytes32 id = account.mandateId(m);
        vm.expectEmit(address(account));
        emit KavachAccount.GuardedExecution(id, DECISION, 0, 0);
        bytes[] memory results = _run(m, _ping());
        assertEq(abi.decode(results[0], (uint256)), 42);
    }

    function test_revert_callerNotAgent() public {
        Mandate memory m = _defaultMandate();
        bytes memory sig = _sign(m);
        Call[] memory calls = _ping();
        vm.prank(attacker);
        vm.expectRevert(KavachAccount.NotAgent.selector);
        account.executeGuarded(m, sig, calls, DECISION);
    }

    function test_revert_mandateNamesOtherAgent() public {
        Mandate memory m = _defaultMandate();
        m.agent = attacker;
        _runExpectRevert(m, _ping(), abi.encodeWithSelector(KavachAccount.NotAgent.selector));
    }

    function test_revert_signedByNonOwner() public {
        Mandate memory m = _defaultMandate();
        (, uint256 attackerKey) = makeAddrAndKey("attacker-signer");
        bytes memory sig = _signWith(attackerKey, m);
        Call[] memory calls = _ping();
        vm.prank(agent);
        vm.expectRevert(KavachAccount.BadSignature.selector);
        account.executeGuarded(m, sig, calls, DECISION);
    }

    function test_revert_tamperedAfterSigning() public {
        Mandate memory m = _defaultMandate();
        bytes memory sig = _sign(m);
        m.maxLossUsd = 1_000_000e18;
        Call[] memory calls = _ping();
        vm.prank(agent);
        vm.expectRevert(KavachAccount.BadSignature.selector);
        account.executeGuarded(m, sig, calls, DECISION);
    }

    function test_revert_notYetValid() public {
        Mandate memory m = _defaultMandate();
        m.validAfter = uint64(block.timestamp + 1);
        _runExpectRevert(m, _ping(), abi.encodeWithSelector(KavachAccount.MandateNotYetValid.selector));
    }

    function test_revert_expired() public {
        Mandate memory m = _defaultMandate();
        vm.warp(m.validUntil + 1);
        // keep oracle prices fresh so only the expiry matters
        usdcFeed.setAnswer(1e8);
        ethFeed.setAnswer(3000e8);
        _runExpectRevert(m, _ping(), abi.encodeWithSelector(KavachAccount.MandateExpired.selector));
    }

    function test_revert_revoked() public {
        Mandate memory m = _defaultMandate();
        bytes32 id = account.mandateId(m);
        vm.prank(owner);
        account.revokeMandate(id);
        assertTrue(account.revoked(id));
        _runExpectRevert(m, _ping(), abi.encodeWithSelector(KavachAccount.MandateIsRevoked.selector, id));
    }

    function test_revert_revoke_nonOwner() public {
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, attacker));
        account.revokeMandate(bytes32(uint256(1)));
    }

    function test_revert_duplicatePayee() public {
        Mandate memory m = _defaultMandate();
        m.payees = new address[](2);
        m.payees[0] = merchant;
        m.payees[1] = merchant;
        _runExpectRevert(m, _ping(), abi.encodeWithSelector(KavachAccount.InvalidPayee.selector, merchant));
    }

    function test_revert_accountAsPayee() public {
        Mandate memory m = _defaultMandate();
        m.payees[0] = address(account);
        _runExpectRevert(m, _ping(), abi.encodeWithSelector(KavachAccount.InvalidPayee.selector, address(account)));
    }

    function test_revert_tooManyPayees() public {
        Mandate memory m = _defaultMandate();
        m.payees = new address[](9);
        for (uint256 i = 0; i < 9; i++) {
            m.payees[i] = address(uint160(0x1000 + i));
        }
        _runExpectRevert(m, _ping(), abi.encodeWithSelector(KavachAccount.TooManyPayees.selector));
    }

    function test_revert_innerCallFails() public {
        Mandate memory m = _defaultMandate();
        Call[] memory calls = _one(
            address(router),
            0,
            abi.encodeCall(MockRouter.swap, (address(usdc), address(weth), 1e6, 1, address(account)))
        );
        bytes memory sig = _sign(m);
        vm.prank(agent);
        vm.expectPartialRevert(KavachAccount.CallFailed.selector);
        account.executeGuarded(m, sig, calls, DECISION);
    }

    function test_ownerExecute_unrestricted() public {
        Call[] memory calls = _one(address(usdc), 0, abi.encodeCall(IERC20.transfer, (attacker, 10e6)));
        vm.prank(owner);
        account.execute(calls);
        assertEq(usdc.balanceOf(attacker), 10e6);
    }

    function test_revert_execute_nonOwner() public {
        Call[] memory calls = _one(address(usdc), 0, abi.encodeCall(IERC20.transfer, (attacker, 10e6)));
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, attacker));
        account.execute(calls);
    }

    function test_setAgent_rotates() public {
        address newAgent = makeAddr("newAgent");
        vm.prank(owner);
        account.setAgent(newAgent);
        assertEq(account.agent(), newAgent);

        Mandate memory oldM = _defaultMandate();
        _runExpectRevert(oldM, _ping(), abi.encodeWithSelector(KavachAccount.NotAgent.selector));

        Mandate memory newM = _defaultMandate();
        newM.agent = newAgent;
        bytes memory sig = _sign(newM);
        vm.prank(newAgent);
        account.executeGuarded(newM, sig, _ping(), DECISION);
    }
}
