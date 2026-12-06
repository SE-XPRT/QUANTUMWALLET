import { HDKey } from "@scure/bip32";
import { generateMnemonic, mnemonicToSeedSync } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { hmac } from "@noble/hashes/hmac.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, concatBytes, utf8ToBytes, wipe } from "./hex.js";
import { shieldFromSeed, signWithShield, verifyWithShield, type ShieldKey } from "./pq.js";
import { addressFromPrivateKey } from "./account.js";

const HARDENED = 0x80000000;
const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BECH32_GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

export interface ChainAddresses {
  evm: string;
  solana: string;
  bitcoin: string;
  tron: string;
  stellar: string;
}

export interface PhoenixWallet {
  mnemonic: string;
  evmPrivateKey: Uint8Array;
  solanaPrivateKey: Uint8Array;
  bitcoinPrivateKey: Uint8Array;
  tronPrivateKey: Uint8Array;
  stellarPrivateKey: Uint8Array;
  addresses: ChainAddresses;
  shield: ShieldKey;
  shieldSignature: Uint8Array;
}

export function createPhoenixWallet(): PhoenixWallet {
  const mnemonic = generateMnemonic(wordlist, 256);
  return phoenixFromMnemonic(mnemonic);
}

export function phoenixFromMnemonic(mnemonic: string): PhoenixWallet {
  const seed = mnemonicToSeedSync(mnemonic);
  const shield = shieldFromSeed("ML-DSA-65", seed.slice(0, 32));
  const derived = deriveChainsFromSeed(seed);
  const shieldSignature = signWithShield(shield, walletMessage(derived.addresses));
  return { mnemonic, shield, shieldSignature, ...derived };
}

export function deriveChains(mnemonic: string): Omit<PhoenixWallet, "mnemonic" | "shield" | "shieldSignature"> {
  return deriveChainsFromSeed(mnemonicToSeedSync(mnemonic));
}

function deriveChainsFromSeed(seed: Uint8Array): Omit<PhoenixWallet, "mnemonic" | "shield" | "shieldSignature"> {
  const root = HDKey.fromMasterSeed(seed);
  const evmNode = root.derive("m/44'/60'/0'/0/0");
  const bitcoinNode = root.derive("m/84'/0'/0'/0/0");
  if (!evmNode.privateKey || !evmNode.publicKey || !bitcoinNode.privateKey || !bitcoinNode.publicKey) {
    throw new Error("Could not derive the keys");
  }
  const tronNode = root.derive("m/44'/195'/0'/0/0");
  if (!tronNode.privateKey) throw new Error("Could not derive the keys");
  const solanaPrivateKey = solanaKey(seed, [44, 501, 0, 0].map((index) => index + HARDENED));
  const stellarPrivateKey = solanaKey(seed, [44, 148, 0].map((index) => index + HARDENED));
  const solanaPublic = ed25519.getPublicKey(solanaPrivateKey);
  return {
    evmPrivateKey: evmNode.privateKey,
    bitcoinPrivateKey: bitcoinNode.privateKey,
    solanaPrivateKey,
    tronPrivateKey: tronNode.privateKey,
    stellarPrivateKey,
    addresses: {
      evm: addressFromPrivateKey(evmNode.privateKey),
      solana: base58(solanaPublic),
      bitcoin: bech32Address("bc", ripemd160(sha256(bitcoinNode.publicKey))),
      tron: tronAddress(tronNode.privateKey),
      stellar: strKey(6 << 3, ed25519.getPublicKey(stellarPrivateKey)),
    },
  };
}

export function verifyPhoenixWallet(wallet: Pick<PhoenixWallet, "addresses" | "shield" | "shieldSignature">): boolean {
  return verifyWithShield(wallet.shield.algorithm, wallet.shield.publicKey, walletMessage(wallet.addresses), wallet.shieldSignature);
}

export function wipePhoenixWallet(wallet: PhoenixWallet): void {
  wipe(wallet.evmPrivateKey);
  wipe(wallet.solanaPrivateKey);
  wipe(wallet.bitcoinPrivateKey);
  wipe(wallet.tronPrivateKey);
  wipe(wallet.stellarPrivateKey);
  wipe(wallet.shield.secretKey);
  wipe(wallet.shieldSignature);
}

function walletMessage(addresses: ChainAddresses): Uint8Array {
  return utf8ToBytes(["phoenix.wallet.v2", addresses.evm, addresses.solana, addresses.bitcoin, addresses.tron, addresses.stellar].join("\n"));
}

function solanaKey(seed: Uint8Array, indexes: number[]): Uint8Array {
  let node = slip10Master(seed);
  for (const index of indexes) node = slip10Child(node, index);
  return node.key;
}

function slip10Master(seed: Uint8Array): { key: Uint8Array; chain: Uint8Array } {
  const digest = hmac(sha512, utf8ToBytes("ed25519 seed"), seed);
  return { key: digest.slice(0, 32), chain: digest.slice(32) };
}

function slip10Child(parent: { key: Uint8Array; chain: Uint8Array }, index: number): { key: Uint8Array; chain: Uint8Array } {
  const data = concatBytes(Uint8Array.of(0), parent.key, uint32(index));
  const digest = hmac(sha512, parent.chain, data);
  return { key: digest.slice(0, 32), chain: digest.slice(32) };
}

function uint32(value: number): Uint8Array {
  return Uint8Array.of((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
}

function bech32Address(hrp: string, program: Uint8Array): string {
  const data = [0, ...convertBits(program, 8, 5)];
  const characters = data.concat(bech32Checksum(hrp, data));
  return hrp + "1" + characters.map((value) => BECH32[value]).join("");
}

function bech32Checksum(hrp: string, data: number[]): number[] {
  const values = expandHrp(hrp).concat(data, [0, 0, 0, 0, 0, 0]);
  const mod = polymod(values) ^ 1;
  return [0, 1, 2, 3, 4, 5].map((position) => (mod >>> (5 * (5 - position))) & 31);
}

function expandHrp(hrp: string): number[] {
  const high = [...hrp].map((char) => char.charCodeAt(0) >> 5);
  const low = [...hrp].map((char) => char.charCodeAt(0) & 31);
  return high.concat([0], low);
}

function polymod(values: number[]): number {
  let chk = 1;
  for (const value of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= BECH32_GEN[i]!;
  }
  return chk;
}

function convertBits(data: Uint8Array, from: number, to: number): number[] {
  let acc = 0;
  let bits = 0;
  const max = (1 << to) - 1;
  const out: number[] = [];
  for (const value of data) {
    acc = (acc << from) | value;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & max);
    }
  }
  if (bits > 0) out.push((acc << (to - bits)) & max);
  return out;
}

function base58(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  const digits = [0];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i]!;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j]! << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  return "1".repeat(zeros) + digits.reverse().map((digit) => BASE58[digit]).join("");
}

export interface SpendingKeys {
  evmPrivateKey: string;
  solanaPrivateKey: string;
  bitcoinPrivateKey: string;
  tronPrivateKey: string;
  stellarSecret: string;
  quantumAlgorithm: "ML-DSA-65";
  quantumPublicKey: string;
}

export function exportSpendingKeys(wallet: PhoenixWallet): SpendingKeys {
  const solanaPublic = ed25519.getPublicKey(wallet.solanaPrivateKey);
  return {
    evmPrivateKey: bytesToHex(wallet.evmPrivateKey),
    solanaPrivateKey: base58(concatBytes(wallet.solanaPrivateKey, solanaPublic)),
    bitcoinPrivateKey: wif(wallet.bitcoinPrivateKey),
    tronPrivateKey: bytesToHex(wallet.tronPrivateKey),
    stellarSecret: strKey(18 << 3, wallet.stellarPrivateKey),
    quantumAlgorithm: "ML-DSA-65",
    quantumPublicKey: bytesToHex(wallet.shield.publicKey),
  };
}

function tronAddress(privateKey: Uint8Array): string {
  const publicKey = secp256k1.getPublicKey(privateKey, false);
  const hash = keccak_256(publicKey.slice(1));
  const payload = concatBytes(Uint8Array.of(0x41), hash.slice(-20));
  const checksum = sha256(sha256(payload)).slice(0, 4);
  return base58(concatBytes(payload, checksum));
}

function strKey(version: number, payload: Uint8Array): string {
  const body = concatBytes(Uint8Array.of(version), payload);
  const crc = crc16(body);
  return base32(concatBytes(body, Uint8Array.of(crc & 255, (crc >>> 8) & 255)));
}

function crc16(data: Uint8Array): number {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc;
}

function base32(bytes: Uint8Array): string {
  let value = 0;
  let bits = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32[(value >>> bits) & 31];
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function wif(privateKey: Uint8Array): string {
  const payload = concatBytes(Uint8Array.of(0x80), privateKey, Uint8Array.of(0x01));
  const checksum = sha256(sha256(payload)).slice(0, 4);
  return base58(concatBytes(payload, checksum));
}

export function phoenixPublicKey(wallet: PhoenixWallet): string {
  return bytesToHex(wallet.shield.publicKey);
}
