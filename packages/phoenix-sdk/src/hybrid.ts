import { keccak_256 } from "@noble/hashes/sha3.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "./hex.js";
import {
  generateShieldKey,
  signWithShield,
  verifyWithShield,
  type PqAlgorithm,
  type ShieldKey,
} from "./pq.js";

export interface Operation {
  chainId: number;
  from: string;
  to: string;
  valueWei: bigint;
  data: string;
}

export interface HybridSignature {
  version: 1;
  algorithm: PqAlgorithm;
  publicKey: string;
  message: string;
  signature: string;
}

export function operationMessage(operation: Operation): Uint8Array {
  if (!Number.isInteger(operation.chainId) || operation.chainId <= 0) {
    throw new Error("chainId EVM invalide");
  }
  const lines = [
    "phoenix.operation.v1",
    String(operation.chainId),
    operation.from.toLowerCase(),
    operation.to.toLowerCase(),
    operation.valueWei.toString(),
    operation.data.toLowerCase(),
  ];
  return utf8ToBytes(lines.join("\n"));
}

export function signHybrid(key: ShieldKey, operation: Operation): HybridSignature {
  const message = operationMessage(operation);
  return {
    version: 1,
    algorithm: key.algorithm,
    publicKey: bytesToHex(key.publicKey),
    message: bytesToHex(message),
    signature: bytesToHex(signWithShield(key, message)),
  };
}

export function verifyHybrid(
  bundle: HybridSignature,
  operation?: Operation,
): { pqValid: boolean; boundToOperation: boolean } {
  const message = hexToBytes(bundle.message);
  const boundToOperation = operation
    ? bytesEqual(message, operationMessage(operation))
    : true;
  const pqValid =
    boundToOperation &&
    verifyWithShield(bundle.algorithm, hexToBytes(bundle.publicKey), message, hexToBytes(bundle.signature));
  return { pqValid, boundToOperation };
}

export function bindIdentityMessage(input: {
  address: string;
  chainId: number;
  algorithm: PqAlgorithm;
  publicKey: string;
}): string {
  return [
    "PHOENIX Identity Shield v1",
    "Lie cette adresse au bouclier post-quantique.",
    `Adresse: ${input.address.toLowerCase()}`,
    `Chaine: ${input.chainId}`,
    `Algorithme: ${input.algorithm}`,
    `Cle publique: ${input.publicKey.toLowerCase()}`,
  ].join("\n");
}

export function ethereumPersonalHash(message: Uint8Array): Uint8Array {
  const prefix = utf8ToBytes(`\u0019Ethereum Signed Message:\n${message.length}`);
  return keccak_256(concatBytes(prefix, message));
}

export function recoverPersonalSigner(message: Uint8Array, signatureHex: string): string {
  const hash = ethereumPersonalHash(message);
  const signature = hexToBytes(signatureHex);
  if (signature.length !== 65) throw new Error("Signature Ethereum invalide");
  let recovery = signature[64] ?? 0;
  if (recovery >= 27) recovery -= 27;
  if (recovery < 0 || recovery > 3) throw new Error("Bit de récupération invalide");
  const compact = secp256k1.Signature.fromBytes(signature.slice(0, 64), "compact").addRecoveryBit(recovery);
  const point = compact.recoverPublicKey(hash);
  const uncompressed = point.toBytes(false);
  const hashAddress = keccak_256(uncompressed.slice(1));
  return bytesToHex(hashAddress.slice(-20));
}

export function verifyWalletSignature(message: Uint8Array, signatureHex: string, address: string): boolean {
  try {
    return recoverPersonalSigner(message, signatureHex) === address.toLowerCase();
  } catch {
    return false;
  }
}

export function signIdentity(key: ShieldKey, message: string): HybridSignature {
  const bytes = utf8ToBytes(message);
  return {
    version: 1,
    algorithm: key.algorithm,
    publicKey: bytesToHex(key.publicKey),
    message: bytesToHex(bytes),
    signature: bytesToHex(signWithShield(key, bytes)),
  };
}

export { generateShieldKey };

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i]! ^ right[i]!;
  return diff === 0;
}
