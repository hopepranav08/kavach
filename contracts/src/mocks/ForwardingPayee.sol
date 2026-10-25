// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice A "payee" that immediately forwards any ETH it receives to `sink`.
/// Models a merchant contract that is compromised or simply passes funds on.
contract ForwardingPayee {
    address public immutable sink;

    error ForwardFailed();

    constructor(address sink_) {
        sink = sink_;
    }

    receive() external payable {
        (bool ok,) = sink.call{value: msg.value}("");
        if (!ok) revert ForwardFailed();
    }
}
