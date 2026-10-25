// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice Minimal Permit2-style allowance hub: holders give it one ERC20 allowance, then grant
/// per-spender sub-allowances inside it. Models "deferred authority" held by a third-party contract.
contract MockPermit2 {
    using SafeERC20 for IERC20;

    mapping(address holder => mapping(address token => mapping(address spender => uint256))) public allowance;

    error InsufficientAllowance();

    function approve(address token, address spender, uint256 amount) external {
        allowance[msg.sender][token][spender] = amount;
    }

    function transferFrom(address from, address to, uint256 amount, address token) external {
        uint256 allowed = allowance[from][token][msg.sender];
        if (allowed < amount) revert InsufficientAllowance();
        allowance[from][token][msg.sender] = allowed - amount;
        IERC20(token).safeTransferFrom(from, to, amount);
    }
}
