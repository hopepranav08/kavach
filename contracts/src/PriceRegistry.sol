// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {AggregatorV3Interface} from "./interfaces/AggregatorV3Interface.sol";

/// @title PriceRegistry
/// @notice Tracks up to 16 tokens with Chainlink price feeds and values any holder in WAD USD (1e18 = $1).
/// Untracked tokens are worth zero. A non-positive or stale price reverts, so callers fail closed.
abstract contract PriceRegistry is Ownable {
    /// @notice Pseudo-address representing the chain's native coin (ETH).
    address public constant NATIVE = address(0);
    uint256 public constant MAX_TRACKED_TOKENS = 16;

    struct TokenInfo {
        AggregatorV3Interface feed;
        uint8 tokenDecimals;
        uint8 feedDecimals;
    }

    uint256 public maxStaleness = 90000;

    address[] private _tokens;
    mapping(address token => TokenInfo) private _info;

    error TooManyTokens();
    error ZeroFeed();
    error TokenNotTracked(address token);
    error InvalidPrice(address token);
    error StalePrice(address token, uint256 updatedAt);

    event PriceFeedSet(address indexed token, address feed);
    event TokenRemoved(address indexed token);
    event MaxStalenessSet(uint256 seconds_);

    /// @notice Start tracking `token` (or replace its feed). Use `NATIVE` for ETH.
    function setPriceFeed(address token, address feed) external onlyOwner {
        if (feed == address(0)) revert ZeroFeed();
        if (!isTracked(token)) {
            if (_tokens.length == MAX_TRACKED_TOKENS) revert TooManyTokens();
            _tokens.push(token);
        }
        uint8 tokenDecimals = token == NATIVE ? 18 : IERC20Metadata(token).decimals();
        _info[token] = TokenInfo(AggregatorV3Interface(feed), tokenDecimals, AggregatorV3Interface(feed).decimals());
        emit PriceFeedSet(token, feed);
    }

    function removeToken(address token) external onlyOwner {
        if (!isTracked(token)) revert TokenNotTracked(token);
        uint256 last = _tokens.length - 1;
        for (uint256 i = 0; i <= last; i++) {
            if (_tokens[i] == token) {
                _tokens[i] = _tokens[last];
                _tokens.pop();
                break;
            }
        }
        delete _info[token];
        emit TokenRemoved(token);
    }

    function setMaxStaleness(uint256 seconds_) external onlyOwner {
        maxStaleness = seconds_;
        emit MaxStalenessSet(seconds_);
    }

    function trackedTokens() external view returns (address[] memory) {
        return _tokens;
    }

    function isTracked(address token) public view returns (bool) {
        return address(_info[token].feed) != address(0);
    }

    /// @notice USD price of one whole token, WAD-scaled.
    function priceWad(address token) public view returns (uint256) {
        if (!isTracked(token)) revert TokenNotTracked(token);
        return _price(token);
    }

    /// @notice USD value (WAD) of `amount` base units of `token`.
    function usdValue(address token, uint256 amount) public view returns (uint256) {
        return Math.mulDiv(amount, priceWad(token), 10 ** _info[token].tokenDecimals);
    }

    /// @notice USD value (WAD) of everything `holder` owns across tracked tokens.
    function portfolioValue(address holder) public view returns (uint256) {
        return _valueAt(holder, _readPrices());
    }

    /// @dev Prices for every tracked token, index-aligned with `trackedTokens()`.
    function _readPrices() internal view returns (uint256[] memory prices) {
        prices = new uint256[](_tokens.length);
        for (uint256 i = 0; i < prices.length; i++) {
            prices[i] = _price(_tokens[i]);
        }
    }

    function _valueAt(address holder, uint256[] memory prices) internal view returns (uint256 value) {
        for (uint256 i = 0; i < prices.length; i++) {
            address token = _tokens[i];
            uint256 balance = token == NATIVE ? holder.balance : IERC20(token).balanceOf(holder);
            value += Math.mulDiv(balance, prices[i], 10 ** _info[token].tokenDecimals);
        }
    }

    function _price(address token) private view returns (uint256) {
        TokenInfo memory info = _info[token];
        (, int256 answer,, uint256 updatedAt,) = info.feed.latestRoundData();
        if (answer <= 0) revert InvalidPrice(token);
        if (updatedAt + maxStaleness < block.timestamp) revert StalePrice(token, updatedAt);
        return Math.mulDiv(uint256(answer), 1e18, 10 ** info.feedDecimals);
    }
}
