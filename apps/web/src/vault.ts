import { bytesToHex, phoenixFromMnemonic, utf8ToBytes, wipePhoenixWallet, type PhoenixWallet } from "phoenix-sdk";

export interface SavedWallet {
  legacy: boolean;
  owner: string;
  mnemonic?: string;
  evmPrivateKey: `0x${string}`;
  evm: string;
  solana?: string;
  bitcoin?: string;
  tron?: string;
  stellar?: string;
}

interface Sealed {
  v?: 3;
  iv: number[];
  cipher: number[];
}

const DB_NAME = "phoenix";
const STORE = "vault";
const LEGACY_KEY = "account";

function ownerId(owner: string): string {
  return owner.startsWith("0x") ? owner.toLowerCase() : owner;
}

function ownerKey(owner: string): string {
  return `account:${ownerId(owner)}`;
}

export async function savePhoenix(wallet: PhoenixWallet, owner: string): Promise<void> {
  const bound = ownerId(owner);
  const payload = utf8ToBytes(JSON.stringify({ v: 3, owner: bound, mnemonic: wallet.mnemonic }));
  await seal(ownerKey(bound), payload);
  payload.fill(0);
}

export async function forgetWallet(owner: string): Promise<void> {
  await remove(ownerKey(owner));
}

export async function forgetLegacyWallet(): Promise<void> {
  await remove(LEGACY_KEY);
}

export async function loadWallet(owner: string): Promise<SavedWallet | null> {
  const bound = ownerId(owner);
  const sealed = await get<Sealed>(ownerKey(bound));
  if (!sealed) return null;
  const bytes = await openSeal(sealed);
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { v?: number; owner?: string; mnemonic?: string };
    if (parsed.v !== 3 || parsed.owner !== bound || !parsed.mnemonic) return null;
    const wallet = phoenixFromMnemonic(parsed.mnemonic);
    const saved: SavedWallet = {
      legacy: false,
      owner: bound,
      mnemonic: wallet.mnemonic,
      evmPrivateKey: bytesToHex(wallet.evmPrivateKey) as `0x${string}`,
      evm: wallet.addresses.evm,
      solana: wallet.addresses.solana,
      bitcoin: wallet.addresses.bitcoin,
      tron: wallet.addresses.tron,
      stellar: wallet.addresses.stellar,
    };
    wipePhoenixWallet(wallet);
    return saved;
  } finally {
    bytes.fill(0);
  }
}

async function seal(recordKey: string, payload: Uint8Array): Promise<void> {
  const key = await deviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: asBuffer(iv) }, key, asBuffer(payload));
  await put(recordKey, { v: 3, iv: [...iv], cipher: [...new Uint8Array(cipher)] } satisfies Sealed);
}

async function openSeal(sealed: Sealed): Promise<Uint8Array> {
  const key = await deviceKey();
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: asBuffer(new Uint8Array(sealed.iv)) },
    key,
    asBuffer(new Uint8Array(sealed.cipher)),
  );
  return new Uint8Array(plain);
}

async function deviceKey(): Promise<CryptoKey> {
  const existing = await get<CryptoKey>("device-key");
  if (existing) return existing;
  const created = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await put("device-key", created);
  return created;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Stockage indisponible"));
  });
}

function get<T>(key: string): Promise<T | undefined> {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error ?? new Error("Lecture impossible"));
  }));
}

function remove(key: string): Promise<void> {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Suppression impossible"));
  }));
}

function put(key: string, value: unknown): Promise<void> {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readwrite").objectStore(STORE).put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("Écriture impossible"));
  }));
}

function asBuffer(bytes: Uint8Array): BufferSource {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}
