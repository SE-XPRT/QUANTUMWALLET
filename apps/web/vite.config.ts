import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const scure = path.resolve(__dirname, "../../packages/phoenix-sdk/node_modules/@scure");

function sdkScure(): Plugin {
  return {
    name: "sdk-scure",
    resolveId(source, importer) {
      if (!importer?.includes(`${path.sep}phoenix-sdk${path.sep}`)) return null;
      if (source === "@scure/bip32") return path.join(scure, "bip32", "index.js");
      if (source === "@scure/bip39") return path.join(scure, "bip39", "index.js");
      if (source.startsWith("@scure/bip39/")) return path.join(scure, "bip39", source.slice("@scure/bip39/".length));
      return null;
    },
  };
}

export default defineConfig({
  plugins: [react(), sdkScure()],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "phoenix-sdk": path.resolve(__dirname, "../../packages/phoenix-sdk/src/index.ts"),
      react: path.resolve(__dirname, "../../node_modules/react"),
      "react-dom": path.resolve(__dirname, "../../node_modules/react-dom"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/v1": "http://127.0.0.1:8787",
    },
  },
});
