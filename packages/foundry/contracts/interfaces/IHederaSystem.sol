// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/// The few Hedera system-contract functions Docket.sol calls, with signatures copied verbatim from
/// hiero-ledger/hiero-contracts @ 55943b67d8aaba28b7f41feb69ddf4177987cfd4:
///   contracts/token-service/IHederaTokenService.sol (HTS, 0x167)
///   contracts/schedule-service/IHederaScheduleService.sol (HIP-1215, 0x16b)
/// The scaffold's own IHederaTokenService.sol (and hedera-forking) leave out isFrozen, so we don't use it here.
/// Proven on testnet by gate checks 1 and 2 (docs/refs.md).

interface IHtsMin {
    struct KeyValue {
        bool inheritAccountKey;
        address contractId;
        bytes ed25519;
        bytes ECDSA_secp256k1;
        address delegatableContractId;
    }

    function associateToken(address account, address token) external returns (int64 responseCode);

    function isFrozen(address token, address account) external returns (int64 responseCode, bool frozen);

    function getTokenKey(address token, uint256 keyType) external returns (int64 responseCode, KeyValue memory key);
}

interface IHssMin {
    function scheduleCall(address to, uint256 expirySecond, uint256 gasLimit, uint64 value, bytes memory callData)
        external
        returns (int64 responseCode, address scheduleAddress);

    function hasScheduleCapacity(uint256 expirySecond, uint256 gasLimit) external view returns (bool hasCapacity);

    function deleteSchedule(address scheduleAddress) external returns (int64 responseCode);
}

/// SaucerSwapV1RouterV3 (docs.saucerswap.finance/developers/v1/swap). Proven on testnet by gate checks 2 and 3.
interface ISaucerSwapV1Router {
    function swapExactETHForTokens(uint256 amountOutMin, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory amounts);

    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external returns (uint256[] memory amounts);
}

interface IERC20Min {
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
}
