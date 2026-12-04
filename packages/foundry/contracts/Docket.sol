// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { IDocket } from "./interfaces/IDocket.sol";
import { IHtsMin, IHssMin, ISaucerSwapV1Router, IERC20Min } from "./interfaces/IHederaSystem.sol";

/// Docket: the agent opens a plan; the contract books one HIP-1215 scheduled call per checkpoint;
/// when Hedera fires each one, the contract re-checks the plan's conditions on-chain and only then swaps
/// on SaucerSwap V1 with a minimum output (the price ceiling). Nobody needs to be online at fire time.
///
/// Patterns proven on testnet (docs/refs.md, gate checks 1-3):
/// - A scheduled call arrives with msg.sender == address(this), so that is fire()'s guard.
/// - isFrozen / getTokenKey through 0x167 and totalSupply through the token's ERC-20 address work inside it.
/// - The contract pays for its own scheduled runs and swaps with its own HBAR (values are tinybars in the EVM).
contract Docket is IDocket {
    IHssMin internal constant HSS = IHssMin(address(uint160(0x16b)));
    IHtsMin internal constant HTS = IHtsMin(address(uint160(0x167)));

    int64 internal constant SUCCESS = 22;
    int64 internal constant TOKEN_ALREADY_ASSOCIATED = 194;

    uint8 internal constant NOT_FROZEN = 1;
    uint8 internal constant SUPPLY_TOO_HIGH = 2;
    uint8 internal constant RESERVE_SHORT = 3;
    uint8 internal constant KEY_MISSING = 4;
    uint8 internal constant MIN_OUT = 5;
    uint8 internal constant SCHEDULE_FAILED = 6;

    /// block.timestamp reads slightly behind consensus time; both Hedera examples add 3 s.
    uint256 internal constant MARGIN = 3;
    /// Measured on testnet: refusal 76k gas, checks + swap 211k (one frozen account). Hedera charges at least
    /// 80% of the limit, so keep it tight; MAX_FROZEN caps the extra isFrozen reads.
    uint256 public constant FIRE_GAS = 600_000;
    uint256 internal constant CAPACITY_TRIES = 10;
    uint256 internal constant MAX_CHECKPOINTS = 5;
    uint256 internal constant MAX_FROZEN = 8;
    uint256 internal constant SWAP_DEADLINE = 300;

    struct Slot {
        uint64 fireAt; // the second actually booked (fireAt + margin, moved later if that second was full)
        uint256 amountIn;
        uint256 minAmountOut;
        address schedule;
        bool done; // fired, failed to schedule, or cancelled
    }

    struct Plan {
        Conditions c;
        address tokenIn; // address(0) = HBAR
        address[] path; // decoded from `route`: path[0] is WHBAR (HBAR in) or tokenIn, path[last] is c.token
        uint8 count;
        bool exists;
        bool cancelled;
    }

    address public immutable owner;
    address public immutable router;
    address public immutable whbar;
    address public agent;

    mapping(bytes32 => Plan) internal plans;
    mapping(bytes32 => mapping(uint8 => Slot)) public slots;
    /// Tokens this contract is already associated with. Saves ~0.7M gas (measured) on every later plan.
    mapping(address => bool) public associated;

    event AgentChanged(address agent);

    error NotOwner();
    error NotAgent();
    error NotScheduledCall();
    error PlanExists();
    error NoPlan();
    error NotBookable();
    error BadCheckpoints();
    error BadRoute();
    error TooManyFrozen();
    error Underfunded(uint256 needed, uint256 balance);
    error AssociateFailed(address token, int64 responseCode);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAgent() {
        if (msg.sender != agent) revert NotAgent();
        _;
    }

    /// Deploy with HBAR: it pays for the scheduled runs and the HBAR spent by each checkpoint.
    constructor(address agent_, address router_, address whbar_) payable {
        owner = msg.sender;
        agent = agent_;
        router = router_;
        whbar = whbar_;
        emit AgentChanged(agent_);
    }

    receive() external payable { }

    // ---------------------------------------------------------------- agent

    /// `route` is abi.encode(address[] path) for SaucerSwap V1.
    function openPlan(
        bytes32 caseId,
        Conditions calldata c,
        Checkpoint[] calldata cps,
        address tokenIn,
        bytes calldata route
    ) external onlyAgent {
        Plan storage p = plans[caseId];
        if (p.exists) revert PlanExists();
        if (cps.length == 0 || cps.length > MAX_CHECKPOINTS) revert BadCheckpoints();
        if (c.mustBeFrozen.length > MAX_FROZEN) revert TooManyFrozen();

        address[] memory path = abi.decode(route, (address[]));
        if (path.length < 2 || path[0] != (tokenIn == address(0) ? whbar : tokenIn) || path[path.length - 1] != c.token)
        {
            revert BadRoute();
        }

        uint256 total;
        for (uint256 i = 0; i < cps.length; i++) {
            total += cps[i].amountIn;
        }
        if (tokenIn == address(0) && address(this).balance < total) revert Underfunded(total, address(this).balance);

        p.c = c;
        p.tokenIn = tokenIn;
        p.path = path;
        p.count = uint8(cps.length);
        p.exists = true;

        _associate(c.token); // so the swap can deliver the bought token here
        if (tokenIn != address(0)) _associate(tokenIn); // so this contract can hold what it spends

        // Hedera accepts ONE scheduleCall per transaction: a second one in the same transaction fails with
        // NO_SCHEDULING_ALLOWED_AFTER_SCHEDULED_RECURSION and reverts everything (testnet, Dec 4). So openPlan books
        // checkpoint 0 and stores the rest; the agent books each of them with bookCheckpoint in its own transaction.
        for (uint8 i = 1; i < cps.length; i++) {
            slots[caseId][i] = Slot(cps[i].fireAt, cps[i].amountIn, cps[i].minAmountOut, address(0), false);
        }
        _book(caseId, 0, cps[0].fireAt, cps[0].amountIn, cps[0].minAmountOut);
    }

    /// Books a stored checkpoint of an open plan (one scheduleCall per transaction; see openPlan).
    function bookCheckpoint(bytes32 caseId, uint8 index) external onlyAgent {
        Plan storage p = plans[caseId];
        if (!p.exists) revert NoPlan();
        Slot storage s = slots[caseId][index];
        if (p.cancelled || index >= p.count || s.done || s.schedule != address(0)) revert NotBookable();
        _book(caseId, index, s.fireAt, s.amountIn, s.minAmountOut);
    }

    /// Deletes every schedule that has not fired yet. If a delete fails, fire() still refuses the plan.
    function cancelPlan(bytes32 caseId) external onlyAgent {
        Plan storage p = plans[caseId];
        if (!p.exists) revert NoPlan();
        p.cancelled = true;
        for (uint8 i = 0; i < p.count; i++) {
            Slot storage s = slots[caseId][i];
            if (s.done) continue;
            s.done = true;
            if (s.schedule != address(0)) HSS.deleteSchedule(s.schedule);
        }
        emit PlanCancelled(caseId);
    }

    // ---------------------------------------------------------------- the scheduled call

    function fire(bytes32 caseId, uint8 index) external {
        if (msg.sender != address(this)) revert NotScheduledCall();
        Plan storage p = plans[caseId];
        Slot storage s = slots[caseId][index];
        if (!p.exists || p.cancelled || s.done) return; // nothing to do; returning keeps the record clean
        s.done = true;

        uint8 code = _check(p.c);
        if (code != 0) {
            emit CheckpointFailed(caseId, index, code);
            return;
        }

        (bool ok, uint256 out) = _swap(p, s.amountIn, s.minAmountOut);
        if (ok) emit CheckpointPassed(caseId, index, s.amountIn, out);
        else emit CheckpointFailed(caseId, index, MIN_OUT);
    }

    // ---------------------------------------------------------------- owner

    function setAgent(address agent_) external onlyOwner {
        agent = agent_;
        emit AgentChanged(agent_);
    }

    function withdrawHbar(address payable to, uint256 amount) external onlyOwner {
        (bool ok,) = to.call{ value: amount }("");
        require(ok, "send failed");
    }

    function withdrawToken(address token, address to, uint256 amount) external onlyOwner {
        require(IERC20Min(token).transfer(to, amount), "transfer failed");
    }

    // ---------------------------------------------------------------- views

    function getPlan(bytes32 caseId)
        external
        view
        returns (Conditions memory c, address tokenIn, address[] memory path, uint8 count, bool cancelled)
    {
        Plan storage p = plans[caseId];
        return (p.c, p.tokenIn, p.path, p.count, p.cancelled);
    }

    // ---------------------------------------------------------------- internal

    /// Books fire(caseId, i). Never reverts on a scheduling failure: it emits code 6 so the agent can react.
    function _book(bytes32 caseId, uint8 i, uint64 fireAt, uint256 amountIn, uint256 minAmountOut) internal {
        uint256 bookAt = (fireAt > block.timestamp ? fireAt : block.timestamp) + MARGIN;
        for (uint256 t = 0; t < CAPACITY_TRIES; t++) {
            if (HSS.hasScheduleCapacity(bookAt, FIRE_GAS)) break;
            bookAt++;
        }
        (int64 rc, address sched) =
            HSS.scheduleCall(address(this), bookAt, FIRE_GAS, 0, abi.encodeCall(this.fire, (caseId, i)));
        bool ok = rc == SUCCESS && sched != address(0);
        slots[caseId][i] = Slot(uint64(bookAt), amountIn, minAmountOut, sched, !ok);
        if (ok) emit PlanScheduled(caseId, i, sched, uint64(bookAt));
        else emit CheckpointFailed(caseId, i, SCHEDULE_FAILED);
    }

    /// Order: frozen accounts (1), keys (4), supply (2), reserve (3). Returns 0 when everything holds.
    function _check(Conditions storage c) internal returns (uint8) {
        for (uint256 i = 0; i < c.mustBeFrozen.length; i++) {
            (int64 rc, bool frozen) = HTS.isFrozen(c.token, c.mustBeFrozen[i]);
            if (rc != SUCCESS || !frozen) return NOT_FROZEN;
        }
        // HTS key types are single bits: 1 admin, 2 kyc, 4 freeze, 8 wipe, 16 supply, 32 fee, 64 pause.
        for (uint256 bit = 1; bit <= 64; bit <<= 1) {
            if (c.requiredKeys & bit != 0 && !_hasKey(c.token, bit)) return KEY_MISSING;
        }
        if (c.maxTotalSupply != 0 && IERC20Min(c.token).totalSupply() > c.maxTotalSupply) return SUPPLY_TOO_HIGH;
        if (c.reserveToken != address(0) && IERC20Min(c.reserveToken).balanceOf(c.reserveAccount) < c.minReserve) {
            return RESERVE_SHORT;
        }
        return 0;
    }

    function _hasKey(address token, uint256 keyType) internal returns (bool) {
        (int64 rc, IHtsMin.KeyValue memory k) = HTS.getTokenKey(token, keyType);
        return rc == SUCCESS
            && (k.inheritAccountKey
                || k.contractId != address(0)
                || k.ed25519.length > 0
                || k.ECDSA_secp256k1.length > 0
                || k.delegatableContractId != address(0));
    }

    function _swap(Plan storage p, uint256 amountIn, uint256 minOut) internal returns (bool, uint256) {
        uint256 deadline = block.timestamp + SWAP_DEADLINE;
        if (p.tokenIn == address(0)) {
            try ISaucerSwapV1Router(router).swapExactETHForTokens{ value: amountIn }(
                minOut, p.path, address(this), deadline
            ) returns (
                uint256[] memory a
            ) {
                return (true, a[a.length - 1]);
            } catch {
                return (false, 0);
            }
        }
        // approve can revert for an HTS token this contract isn't associated with: treat that as a failed swap.
        try IERC20Min(p.tokenIn).approve(router, amountIn) returns (bool) { }
        catch {
            return (false, 0);
        }
        try ISaucerSwapV1Router(router)
            .swapExactTokensForTokens(amountIn, minOut, p.path, address(this), deadline) returns (
            uint256[] memory a
        ) {
            return (true, a[a.length - 1]);
        } catch {
            return (false, 0);
        }
    }

    function _associate(address token) internal {
        if (associated[token]) return;
        (bool ok, bytes memory ret) = address(HTS).call(abi.encodeCall(IHtsMin.associateToken, (address(this), token)));
        int64 rc = ok && ret.length >= 32 ? abi.decode(ret, (int64)) : int64(0);
        if (rc != SUCCESS && rc != TOKEN_ALREADY_ASSOCIATED) revert AssociateFailed(token, rc);
        associated[token] = true;
    }
}
