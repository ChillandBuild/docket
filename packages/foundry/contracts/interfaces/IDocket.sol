// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IDocket {
    // Failure codes emitted by CheckpointFailed
    // 1 NOT_FROZEN, 2 SUPPLY_TOO_HIGH, 3 RESERVE_SHORT, 4 KEY_MISSING,
    // 5 MIN_OUT (swap reverted on minimum output), 6 SCHEDULE_FAILED
    struct Conditions {
        address token;            // HTS token being bought (EVM address form)
        address[] mustBeFrozen;   // every account that must be frozen at fire time
        uint256 maxTotalSupply;   // 0 = no supply check
        address reserveToken;     // 0 = no reserve check
        address reserveAccount;
        uint256 minReserve;
        uint256 requiredKeys;     // HTS key-type bits that must still exist (e.g. freeze, wipe)
    }
    struct Checkpoint {
        uint64  fireAt;           // unix seconds; the contract adds a small safety margin
        uint256 amountIn;         // what this checkpoint spends
        uint256 minAmountOut;     // price ceiling expressed as a minimum output
    }

    event PlanScheduled(bytes32 indexed caseId, uint8 index, address scheduleAddress, uint64 fireAt);
    event PlanCancelled(bytes32 indexed caseId);
    event CheckpointPassed(bytes32 indexed caseId, uint8 index, uint256 amountIn, uint256 amountOut);
    event CheckpointFailed(bytes32 indexed caseId, uint8 index, uint8 code);

    /// Only the agent. Stores the plan and schedules one call to fire() per checkpoint (HIP-1215).
    function openPlan(bytes32 caseId, Conditions calldata c, Checkpoint[] calldata cps,
                      address tokenIn, bytes calldata route) external;
    /// Only the agent. Deletes the remaining schedules (deleteSchedule) and marks the plan cancelled.
    function cancelPlan(bytes32 caseId) external;
    /// Only callable by the scheduled call. Re-checks Conditions, then swaps or emits CheckpointFailed.
    function fire(bytes32 caseId, uint8 index) external;
}
