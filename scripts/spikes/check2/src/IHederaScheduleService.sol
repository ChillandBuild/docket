// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.19;

// HIP-1215 Schedule Service system contract, lives at address 0x16b on Hedera.
// Vendored the same way Hedera's bond-coupons template does (3 functions only).
// Signatures verified 2026-12-04 against:
//   https://docs.hedera.com/evm/hedera-services/system-contracts/schedule-service.md
//   https://raw.githubusercontent.com/hiero-ledger/hiero-contracts/main/contracts/schedule-service/IHRC1215.sol
//   https://raw.githubusercontent.com/hedera-dev/hedera-finance-templates/templates/bond-coupons/packages/foundry/contracts/interfaces/IHederaScheduleService.sol
// These calls NEVER revert on failure: they return (responseCode, address(0)). SUCCESS = 22.
interface IHederaScheduleService {
    function scheduleCall(address to, uint256 expirySecond, uint256 gasLimit, uint64 value, bytes memory callData)
        external
        returns (int64 responseCode, address scheduleAddress);

    function hasScheduleCapacity(uint256 expirySecond, uint256 gasLimit) external view returns (bool hasCapacity);

    function deleteSchedule(address scheduleAddress) external returns (int64 responseCode);
}
