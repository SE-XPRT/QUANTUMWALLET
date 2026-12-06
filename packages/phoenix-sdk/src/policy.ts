import { decodeCalldata, type DecodedCall } from "./abi.js";
import { isHexAddress } from "./hex.js";

export type Severity = "info" | "warn" | "critical";
export type ProtectionMode = "verify-only" | "smart-account";
export type UserOutcome = "authorized" | "warned" | "blocked";

export interface Finding {
  code: string;
  severity: Severity;
  title: string;
  detail: string;
}

export interface TransactionRequest {
  chainId: number;
  from: string;
  to: string;
  valueWei: bigint;
  data: string;
}

export interface SpendPolicy {
  version: 1;
  mode: ProtectionMode;
  allowlist: string[];
  maxValueWei: bigint;
  pqRequiredAboveWei: bigint;
  blockUnlimitedApproval: boolean;
  blockSetApprovalForAll: boolean;
  blockUnknownCalls: boolean;
}

export interface PolicyDecision {
  contractDecision: "allow" | "revert";
  revertReason: string | null;
  revertReasons: string[];
  userOutcome: UserOutcome;
  enforceable: boolean;
  findings: Finding[];
  limitation: string;
}

export const PROTOCOL_LIMIT =
  "Une couche externe ne peut pas empêcher une dépense si la clé privée native du wallet est compromise. Pour bloquer une dépense, la règle doit être appliquée par le compte qui détient les fonds.";

export const REFERENCE_ALLOWLIST = "0x1111111111111111111111111111111111111111";
export const REFERENCE_ATTACKER = "0x6666666666666666666666666666666666666666";
export const REFERENCE_USDT = "0xdac17f958d2ee523a2206206994597c13d831ec7";

export const REFERENCE_POLICY: SpendPolicy = {
  version: 1,
  mode: "smart-account",
  allowlist: [REFERENCE_ALLOWLIST],
  maxValueWei: 500_000_000_000_000_000n,
  pqRequiredAboveWei: 100_000_000_000_000_000n,
  blockUnlimitedApproval: true,
  blockSetApprovalForAll: true,
  blockUnknownCalls: true,
};

export function analyzeTransaction(tx: TransactionRequest, policy?: SpendPolicy): Finding[] {
  assertTransaction(tx);
  const findings: Finding[] = [];
  const decoded = decodeCalldata(tx.data);
  const allow = new Set((policy?.allowlist ?? []).map((item) => item.toLowerCase()));

  if (decoded?.kind === "approve" || decoded?.kind === "increaseAllowance") {
    findings.push({
      code: decoded.unlimited ? "unlimited-approval" : "approval",
      severity: decoded.unlimited ? "critical" : "warn",
      title: decoded.unlimited ? "Approbation illimitée" : "Approbation de jeton",
      detail: decoded.unlimited
        ? `Le spender ${decoded.spender} pourrait dépenser le solde du jeton sans nouveau plafond.`
        : `Autorisation limitée pour ${decoded.spender}.`,
    });
    if (policy && !allow.has(decoded.spender)) {
      findings.push({
        code: "spender-not-allowed",
        severity: "critical",
        title: "Spender hors liste",
        detail: "La politique n'autorise pas cette adresse à recevoir une allowance.",
      });
    }
  }

  if (decoded?.kind === "setApprovalForAll" && decoded.approved) {
    findings.push({
      code: "operator-approval",
      severity: "critical",
      title: "Opérateur autorisé sur toute la collection",
      detail: `${decoded.operator} recevrait le droit de déplacer les jetons concernés.`,
    });
  }

  if (decoded?.kind === "permit") {
    findings.push({
      code: "permit",
      severity: "critical",
      title: "Permission par signature",
      detail: "Cet appel dépose une autorisation de dépense portée par une signature, pas par un transfert visible.",
    });
  }

  if (decoded?.kind === "unknown") {
    findings.push({
      code: "unknown-selector",
      severity: "warn",
      title: "Appel non reconnu",
      detail: `Sélecteur ${decoded.selector}. La politique de référence refuse les appels qui ne sont pas un transfert ou une autorisation explicite.`,
    });
  }

  if (decoded?.kind === "transfer" || decoded?.kind === "transferFrom") {
    const recipient = decoded.recipient;
    findings.push({
      code: "token-transfer",
      severity: policy && !allow.has(recipient) ? "critical" : "info",
      title: "Transfert de jeton",
      detail: `Destinataire ${recipient}.`,
    });
  }

  if (tx.valueWei > 0n) {
    const overCap = policy ? tx.valueWei > policy.maxValueWei : false;
    const outside = policy ? !allow.has(tx.to.toLowerCase()) : false;
    findings.push({
      code: "native-value",
      severity: overCap || outside ? "critical" : "info",
      title: "Transfert d'actif natif",
      detail: overCap
        ? "Le montant dépasse le plafond de la politique."
        : outside
          ? "Le destinataire n'est pas dans la liste autorisée."
          : "Montant dans le plafond, destinataire autorisé.",
    });
  }

  if (policy && tx.valueWei > policy.pqRequiredAboveWei) {
    findings.push({
      code: "pq-threshold",
      severity: "warn",
      title: "Seuil de co-signature",
      detail: "Au-dessus de ce montant, la politique exige une co-signature post-quantique vérifiée.",
    });
  }

  if (tx.valueWei === 0n && decoded === null) {
    findings.push({
      code: "empty",
      severity: "info",
      title: "Opération vide",
      detail: "Ni valeur ni appel.",
    });
  }

  return findings;
}

export function evaluatePolicy(
  tx: TransactionRequest,
  policy: SpendPolicy,
  options?: { pqCoSigned?: boolean },
): PolicyDecision {
  assertTransaction(tx);
  const findings = analyzeTransaction(tx, policy);
  const allow = new Set(policy.allowlist.map((item) => item.toLowerCase()));
  const decoded = decodeCalldata(tx.data);
  const reasons: string[] = [];
  const pqCoSigned = options?.pqCoSigned ?? false;

  pushDecodedReasons(decoded, policy, allow, reasons);

  if (tx.valueWei > policy.maxValueWei) reasons.push("PolicyValueCap");
  if (tx.valueWei > 0n && !allow.has(tx.to.toLowerCase())) reasons.push("PolicyAllowlist");
  if (tx.valueWei > policy.pqRequiredAboveWei && !pqCoSigned) reasons.push("PolicyPqRequired");

  const revertReasons = [...new Set(reasons)];
  const contractDecision = revertReasons.length > 0 ? "revert" : "allow";
  const enforceable = policy.mode === "smart-account";
  const userOutcome: UserOutcome =
    contractDecision === "allow" ? "authorized" : enforceable ? "blocked" : "warned";

  return {
    contractDecision,
    revertReason: revertReasons[0] ?? null,
    revertReasons,
    userOutcome,
    enforceable,
    findings,
    limitation: limitationFor(policy.mode, contractDecision),
  };
}

function pushDecodedReasons(
  decoded: DecodedCall | null,
  policy: SpendPolicy,
  allow: Set<string>,
  reasons: string[],
): void {
  if (decoded?.kind === "approve" || decoded?.kind === "increaseAllowance") {
    if (policy.blockUnlimitedApproval && decoded.unlimited) reasons.push("PolicyUnlimitedApproval");
    if (!allow.has(decoded.spender)) reasons.push("PolicyAllowlist");
    return;
  }
  if (decoded?.kind === "setApprovalForAll") {
    if (policy.blockSetApprovalForAll && decoded.approved) reasons.push("PolicyOperatorApproval");
    if (!allow.has(decoded.operator)) reasons.push("PolicyAllowlist");
    return;
  }
  if (decoded?.kind === "transfer" || decoded?.kind === "transferFrom") {
    if (!allow.has(decoded.recipient)) reasons.push("PolicyAllowlist");
    return;
  }
  if (decoded?.kind === "permit" || decoded?.kind === "unknown") {
    if (policy.blockUnknownCalls) reasons.push(decoded.kind === "permit" ? "PolicyUnknownCall" : "PolicyUnknownCall");
  }
}

function limitationFor(mode: ProtectionMode, decision: "allow" | "revert"): string {
  if (mode === "verify-only") {
    return decision === "revert"
      ? "Couche de vérification seulement : la clé native peut encore signer cette opération. PHOENIX ne peut pas l'annuler."
      : "Cette opération respecte la politique, mais les fonds restés sur la clé native ne sont pas tenus par PHOENIX.";
  }
  return decision === "revert"
    ? "Le compte intelligent refuserait l'exécution. Les fonds qui sont encore sur la clé native, eux, restent dépensables sans ce contrat."
    : "Autorisée par la politique du compte. Une clé volée peut encore exécuter ce que la politique autorise déjà, et ne peut pas élargir cette politique sans le gardien.";
}

function assertTransaction(tx: TransactionRequest): void {
  if (!Number.isInteger(tx.chainId) || tx.chainId <= 0) {
    throw new Error("PHOENIX v0.1 évalue les transactions EVM. Bitcoin n'a pas de compte intelligent ici.");
  }
  if (!isHexAddress(tx.from) || !isHexAddress(tx.to)) throw new Error("Adresse EVM invalide");
  if (tx.valueWei < 0n) throw new Error("Valeur négative");
  if (!tx.data.startsWith("0x")) throw new Error("La calldata doit être préfixée par 0x");
}
