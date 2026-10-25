// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FlightRecorder} from "../src/FlightRecorder.sol";

contract FlightRecorderTest is Test {
    FlightRecorder recorder;
    address agent = makeAddr("agent");

    function setUp() public {
        recorder = new FlightRecorder();
    }

    function test_anchor_contiguous() public {
        vm.startPrank(agent);
        vm.expectEmit(address(recorder));
        emit FlightRecorder.LogAnchored(agent, bytes32("root1"), 1, 5);
        recorder.anchor(bytes32("root1"), 1, 5);

        vm.expectEmit(address(recorder));
        emit FlightRecorder.LogAnchored(agent, bytes32("root2"), 6, 9);
        recorder.anchor(bytes32("root2"), 6, 9);
        vm.stopPrank();

        assertEq(recorder.lastSeq(agent), 9);
    }

    function test_revert_nonContiguous() public {
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(FlightRecorder.NonContiguous.selector, uint64(1)));
        recorder.anchor(bytes32("root"), 2, 5);
    }

    function test_revert_emptyRange() public {
        vm.prank(agent);
        vm.expectRevert(FlightRecorder.EmptyRange.selector);
        recorder.anchor(bytes32("root"), 1, 0);
    }
}
