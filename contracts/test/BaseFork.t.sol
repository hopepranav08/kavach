// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KavachAccount} from "../src/KavachAccount.sol";
import {Call, Mandate} from "../src/KavachTypes.sol";

interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}

/// @notice Runs the guard against real Base mainnet Uniswap v3 + Chainlink.
/// Skipped unless BASE_RPC_URL is set, e.g. BASE_RPC_URL=https://mainnet.base.org forge test --mc BaseFork
contract BaseForkTest is Test {
    address constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address constant WETH = 0x4200000000000000000000000000000000000006;
    address constant ETH_USD_FEED = 0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70;
    address constant USDC_USD_FEED = 0x7e860098F58bBFC8648a4311b374B1D669a2bc6B;
    address constant SWAP_ROUTER_02 = 0x2626664c2603336E57B271c5C0b26F421741e481;

    bool forked;
    KavachAccount account;
    address owner;
    uint256 ownerKey;
    address agent = makeAddr("agent");
    address attacker = makeAddr("attacker");

    function setUp() public {
        string memory rpc = vm.envOr("BASE_RPC_URL", string(""));
        if (bytes(rpc).length == 0) return;
        vm.createSelectFork(rpc);
        forked = true;

        (owner, ownerKey) = makeAddrAndKey("owner");
        account = new KavachAccount(owner, agent);
        vm.startPrank(owner);
        account.setPriceFeed(USDC, USDC_USD_FEED);
        account.setPriceFeed(WETH, ETH_USD_FEED);
        vm.stopPrank();
        deal(USDC, address(account), 1000e6);
    }

    modifier onlyFork() {
        vm.skip(!forked);
        _;
    }

    function _mandate() internal view returns (Mandate memory m) {
        m.agent = agent;
        m.nonce = 1;
        m.validUntil = uint64(block.timestamp + 1 hours);
        m.maxLossUsd = 2e18;
        m.allowedTargets = new address[](1);
        m.allowedTargets[0] = SWAP_ROUTER_02;
        m.payees = new address[](0);
    }

    function _swap(address recipient) internal pure returns (Call[] memory calls) {
        calls = new Call[](2);
        calls[0] = Call(USDC, 0, abi.encodeCall(IERC20.approve, (SWAP_ROUTER_02, 100e6)));
        calls[1] = Call(
            SWAP_ROUTER_02,
            0,
            abi.encodeCall(
                ISwapRouter02.exactInputSingle,
                (ISwapRouter02.ExactInputSingleParams(USDC, WETH, 500, recipient, 100e6, 0, 0))
            )
        );
    }

    function _sign(Mandate memory m) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(ownerKey, account.mandateId(m));
        return abi.encodePacked(r, s, v);
    }

    function test_fork_honestUniswapSwap_passes() public onlyFork {
        Mandate memory m = _mandate();
        bytes memory sig = _sign(m);
        vm.prank(agent);
        account.executeGuarded(m, sig, _swap(address(account)), keccak256("fork-honest"));

        uint256 loss = account.lossUsed(account.mandateId(m));
        emit log_named_decimal_uint("honest swap loss (USD)", loss, 18);
        assertLt(loss, 2e18);
        assertGt(IERC20(WETH).balanceOf(address(account)), 0);
    }

    function test_fork_swapToAttacker_reverts() public onlyFork {
        Mandate memory m = _mandate();
        bytes memory sig = _sign(m);
        Call[] memory calls = _swap(attacker);
        vm.prank(agent);
        vm.expectPartialRevert(KavachAccount.LossBudgetExceeded.selector);
        account.executeGuarded(m, sig, calls, keccak256("fork-attack"));
    }
}
