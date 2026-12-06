# Phoenix

L'utilisateur connecte le wallet qu'il a déjà, puis appuie sur un bouton. Phoenix crée une nouvelle adresse Ethereum. Cette adresse reçoit partout. L'ancien wallet ne possède pas sa clé et ne peut pas la dépenser. L'envoi se fait depuis cette page, en ETH seulement.

## Démarrage

```bash
npm install
npm test
npm start
```

Le bureau est sur [http://127.0.0.1:5173](http://127.0.0.1:5173). L'API est sur [http://127.0.0.1:8787](http://127.0.0.1:8787).

```bash
npm run demo
```

affiche le refus de l'approbation illimitée et l'acceptation du transfert co-signé.

## Bibliothèque

`packages/phoenix-sdk` est le moteur utilisé par le bureau et par l'API. Licence MIT. Cryptographie : [@noble/post-quantum](https://github.com/paulmillr/noble-post-quantum) (ML-DSA / FIPS 204, SLH-DSA / FIPS 205).

```ts
import { evaluatePolicy, generateShieldKey, signHybrid } from "phoenix-sdk";
```

Le détail des fonctions est dans `packages/phoenix-sdk/README.md`.

## API

| Route | Rôle |
| --- | --- |
| `GET /v1/health` | Présence du service |
| `GET /v1/fees` | Barème par service exécuté |
| `POST /v1/demo` | Les deux opérations de référence |
| `POST /v1/policy/evaluate` | Jugement d'une transaction |
| `POST /v1/verify/hybrid` | Vérification d'une co-signature |

Le champ `collected` vaut `false` : cette démo ne prélève rien. Il n'y a pas de token. Un prix n'existe que pour une vérification, une opération protégée, un appel d'API ou l'usage du réseau.

## Ce que la version 0.1 fait

Ethereum et les autres chaînes EVM, connexion wallet injectée, signatures ML-DSA-65, ML-DSA-87 et SLH-DSA-SHA2-128f, analyse des appels ERC-20 courants, politique partagée avec le contrat de référence, journal chaîné, SDK et API.

Bitcoin n'est pas couvert : une clé Bitcoin copiée signe en dehors de tout contrat Phoenix.

## Ce qui reste à auditer

Les signatures post-quantiques ne sont pas une garantie absolue. L'implémentation noble, la conservation des clés dans le navigateur et les hypothèses des schémas FIPS doivent être auditées avant tout usage réel. Le contrat `contracts/PhoenixPolicyAccount.sol` est une référence, pas un déploiement.
