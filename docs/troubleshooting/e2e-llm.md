# E2E avec appels LLM

Tests end-to-end Playwright qui valident le preflight LLM (`e2e-llm-preflight`). Depuis 20.11 lot D, les specs de génération du graphe (`graph-node-accept-reject`, `graph-node-generation`, `write-slot-streaming`, …) simulent les jobs SSE (`e2e/helpers/writeSlotJob.ts`) : aucun appel LLM, aucune clé requise.  
**Environnement E2E** : le projet dispose de tout l'environnement nécessaire pour faire passer la suite E2E (clé API, budget, GDD, etc.). Les tests sont conçus pour passer lorsque cet environnement est en place ; en cas de manque (clé, budget saturé), le preflight échoue tôt avec des messages explicites.

## Prérequis (environnement E2E complet)

- **`.env`** à la racine du projet avec `OPENAI_API_KEY`, ou variable d'environnement équivalente (ex. Windows). C'est le cas en local et en CI lorsque les secrets sont fournis.
- **Budget** utilisable : quota > 0 et pourcentage < 100. Le preflight ajuste automatiquement le quota si besoin (voir ci‑dessous).

## Lancer les serveurs avant les tests (recommandé)

Playwright peut démarrer API et frontend via `webServer`, mais il les arrête à la fin du run. Si un test échoue (ex. timeout), les retries ou tests suivants peuvent voir **ECONNREFUSED** car le serveur n’est plus là. **En tant que dev, tu dois t’assurer que l’environnement répond avant de considérer les E2E terminés.**

**Procédure recommandée :**

1. **Terminal 1** : `npm run dev` (API 4243 + frontend 3000).
2. **Terminal 2** : `npm run test:e2e:llm`.

Ainsi Playwright réutilise les serveurs (`reuseExistingServer: true` hors CI) et ne les tue pas ; les retries et tests suivants ont l’API disponible.

## Commande

```bash
npm run test:e2e -- e2e/e2e-llm-preflight.spec.ts
```

Script dédié (tous les specs `@e2e-llm`) :

```bash
npm run test:e2e:llm
```

Preflight seul (sans appel LLM, rapide) :

```bash
npm run test:e2e:llm:preflight
```

Le spec concerné est tagué `@e2e-llm` : `e2e-llm-preflight`.  
Avec l'environnement complet (clé, budget, etc.), tous les tests E2E sont exécutés. En CI **sans** secrets (ex. PR externes), on peut exclure les specs LLM : `playwright test --grep-invert @e2e-llm`.

## Specs

| Spec | Rôle |
|------|------|
| `e2e/e2e-llm-preflight.spec.ts` | Preflight isolé : health, budget GET, auto-ajustement quota (quota 0 → 50), fail-fast sur mauvais port. Aucun appel LLM. |
| `e2e/graph-node-accept-reject.spec.ts` | Accept/Reject de nœuds générés et « Régénérer » : jobs simulés, plus de LLM (20.11 lot D). |

## Preflight

Avant les tests du spec, un `beforeAll` :

1. **Clé API** : `GET /health/detailed` → check `llm_connectivity`. Si `status !== 'healthy'`, échec avec :
   > E2E LLM : OPENAI_API_KEY manquante. Définir .env à la racine ou la variable d'environnement. Voir docs/troubleshooting/e2e-llm.md.

2. **Budget** : `GET /api/v1/costs/budget`. Si `quota <= 0` ou `percentage >= 100` → `PUT /api/v1/costs/budget` avec `{ quota: 50 }`.  
   Si GET ou PUT échoue → échec avec un message pointant vers ce doc.

L'API doit tourner sur le **port 4243** (aligné avec le proxy Vite en E2E). Playwright configure `API_PORT=4243` et `HEALTH_CHECK_LLM_PING=true` pour le webServer API.

## Specs de génération du graphe (sans LLM)

Les anciennes consignes de cette section (modèle choisi dans le panneau de génération, dialogue fixe « Tunnel vertébral », attente du brouillon local avant rechargement) visaient le panneau `AIGenerationPanel`, retiré en 20.11 lot D. Les specs de génération ouvrent désormais l'emplacement à écrire et rejouent un job simulé (`mockWriteSlotJobs`, `e2e/helpers/writeSlotJob.ts`) : ni modèle, ni clé, ni budget réel. `test:e2e:llm` ne lance plus que le preflight, comme `test:e2e:llm:preflight`.

## Dépannage

| Problème | Vérifications |
|----------|---------------|
| Clé API manquante | `.env` à la racine avec `OPENAI_API_KEY`, ou variable d'environnement. Redémarrer l'API (ou relancer les E2E). |
| Budget bloqué | `data/cost_budgets.json` : `quota > 0`, `percentage < 100`. Le preflight peut forcer `quota: 50` si besoin. |
| API injoignable / ECONNREFUSED | **Lance le serveur avant les tests** : `npm run dev`, puis dans un autre terminal `npm run test:e2e:llm`. L’API doit écouter sur **4243**. Si Playwright a démarré les serveurs et qu’un test a échoué, les retries n’ont plus d’API → relancer les tests avec le serveur déjà up. |

## Références

- `e2e/e2e-llm-preflight.spec.ts` : preflight isolé (health, budget, auto-ajustement, fail-fast port).
- `e2e/graph-node-accept-reject.spec.ts` : accept/reject avec jobs simulés (`e2e/helpers/writeSlotJob.ts`).
- `.cursor/rules/workflow.mdc` : commandes, E2E, venv.
- `.cursor/rules/frontend_testing.mdc` : tests frontend, E2E, LLM.
- `README_API.md` : API REST.
- `docs/troubleshooting/post-mortem-e2e-llm.md` : post-mortem des tests E2E LLM (causes, correctifs, leçons).
