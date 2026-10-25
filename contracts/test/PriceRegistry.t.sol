// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {PriceRegistry} from "../src/PriceRegistry.sol";
import {MockERC20} from "../src/mocks/MockERC20.sol";
import {MockAggregator} from "../src/mocks/MockAggregator.sol";

contract PriceRegistryHarness is PriceRegistry {
    constructor(address owner_) Ownable(owner_) {}
}

contract PriceRegistryTest is Test {
    PriceRegistryHarness reg;
    MockERC20 usdc;
    MockERC20 weth;
    MockAggregator usdcFeed;
    MockAggregator ethFeed;
    address holder = makeAddr("holder");

    function setUp() public {
        reg = new PriceRegistryHarness(address(this));
        usdc = new MockERC20("USD Coin", "USDC", 6);
        weth = new MockERC20("Wrapped Ether", "WETH", 18);
        usdcFeed = new MockAggregator(8, 1e8);
        ethFeed = new MockAggregator(8, 3000e8);
        reg.setPriceFeed(address(usdc), address(usdcFeed));
        reg.setPriceFeed(address(weth), address(ethFeed));
    }

    function test_priceWad_scalesFeedDecimals() public {
        assertEq(reg.priceWad(address(weth)), 3000e18);

        MockAggregator feed18 = new MockAggregator(18, 1e18);
        MockERC20 dai = new MockERC20("Dai", "DAI", 18);
        reg.setPriceFeed(address(dai), address(feed18));
        assertEq(reg.priceWad(address(dai)), 1e18);
    }

    function test_usdValue_mixedTokenDecimals() public view {
        assertEq(reg.usdValue(address(usdc), 100e6), 100e18);
        assertEq(reg.usdValue(address(weth), 0.5e18), 1500e18);
    }

    function test_portfolioValue_sumsTrackedIncludingNative() public {
        reg.setPriceFeed(reg.NATIVE(), address(ethFeed));
        MockERC20 untracked = new MockERC20("Scam", "SCAM", 18);
        usdc.mint(holder, 100e6);
        weth.mint(holder, 1e18);
        untracked.mint(holder, 50e18);
        vm.deal(holder, 2 ether);

        assertEq(reg.portfolioValue(holder), 9100e18);
    }

    function test_revert_stalePrice() public {
        uint256 updatedAt = ethFeed.updatedAt();
        vm.warp(updatedAt + 90001);
        vm.expectRevert(abi.encodeWithSelector(PriceRegistry.StalePrice.selector, address(weth), updatedAt));
        reg.priceWad(address(weth));
    }

    function test_revert_nonPositivePrice() public {
        ethFeed.setAnswer(0);
        vm.expectRevert(abi.encodeWithSelector(PriceRegistry.InvalidPrice.selector, address(weth)));
        reg.priceWad(address(weth));

        ethFeed.setAnswer(-1);
        vm.expectRevert(abi.encodeWithSelector(PriceRegistry.InvalidPrice.selector, address(weth)));
        reg.priceWad(address(weth));
    }

    function test_revert_tooManyTokens() public {
        // 2 already tracked; fill up to 16.
        for (uint256 i = 0; i < 14; i++) {
            reg.setPriceFeed(address(new MockERC20("T", "T", 18)), address(usdcFeed));
        }
        assertEq(reg.trackedTokens().length, 16);
        address seventeenth = address(new MockERC20("T", "T", 18));
        vm.expectRevert(PriceRegistry.TooManyTokens.selector);
        reg.setPriceFeed(seventeenth, address(usdcFeed));
    }

    function test_revert_setPriceFeed_nonOwner() public {
        address stranger = makeAddr("stranger");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        reg.setPriceFeed(address(usdc), address(usdcFeed));
    }

    function test_setPriceFeed_updateDoesNotDuplicate() public {
        MockAggregator newFeed = new MockAggregator(8, 2500e8);
        reg.setPriceFeed(address(weth), address(newFeed));
        assertEq(reg.trackedTokens().length, 2);
        assertEq(reg.priceWad(address(weth)), 2500e18);
    }

    function test_revert_zeroFeed() public {
        address token = address(new MockERC20("T", "T", 18));
        vm.expectRevert(PriceRegistry.ZeroFeed.selector);
        reg.setPriceFeed(token, address(0));
    }

    function test_removeToken_dropsFromValue() public {
        usdc.mint(holder, 100e6);
        weth.mint(holder, 1e18);
        reg.removeToken(address(weth));

        assertFalse(reg.isTracked(address(weth)));
        assertEq(reg.portfolioValue(holder), 100e18);

        vm.expectRevert(abi.encodeWithSelector(PriceRegistry.TokenNotTracked.selector, address(weth)));
        reg.removeToken(address(weth));
    }
}
