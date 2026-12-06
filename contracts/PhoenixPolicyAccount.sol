// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PhoenixPolicyAccount
/// @notice Compte de référence pour la protection renforcée.
///         Les fonds envoyés à CE contrat ne sortent que si la politique passe.
///         Une clé native copiée peut toujours dépenser ce qui est resté sur l'EOA,
///         et peut encore exécuter ce que la politique autorise déjà.
///         Elle ne peut pas élargir la liste ou le plafond sans le gardien.
/// @dev ML-DSA n'est pas vérifié dans le contrat : le gaz d'une vérification FIPS 204
///      n'a pas sa place dans ce MVP. Le gardien secp256k1 ne co-signe le digest
///      qu'après avoir vérifié la signature post-quantique hors chaîne.
///      Le digest engage keccak256(pqSignature).
contract PhoenixPolicyAccount {
    address public owner;
    address public guardian;
    uint256 public maxValueWei;
    uint256 public pqRequiredAboveWei;
    bool public blockUnlimitedApproval;
    bool public blockSetApprovalForAll;
    bool public blockUnknownCalls;
    uint256 public nonce;

    mapping(address => bool) public allowlist;

    bytes4 private constant APPROVE = 0x095ea7b3;
    bytes4 private constant SET_APPROVAL_FOR_ALL = 0xa22cb465;
    bytes4 private constant TRANSFER = 0xa9059cbb;
    bytes4 private constant TRANSFER_FROM = 0x23b872dd;
    uint256 private constant HIGH_BIT = type(uint256).max >> 1;

    event Executed(address indexed to, uint256 value, bytes32 pqCommitment);
    event AllowlistUpdated(address indexed account, bool allowed);

    error NotOwner();
    error GuardianRequired();
    error BadGuardian();
    error Expired();

    constructor(address owner_, address guardian_, uint256 maxValueWei_, uint256 pqRequiredAboveWei_) {
        owner = owner_;
        guardian = guardian_;
        maxValueWei = maxValueWei_;
        pqRequiredAboveWei = pqRequiredAboveWei_;
        blockUnlimitedApproval = true;
        blockSetApprovalForAll = true;
        blockUnknownCalls = true;
    }

    receive() external payable {}

    /// @notice Ajouter une adresse autorisée exige le gardien. Le propriétaire seul ne peut pas élargir la politique.
    function allow(address account, uint256 deadline, bytes calldata guardianSignature) external {
        if (msg.sender != owner) revert NotOwner();
        _requireGuardian(keccak256(abi.encode("ALLOW", account, nonce, deadline)), deadline, guardianSignature);
        allowlist[account] = true;
        nonce += 1;
        emit AllowlistUpdated(account, true);
    }

    function deny(address account) external {
        if (msg.sender != owner) revert NotOwner();
        allowlist[account] = false;
        emit AllowlistUpdated(account, false);
    }

    function execute(
        address to,
        uint256 value,
        bytes calldata data,
        uint256 deadline,
        bytes calldata pqSignature,
        bytes calldata guardianSignature
    ) external {
        if (msg.sender != owner) revert NotOwner();
        if (block.timestamp > deadline) revert Expired();
        _enforce(to, value, data);

        bytes32 pqCommitment = keccak256(pqSignature);
        if (value > pqRequiredAboveWei) {
            if (guardianSignature.length != 65) revert PolicyPqRequired();
            bytes32 digest = keccak256(abi.encode(
                keccak256("PHOENIX_INTENT_V1"),
                block.chainid,
                address(this),
                to,
                value,
                keccak256(data),
                nonce,
                deadline,
                pqCommitment
            ));
            _requireGuardian(digest, deadline, guardianSignature);
        }

        nonce += 1;
        (bool ok, bytes memory reason) = to.call{value: value}(data);
        if (!ok) {
            assembly {
                revert(add(reason, 32), mload(reason))
            }
        }
        emit Executed(to, value, pqCommitment);
    }

    function _enforce(address to, uint256 value, bytes calldata data) internal view {
        if (value > maxValueWei) revert PolicyValueCap(value, maxValueWei);
        if (value > 0 && !allowlist[to]) revert PolicyAllowlist(to);
        if (data.length == 0) return;

        bytes4 selector = bytes4(data[:4]);
        if (selector == APPROVE || selector == bytes4(0x39509351)) {
            (address spender, uint256 amount) = abi.decode(data[4:], (address, uint256));
            if (blockUnlimitedApproval && amount > HIGH_BIT) revert PolicyUnlimitedApproval();
            if (!allowlist[spender]) revert PolicyAllowlist(spender);
            return;
        }
        if (selector == SET_APPROVAL_FOR_ALL) {
            (address operator, bool approved) = abi.decode(data[4:], (address, bool));
            if (blockSetApprovalForAll && approved) revert PolicyOperatorApproval();
            if (!allowlist[operator]) revert PolicyAllowlist(operator);
            return;
        }
        if (selector == TRANSFER) {
            (address recipient,) = abi.decode(data[4:], (address, uint256));
            if (!allowlist[recipient]) revert PolicyAllowlist(recipient);
            return;
        }
        if (selector == TRANSFER_FROM) {
            (, address recipient,) = abi.decode(data[4:], (address, address, uint256));
            if (!allowlist[recipient]) revert PolicyAllowlist(recipient);
            return;
        }
        if (blockUnknownCalls) revert PolicyUnknownCall(selector);
    }

    function _requireGuardian(bytes32 digest, uint256 deadline, bytes calldata signature) internal view {
        if (block.timestamp > deadline) revert Expired();
        if (guardian == address(0)) revert GuardianRequired();
        bytes32 ethDigest = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest));
        if (_recover(ethDigest, signature) != guardian) revert BadGuardian();
    }

    function _recover(bytes32 digest, bytes calldata signature) internal pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }
        if (v < 27) v += 27;
        return ecrecover(digest, v, r, s);
    }
}

error PolicyValueCap(uint256 value, uint256 max);
error PolicyAllowlist(address account);
error PolicyUnlimitedApproval();
error PolicyOperatorApproval();
error PolicyUnknownCall(bytes4 selector);
error PolicyPqRequired();
