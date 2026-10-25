// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PriceRegistry} from "./PriceRegistry.sol";
import {Call, Mandate} from "./KavachTypes.sol";

/// @title KavachAccount
/// @notice Smart account that lets an AI agent act only under an owner-signed outcome mandate.
/// The owner keeps unrestricted control; the agent's batches are checked against the mandate.
contract KavachAccount is PriceRegistry, EIP712, ReentrancyGuard {
    bytes32 public constant MANDATE_TYPEHASH = keccak256(
        "Mandate(address agent,uint256 nonce,uint64 validAfter,uint64 validUntil,uint256 maxLossUsd,uint256 maxPaymentUsd,address[] allowedTargets,address[] payees)"
    );
    uint256 public constant MAX_PAYEES = 8;

    // The only functions an agent may call on a tracked token.
    bytes4 private constant TRANSFER = IERC20.transfer.selector;
    bytes4 private constant APPROVE = IERC20.approve.selector;
    bytes4 private constant DEPOSIT = bytes4(keccak256("deposit()"));
    bytes4 private constant WITHDRAW = bytes4(keccak256("withdraw(uint256)"));

    /// @dev Oracle-priced state captured before the agent's calls run. Prices are reused after, so the
    /// before/after comparison measures only quantity changes.
    struct Snapshot {
        uint256[] prices;
        uint256 value;
        uint256[] payeeValues;
    }

    address public agent;

    mapping(bytes32 mandateId => bool) public revoked;
    mapping(bytes32 mandateId => uint256) public lossUsed;
    mapping(bytes32 mandateId => uint256) public paymentUsed;

    error NotAgent();
    error BadSignature();
    error MandateNotYetValid();
    error MandateExpired();
    error MandateIsRevoked(bytes32 id);
    error InvalidPayee(address payee);
    error TooManyPayees();
    error CallFailed(uint256 index, bytes reason);
    error SelfCallForbidden(uint256 index);
    error TargetNotAllowed(uint256 index, address target);
    error TokenCallForbidden(uint256 index, bytes4 selector);
    error RecipientNotPayee(uint256 index, address to);
    error SpenderNotAllowed(uint256 index, address spender);
    error LossBudgetExceeded(uint256 used, uint256 budget);
    error PaymentBudgetExceeded(uint256 used, uint256 budget);
    error DanglingAllowance(address token, address spender);

    event GuardedExecution(
        bytes32 indexed mandateId, bytes32 indexed decisionHash, uint256 lossUsd, uint256 paymentUsd
    );
    event MandateRevoked(bytes32 indexed id);
    event AgentChanged(address agent);

    constructor(address owner_, address agent_) Ownable(owner_) EIP712("Kavach", "1") {
        agent = agent_;
        emit AgentChanged(agent_);
    }

    receive() external payable {}

    function setAgent(address agent_) external onlyOwner {
        agent = agent_;
        emit AgentChanged(agent_);
    }

    function revokeMandate(bytes32 id) external onlyOwner {
        revoked[id] = true;
        emit MandateRevoked(id);
    }

    /// @notice EIP-712 digest of `m`; also the key for the mandate's budgets and revocation.
    function mandateId(Mandate calldata m) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    MANDATE_TYPEHASH,
                    m.agent,
                    m.nonce,
                    m.validAfter,
                    m.validUntil,
                    m.maxLossUsd,
                    m.maxPaymentUsd,
                    keccak256(abi.encodePacked(m.allowedTargets)),
                    keccak256(abi.encodePacked(m.payees))
                )
            )
        );
    }

    /// @notice Owner escape hatch: run any batch without guard checks.
    function execute(Call[] calldata calls) external payable onlyOwner returns (bytes[] memory) {
        return _executeAll(calls);
    }

    /// @notice Run the agent's batch under mandate `m`; reverts atomically if any rule is broken.
    function executeGuarded(Mandate calldata m, bytes calldata ownerSig, Call[] calldata calls, bytes32 decisionHash)
        external
        nonReentrant
        returns (bytes[] memory results)
    {
        bytes32 id = _authorize(m, ownerSig);
        for (uint256 i = 0; i < calls.length; i++) {
            _checkCall(i, calls[i], m);
        }
        Snapshot memory before = _snapshot(m.payees);
        results = _executeAll(calls);
        (uint256 loss, uint256 paid) = _settle(id, m, before);
        _checkAllowances(m.allowedTargets);
        emit GuardedExecution(id, decisionHash, loss, paid);
    }

    function _snapshot(address[] calldata payees) private view returns (Snapshot memory s) {
        s.prices = _readPrices();
        s.value = _valueAt(address(this), s.prices);
        s.payeeValues = new uint256[](payees.length);
        for (uint256 j = 0; j < payees.length; j++) {
            s.payeeValues[j] = _valueAt(payees[j], s.prices);
        }
    }

    /// @dev Outcome invariants (spec 5.1): value that left the account and did not reach a payee is loss;
    /// value that reached a payee is payment. Both are charged against the mandate's cumulative budgets.
    function _settle(bytes32 id, Mandate calldata m, Snapshot memory s)
        private
        returns (uint256 loss, uint256 paid)
    {
        uint256 valueAfter = _valueAt(address(this), s.prices);
        uint256 drop = s.value > valueAfter ? s.value - valueAfter : 0;

        uint256 payeeGain;
        for (uint256 j = 0; j < m.payees.length; j++) {
            uint256 payeeAfter = _valueAt(m.payees[j], s.prices);
            if (payeeAfter > s.payeeValues[j]) payeeGain += payeeAfter - s.payeeValues[j];
        }
        paid = payeeGain < drop ? payeeGain : drop;
        loss = drop - paid;

        uint256 newLoss = lossUsed[id] + loss;
        if (newLoss > m.maxLossUsd) revert LossBudgetExceeded(newLoss, m.maxLossUsd);
        uint256 newPaid = paymentUsed[id] + paid;
        if (newPaid > m.maxPaymentUsd) revert PaymentBudgetExceeded(newPaid, m.maxPaymentUsd);
        lossUsed[id] = newLoss;
        paymentUsed[id] = newPaid;
    }

    /// @dev No tracked token may end the batch with an allowance to anything the agent can call. Approvals
    /// can only go to allowed targets (hygiene), so this catches dangling approvals made in the batch, and it
    /// also denies the agent any standing authority held by an allowed target (e.g. a Permit2-style hub that
    /// could grant third parties a deferred pull after the batch, when no outcome check runs).
    function _checkAllowances(address[] calldata targets) private view {
        address[] memory tokens = trackedTokens();
        for (uint256 i = 0; i < tokens.length; i++) {
            if (tokens[i] == NATIVE) continue;
            for (uint256 j = 0; j < targets.length; j++) {
                if (IERC20(tokens[i]).allowance(address(this), targets[j]) != 0) {
                    revert DanglingAllowance(tokens[i], targets[j]);
                }
            }
        }
    }

    function _authorize(Mandate calldata m, bytes calldata ownerSig) private view returns (bytes32 id) {
        if (msg.sender != agent || m.agent != agent) revert NotAgent();
        if (block.timestamp < m.validAfter) revert MandateNotYetValid();
        if (block.timestamp > m.validUntil) revert MandateExpired();
        id = mandateId(m);
        if (revoked[id]) revert MandateIsRevoked(id);
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(id, ownerSig);
        if (err != ECDSA.RecoverError.NoError || signer != owner()) revert BadSignature();
        _checkPayees(m.payees);
    }

    function _checkPayees(address[] calldata payees) private view {
        if (payees.length > MAX_PAYEES) revert TooManyPayees();
        for (uint256 i = 0; i < payees.length; i++) {
            if (payees[i] == address(this)) revert InvalidPayee(payees[i]);
            for (uint256 j = 0; j < i; j++) {
                if (payees[j] == payees[i]) revert InvalidPayee(payees[i]);
            }
        }
    }

    /// @dev Call hygiene (spec 5.1).
    function _checkCall(uint256 i, Call calldata c, Mandate calldata m) private view {
        if (c.target == address(this)) revert SelfCallForbidden(i);

        if (c.target != NATIVE && isTracked(c.target)) {
            bytes4 selector = c.data.length >= 4 ? bytes4(c.data[:4]) : bytes4(0);
            if (selector == TRANSFER) {
                (address to,) = abi.decode(c.data[4:], (address, uint256));
                if (!_contains(m.payees, to)) revert RecipientNotPayee(i, to);
            } else if (selector == APPROVE) {
                (address spender,) = abi.decode(c.data[4:], (address, uint256));
                if (!_contains(m.allowedTargets, spender)) revert SpenderNotAllowed(i, spender);
            } else if (selector != DEPOSIT && selector != WITHDRAW) {
                revert TokenCallForbidden(i, selector);
            }
            return;
        }

        if (c.data.length == 0 && _contains(m.payees, c.target)) return;
        if (_contains(m.allowedTargets, c.target)) return;
        revert TargetNotAllowed(i, c.target);
    }

    function _contains(address[] calldata list, address a) private pure returns (bool) {
        for (uint256 i = 0; i < list.length; i++) {
            if (list[i] == a) return true;
        }
        return false;
    }

    function _executeAll(Call[] calldata calls) private returns (bytes[] memory results) {
        results = new bytes[](calls.length);
        for (uint256 i = 0; i < calls.length; i++) {
            (bool ok, bytes memory ret) = calls[i].target.call{value: calls[i].value}(calls[i].data);
            if (!ok) revert CallFailed(i, ret);
            results[i] = ret;
        }
    }
}
