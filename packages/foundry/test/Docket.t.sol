// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { Test } from "forge-std/Test.sol";
import { Docket } from "../contracts/Docket.sol";
import { IDocket } from "../contracts/interfaces/IDocket.sol";
import { IHtsMin } from "../contracts/interfaces/IHederaSystem.sol";

// Unit tests with mocks placed at the system-contract addresses (vm.etch). Neither the scaffold's HTS interface
// nor hedera-forking has isFrozen, and nothing local emulates HIP-1215, so the real behaviour is proven on
// testnet (gate checks 1-3, docs/refs.md); these tests prove Docket's own logic.

contract MockHTS {
    mapping(address => mapping(address => bool)) public frozen;
    mapping(address => mapping(uint256 => bool)) public hasKey;
    bool public failAssociate;
    bool public failFrozenRead;

    function setFrozen(address t, address a, bool f) external {
        frozen[t][a] = f;
    }

    function setKey(address t, uint256 k, bool on) external {
        hasKey[t][k] = on;
    }

    function setFailAssociate(bool f) external {
        failAssociate = f;
    }

    function setFailFrozenRead(bool f) external {
        failFrozenRead = f;
    }

    uint256 public associateCalls;

    function associateToken(address, address) external returns (int64) {
        associateCalls++;
        return failAssociate ? int64(184) : int64(22); // 184 = ACCOUNT_FROZEN_FOR_TOKEN, any non-success
    }

    function isFrozen(address t, address a) external view returns (int64, bool) {
        if (failFrozenRead) return (int64(15), false); // 15 = INVALID_ACCOUNT_ID
        return (int64(22), frozen[t][a]);
    }

    function getTokenKey(address t, uint256 k) external view returns (int64, IHtsMin.KeyValue memory v) {
        if (hasKey[t][k]) v.ECDSA_secp256k1 = hex"02aabb";
        return (int64(22), v);
    }
}

contract MockHSS {
    bool public failSchedule;
    uint256 public fullUntil; // seconds before this have no capacity
    uint256 public count;
    address[] public deleted;
    mapping(address => bytes) public callData;

    function setFailSchedule(bool f) external {
        failSchedule = f;
    }

    function setFullUntil(uint256 t) external {
        fullUntil = t;
    }

    function deletedCount() external view returns (uint256) {
        return deleted.length;
    }

    function hasScheduleCapacity(uint256 bookAt, uint256) external view returns (bool) {
        return bookAt >= fullUntil;
    }

    function scheduleCall(address, uint256, uint256, uint64, bytes memory data) external returns (int64, address) {
        if (failSchedule) return (int64(7), address(0)); // any non-success code
        address s = address(uint160(0x5000 + ++count));
        callData[s] = data;
        return (int64(22), s);
    }

    function deleteSchedule(address s) external returns (int64) {
        deleted.push(s);
        return 22;
    }
}

contract MockToken {
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;

    function setSupply(uint256 s) external {
        totalSupply = s;
    }

    function setBalance(address a, uint256 b) external {
        balanceOf[a] = b;
    }

    function approve(address, uint256) external pure returns (bool) {
        return true;
    }

    function transfer(address to, uint256 amt) external returns (bool) {
        balanceOf[msg.sender] -= amt;
        balanceOf[to] += amt;
        return true;
    }
}

/// Uniswap-V2-shaped: pays `rate` USDX units per tinybar, reverts below the minimum like the real router.
contract MockRouter {
    MockToken public immutable out;
    uint256 public rate = 2;

    constructor(MockToken out_) {
        out = out_;
    }

    function swapExactETHForTokens(uint256 minOut, address[] calldata path, address to, uint256)
        external
        payable
        returns (uint256[] memory a)
    {
        uint256 o = msg.value * rate;
        require(o >= minOut, "UniswapV2Router: INSUFFICIENT_OUTPUT_AMOUNT");
        out.setBalance(to, out.balanceOf(to) + o);
        a = new uint256[](path.length);
        a[0] = msg.value;
        a[path.length - 1] = o;
    }
}

contract DocketTest is Test {
    address constant HTS = address(0x167);
    address constant HSS = address(0x16b);
    address constant WHBAR = address(0xEEEE);

    Docket d;
    MockToken usdx;
    MockToken reserve;
    MockRouter router;
    address agent = makeAddr("agent");
    address watched = makeAddr("watched");
    address reserveAcct = makeAddr("reserveAcct");
    bytes32 constant CASE = keccak256("case-0001");

    function setUp() public {
        vm.etch(HTS, address(new MockHTS()).code);
        vm.etch(HSS, address(new MockHSS()).code);
        usdx = new MockToken();
        reserve = new MockToken();
        router = new MockRouter(usdx);
        d = new Docket{ value: 100 }(agent, address(router), WHBAR);

        // A healthy token: watched account frozen, freeze + wipe + supply keys present, supply and reserve fine.
        MockHTS(HTS).setFrozen(address(usdx), watched, true);
        MockHTS(HTS).setKey(address(usdx), 4, true);
        MockHTS(HTS).setKey(address(usdx), 8, true);
        MockHTS(HTS).setKey(address(usdx), 16, true);
        usdx.setSupply(1_000_000);
        reserve.setBalance(reserveAcct, 500);
    }

    // ------------------------------------------------------------ helpers

    function _conditions() internal view returns (IDocket.Conditions memory c) {
        address[] memory f = new address[](1);
        f[0] = watched;
        c = IDocket.Conditions({
            token: address(usdx),
            mustBeFrozen: f,
            maxTotalSupply: 1_000_000,
            reserveToken: address(reserve),
            reserveAccount: reserveAcct,
            minReserve: 500,
            requiredKeys: 4 | 8 | 16
        });
    }

    function _cps(uint256 n) internal view returns (IDocket.Checkpoint[] memory cps) {
        cps = new IDocket.Checkpoint[](n);
        for (uint256 i = 0; i < n; i++) {
            cps[i] = IDocket.Checkpoint({
                fireAt: uint64(vm.getBlockTimestamp() + 60 * (i + 1)), amountIn: 10, minAmountOut: 20
            });
        }
    }

    function _route() internal view returns (bytes memory) {
        address[] memory p = new address[](2);
        p[0] = WHBAR;
        p[1] = address(usdx);
        return abi.encode(p);
    }

    /// Opens a plan and books its other checkpoints one per call, as the agent module does on Hedera.
    function _open(IDocket.Conditions memory c, uint256 n) internal {
        vm.prank(agent);
        d.openPlan(CASE, c, _cps(n), address(0), _route());
        for (uint8 i = 1; i < n; i++) {
            vm.prank(agent);
            d.bookCheckpoint(CASE, i);
        }
    }

    function _fire(uint8 i) internal {
        vm.prank(address(d)); // a HIP-1215 call arrives with msg.sender == the scheduling contract (gate check 1)
        d.fire(CASE, i);
    }

    function _expectFail(uint8 i, uint8 code) internal {
        vm.expectEmit(true, false, false, true, address(d));
        emit IDocket.CheckpointFailed(CASE, i, code);
        _fire(i);
        assertEq(usdx.balanceOf(address(d)), 0, "refused checkpoint must not buy");
    }

    // ------------------------------------------------------------ scheduling

    function test_openPlan_booksOnlyCheckpointZero_restBookedOnePerCall() public {
        IDocket.Checkpoint[] memory cps = _cps(3);
        vm.expectEmit(true, false, false, true, address(d));
        emit IDocket.PlanScheduled(CASE, 0, address(0x5001), cps[0].fireAt + 3);
        vm.prank(agent);
        d.openPlan(CASE, _conditions(), cps, address(0), _route());
        // Hedera accepts one scheduleCall per transaction, so openPlan makes exactly one.
        assertEq(MockHSS(HSS).count(), 1, "openPlan must schedule exactly once");
        (uint64 at1, uint256 in1, uint256 min1, address s1, bool done1) = d.slots(CASE, 1);
        assertEq(at1, cps[1].fireAt, "stored, not yet booked");
        assertEq(in1, 10);
        assertEq(min1, 20);
        assertEq(s1, address(0));
        assertFalse(done1);

        for (uint8 i = 1; i < 3; i++) {
            vm.expectEmit(true, false, false, true, address(d));
            emit IDocket.PlanScheduled(CASE, i, address(uint160(0x5001 + i)), cps[i].fireAt + 3);
            vm.prank(agent);
            d.bookCheckpoint(CASE, i);
            assertEq(MockHSS(HSS).count(), 1 + i, "one scheduleCall per bookCheckpoint");
        }
        for (uint8 i = 0; i < 3; i++) {
            (uint64 bookAt, uint256 amountIn, uint256 minOut, address s, bool done) = d.slots(CASE, i);
            assertEq(bookAt, cps[i].fireAt + 3);
            assertEq(amountIn, 10);
            assertEq(minOut, 20);
            assertEq(s, address(uint160(0x5001 + i)));
            assertFalse(done);
            assertEq(MockHSS(HSS).callData(s), abi.encodeCall(Docket.fire, (CASE, i)));
        }
    }

    function test_bookCheckpoint_guards() public {
        vm.prank(agent);
        vm.expectRevert(Docket.NoPlan.selector);
        d.bookCheckpoint(CASE, 1);

        vm.prank(agent);
        d.openPlan(CASE, _conditions(), _cps(2), address(0), _route());
        vm.expectRevert(Docket.NotAgent.selector);
        d.bookCheckpoint(CASE, 1);
        vm.prank(agent);
        vm.expectRevert(Docket.NotBookable.selector); // checkpoint 0 is already booked
        d.bookCheckpoint(CASE, 0);
        vm.prank(agent);
        vm.expectRevert(Docket.NotBookable.selector); // out of range
        d.bookCheckpoint(CASE, 2);
        vm.prank(agent);
        d.bookCheckpoint(CASE, 1);
        vm.prank(agent);
        vm.expectRevert(Docket.NotBookable.selector); // twice
        d.bookCheckpoint(CASE, 1);
    }

    function test_cancel_unbookedCheckpointCanNeverBeBooked() public {
        vm.prank(agent);
        d.openPlan(CASE, _conditions(), _cps(2), address(0), _route());
        vm.prank(agent);
        d.cancelPlan(CASE);
        assertEq(MockHSS(HSS).deletedCount(), 1, "only checkpoint 0 had a schedule");
        vm.prank(agent);
        vm.expectRevert(Docket.NotBookable.selector);
        d.bookCheckpoint(CASE, 1);
    }

    function test_openPlan_movesToNextSecondWithCapacity() public {
        IDocket.Checkpoint[] memory cps = _cps(1);
        MockHSS(HSS).setFullUntil(cps[0].fireAt + 3 + 2);
        vm.prank(agent);
        d.openPlan(CASE, _conditions(), cps, address(0), _route());
        (uint64 bookAt,,,,) = d.slots(CASE, 0);
        assertEq(bookAt, cps[0].fireAt + 5);
    }

    function test_openPlan_pastFireAtBooksFromNow() public {
        IDocket.Checkpoint[] memory cps = _cps(1);
        vm.warp(cps[0].fireAt + 100);
        vm.prank(agent);
        d.openPlan(CASE, _conditions(), cps, address(0), _route());
        (uint64 bookAt,,,,) = d.slots(CASE, 0);
        assertEq(bookAt, block.timestamp + 3);
    }

    function test_code6_scheduleFailedIsRecordedNotReverted() public {
        MockHSS(HSS).setFailSchedule(true);
        vm.expectEmit(true, false, false, true, address(d));
        emit IDocket.CheckpointFailed(CASE, 0, 6);
        _open(_conditions(), 1);
        (,,, address s, bool done) = d.slots(CASE, 0);
        assertEq(s, address(0));
        assertTrue(done);
        _fire(0); // a stray call does nothing
        assertEq(usdx.balanceOf(address(d)), 0);
    }

    // ------------------------------------------------------------ guards

    function test_openPlan_onlyAgent() public {
        vm.expectRevert(Docket.NotAgent.selector);
        d.openPlan(CASE, _conditions(), _cps(1), address(0), _route());
    }

    function test_cancelPlan_onlyAgent() public {
        _open(_conditions(), 1);
        vm.expectRevert(Docket.NotAgent.selector);
        d.cancelPlan(CASE);
    }

    function test_fire_onlyTheScheduledCall() public {
        _open(_conditions(), 1);
        vm.prank(agent);
        vm.expectRevert(Docket.NotScheduledCall.selector);
        d.fire(CASE, 0);
        vm.expectRevert(Docket.NotScheduledCall.selector);
        d.fire(CASE, 0); // the owner (this test) can't either
    }

    function test_openPlan_rejectsDuplicateCase() public {
        _open(_conditions(), 1);
        vm.prank(agent);
        vm.expectRevert(Docket.PlanExists.selector);
        d.openPlan(CASE, _conditions(), _cps(1), address(0), _route());
    }

    function test_openPlan_rejectsBadCheckpointCount() public {
        vm.startPrank(agent);
        vm.expectRevert(Docket.BadCheckpoints.selector);
        d.openPlan(CASE, _conditions(), _cps(0), address(0), _route());
        vm.expectRevert(Docket.BadCheckpoints.selector);
        d.openPlan(CASE, _conditions(), _cps(6), address(0), _route());
    }

    function test_openPlan_rejectsRouteNotEndingInToken() public {
        address[] memory p = new address[](2);
        p[0] = WHBAR;
        p[1] = address(reserve);
        vm.prank(agent);
        vm.expectRevert(Docket.BadRoute.selector);
        d.openPlan(CASE, _conditions(), _cps(1), address(0), abi.encode(p));
    }

    function test_openPlan_rejectsRouteNotStartingWithWhbar() public {
        address[] memory p = new address[](2);
        p[0] = address(reserve);
        p[1] = address(usdx);
        vm.prank(agent);
        vm.expectRevert(Docket.BadRoute.selector);
        d.openPlan(CASE, _conditions(), _cps(1), address(0), abi.encode(p));
    }

    function test_openPlan_rejectsUnderfunded() public {
        IDocket.Checkpoint[] memory cps = _cps(2);
        cps[1].amountIn = 91; // 10 + 91 > 100 held
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(Docket.Underfunded.selector, 101, 100));
        d.openPlan(CASE, _conditions(), cps, address(0), _route());
    }

    function test_openPlan_rejectsTooManyFrozenAccounts() public {
        IDocket.Conditions memory c = _conditions();
        c.mustBeFrozen = new address[](9);
        vm.prank(agent);
        vm.expectRevert(Docket.TooManyFrozen.selector);
        d.openPlan(CASE, c, _cps(1), address(0), _route());
    }

    function test_openPlan_revertsWhenAssociateFails() public {
        MockHTS(HTS).setFailAssociate(true);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(Docket.AssociateFailed.selector, address(usdx), int64(184)));
        d.openPlan(CASE, _conditions(), _cps(1), address(0), _route());
    }

    function test_openPlan_associatesEachTokenOnlyOnce() public {
        _open(_conditions(), 1);
        assertTrue(d.associated(address(usdx)));
        vm.prank(agent);
        d.openPlan(keccak256("case-0002"), _conditions(), _cps(1), address(0), _route());
        assertEq(MockHTS(HTS).associateCalls(), 1, "second plan for the same token must not associate again");
    }

    // ------------------------------------------------------------ fire: pass path

    function test_pass_swapsWithMinimumOutput() public {
        _open(_conditions(), 2);
        vm.expectEmit(true, false, false, true, address(d));
        emit IDocket.CheckpointPassed(CASE, 0, 10, 20);
        _fire(0);
        assertEq(usdx.balanceOf(address(d)), 20);
        assertEq(address(d).balance, 90);
        (,,,, bool done) = d.slots(CASE, 0);
        assertTrue(done);
    }

    function test_fire_runsEachCheckpointOnce() public {
        _open(_conditions(), 1);
        _fire(0);
        _fire(0);
        assertEq(usdx.balanceOf(address(d)), 20);
    }

    function test_noChecksConfigured_stillSwaps() public {
        IDocket.Conditions memory c;
        c.token = address(usdx);
        _open(c, 1);
        _fire(0);
        assertEq(usdx.balanceOf(address(d)), 20);
    }

    // ------------------------------------------------------------ fire: each failure code

    function test_code1_notFrozen() public {
        _open(_conditions(), 1);
        MockHTS(HTS).setFrozen(address(usdx), watched, false); // issuer unfroze the attacker
        _expectFail(0, 1);
    }

    function test_code1_frozenReadFailsCountsAsNotFrozen() public {
        _open(_conditions(), 1);
        MockHTS(HTS).setFailFrozenRead(true);
        _expectFail(0, 1);
    }

    function test_code4_keyMissing() public {
        _open(_conditions(), 1);
        MockHTS(HTS).setKey(address(usdx), 8, false); // wipe key removed
        _expectFail(0, 4);
    }

    function test_code2_supplyTooHigh() public {
        _open(_conditions(), 1);
        usdx.setSupply(1_000_001); // attacker minted
        _expectFail(0, 2);
    }

    function test_code3_reserveShort() public {
        _open(_conditions(), 1);
        reserve.setBalance(reserveAcct, 499);
        _expectFail(0, 3);
    }

    function test_code5_minOut() public {
        IDocket.Checkpoint[] memory cps = _cps(1);
        cps[0].minAmountOut = 21; // the pool now pays only 20
        vm.prank(agent);
        d.openPlan(CASE, _conditions(), cps, address(0), _route());
        _expectFail(0, 5);
        assertEq(address(d).balance, 100, "failed swap keeps the HBAR");
    }

    function test_checkOrder_frozenBeforeKeysBeforeSupplyBeforeReserve() public {
        _open(_conditions(), 1);
        MockHTS(HTS).setFrozen(address(usdx), watched, false);
        MockHTS(HTS).setKey(address(usdx), 4, false);
        usdx.setSupply(2_000_000);
        reserve.setBalance(reserveAcct, 0);
        _expectFail(0, 1);
    }

    // ------------------------------------------------------------ cancel

    function test_cancel_deletesRemainingSchedulesAndBlocksFire() public {
        _open(_conditions(), 3);
        _fire(0);
        vm.expectEmit(true, false, false, false, address(d));
        emit IDocket.PlanCancelled(CASE);
        vm.prank(agent);
        d.cancelPlan(CASE);

        assertEq(MockHSS(HSS).deletedCount(), 2, "only the two unfired schedules");
        assertEq(MockHSS(HSS).deleted(0), address(0x5002));
        assertEq(MockHSS(HSS).deleted(1), address(0x5003));
        _fire(1); // a schedule whose delete failed still buys nothing
        assertEq(usdx.balanceOf(address(d)), 20);
    }

    function test_cancel_unknownPlanReverts() public {
        vm.prank(agent);
        vm.expectRevert(Docket.NoPlan.selector);
        d.cancelPlan(CASE);
    }

    // ------------------------------------------------------------ owner

    function test_owner_setsAgentAndWithdraws() public {
        address newAgent = makeAddr("newAgent");
        d.setAgent(newAgent);
        assertEq(d.agent(), newAgent);

        address payable to = payable(makeAddr("to"));
        d.withdrawHbar(to, 40);
        assertEq(to.balance, 40);

        usdx.setBalance(address(d), 7);
        d.withdrawToken(address(usdx), to, 7);
        assertEq(usdx.balanceOf(to), 7);
    }

    function test_owner_onlyOwner() public {
        vm.startPrank(agent);
        vm.expectRevert(Docket.NotOwner.selector);
        d.setAgent(agent);
        vm.expectRevert(Docket.NotOwner.selector);
        d.withdrawHbar(payable(agent), 1);
    }
}
