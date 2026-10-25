// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice One call in an agent's batch.
struct Call {
    address target;
    uint256 value;
    bytes data;
}

/// @notice Owner-signed (EIP-712) outcome mandate binding an agent key to budgets, payees and callable contracts.
/// USD amounts are WAD (1e18 = $1) and cumulative across every execution under this mandate.
struct Mandate {
    address agent;
    uint256 nonce;
    uint64 validAfter;
    uint64 validUntil;
    uint256 maxLossUsd;
    uint256 maxPaymentUsd;
    address[] allowedTargets;
    address[] payees;
}
