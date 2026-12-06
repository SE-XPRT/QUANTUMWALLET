import { QueryClient } from "@tanstack/react-query";
import { createConfig, http } from "wagmi";
import { bsc, mainnet, polygon } from "wagmi/chains";
import {
  baseAccount,
  coinbaseWallet,
  gemini,
  injected,
  metaMask,
} from "wagmi/connectors";

export const queryClient = new QueryClient();

export const wagmiConfig = createConfig({
  chains: [mainnet, bsc, polygon],
  connectors: [
    injected({ shimDisconnect: true }),
    metaMask({ dappMetadata: { name: "Phoenix" } }),
    coinbaseWallet({ appName: "Phoenix" }),
    baseAccount({ appName: "Phoenix" }),
    gemini({ appMetadata: { name: "Phoenix", url: "http://127.0.0.1" } }),
  ],
  transports: {
    [mainnet.id]: http(),
    [bsc.id]: http(),
    [polygon.id]: http(),
  },
  ssr: false,
});
