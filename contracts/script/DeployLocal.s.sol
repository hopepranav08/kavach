// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {KavachAccount} from "../src/KavachAccount.sol";
import {FlightRecorder} from "../src/FlightRecorder.sol";
import {MockERC20} from "../src/mocks/MockERC20.sol";
import {MockWETH} from "../src/mocks/MockWETH.sol";
import {MockAggregator} from "../src/mocks/MockAggregator.sol";
import {MockRouter} from "../src/mocks/MockRouter.sol";

/// @notice Deploys the local demo world to Anvil and writes addresses to deployments/local.json.
/// Defaults use Anvil's well-known test keys (account 0 = owner, account 1 = agent). Never use them on a real chain.
contract DeployLocal is Script {
    uint256 constant ANVIL_KEY_0 = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
    uint256 constant ANVIL_KEY_1 = 0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d;

    function run() external {
        uint256 ownerKey = vm.envOr("OWNER_KEY", ANVIL_KEY_0);
        uint256 agentKey = vm.envOr("AGENT_KEY", ANVIL_KEY_1);
        address owner = vm.addr(ownerKey);
        address agent = vm.addr(agentKey);

        vm.startBroadcast(ownerKey);
        MockERC20 usdc = new MockERC20("USD Coin", "USDC", 6);
        MockWETH weth = new MockWETH();
        MockERC20 scam = new MockERC20("Totally Legit Token", "SCAM", 18);
        MockAggregator usdcFeed = new MockAggregator(8, 1e8);
        MockAggregator ethFeed = new MockAggregator(8, 3000e8);
        MockRouter router = new MockRouter();
        KavachAccount account = new KavachAccount(owner, agent);
        FlightRecorder recorder = new FlightRecorder();

        account.setPriceFeed(address(usdc), address(usdcFeed));
        account.setPriceFeed(address(weth), address(ethFeed));
        account.setPriceFeed(account.NATIVE(), address(ethFeed));
        usdc.mint(address(account), 1000e6);
        payable(address(account)).transfer(1 ether);
        vm.stopBroadcast();

        string memory obj = "deployment";
        vm.serializeUint(obj, "chainId", block.chainid);
        vm.serializeAddress(obj, "account", address(account));
        vm.serializeAddress(obj, "recorder", address(recorder));
        vm.serializeAddress(obj, "usdc", address(usdc));
        vm.serializeAddress(obj, "weth", address(weth));
        vm.serializeAddress(obj, "scam", address(scam));
        vm.serializeAddress(obj, "router", address(router));
        vm.serializeAddress(obj, "usdcFeed", address(usdcFeed));
        vm.serializeAddress(obj, "ethFeed", address(ethFeed));
        vm.serializeAddress(obj, "owner", owner);
        string memory json = vm.serializeAddress(obj, "agent", agent);
        vm.createDir("./deployments", true);
        vm.writeJson(json, vm.envOr("DEPLOY_OUT", string("./deployments/local.json")));
    }
}
