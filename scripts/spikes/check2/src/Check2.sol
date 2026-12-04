// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IHederaScheduleService} from "./IHederaScheduleService.sol";
import {IHederaTokenService} from "./IHederaTokenService.sol";

interface IERC20Min {
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
}

/// SaucerSwapV1RouterV3 (docs.saucerswap.finance/developers/v1/swap/swap-hbar-for-tokens).
interface ISaucerSwapV1Router {
    function swapExactETHForTokens(uint256 amountOutMin, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory amounts);
}

/// Gate Check 2: INSIDE a call that Hedera fires on its own (HIP-1215), the contract
///   1. reads isFrozen and getTokenKey through the HTS system contract 0x167,
///   2. reads totalSupply from the token's own ERC-20 address (it is not on 0x167),
///   3. swaps HBAR → USDX on SaucerSwap V1 with a minimum output (the price ceiling).
/// It refuses (emits Failed with a code) as soon as a condition fails. Codes match IDocket (PRD §8.1):
/// 1 NOT_FROZEN, 2 SUPPLY_TOO_HIGH, 4 KEY_MISSING, 5 MIN_OUT.
/// Scheduling follows Check1.sol (Hedera's bond-coupons pattern). Spike only: Docket.sol replaces it.
contract Check2 {
    IHederaScheduleService internal constant HSS = IHederaScheduleService(address(uint160(0x16b)));
    IHederaTokenService internal constant HTS = IHederaTokenService(address(uint160(0x167)));
    int64 internal constant SUCCESS = 22;
    uint256 internal constant MARGIN = 3; // block.timestamp reads slightly behind consensus time
    uint256 internal constant GAS_LIMIT = 3_000_000; // reads + swap; the runner records what is really used
    uint256 internal constant MAX_TRIES = 10;
    uint256 internal constant FREEZE_KEY = 4;
    uint256 internal constant WIPE_KEY = 8;
    uint256 internal constant SUPPLY_KEY = 16;

    uint8 internal constant NOT_FROZEN = 1;
    uint8 internal constant SUPPLY_TOO_HIGH = 2;
    uint8 internal constant KEY_MISSING = 4;
    uint8 internal constant MIN_OUT = 5;

    struct Job {
        address watched; // this account must be frozen for the job to pass
        uint256 amountIn; // tinybars of HBAR to swap (inside the EVM, HBAR values are tinybars)
        uint256 minOut; // smallest USDX amount accepted: the price ceiling
        uint256 maxSupply; // USDX total supply must not exceed this
        bool done;
    }

    address public immutable owner;
    address public immutable router;
    address public immutable whbar;
    address public immutable usdx;
    uint256 public jobCount;
    mapping(uint256 => Job) public jobs;

    event Associated(int64 responseCode);
    event Armed(uint256 indexed id, address schedule, uint256 expirySecond);
    event ArmFailed(uint256 indexed id, int64 responseCode, uint256 expirySecond);
    event Checked(uint256 indexed id, bool frozen, bool freezeKey, bool wipeKey, bool supplyKey, uint256 totalSupply);
    event Passed(uint256 indexed id, uint256 amountOut, uint256 gasLeft, address caller);
    event Failed(uint256 indexed id, uint8 code, int64 responseCode, uint256 gasLeft, address caller);

    modifier onlyOwner() {
        require(msg.sender == owner, "owner only");
        _;
    }

    // The contract pays for its own scheduled runs and swaps with its own HBAR: deploy it with value.
    constructor(address router_, address whbar_, address usdx_) payable {
        owner = msg.sender;
        router = router_;
        whbar = whbar_;
        usdx = usdx_;
    }

    receive() external payable {}

    /// Associate this contract with USDX so the swap can deliver it here.
    function setup() external onlyOwner {
        int64 rc = HTS.associateToken(address(this), usdx);
        emit Associated(rc);
    }

    /// Book run(id) about `delaySeconds` from now. Never reverts on a scheduling failure,
    /// so the ArmFailed event (with the response code) stays on-chain.
    function arm(address watched, uint256 amountIn, uint256 minOut, uint256 maxSupply, uint256 delaySeconds)
        external
        onlyOwner
    {
        uint256 id = ++jobCount;
        jobs[id] = Job(watched, amountIn, minOut, maxSupply, false);
        uint256 at = block.timestamp + delaySeconds + MARGIN;
        for (uint256 i = 0; i < MAX_TRIES; i++) {
            if (HSS.hasScheduleCapacity(at, GAS_LIMIT)) break;
            at++;
        }
        (int64 rc, address s) = HSS.scheduleCall(address(this), at, GAS_LIMIT, 0, abi.encodeCall(this.run, (id)));
        if (rc == SUCCESS && s != address(0)) emit Armed(id, s, at);
        else emit ArmFailed(id, rc, at);
    }

    /// The scheduled call. Unguarded on purpose in this spike: who msg.sender is at fire time is what
    /// check 1 measures. Each job runs once, and the contract only ever holds a few testnet HBAR.
    function run(uint256 id) external {
        Job storage j = jobs[id];
        require(j.watched != address(0) && !j.done, "no such job or already run");
        j.done = true;

        (int64 rcF, bool frozen) = HTS.isFrozen(usdx, j.watched);
        (bool hasFreeze, int64 rcK1) = _hasKey(FREEZE_KEY);
        (bool hasWipe, int64 rcK2) = _hasKey(WIPE_KEY);
        (bool hasSupply, int64 rcK3) = _hasKey(SUPPLY_KEY);
        uint256 supply = IERC20Min(usdx).totalSupply();
        emit Checked(id, frozen, hasFreeze, hasWipe, hasSupply, supply);

        if (rcF != SUCCESS || !frozen) { _fail(id, NOT_FROZEN, rcF); return; }
        if (!hasFreeze) { _fail(id, KEY_MISSING, rcK1); return; }
        if (!hasWipe) { _fail(id, KEY_MISSING, rcK2); return; }
        if (!hasSupply) { _fail(id, KEY_MISSING, rcK3); return; }
        if (supply > j.maxSupply) { _fail(id, SUPPLY_TOO_HIGH, SUCCESS); return; }

        address[] memory path = new address[](2);
        path[0] = whbar;
        path[1] = usdx;
        try ISaucerSwapV1Router(router).swapExactETHForTokens{value: j.amountIn}(
            j.minOut, path, address(this), block.timestamp + 300
        ) returns (uint256[] memory amounts) {
            emit Passed(id, amounts[amounts.length - 1], gasleft(), msg.sender);
        } catch {
            _fail(id, MIN_OUT, 0);
        }
    }

    function _hasKey(uint256 keyType) internal returns (bool present, int64 rc) {
        IHederaTokenService.KeyValue memory k;
        (rc, k) = HTS.getTokenKey(usdx, keyType);
        present = rc == SUCCESS
            && (k.inheritAccountKey || k.contractId != address(0) || k.ed25519.length > 0
                || k.ECDSA_secp256k1.length > 0 || k.delegatableContractId != address(0));
    }

    function _fail(uint256 id, uint8 code, int64 rc) internal {
        emit Failed(id, code, rc, gasleft(), msg.sender);
    }
}
