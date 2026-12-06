import type { ProtectionMode } from "./policy.js";

export interface RecoveryPlan {
  guardian: string;
  delaySeconds: number;
}

export function describeRecovery(plan: RecoveryPlan, mode: ProtectionMode): { enforceable: boolean; summary: string } {
  if (!/^0x[0-9a-fA-F]{40}$/.test(plan.guardian)) {
    return {
      enforceable: false,
      summary: "Indiquez une adresse gardienne. Sans elle, aucun délai de récupération n'est défini.",
    };
  }
  const delay = delayLabel(plan.delaySeconds);
  if (mode === "verify-only") {
    return {
      enforceable: false,
      summary: `Le plan désigne ${plan.guardian} après ${delay}, mais un wallet classique ne peut pas être gelé par PHOENIX. Le délai ne s'applique que dans le compte intelligent.`,
    };
  }
  return {
    enforceable: true,
    summary: `Le gardien ${plan.guardian} peut lancer une récupération après ${delay}. Le propriétaire peut annuler pendant ce délai. Élargir la liste ou le plafond exige aussi ce gardien. Les fonds restés sur la clé native sont hors de ce mécanisme.`,
  };
}

function delayLabel(seconds: number): string {
  if (seconds > 0 && seconds % 3600 === 0) {
    const hours = seconds / 3600;
    return hours === 1 ? "1 heure" : `${hours} heures`;
  }
  return `${seconds} secondes`;
}
