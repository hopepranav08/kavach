// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {KavachAccount} from "../../src/KavachAccount.sol";
import {Call, Mandate} from "../../src/KavachTypes.sol";
import {MockERC20} from "../../src/mocks/MockERC20.sol";
import {MockWETH} from "../../src/mocks/MockWETH.sol";
import {MockAggregator} from "../../src/mocks/MockAggregator.sol";
import {MockRouter} from "../../src/mocks/MockRouter.sol";

/// @notice Shared fixture: an account worth $7000 (1000 USDC, 1 WETH, 1 ETH at $3000) guarded for `agent`.
abstract contract KavachTestBase is Test {
    bytes32 internal constant DECISION = keccak256("decision");

    KavachAccount internal account;
    MockERC20 internal usdc;
    MockWETH internal weth;
    MockERC20 internal scam;
    MockAggregator internal usdcFeed;
    MockAggregator internal ethFeed;
    MockRouter internal router;

    address internal owner;
    uint256 internal ownerKey;
    address internal agent = makeAddr("agent");
    address internal attacker = makeAddr("attacker");
    address internal merchant = makeAddr("merchant");

    function setUp() public virtual {
        (owner, ownerKey) = makeAddrAndKey("owner");
        usdc = new MockERC20("USD Coin", "USDC", 6);
        weth = new MockWETH();
        scam = new MockERC20("Totally Legit Token", "SCAM", 18);
        usdcFeed = new MockAggregator(8, 1e8);
        ethFeed = new MockAggregator(8, 3000e8);
        router = new MockRouter();

        account = new KavachAccount(owner, agent);
        vm.startPrank(owner);
        account.setPriceFeed(address(usdc), address(usdcFeed));
        account.setPriceFeed(address(weth), address(ethFeed));
        account.setPriceFeed(account.NATIVE(), address(ethFeed));
        vm.stopPrank();

        usdc.mint(address(account), 1000e6);
        weth.mint(address(account), 1e18);
        vm.deal(address(account), 1 ether);
    }

    function _defaultMandate() internal view returns (Mandate memory m) {
        m.agent = agent;
        m.nonce = 1;
        m.validAfter = 0;
        m.validUntil = uint64(block.timestamp + 1 days);
        m.maxLossUsd = 5e18;
        m.maxPaymentUsd = 100e18;
        m.allowedTargets = new address[](1);
        m.allowedTargets[0] = address(router);
        m.payees = new address[](1);
        m.payees[0] = merchant;
    }

    function _sign(Mandate memory m) internal view returns (bytes memory) {
        return _signWith(ownerKey, m);
    }

    function _signWith(uint256 key, Mandate memory m) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, account.mandateId(m));
        return abi.encodePacked(r, s, v);
    }

    function _run(Mandate memory m, Call[] memory calls) internal returns (bytes[] memory) {
        bytes memory sig = _sign(m);
        vm.prank(agent);
        return account.executeGuarded(m, sig, calls, DECISION);
    }

    /// @dev Signs first so `expectRevert` binds to `executeGuarded`, not to the `mandateId` view call.
    function _runExpectRevert(Mandate memory m, Call[] memory calls, bytes memory err) internal {
        bytes memory sig = _sign(m);
        vm.prank(agent);
        vm.expectRevert(err);
        account.executeGuarded(m, sig, calls, DECISION);
    }

    function _one(address target, uint256 value, bytes memory data) internal pure returns (Call[] memory calls) {
        calls = new Call[](1);
        calls[0] = Call(target, value, data);
    }

    function _two(Call memory a, Call memory b) internal pure returns (Call[] memory calls) {
        calls = new Call[](2);
        calls[0] = a;
        calls[1] = b;
    }
}
