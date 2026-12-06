# phoenix-sdk

Bibliothèque TypeScript, licence MIT, pour ajouter une couche Phoenix à un wallet EVM existant.

Phoenix ne reçoit pas les fonds et ne connaît pas la clé privée du wallet. `evaluatePolicy` distingue les deux architectures :

- `mode: "verify-only"` — une opération interdite devient une alerte. La clé native peut toujours signer.
- `mode: "smart-account"` — la même opération est un refus, celui que `PhoenixPolicyAccount` appliquerait aux fonds qu'il détient.

## Installation

Dans ce dépôt, le bureau et l'API importent le source. Après `npm run build:sdk`, le paquet émet `dist/`.

```bash
npm install phoenix-sdk
```

Dépendances cryptographiques : `@noble/post-quantum`, `@noble/hashes`, `@noble/curves`.

## Wallet multi-réseaux

```ts
import { createPhoenixWallet } from "phoenix-sdk";

const wallet = createPhoenixWallet();
wallet.addresses.evm;      // ETH, BNB et les autres EVM
wallet.addresses.solana;   // m/44'/501'/0'/0'
wallet.addresses.bitcoin;  // bc1…, BIP84
wallet.shield.algorithm;   // ML-DSA-65, dérivée de la même phrase
```

La clé ML-DSA est post-quantique. Les adresses restent les adresses natives de chaque réseau : ETH, BNB, Solana et Bitcoin ne vérifient pas encore une signature ML-DSA. Dans Phoenix, un envoi EVM est refusé si cette signature ne passe pas.

## Co-signature

```ts
import { generateShieldKey, signHybrid, verifyHybrid, wipe } from "phoenix-sdk";

const key = generateShieldKey("ML-DSA-65");
const operation = {
  chainId: 1,
  from: "0x2222222222222222222222222222222222222222",
  to: "0x1111111111111111111111111111111111111111",
  valueWei: 200_000_000_000_000_000n,
  data: "0x",
};

const signature = signHybrid(key, operation);
verifyHybrid(signature, operation).pqValid; // true
verifyHybrid(signature, { ...operation, chainId: 8453 }).pqValid; // false
wipe(key.secretKey);
```

`ML-DSA-87` (FIPS 204) et `SLH-DSA-SHA2-128f` (FIPS 205) sont disponibles. Le contexte de domaine est `PHOENIX-V1`.

## Politique

```ts
import { evaluatePolicy, REFERENCE_POLICY } from "phoenix-sdk";

const decision = evaluatePolicy(operation, {
  ...REFERENCE_POLICY,
  mode: "smart-account",
}, { pqCoSigned: true });

decision.userOutcome;   // "authorized" | "warned" | "blocked"
decision.revertReason;  // même nom que l'erreur du contrat de référence
decision.enforceable;   // false en vérification seule
```

Refus de référence : `PolicyUnlimitedApproval`, `PolicyOperatorApproval`, `PolicyAllowlist`, `PolicyValueCap`, `PolicyPqRequired`, `PolicyUnknownCall`.

## Identité, coffre, journal, barème

- `bindIdentityMessage`, `signIdentity`, `verifyWalletSignature` lient une adresse de wallet à une clé publique post-quantique.
- `sealSecretKey` / `openSecretKey` chiffrent la clé secrète avec PBKDF2-SHA-256 et AES-GCM. Ce coffre navigateur n'est pas un module matériel.
- `appendAuditLog` / `verifyAuditLog` enchaînent des empreintes. Une ligne modifiée casse la vérification.
- `quoteFee` décrit un prix par service. `collected` vaut toujours `false` dans cette version. Aucun token n'est défini.

## Limite

```ts
import { PROTOCOL_LIMIT } from "phoenix-sdk";
```

Une couche externe ne peut pas annuler la capacité de signature d'une clé native copiée. Pour bloquer une dépense, la règle doit être dans le compte qui détient les fonds.
