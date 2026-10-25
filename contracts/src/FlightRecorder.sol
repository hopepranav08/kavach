// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title FlightRecorder
/// @notice Public, timestamped anchor for an agent's hash-chained decision log. Each agent anchors Merkle
/// roots over contiguous ranges of its log records, so any record can later be proven to have existed.
contract FlightRecorder {
    mapping(address agent => uint64) public lastSeq;

    error NonContiguous(uint64 expectedFrom);
    error EmptyRange();

    event LogAnchored(address indexed agent, bytes32 indexed root, uint64 fromSeq, uint64 toSeq);

    /// @notice Anchor `root` covering log records `fromSeq..toSeq` (inclusive) of the calling agent.
    function anchor(bytes32 root, uint64 fromSeq, uint64 toSeq) external {
        uint64 expected = lastSeq[msg.sender] + 1;
        if (fromSeq != expected) revert NonContiguous(expected);
        if (toSeq < fromSeq) revert EmptyRange();
        lastSeq[msg.sender] = toSeq;
        emit LogAnchored(msg.sender, root, fromSeq, toSeq);
    }
}
