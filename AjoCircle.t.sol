// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockNaira} from "../src/MockNaira.sol";
import {AjoCircle} from "../src/AjoCircle.sol";
import {AjoFactory} from "../src/AjoFactory.sol";
import {IERC20} from "../src/IERC20.sol";

contract AjoCircleTest is Test {
    MockNaira token;
    AjoFactory factory;
    AjoCircle circle;

    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address[3] users;

    uint256 constant AMOUNT = 10_000 ether;
    uint256 constant ROUND = 7 days;

    function setUp() public {
        token = new MockNaira();
        factory = new AjoFactory(IERC20(address(token)), 10_000);
        users = [alice, bob, carol];
        for (uint256 i = 0; i < 3; i++) {
            vm.startPrank(users[i]);
            token.faucet();
            vm.stopPrank();
        }
        vm.prank(alice);
        circle = AjoCircle(factory.createCircle("Test Ajo", AMOUNT, ROUND, 3, "TESTCODE"));
    }

    function _joinAll() internal {
        for (uint256 i = 0; i < 3; i++) {
            vm.startPrank(users[i]);
            token.approve(address(circle), type(uint256).max);
            circle.join();
            vm.stopPrank();
        }
    }

    function _pay(address who) internal {
        vm.prank(who);
        circle.contribute();
    }

    function test_factoryIndexesByInviteCode() public view {
        assertEq(factory.circleByCode("TESTCODE"), address(circle));
        assertEq(factory.circlesCount(), 1);
        assertEq(factory.circlesOf(alice)[0], address(circle));
    }

    function test_codeCannotBeReused() public {
        vm.expectRevert(AjoFactory.CodeTaken.selector);
        factory.createCircle("Other", AMOUNT, ROUND, 3, "TESTCODE");
    }

    function test_joiningLocksDepositAndStartsWhenFull() public {
        vm.startPrank(alice);
        token.approve(address(circle), type(uint256).max);
        circle.join();
        vm.stopPrank();
        assertEq(uint256(circle.status()), uint256(AjoCircle.Status.Forming));
        assertEq(token.balanceOf(address(circle)), AMOUNT);

        vm.startPrank(bob);
        token.approve(address(circle), type(uint256).max);
        circle.join();
        vm.stopPrank();
        vm.startPrank(carol);
        token.approve(address(circle), type(uint256).max);
        circle.join();
        vm.stopPrank();

        assertEq(uint256(circle.status()), uint256(AjoCircle.Status.Active));
        assertEq(token.balanceOf(address(circle)), 3 * AMOUNT);
        assertTrue(circle.nextRecipient() != address(0));
    }

    function test_cannotJoinTwiceOrWhenFull() public {
        _joinAll();
        vm.prank(alice);
        vm.expectRevert(AjoCircle.NotForming.selector);
        circle.join();
    }

    function test_cannotPayTwiceInARound() public {
        _joinAll();
        _pay(alice);
        vm.prank(alice);
        vm.expectRevert(AjoCircle.AlreadyPaid.selector);
        circle.contribute();
    }

    function test_nonMemberCannotPay() public {
        _joinAll();
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(AjoCircle.NotAMember.selector);
        circle.contribute();
    }

    function test_cannotSettleEarlyUnlessEveryonePaid() public {
        _joinAll();
        _pay(alice);
        vm.expectRevert(AjoCircle.RoundNotOver.selector);
        circle.settle();
        _pay(bob);
        _pay(carol);
        circle.settle(); // everyone paid, so it settles immediately
        assertEq(circle.settledRounds(), 1);
    }

    function test_recipientClaimsTheWholePot() public {
        _joinAll();
        address first = circle.nextRecipient();
        _pay(alice);
        _pay(bob);
        _pay(carol);
        circle.settle();
        assertEq(circle.claimable(first), 3 * AMOUNT);

        uint256 before = token.balanceOf(first);
        vm.prank(first);
        circle.claim();
        assertEq(token.balanceOf(first), before + 3 * AMOUNT);
    }

    function test_missedPaymentIsCoveredByDeposit() public {
        _joinAll();
        _pay(alice);
        _pay(bob); // carol does not pay
        vm.warp(block.timestamp + ROUND + 1);
        circle.settle();

        (, bool defaulted,, uint128 deposit, uint16 missed) = circle.memberInfo(carol);
        assertFalse(defaulted);
        assertEq(deposit, 0);
        assertEq(missed, 1);
        // The pot is complete because the deposit covered the gap.
        assertEq(circle.claimable(circle.recipientOf(0)), 3 * AMOUNT);
    }

    function test_secondMissDefaultsAndLosesTurn() public {
        _joinAll();
        _pay(alice);
        _pay(bob);
        vm.warp(block.timestamp + ROUND + 1);
        circle.settle(); // round 0: carol covered from deposit

        _pay(alice);
        _pay(bob);
        vm.warp(block.timestamp + ROUND + 1);
        circle.settle(); // round 1: carol cannot be covered

        (, bool defaulted,,,) = circle.memberInfo(carol);
        assertTrue(defaulted);
        assertTrue(circle.recipientOf(1) != carol);
        assertEq(circle.claimable(circle.recipientOf(1)), 2 * AMOUNT);
    }

    function test_completionReturnsDeposits() public {
        _joinAll();
        for (uint256 r = 0; r < 3; r++) {
            _pay(alice);
            _pay(bob);
            _pay(carol);
            circle.settle();
            if (r < 2) vm.warp(block.timestamp + ROUND);
        }
        assertEq(uint256(circle.status()), uint256(AjoCircle.Status.Completed));

        // Each member paid 3 x AMOUNT plus a deposit, and gets back one pot plus the deposit.
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(users[i]);
            circle.claim();
        }
        assertEq(token.balanceOf(address(circle)), 0);
        for (uint256 i = 0; i < 3; i++) {
            assertEq(token.balanceOf(users[i]), token.FAUCET_AMOUNT());
        }
    }

    function test_cannotClaimTwice() public {
        _joinAll();
        address first = circle.nextRecipient();
        _pay(alice);
        _pay(bob);
        _pay(carol);
        circle.settle();
        vm.startPrank(first);
        circle.claim();
        vm.expectRevert(AjoCircle.NothingToClaim.selector);
        circle.claim();
        vm.stopPrank();
    }

    function test_badParamsRevert() public {
        vm.expectRevert(AjoCircle.BadParams.selector);
        factory.createCircle("Bad", 0, ROUND, 3, "BADCODE1");
        vm.expectRevert(AjoCircle.BadParams.selector);
        factory.createCircle("Bad", AMOUNT, ROUND, 1, "BADCODE2");
    }

    /// @dev Conservation: tokens held by the circle always equal what is claimable plus
    ///      what is still locked or waiting for settlement.
    function testFuzz_contributionsNeverExceedBalance(uint8 paying) public {
        _joinAll();
        uint256 n = bound(paying, 0, 3);
        for (uint256 i = 0; i < n; i++) _pay(users[i]);
        assertEq(token.balanceOf(address(circle)), 3 * AMOUNT + n * AMOUNT);
    }
}
