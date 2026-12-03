// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IHederaScheduleService} from "./IHederaScheduleService.sol";

/// Gate Check 1: a contract books its OWN future call with HIP-1215, and Hedera fires it
/// with no keeper bot. Pattern copied from Hedera's bond-coupons template (CouponBond.sol):
/// +3 s margin, capacity check with up to 10 one-second retries, 2,000,000 gas,
/// success only when rc == 22 and the schedule address is non-zero.
contract Check1 {
    IHederaScheduleService internal constant HSS = IHederaScheduleService(address(uint160(0x16b)));
    int64 internal constant SUCCESS = 22;
    uint256 internal constant MARGIN = 3; // block.timestamp reads slightly behind consensus time
    uint256 internal constant GAS_LIMIT = 2_000_000;
    uint256 internal constant MAX_TRIES = 10;

    address public schedule; // the schedule booked by the last arm()
    uint256 public expiry; // the second it was booked for
    uint256 public firedAt; // block.timestamp when ping() ran (0 = not yet)

    event Armed(address schedule, uint256 expirySecond);
    event ArmFailed(int64 responseCode, uint256 expirySecond);
    event Fired(uint256 blockTimestamp, address caller);

    // The contract pays for its own scheduled run, so it must hold HBAR: deploy it with value.
    constructor() payable {}

    receive() external payable {}

    /// Book ping() to run about `delaySeconds` from now.
    /// Does not revert on failure, so the ArmFailed event (with the response code) stays on-chain.
    function arm(uint256 delaySeconds) external {
        uint256 at = block.timestamp + delaySeconds + MARGIN;
        for (uint256 i = 0; i < MAX_TRIES; i++) {
            if (HSS.hasScheduleCapacity(at, GAS_LIMIT)) break;
            at++;
        }
        (int64 rc, address s) = HSS.scheduleCall(address(this), at, GAS_LIMIT, 0, abi.encodeCall(this.ping, ()));
        if (rc == SUCCESS && s != address(0)) {
            schedule = s;
            expiry = at;
            emit Armed(s, at);
        } else {
            emit ArmFailed(rc, at);
        }
    }

    /// The scheduled call. Records who called it, so the runner can show it was not our wallet.
    function ping() external {
        firedAt = block.timestamp;
        emit Fired(block.timestamp, msg.sender);
    }
}
