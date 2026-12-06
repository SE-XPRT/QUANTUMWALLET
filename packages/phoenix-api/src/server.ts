import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import {
  SDK_VERSION,
  evaluatePolicy,
  listFees,
  quoteFee,
  runReferenceDemo,
  verifyHybrid,
  type ProtectionMode,
  type SpendPolicy,
  type TransactionRequest,
} from "../../phoenix-sdk/src/index.ts";
import { loadEnv } from "./env.ts";
import { parsePhoenixWallet, savePhoenixWallet } from "./wallets.ts";

loadEnv();

const port = Number(process.env.PORT ?? 8787);

const server = createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  try {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "GET" && url.pathname === "/v1/health") {
      return send(response, 200, {
        name: "phoenix",
        version: SDK_VERSION,
        services: ["verify", "policy", "demo", "fees"],
      });
    }
    if (request.method === "GET" && url.pathname === "/v1/fees") {
      return send(response, 200, { fees: listFees() });
    }
    if (request.method === "POST" && url.pathname === "/v1/demo") {
      const body = await readJson(request);
      const mode = parseMode(body.mode);
      const report = await runReferenceDemo(mode);
      return send(response, 200, {
        mode: report.mode,
        malicious: report.malicious.decision.userOutcome,
        legitimate: report.legitimate.decision.userOutcome,
        pqValid: report.legitimate.pqValid,
        signatureReplaysOnBase: report.legitimate.signatureReplaysOnBase,
        revertReason: report.malicious.decision.revertReason,
        fee: quoteFee("verification"),
      });
    }
    if (request.method === "POST" && url.pathname === "/v1/policy/evaluate") {
      const body = await readJson(request);
      const tx = parseTx(body);
      const policy = parsePolicy(body.policy, parseMode(body.mode));
      const decision = evaluatePolicy(tx, policy, { pqCoSigned: Boolean(body.pqCoSigned) });
      return send(response, 200, {
        ...decision,
        fee: quoteFee("protected-operation"),
      });
    }
    if (request.method === "POST" && url.pathname === "/v1/verify/hybrid") {
      const body = await readJson(request);
      const operation = parseTx(body);
      const result = verifyHybrid(body.bundle, operation);
      return send(response, 200, { ...result, fee: quoteFee("api") });
    }
    if (request.method === "POST" && url.pathname === "/v1/wallets") {
      const file = parsePhoenixWallet(await readJson(request));
      await savePhoenixWallet(file);
      return send(response, 200, { stored: true });
    }
    send(response, 404, { error: "Route inconnue" });
  } catch (error) {
    send(response, 400, { error: error instanceof Error ? error.message : "Requête refusée" });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`PHOENIX API sur http://127.0.0.1:${port}`);
});

function parseMode(value: unknown): ProtectionMode {
  if (value === "verify-only" || value === "smart-account") return value;
  throw new Error("mode attendu : verify-only ou smart-account");
}

function parseTx(body: Record<string, unknown>): TransactionRequest {
  return {
    chainId: Number(body.chainId),
    from: String(body.from),
    to: String(body.to),
    valueWei: BigInt(String(body.valueWei ?? "0")),
    data: String(body.data ?? "0x"),
  };
}

function parsePolicy(value: unknown, mode: ProtectionMode): SpendPolicy {
  const raw = (value ?? {}) as Record<string, unknown>;
  const allowlist = Array.isArray(raw.allowlist) ? raw.allowlist.map(String) : ["0x1111111111111111111111111111111111111111"];
  return {
    version: 1,
    mode,
    allowlist,
    maxValueWei: BigInt(String(raw.maxValueWei ?? "500000000000000000")),
    pqRequiredAboveWei: BigInt(String(raw.pqRequiredAboveWei ?? "100000000000000000")),
    blockUnlimitedApproval: raw.blockUnlimitedApproval !== false,
    blockSetApprovalForAll: raw.blockSetApprovalForAll !== false,
    blockUnknownCalls: raw.blockUnknownCalls !== false,
  };
}

function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) as Record<string, unknown> : {});
      } catch {
        reject(new Error("JSON invalide"));
      }
    });
    request.on("error", reject);
  });
}

function send(response: ServerResponse, status: number, payload: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload, (_key, value) => (typeof value === "bigint" ? value.toString() : value)));
}
