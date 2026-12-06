export { bytesToHex, hexToBytes, isHexAddress, normalizeAddress, utf8ToBytes, wipe } from "./hex.js";
export {
  algorithmInfo,
  generateShieldKey,
  isPqAlgorithm,
  PQ_ALGORITHMS,
  publicKeyFromSecret,
  signWithShield,
  verifyWithShield,
  type PqAlgorithm,
  type ShieldKey,
} from "./pq.js";
export {
  bindIdentityMessage,
  recoverPersonalSigner,
  signHybrid,
  signIdentity,
  verifyHybrid,
  verifyWalletSignature,
  type HybridSignature,
  type Operation,
} from "./hybrid.js";
export { openSecretKey, sealSecretKey, VAULT_ITERATIONS, type SealedSecret } from "./vault.js";
export { appendAuditLog, verifyAuditLog, type AuditEntry, type AuditEvent } from "./audit.js";
export { listFees, quoteFee, type FeeQuote, type FeeService } from "./fees.js";
export { decodeCalldata, encodeErc20Approve, encodeErc20Transfer, encodeSetApprovalForAll } from "./abi.js";
export {
  analyzeTransaction,
  evaluatePolicy,
  PROTOCOL_LIMIT,
  REFERENCE_ALLOWLIST,
  REFERENCE_ATTACKER,
  REFERENCE_POLICY,
  REFERENCE_USDT,
  type Finding,
  type PolicyDecision,
  type ProtectionMode,
  type SpendPolicy,
  type TransactionRequest,
  type UserOutcome,
} from "./policy.js";
export { runReferenceDemo, type DemoReport } from "./demo.js";
export {
  connectInjectedWallet,
  listInjectedWallets,
  watchInjectedWallets,
  lookupCode,
  personalSign,
  sendTransaction,
  type Eip1193Provider,
  type InjectedWallet,
  type WalletSession,
} from "./wallet.js";
export { describeRecovery, type RecoveryPlan } from "./recovery.js";
export { addressFromPrivateKey, createSecureAccount, wipeSecureAccount, type SecureAccount } from "./account.js";
export {
  createPhoenixWallet,
  deriveChains,
  exportSpendingKeys,
  phoenixFromMnemonic,
  verifyPhoenixWallet,
  wipePhoenixWallet,
  type ChainAddresses,
  type PhoenixWallet,
  type SpendingKeys,
} from "./chains.js";

export const SDK_VERSION = "0.1.0";
