import { runReferenceDemo } from "../packages/phoenix-sdk/src/index.ts";

const blocked = await runReferenceDemo("smart-account");
const warned = await runReferenceDemo("verify-only");

console.log("Compte intelligent");
console.log("  malveillante :", blocked.malicious.decision.userOutcome, blocked.malicious.decision.revertReason);
console.log("  légitime     :", blocked.legitimate.decision.userOutcome, "pq", blocked.legitimate.pqValid);
console.log("Vérification seule");
console.log("  malveillante :", warned.malicious.decision.userOutcome);
console.log("  rejouable sur Base :", blocked.legitimate.signatureReplaysOnBase);
