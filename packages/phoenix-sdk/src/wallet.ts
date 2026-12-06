export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}

export interface InjectedWallet {
  name: string;
  provider: Eip1193Provider;
  rdns?: string;
}

export interface WalletSession {
  address: string;
  chainId: number;
  name: InjectedWallet["name"];
}

interface EthereumScope {
  ethereum?: Eip1193Provider & {
    providers?: Eip1193Provider[];
    isMetaMask?: boolean;
    isRabby?: boolean;
    isPhantom?: boolean;
    isTrust?: boolean;
    isTrustWallet?: boolean;
    isCoinbaseWallet?: boolean;
    isBraveWallet?: boolean;
  };
}

interface Eip6963Detail {
  info?: { uuid?: string; name?: string; rdns?: string };
  provider?: Eip1193Provider;
}

export function listInjectedWallets(scope: EthereumScope = globalThis as EthereumScope): InjectedWallet[] {
  const ethereum = scope.ethereum;
  if (!ethereum) return [];
  const providers = ethereum.providers?.length ? ethereum.providers : [ethereum];
  const seen = new Set<Eip1193Provider>();
  const wallets: InjectedWallet[] = [];
  for (const provider of providers) {
    if (seen.has(provider)) continue;
    seen.add(provider);
    wallets.push({ name: walletName(provider), provider });
  }
  return wallets;
}

export function watchInjectedWallets(onChange: (wallets: InjectedWallet[]) => void): () => void {
  const byKey = new Map<string, InjectedWallet>();
  const publish = () => onChange([...byKey.values()]);
  const remember = (wallet: InjectedWallet, key: string) => {
    for (const [existingKey, existing] of byKey) {
      const sameProvider = existing.provider === wallet.provider;
      const sameRdns = Boolean(wallet.rdns && existing.rdns === wallet.rdns);
      const sameName = existing.name === wallet.name && (!existing.rdns || !wallet.rdns);
      if (sameProvider || sameRdns || sameName) {
        if (wallet.rdns) byKey.set(existingKey, wallet);
        return;
      }
    }
    byKey.set(key, wallet);
  };
  const onAnnounce = (event: Event) => {
    const detail = (event as CustomEvent<Eip6963Detail>).detail;
    if (!detail?.provider || !detail.info?.uuid) return;
    remember(
      { name: detail.info.name || "Browser wallet", provider: detail.provider, rdns: detail.info.rdns },
      detail.info.uuid,
    );
    publish();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
  }
  listInjectedWallets().forEach((wallet, index) => remember(wallet, wallet.rdns ?? `legacy-${index}-${wallet.name}`));
  publish();
  return () => {
    if (typeof window !== "undefined") window.removeEventListener("eip6963:announceProvider", onAnnounce);
  };
}

export async function connectInjectedWallet(wallet: InjectedWallet): Promise<WalletSession> {
  const accounts = (await wallet.provider.request({ method: "eth_requestAccounts" })) as string[];
  const address = accounts[0];
  if (!address) throw new Error("The wallet returned no account");
  const chainHex = (await wallet.provider.request({ method: "eth_chainId" })) as string;
  return { address, chainId: Number.parseInt(chainHex, 16), name: wallet.name };
}

export async function lookupCode(provider: Eip1193Provider, address: string): Promise<"eoa" | "contract"> {
  const code = (await provider.request({ method: "eth_getCode", params: [address, "latest"] })) as string;
  return code && code !== "0x" && code !== "0x0" ? "contract" : "eoa";
}

export async function sendTransaction(
  provider: Eip1193Provider,
  tx: { from: string; to: string; valueWei: bigint; data: string },
): Promise<string> {
  const hash = (await provider.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: tx.from,
        to: tx.to,
        value: toQuantity(tx.valueWei),
        data: tx.data,
      },
    ],
  })) as string;
  return hash;
}

export async function personalSign(provider: Eip1193Provider, address: string, messageHex: string): Promise<string> {
  return (await provider.request({
    method: "personal_sign",
    params: [messageHex, address],
  })) as string;
}

function walletName(provider: Eip1193Provider & {
  isRabby?: boolean;
  isPhantom?: boolean;
  isTrust?: boolean;
  isTrustWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isBraveWallet?: boolean;
  isMetaMask?: boolean;
}): string {
  if (provider.isRabby) return "Rabby";
  if (provider.isPhantom) return "Phantom";
  if (provider.isTrust || provider.isTrustWallet) return "Trust";
  if (provider.isCoinbaseWallet) return "Coinbase Wallet";
  if (provider.isBraveWallet) return "Brave Wallet";
  if (provider.isMetaMask) return "MetaMask";
  return "Browser wallet";
}

function toQuantity(value: bigint): string {
  return value === 0n ? "0x0" : "0x" + value.toString(16);
}
