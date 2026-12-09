// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "./IERC20.sol";
import {AjoCircle} from "./AjoCircle.sol";

/// @title AjoFactory
/// @notice Creates circles and indexes them by creator and by invite code, so the app
///         can resolve an invite link such as /#join-AB12CD34 to a contract address.
contract AjoFactory {
    IERC20 public immutable token;
    /// @dev Security deposit as basis points of one contribution. 10_000 = 100%.
    uint16 public immutable depositBps;

    address[] public circles;
    mapping(address => address[]) private _byCreator;
    mapping(bytes8 code => address circle) public circleByCode;

    event CircleCreated(address indexed circle, address indexed creator, bytes8 code, string name);

    error CodeTaken();

    constructor(IERC20 token_, uint16 depositBps_) {
        token = token_;
        depositBps = depositBps_;
    }

    /// @param code 8 ASCII characters, shown to users as the invite code.
    function createCircle(
        string calldata name,
        uint256 contribution,
        uint256 roundLength,
        uint16 size,
        bytes8 code
    ) external returns (address circle) {
        if (circleByCode[code] != address(0)) revert CodeTaken();
        circle = address(new AjoCircle(msg.sender, token, name, contribution, roundLength, size, depositBps));
        circleByCode[code] = circle;
        circles.push(circle);
        _byCreator[msg.sender].push(circle);
        emit CircleCreated(circle, msg.sender, code, name);
    }

    function circlesCount() external view returns (uint256) {
        return circles.length;
    }

    function circlesOf(address creator) external view returns (address[] memory) {
        return _byCreator[creator];
    }
}
