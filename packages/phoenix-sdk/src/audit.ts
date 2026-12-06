import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "./hex.js";

export interface AuditEvent {
  at: string;
  type: string;
  summary: string;
  outcome: string;
  feeWei: string;
}

export interface AuditEntry {
  index: number;
  prev: string;
  hash: string;
  event: AuditEvent;
}

const GENESIS = "0x" + "00".repeat(32);

export function appendAuditLog(log: readonly AuditEntry[], event: AuditEvent): AuditEntry[] {
  const prev = log.length > 0 ? log[log.length - 1]!.hash : GENESIS;
  const entry: AuditEntry = {
    index: log.length,
    prev,
    hash: "0x",
    event,
  };
  entry.hash = hashEntry(entry);
  return [...log, entry];
}

export function verifyAuditLog(log: readonly AuditEntry[]): boolean {
  let prev = GENESIS;
  for (let index = 0; index < log.length; index++) {
    const entry = log[index]!;
    if (entry.index !== index || entry.prev !== prev) return false;
    if (entry.hash !== hashEntry(entry)) return false;
    prev = entry.hash;
  }
  return true;
}

function hashEntry(entry: AuditEntry): string {
  const payload = [
    entry.prev,
    String(entry.index),
    entry.event.at,
    entry.event.type,
    entry.event.summary,
    entry.event.outcome,
    entry.event.feeWei,
  ].join("|");
  return bytesToHex(sha256(utf8ToBytes(payload)));
}
