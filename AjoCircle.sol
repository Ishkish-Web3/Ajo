// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "./IERC20.sol";

/// @title AjoCircle
/// @notice One rotating savings circle (ajo/esusu). `size` members each pay `contribution`
///         every round. Each round one member receives the whole pot, in an order fixed
///         when the circle fills. Members lock a security deposit that covers a missed
///         payment, so the person being paid is not left short. Deposits are returned
///         when the last round settles.
///
/// Rules, matching the in-browser demo engine (js/engine.js):
///  - the circle starts when the last seat is taken; the payout order is drawn then
///  - a member pays once per round, up to the round's deadline
///  - anyone may call settle() once a round is over, or once everyone has paid
///  - an unpaid member is covered from their deposit; if the deposit cannot cover a
///    round they are marked defaulted and lose their payout turn
///  - the pot is credited to the recipient, who withdraws it with claim()
///
/// NOT AUDITED. Do not use with real money before an independent audit.
contract AjoCircle {
    enum Status { Forming, Active, Completed }

    struct Member {
        bool joined;
        bool defaulted;
        bool paidOut;
        uint128 deposit;
        uint16 missed;
    }

    IERC20 public immutable token;
    address public immutable creator;
    uint256 public immutable contribution;
    uint256 public immutable roundLength;
    uint16 public immutable size;
    /// @dev Deposit as basis points of one contribution (10_000 = 100%).
    uint16 public immutable depositBps;

    string public name;
    Status public status;
    uint64 public startedAt;
    uint16 public settledRounds;

    address[] public members;
    address[] public payoutOrder;
    mapping(address => Member) public memberInfo;
    mapping(uint256 round => mapping(address => bool)) public contributed;
    mapping(uint256 round => uint256) public paidCount;
    mapping(address => uint256) public claimable;
    mapping(uint256 round => address) public recipientOf;

    uint256 private _locked = 1;

    event MemberJoined(address indexed member, uint256 deposit);
    event CircleStarted(uint64 startedAt, address[] payoutOrder);
    event Contributed(uint256 indexed round, address indexed member, uint256 amount);
    event Covered(uint256 indexed round, address indexed member, uint256 amount);
    event Defaulted(uint256 indexed round, address indexed member);
    event Settled(uint256 indexed round, address indexed recipient, uint256 pot, uint256 shortBy);
    event Claimed(address indexed member, uint256 amount);
    event Completed();

    error NotForming();
    error NotActive();
    error AlreadyJoined();
    error CircleFull();
    error NotAMember();
    error AlreadyPaid();
    error RoundNotOver();
    error RoundAlreadySettled();
    error NothingToClaim();
    error TransferFailed();
    error Reentrancy();
    error BadParams();

    modifier nonReentrant() {
        if (_locked != 1) revert Reentrancy();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(
        address creator_,
        IERC20 token_,
        string memory name_,
        uint256 contribution_,
        uint256 roundLength_,
        uint16 size_,
        uint16 depositBps_
    ) {
        if (size_ < 2 || size_ > 50 || contribution_ == 0 || roundLength_ < 1 minutes || depositBps_ > 20_000) revert BadParams();
        creator = creator_;
        token = token_;
        name = name_;
        contribution = contribution_;
        roundLength = roundLength_;
        size = size_;
        depositBps = depositBps_;
    }

    // ------------------------------------------------------------------ views

    function depositAmount() public view returns (uint256) {
        return (contribution * depositBps) / 10_000;
    }

    function memberCount() external view returns (uint256) {
        return members.length;
    }

    /// @notice Index of the round that is open now. Only meaningful while Active.
    function currentRound() public view returns (uint256) {
        if (status != Status.Active) return settledRounds;
        uint256 r = (block.timestamp - startedAt) / roundLength;
        return r >= size ? size - 1 : r;
    }

    function roundEnd(uint256 round) public view returns (uint256) {
        return uint256(startedAt) + (round + 1) * roundLength;
    }

    /// @notice First member in order who has not been paid and is not defaulted.
    function nextRecipient() public view returns (address) {
        for (uint256 i = 0; i < payoutOrder.length; i++) {
            Member storage m = memberInfo[payoutOrder[i]];
            if (!m.paidOut && !m.defaulted) return payoutOrder[i];
        }
        return address(0);
    }

    // ---------------------------------------------------------------- actions

    /// @notice Join while the circle is forming. Locks the security deposit.
    function join() external nonReentrant {
        if (status != Status.Forming) revert NotForming();
        if (memberInfo[msg.sender].joined) revert AlreadyJoined();
        if (members.length >= size) revert CircleFull();

        uint256 dep = depositAmount();
        memberInfo[msg.sender] = Member({joined: true, defaulted: false, paidOut: false, deposit: uint128(dep), missed: 0});
        members.push(msg.sender);
        emit MemberJoined(msg.sender, dep);

        _pull(msg.sender, dep);
        if (members.length == size) _start();
    }

    /// @notice Pay this round's contribution.
    function contribute() external nonReentrant {
        if (status != Status.Active) revert NotActive();
        Member storage m = memberInfo[msg.sender];
        if (!m.joined || m.defaulted) revert NotAMember();

        uint256 round = currentRound();
        if (round < settledRounds) revert RoundAlreadySettled();
        if (contributed[round][msg.sender]) revert AlreadyPaid();

        contributed[round][msg.sender] = true;
        paidCount[round] += 1;
        emit Contributed(round, msg.sender, contribution);
        _pull(msg.sender, contribution);
    }

    /// @notice Settle the oldest unsettled round once it is over, or as soon as every
    ///         active member has paid. Anyone can call this; a keeper bot usually does.
    function settle() external nonReentrant {
        if (status != Status.Active) revert NotActive();
        uint256 round = settledRounds;
        bool over = block.timestamp >= roundEnd(round);
        if (!over && paidCount[round] < _activeCount()) revert RoundNotOver();
        _settle(round);
    }

    /// @notice Withdraw anything owed to the caller (payouts and returned deposits).
    function claim() external nonReentrant {
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        emit Claimed(msg.sender, amount);
        if (!token.transfer(msg.sender, amount)) revert TransferFailed();
    }

    // ------------------------------------------------------------- internals

    function _start() internal {
        status = Status.Active;
        startedAt = uint64(block.timestamp);
        // The draw uses block data, which a validator can influence a little. For real
        // money use a verifiable source (Chainlink VRF) here instead.
        address[] memory order = members;
        uint256 seed = uint256(keccak256(abi.encodePacked(blockhash(block.number - 1), address(this), block.timestamp)));
        for (uint256 i = order.length - 1; i > 0; i--) {
            uint256 j = uint256(keccak256(abi.encodePacked(seed, i))) % (i + 1);
            (order[i], order[j]) = (order[j], order[i]);
        }
        payoutOrder = order;
        emit CircleStarted(startedAt, order);
    }

    function _activeCount() internal view returns (uint256 n) {
        for (uint256 i = 0; i < members.length; i++) {
            if (!memberInfo[members[i]].defaulted) n++;
        }
    }

    function _settle(uint256 round) internal {
        uint256 pot;
        uint256 shortBy;

        for (uint256 i = 0; i < members.length; i++) {
            address a = members[i];
            Member storage m = memberInfo[a];
            if (m.defaulted) {
                shortBy += contribution;
                continue;
            }
            if (contributed[round][a]) {
                pot += contribution;
                continue;
            }
            // Missed: cover from the security deposit.
            m.missed += 1;
            uint256 use = m.deposit < contribution ? m.deposit : contribution;
            m.deposit -= uint128(use);
            pot += use;
            if (use < contribution) {
                m.defaulted = true;
                shortBy += contribution - use;
                emit Defaulted(round, a);
            } else {
                emit Covered(round, a, use);
            }
        }

        address recipient = nextRecipient();
        recipientOf[round] = recipient;
        settledRounds = uint16(round + 1);

        if (recipient != address(0)) {
            memberInfo[recipient].paidOut = true;
            claimable[recipient] += pot;
        } else if (pot > 0) {
            // Nobody eligible: share the pot between members still in good standing.
            uint256 active = _activeCount();
            if (active > 0) {
                uint256 share = pot / active;
                for (uint256 i = 0; i < members.length; i++) {
                    if (!memberInfo[members[i]].defaulted) claimable[members[i]] += share;
                }
            }
        }
        emit Settled(round, recipient, pot, shortBy);

        if (settledRounds == size) {
            status = Status.Completed;
            for (uint256 i = 0; i < members.length; i++) {
                Member storage m = memberInfo[members[i]];
                claimable[members[i]] += m.deposit;
                m.deposit = 0;
            }
            emit Completed();
        }
    }

    function _pull(address from, uint256 amount) internal {
        if (!token.transferFrom(from, address(this), amount)) revert TransferFailed();
    }
}
