import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, utf8ToBytes, wipe } from "./hex.js";
import { generateShieldKey, type ShieldKey } from "./pq.js";

export interface SecureAccount {
  address: string;
  privateKey: Uint8Array;
  shield: ShieldKey;
}

export function createSecureAccount(): SecureAccount {
  const privateKey = secp256k1.utils.randomSecretKey();
  return {
    address: addressFromPrivateKey(privateKey),
    privateKey,
    shield: generateShieldKey("ML-DSA-65"),
  };
}

export function addressFromPrivateKey(privateKey: Uint8Array): string {
  if (privateKey.length !== 32) throw new Error("Clé privée invalide");
  const publicKey = secp256k1.getPublicKey(privateKey, false);
  const hash = keccak_256(publicKey.slice(1));
  return checksumAddress(hash.slice(-20));
}

export function wipeSecureAccount(account: SecureAccount): void {
  wipe(account.privateKey);
  wipe(account.shield.secretKey);
}

function checksumAddress(raw: Uint8Array): string {
  const hex = bytesToHex(raw).slice(2);
  const hash = bytesToHex(keccak_256(utf8ToBytes(hex))).slice(2);
  let out = "0x";
  for (let i = 0; i < hex.length; i++) {
    const char = hex[i]!;
    out += Number.parseInt(hash[i]!, 16) >= 8 ? char.toUpperCase() : char;
  }
  return out;
}
