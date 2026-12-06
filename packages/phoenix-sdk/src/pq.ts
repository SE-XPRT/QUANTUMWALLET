import { ml_dsa65, ml_dsa87 } from "@noble/post-quantum/ml-dsa.js";
import { slh_dsa_sha2_128f } from "@noble/post-quantum/slh-dsa.js";
import { utf8ToBytes } from "./hex.js";

export const PQ_ALGORITHMS = ["ML-DSA-65", "ML-DSA-87", "SLH-DSA-SHA2-128f"] as const;
export type PqAlgorithm = (typeof PQ_ALGORITHMS)[number];

export interface ShieldKey {
  algorithm: PqAlgorithm;
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

interface Suite {
  keygen: (seed?: Uint8Array) => { publicKey: Uint8Array; secretKey: Uint8Array };
  sign: (message: Uint8Array, secretKey: Uint8Array, opts?: { context?: Uint8Array }) => Uint8Array;
  verify: (
    signature: Uint8Array,
    message: Uint8Array,
    publicKey: Uint8Array,
    opts?: { context?: Uint8Array },
  ) => boolean;
  getPublicKey: (secretKey: Uint8Array) => Uint8Array;
  lengths: { publicKey: number; secretKey: number; signature: number };
}

const CONTEXT = utf8ToBytes("PHOENIX-V1");

const SUITES: Record<PqAlgorithm, Suite> = {
  "ML-DSA-65": ml_dsa65 as Suite,
  "ML-DSA-87": ml_dsa87 as Suite,
  "SLH-DSA-SHA2-128f": slh_dsa_sha2_128f as Suite,
};

const NOTES: Record<PqAlgorithm, { fips: string; note: string }> = {
  "ML-DSA-65": {
    fips: "FIPS 204",
    note: "Paramètre ML-DSA recommandé pour ce MVP. La signature ne protège pas une clé de wallet déjà copiée.",
  },
  "ML-DSA-87": {
    fips: "FIPS 204",
    note: "Paramètre ML-DSA le plus conservateur exposé ici. Signature plus grande, même limite architecturale.",
  },
  "SLH-DSA-SHA2-128f": {
    fips: "FIPS 205",
    note: "Signature fondée sur le hachage. Plus lente à produire. Utile comme deuxième schéma, pas comme preuve absolue.",
  },
};

export function isPqAlgorithm(value: string): value is PqAlgorithm {
  return (PQ_ALGORITHMS as readonly string[]).includes(value);
}

export function suiteOf(algorithm: PqAlgorithm): Suite {
  return SUITES[algorithm];
}

export function domainContext(): Uint8Array {
  return CONTEXT;
}

export function generateShieldKey(algorithm: PqAlgorithm = "ML-DSA-65"): ShieldKey {
  return shieldFromSeed(algorithm);
}

export function shieldFromSeed(algorithm: PqAlgorithm, seed?: Uint8Array): ShieldKey {
  const generated = suiteOf(algorithm).keygen(seed);
  return { algorithm, publicKey: generated.publicKey, secretKey: generated.secretKey };
}

export function signWithShield(key: ShieldKey, message: Uint8Array): Uint8Array {
  if (key.secretKey.every((byte) => byte === 0)) throw new Error("Clé effacée");
  return suiteOf(key.algorithm).sign(message, key.secretKey, { context: CONTEXT });
}

export function verifyWithShield(
  algorithm: PqAlgorithm,
  publicKey: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array,
): boolean {
  return suiteOf(algorithm).verify(signature, message, publicKey, { context: CONTEXT });
}

export function publicKeyFromSecret(algorithm: PqAlgorithm, secretKey: Uint8Array): Uint8Array {
  return suiteOf(algorithm).getPublicKey(secretKey);
}

export function algorithmInfo(algorithm: PqAlgorithm): {
  algorithm: PqAlgorithm;
  fips: string;
  note: string;
  publicKeyBytes: number;
  secretKeyBytes: number;
  signatureBytes: number;
} {
  const lengths = suiteOf(algorithm).lengths;
  const meta = NOTES[algorithm];
  return {
    algorithm,
    fips: meta.fips,
    note: meta.note,
    publicKeyBytes: lengths.publicKey,
    secretKeyBytes: lengths.secretKey,
    signatureBytes: lengths.signature,
  };
}
