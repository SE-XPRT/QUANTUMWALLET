import { bytesToHex, hexToBytes, utf8ToBytes } from "./hex.js";
import { publicKeyFromSecret, type PqAlgorithm } from "./pq.js";

export interface SealedSecret {
  v: 1;
  algorithm: PqAlgorithm;
  publicKey: string;
  kdf: "PBKDF2-SHA-256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export const VAULT_ITERATIONS = 100_000;

export async function sealSecretKey(
  algorithm: PqAlgorithm,
  publicKey: Uint8Array,
  secretKey: Uint8Array,
  passphrase: string,
): Promise<SealedSecret> {
  if (passphrase.length < 8) throw new Error("La passphrase doit contenir au moins 8 caractères");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ["encrypt"]);
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: bytes(iv) }, key, bytes(secretKey));
  return {
    v: 1,
    algorithm,
    publicKey: bytesToHex(publicKey),
    kdf: "PBKDF2-SHA-256",
    iterations: VAULT_ITERATIONS,
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ciphertext: bytesToHex(new Uint8Array(cipher)),
  };
}

export async function openSecretKey(sealed: SealedSecret, passphrase: string): Promise<Uint8Array> {
  try {
    const key = await deriveKey(passphrase, hexToBytes(sealed.salt), ["decrypt"]);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes(hexToBytes(sealed.iv)) },
      key,
      bytes(hexToBytes(sealed.ciphertext)),
    );
    const secret = new Uint8Array(plain);
    const derived = publicKeyFromSecret(sealed.algorithm, secret);
    if (bytesToHex(derived) !== sealed.publicKey.toLowerCase()) {
      secret.fill(0);
      throw new Error("Clé publique incohérente");
    }
    return secret;
  } catch (error) {
    if (error instanceof Error && error.message === "Clé publique incohérente") throw error;
    throw new Error("Passphrase refusée");
  }
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", bytes(utf8ToBytes(passphrase)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: bytes(salt), iterations: VAULT_ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

function bytes(value: Uint8Array): BufferSource {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy;
}
