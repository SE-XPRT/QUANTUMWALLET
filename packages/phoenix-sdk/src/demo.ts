import { encodeErc20Approve } from "./abi.js";
import { signHybrid, verifyHybrid } from "./hybrid.js";
import { generateShieldKey } from "./pq.js";
import {
  evaluatePolicy,
  REFERENCE_ALLOWLIST,
  REFERENCE_ATTACKER,
  REFERENCE_POLICY,
  REFERENCE_USDT,
  type PolicyDecision,
  type ProtectionMode,
  type SpendPolicy,
  type TransactionRequest,
} from "./policy.js";
import type { PqAlgorithm } from "./pq.js";

const DEMO_OWNER = "0x2222222222222222222222222222222222222222";
const MAX_UINT = (1n << 256n) - 1n;

export interface DemoReport {
  mode: ProtectionMode;
  policy: SpendPolicy;
  malicious: { title: string; detail: string; tx: TransactionRequest; decision: PolicyDecision };
  legitimate: {
    title: string;
    detail: string;
    tx: TransactionRequest;
    decision: PolicyDecision;
    pqValid: boolean;
    algorithm: PqAlgorithm;
    signatureBytes: number;
    signatureReplaysOnBase: boolean;
  };
  baseChainDecisionMatches: boolean;
}

export async function runReferenceDemo(mode: ProtectionMode): Promise<DemoReport> {
  const policy: SpendPolicy = { ...REFERENCE_POLICY, mode, allowlist: [...REFERENCE_POLICY.allowlist] };
  const maliciousTx: TransactionRequest = {
    chainId: 1,
    from: DEMO_OWNER,
    to: REFERENCE_USDT,
    valueWei: 0n,
    data: encodeErc20Approve(REFERENCE_ATTACKER, MAX_UINT),
  };
  const legitimateTx: TransactionRequest = {
    chainId: 1,
    from: DEMO_OWNER,
    to: REFERENCE_ALLOWLIST,
    valueWei: 200_000_000_000_000_000n,
    data: "0x",
  };

  const key = generateShieldKey("ML-DSA-65");
  const bundle = signHybrid(key, legitimateTx);
  const verified = verifyHybrid(bundle, legitimateTx);
  const replay = verifyHybrid(bundle, { ...legitimateTx, chainId: 8453 });
  key.secretKey.fill(0);

  const maliciousDecision = evaluatePolicy(maliciousTx, policy, { pqCoSigned: false });
  const legitimateDecision = evaluatePolicy(legitimateTx, policy, { pqCoSigned: verified.pqValid });
  const onBase = evaluatePolicy({ ...maliciousTx, chainId: 8453 }, policy, { pqCoSigned: false });

  return {
    mode,
    policy,
    malicious: {
      title: "Approbation illimitée",
      detail: "USDT.approve(adresse inconnue, montant maximal).",
      tx: maliciousTx,
      decision: maliciousDecision,
    },
    legitimate: {
      title: "Transfert dans la politique",
      detail: "0,2 ETH vers la trésorerie autorisée, co-signé en ML-DSA-65. Le montant dépasse le seuil, la signature est vérifiée.",
      tx: legitimateTx,
      decision: legitimateDecision,
      pqValid: verified.pqValid,
      algorithm: "ML-DSA-65",
      signatureBytes: (bundle.signature.length - 2) / 2,
      signatureReplaysOnBase: replay.pqValid,
    },
    baseChainDecisionMatches: onBase.userOutcome === maliciousDecision.userOutcome,
  };
}
