export type FeeService = "verification" | "protected-operation" | "network" | "api" | "integration";

export interface FeeQuote {
  service: FeeService;
  units: number;
  wei: string | null;
  label: string;
  collected: false;
  note: string;
}

const SCHEDULE: Record<FeeService, { wei: bigint | null; label: string }> = {
  verification: { wei: 200_000_000_000_000n, label: "Vérification cryptographique" },
  "protected-operation": { wei: 500_000_000_000_000n, label: "Opération protégée" },
  network: { wei: 100_000_000_000_000n, label: "Usage du réseau de vérification" },
  api: { wei: 150_000_000_000_000n, label: "Appel d'API de vérification" },
  integration: { wei: null, label: "Intégration technique, devis selon le service fourni" },
};

const NOTE =
  "Le protocole ne facture que lorsqu'un service est exécuté. Ce bureau ne prélève rien. Aucun token n'est requis.";

export function quoteFee(service: FeeService, units = 1): FeeQuote {
  if (!Number.isInteger(units) || units < 1) throw new Error("Nombre d'unités invalide");
  const row = SCHEDULE[service];
  return {
    service,
    units,
    wei: row.wei === null ? null : (row.wei * BigInt(units)).toString(),
    label: row.label,
    collected: false,
    note: NOTE,
  };
}

export function listFees(): FeeQuote[] {
  return (Object.keys(SCHEDULE) as FeeService[]).map((service) => quoteFee(service));
}
