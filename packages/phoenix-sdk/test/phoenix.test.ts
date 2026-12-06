import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import {
  addressFromPrivateKey,
  appendAuditLog,
  deriveChains,
  exportSpendingKeys,
  phoenixFromMnemonic,
  verifyPhoenixWallet,
  wipePhoenixWallet,
  bindIdentityMessage,
  bytesToHex,
  decodeCalldata,
  hexToBytes,
  encodeErc20Approve,
  evaluatePolicy,
  generateShieldKey,
  openSecretKey,
  PROTOCOL_LIMIT,
  quoteFee,
  recoverPersonalSigner,
  REFERENCE_POLICY,
  runReferenceDemo,
  sealSecretKey,
  signHybrid,
  utf8ToBytes,
  verifyAuditLog,
  verifyHybrid,
  verifyWalletSignature,
  wipe,
} from "../src/index.ts";
import { ethereumPersonalHash } from "../src/hybrid.ts";

test("une approbation illimitée est bloquée seulement en compte intelligent", () => {
  const tx = {
    chainId: 1,
    from: "0x2222222222222222222222222222222222222222",
    to: "0xdac17f958d2ee523a2206206994597c13d831ec7",
    valueWei: 0n,
    data: encodeErc20Approve("0x6666666666666666666666666666666666666666", (1n << 256n) - 1n),
  };
  const decoded = decodeCalldata(tx.data);
  assert.equal(decoded?.kind, "approve");
  if (decoded?.kind === "approve") assert.equal(decoded.unlimited, true);

  const blocked = evaluatePolicy(tx, { ...REFERENCE_POLICY, mode: "smart-account" });
  assert.equal(blocked.userOutcome, "blocked");
  assert.equal(blocked.enforceable, true);
  assert.equal(blocked.revertReason, "PolicyUnlimitedApproval");

  const warned = evaluatePolicy(tx, { ...REFERENCE_POLICY, mode: "verify-only" });
  assert.equal(warned.userOutcome, "warned");
  assert.equal(warned.enforceable, false);
  assert.match(warned.limitation, /ne peut pas l'annuler/);
  assert.match(PROTOCOL_LIMIT, /clé privée native/);
});

test("un transfert autorisé et co-signé passe, une signature ne change pas de chaîne", async () => {
  const report = await runReferenceDemo("smart-account");
  assert.equal(report.malicious.decision.userOutcome, "blocked");
  assert.equal(report.legitimate.decision.userOutcome, "authorized");
  assert.equal(report.legitimate.pqValid, true);
  assert.equal(report.legitimate.signatureReplaysOnBase, false);
  assert.equal(report.baseChainDecisionMatches, true);

  const overlay = await runReferenceDemo("verify-only");
  assert.equal(overlay.malicious.decision.userOutcome, "warned");
  assert.equal(overlay.legitimate.decision.userOutcome, "authorized");
});

test("la signature hybride est liée à l'opération", () => {
  const key = generateShieldKey("ML-DSA-65");
  const operation = {
    chainId: 1,
    from: "0x2222222222222222222222222222222222222222",
    to: "0x1111111111111111111111111111111111111111",
    valueWei: 1n,
    data: "0x",
  };
  const bundle = signHybrid(key, operation);
  assert.equal(verifyHybrid(bundle, operation).pqValid, true);
  assert.equal(verifyHybrid(bundle, { ...operation, valueWei: 2n }).pqValid, false);
  wipe(key.secretKey);
  assert.throws(() => signHybrid(key, operation), /Clé effacée/);
});

test("le coffre scelle et rouvre la clé secrète", async () => {
  const key = generateShieldKey("ML-DSA-65");
  const sealed = await sealSecretKey(key.algorithm, key.publicKey, key.secretKey, "phrase-de-test");
  const opened = await openSecretKey(sealed, "phrase-de-test");
  assert.equal(Buffer.from(opened).equals(Buffer.from(key.secretKey)), true);
  await assert.rejects(openSecretKey(sealed, "mauvaise-phrase"), /Passphrase refusée/);
  opened.fill(0);
  wipe(key.secretKey);
});

test("le journal détecte une altération", () => {
  let log = appendAuditLog([], {
    at: "2026-12-06T00:00:00.000Z",
    type: "verification",
    summary: "origine",
    outcome: "authorized",
    feeWei: "0",
  });
  assert.equal(verifyAuditLog(log), true);
  log = [{ ...log[0]!, event: { ...log[0]!.event, summary: "altéré" } }];
  assert.equal(verifyAuditLog(log), false);
});

test("le barème ne prélève rien et ne vend pas de token", () => {
  const quote = quoteFee("verification");
  assert.equal(quote.collected, false);
  assert.equal(quote.wei, "200000000000000");
  assert.match(quote.note, /Aucun token/);
  assert.equal(quoteFee("integration").wei, null);
});

test("une signature Ethereum personnelle est recouvrée", () => {
  const secret = secp256k1.utils.randomSecretKey();
  const message = utf8ToBytes(bindIdentityMessage({
    address: "0x2222222222222222222222222222222222222222",
    chainId: 1,
    algorithm: "ML-DSA-65",
    publicKey: "0xabcd",
  }));
  const hash = ethereumPersonalHash(message);
  const recovered = secp256k1.sign(hash, secret, { prehash: false, format: "recovered" });
  const recovery = recovered[0] ?? 0;
  const ethBytes = new Uint8Array(65);
  ethBytes.set(recovered.slice(1), 0);
  ethBytes[64] = recovery + 27;
  const ethSig = bytesToHex(ethBytes);
  const point = secp256k1.getPublicKey(secret, false);
  const address = bytesToHex(keccak_256(point.slice(1)).slice(-20));
  assert.equal(recoverPersonalSigner(message, ethSig), address);
  assert.equal(verifyWalletSignature(message, ethSig, address), true);
  assert.equal(verifyWalletSignature(message, ethSig, "0x1111111111111111111111111111111111111111"), false);
});

test("une clé secp256k1 donne l'adresse Ethereum attendue", () => {
  const secret = hexToBytes("0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318");
  assert.equal(
    addressFromPrivateKey(secret).toLowerCase(),
    "0x2c7536e3605d9c16a7a3d7b1898e529396a65c23",
  );
});

test("la phrase de test ouvre Ethereum, Bitcoin et Solana", () => {
  const derived = deriveChains("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
  assert.equal(derived.addresses.evm, "0x9858EfFD232B4033E47d90003D41EC34EcaEda94");
  assert.equal(derived.addresses.bitcoin, "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
  assert.equal(derived.addresses.solana, "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk");
  assert.equal(derived.addresses.stellar, "GB3JDWCQJCWMJ3IILWIGDTQJJC5567PGVEVXSCVPEQOTDN64VJBDQBYX");
  assert.match(derived.addresses.tron, /^T/);
});

test("la clé ML-DSA signe le wallet multi-réseaux", () => {
  const mnemonic = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
  const wallet = phoenixFromMnemonic(mnemonic);
  assert.equal(verifyPhoenixWallet(wallet), true);
  assert.equal(wallet.shield.algorithm, "ML-DSA-65");
  assert.equal(wallet.addresses.evm, deriveChains(mnemonic).addresses.evm);
  assert.equal(wallet.addresses.solana, "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk");
  assert.equal(wallet.addresses.bitcoin, "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
  const keys = exportSpendingKeys(wallet);
  assert.equal(keys.evmPrivateKey, bytesToHex(wallet.evmPrivateKey));
  assert.equal(addressFromPrivateKey(hexToBytes(keys.evmPrivateKey)), wallet.addresses.evm);
  assert.match(keys.bitcoinPrivateKey, /^[KL]/);
  assert.ok(keys.solanaPrivateKey.length > 40);
  assert.equal(keys.stellarSecret, "SBUV3MRWKNS6AYKZ6E6MOUVF2OYMON3MIUASWL3JLY5E3ISDJFELYBRZ");
  assert.equal(keys.quantumAlgorithm, "ML-DSA-65");
  assert.equal(keys.quantumPublicKey, bytesToHex(wallet.shield.publicKey));
  wipePhoenixWallet(wallet);
});

test("le contrat de référence porte les mêmes refus", () => {
  const source = readFileSync(new URL("../../../contracts/PhoenixPolicyAccount.sol", import.meta.url), "utf8");
  for (const name of ["PolicyUnlimitedApproval", "PolicyOperatorApproval", "PolicyAllowlist", "PolicyValueCap", "PolicyPqRequired", "PolicyUnknownCall"]) {
    assert.match(source, new RegExp(name));
  }
  assert.match(source, /function allow\(/);
  assert.match(source, /guardianSignature/);
});
