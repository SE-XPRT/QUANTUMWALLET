import { isHexAddress, normalizeAddress } from "./hex.js";

const UNLIMITED_THRESHOLD = 1n << 255n;

export type DecodedCall =
  | { kind: "approve"; spender: string; amount: bigint; unlimited: boolean }
  | { kind: "increaseAllowance"; spender: string; amount: bigint; unlimited: boolean }
  | { kind: "transfer"; recipient: string; amount: bigint }
  | { kind: "transferFrom"; sender: string; recipient: string; amount: bigint }
  | { kind: "setApprovalForAll"; operator: string; approved: boolean }
  | { kind: "permit" }
  | { kind: "unknown"; selector: string };

const SELECTOR = {
  transfer: "a9059cbb",
  approve: "095ea7b3",
  transferFrom: "23b872dd",
  setApprovalForAll: "a22cb465",
  increaseAllowance: "39509351",
  permit: "d505accf",
} as const;

export function encodeErc20Approve(spender: string, amount: bigint): string {
  return "0x" + SELECTOR.approve + encodeAddress(spender) + encodeUint(amount);
}

export function encodeErc20Transfer(recipient: string, amount: bigint): string {
  return "0x" + SELECTOR.transfer + encodeAddress(recipient) + encodeUint(amount);
}

export function encodeSetApprovalForAll(operator: string, approved: boolean): string {
  return "0x" + SELECTOR.setApprovalForAll + encodeAddress(operator) + encodeUint(approved ? 1n : 0n);
}

export function decodeCalldata(data: string): DecodedCall | null {
  const body = normalizeHex(data);
  if (body.length === 0) return null;
  if (body.length < 8) return { kind: "unknown", selector: "0x" + body };
  const selector = body.slice(0, 8);
  const words = body.slice(8);
  if (selector === SELECTOR.approve && words.length >= 128) {
    const amount = decodeUint(words.slice(64, 128));
    return { kind: "approve", spender: decodeAddress(words.slice(0, 64)), amount, unlimited: amount >= UNLIMITED_THRESHOLD };
  }
  if (selector === SELECTOR.increaseAllowance && words.length >= 128) {
    const amount = decodeUint(words.slice(64, 128));
    return {
      kind: "increaseAllowance",
      spender: decodeAddress(words.slice(0, 64)),
      amount,
      unlimited: amount >= UNLIMITED_THRESHOLD,
    };
  }
  if (selector === SELECTOR.transfer && words.length >= 128) {
    return {
      kind: "transfer",
      recipient: decodeAddress(words.slice(0, 64)),
      amount: decodeUint(words.slice(64, 128)),
    };
  }
  if (selector === SELECTOR.transferFrom && words.length >= 192) {
    return {
      kind: "transferFrom",
      sender: decodeAddress(words.slice(0, 64)),
      recipient: decodeAddress(words.slice(64, 128)),
      amount: decodeUint(words.slice(128, 192)),
    };
  }
  if (selector === SELECTOR.setApprovalForAll && words.length >= 128) {
    return {
      kind: "setApprovalForAll",
      operator: decodeAddress(words.slice(0, 64)),
      approved: decodeUint(words.slice(64, 128)) === 1n,
    };
  }
  if (selector === SELECTOR.permit) return { kind: "permit" };
  return { kind: "unknown", selector: "0x" + selector };
}

function encodeAddress(address: string): string {
  return normalizeAddress(address).slice(2).padStart(64, "0");
}

function encodeUint(value: bigint): string {
  if (value < 0n || value >= 1n << 256n) throw new Error("uint256 hors limite");
  return value.toString(16).padStart(64, "0");
}

function decodeAddress(word: string): string {
  const address = "0x" + word.slice(24);
  if (!isHexAddress(address)) throw new Error("Adresse dans l'appel illisible");
  return address.toLowerCase();
}

function decodeUint(word: string): bigint {
  return BigInt("0x" + word);
}

function normalizeHex(data: string): string {
  const body = data.startsWith("0x") || data.startsWith("0X") ? data.slice(2) : data;
  if (/[^0-9a-fA-F]/.test(body)) throw new Error("Calldata invalide");
  return body.toLowerCase();
}
