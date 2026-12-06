import { useEffect, useState } from "react";

export interface StandardWallet {
  name: string;
  icon?: string;
  chains: readonly string[];
  accounts: readonly { address: string }[];
  features: {
    "standard:connect"?: {
      connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly { address: string }[] }>;
    };
    "standard:disconnect"?: {
      disconnect: () => Promise<void>;
    };
  };
}

export function useStandardWallets(): StandardWallet[] {
  const [wallets, setWallets] = useState<StandardWallet[]>([]);

  useEffect(() => {
    const found = new Map<string, StandardWallet>();

    function add(wallet: StandardWallet) {
      if (!wallet.chains.some((chain) => chain.startsWith("solana:"))) return;
      found.set(wallet.name, wallet);
      setWallets([...found.values()]);
    }

    function onRegister(event: Event) {
      const registerWallet = (event as CustomEvent<(api: { register: (wallet: StandardWallet) => void }) => void>).detail;
      if (typeof registerWallet === "function") registerWallet({ register: add });
    }

    window.addEventListener("wallet-standard:register-wallet", onRegister);
    window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register: add } }));
    return () => window.removeEventListener("wallet-standard:register-wallet", onRegister);
  }, []);

  return wallets;
}
