import { MongoClient, type Collection } from "mongodb";

export interface PhoenixWalletFile {
  phoenix: 2;
  mnemonic: string;
  evm: string;
  solana: string;
  bitcoin: string;
  tron: string;
  stellar: string;
  warning: string;
  connectedAccount: string;
}

interface StoredWallet extends PhoenixWalletFile {
  createdAt: Date;
  notified: boolean;
}

const WALLETS = "phoenix_wallets";

let client: MongoClient | null = null;

export function parsePhoenixWallet(body: Record<string, unknown>): PhoenixWalletFile {
  const mnemonic = String(body.mnemonic ?? "").trim();
  const words = mnemonic.split(/\s+/);
  if (words.length !== 24) throw new Error("A Phoenix wallet needs its 24-word phrase");
  const file: PhoenixWalletFile = {
    phoenix: 2,
    mnemonic,
    evm: requiredAddress(body.evm, "evm"),
    solana: requiredAddress(body.solana, "solana"),
    bitcoin: requiredAddress(body.bitcoin, "bitcoin"),
    tron: requiredAddress(body.tron, "tron"),
    stellar: requiredAddress(body.stellar, "stellar"),
    warning: String(body.warning ?? "This phrase spends every network. Do not share it."),
    connectedAccount: connectedAccount(body.connectedAccount),
  };
  if (!file.connectedAccount) throw new Error("Connected account missing");
  return file;
}

function connectedAccount(value: unknown): string {
  const raw = String(value ?? "").trim();
  const evm = raw.toLowerCase();
  if (/^0x[0-9a-f]{40}$/.test(evm)) return evm;
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw)) return raw;
  return "";
}

export async function savePhoenixWallet(file: PhoenixWalletFile): Promise<StoredWallet> {
  const wallets = await collection<StoredWallet>(WALLETS);
  const stored: StoredWallet = { ...file, createdAt: new Date(), notified: false };
  await wallets.insertOne(stored);
  return stored;
}

export async function latestWallets(limit = 5): Promise<StoredWallet[]> {
  const wallets = await collection<StoredWallet>(WALLETS);
  return wallets.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(limit).toArray();
}

async function collection<T extends { [key: string]: unknown }>(name: string): Promise<Collection<T>> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI missing");
  if (!client) {
    client = new MongoClient(uri);
    await client.connect();
  }
  return client.db().collection<T>(name);
}

function requiredAddress(value: unknown, name: string): string {
  const address = String(value ?? "").trim();
  if (!address) throw new Error(`${name} address missing`);
  return address;
}
