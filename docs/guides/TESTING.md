# Tests

Quelle commande lancer, et où vit quoi. La grille complète des niveaux T0 à T3 est dans
`.claude/commands/test-tiers.md` ; les conventions d'écriture sont dans `.claude/rules/tests.md`,
`tests_patterns.md`, `tests_integration.md` (Python) et `frontend_testing.md` (interface).

## Lancer

| Quand | Commande |
|---|---|
| Un fichier Python | `node scripts/getPythonPath.js -m pytest tests/<fichier>.py` |
| Un fichier d'interface | `npx vitest run src/<fichier>.test.ts --reporter=dot`, depuis `frontend/` |
| Types et style de l'interface | `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` |
| Style et types Python | `npm run lint:python` et `npm run typecheck:python` |
| Avant une PR | `npm run test:premerge` |
| Un parcours complet, sans modèle payant | `npm run test:e2e:scene -- e2e/<spec>.spec.ts` |
| Tout, comme la CI sur `main` (avant un déploiement) | `npm run test:ci:local` |

## Tests Python (`tests/`)

L'arborescence suit celle du code. Les marqueurs sont déclarés dans `pytest.ini` :

| Marqueur | Sens |
|---|---|
| `unit` | données fabriquées, rien de réel |
| `integration` | vraies données du projet (GDD, fichiers) |
| `slow` | exclu de la suite des PR (`-m "not slow"`) |
| `p0` à `p3` | priorité ; les `p0` font la suite de fumée |

Les tests d'intégration ne nomment jamais une fiche précise du GDD : elle peut être renommée dans
Notion. Ils prennent la première disponible.

`pytest --durations=10` montre les plus lents.

## Tests d'interface (`frontend/src/`)

Vitest et React Testing Library. `GraphCanvas.virtualization.test.tsx`, trop lourd, ne tourne qu'avec `VITEST_FULL=1`
(`npm --prefix frontend run test:full`).

Le passage entre écran étroit et large se décide en JavaScript, pas seulement en CSS : il se teste
donc ici (`src/hooks/useNarrowInlineSize.test.tsx`, `src/components/scene/shell/`). Voir
[responsive-ui.md](../architecture/responsive-ui.md).

## Tests de bout en bout (`e2e/`)

| Suite | Ce qu'elle lance |
|---|---|
| `npm run test:e2e:scene` | toutes les specs contre un vrai serveur au modèle factice, ports 4343 et 3300 ; jouée par la CI |
| `npm run test:e2e:smoke` | les specs marquées `@smoke` |
| `npm run test:e2e:auth` | connexion et session invitée |
| `npm run test:e2e:pwa` | build de production, manifeste et service worker, port 4173 ; absente de `test:e2e:verify` |
| `npm run test:e2e:llm` | contrôle de la clé et du budget réels : [e2e-llm.md](../troubleshooting/e2e-llm.md) |
