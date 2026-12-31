---
description: Tests Frontend — Vitest, React Testing Library, Playwright, workflow de test automatique, tout bug ou problème lié à l'interface, aux boutons, aux écrans, aux formulaires, etc.
paths:
  - "frontend/**/*.test.{ts,tsx}"
  - "frontend/src/test/**"
  - "e2e/**/*.ts"
  - "playwright.config.ts"
  - "frontend/vitest.config.ts"
---
- Tu es autonome pour les tests frontend via l'outil browser. Tu peux te connecter avec le login admin et le mot de passe admin123.
- **Tests unitaires**: Vitest + React Testing Library dans `frontend/src/test/` et `frontend/src/**/*.test.ts`. Tests rapides, isolation complète, mocks pour API. Tests de parsing dans `frontend/src/utils/promptSections.test.ts`.
- **`npm test` dans `frontend/`** = **`vitest run` rapide** (exclut les fichiers d’intégration lourds listés dans `frontend/vitest.config.ts`). **`npm run test:full`** = suite complète (comme la CI). Le watch = **`npm run test:watch`** (ne se termine pas).
- **Exécution depuis un agent Cursor** : grille T0–T3 → **`.claude/commands/test-tiers.md`** ; politique Vitest (filtres, interdits, PowerShell) → **`.claude/rules/workflow.md`**. Ici : patterns de tests, pas la procédure d’orchestration.
- **Tests E2E**: Playwright dans `e2e/`. Tests critiques (auth, navigation, génération), nécessite serveurs lancés. L'environnement E2E est complet (clé API, budget, GDD, etc.) ; tous les tests E2E sont censés passer. Specs avec LLM : voir `docs/troubleshooting/e2e-llm.md` pour preflight et dépannage. Post-mortem : `docs/troubleshooting/post-mortem-e2e-llm.md`.
- **E2E graphe — navigation et comptage** : app prête = `openApp` (Accueil des scènes) ; vue Graphe d'un document = `gotoSceneGraphAndWaitForDocument` (`e2e/helpers.ts`). `.react-flow__node` ne compte que les nœuds **rendus** (`onlyRenderVisibleElements`) : après un `focusNode`, la vue zoome sur un nœud et les autres sortent du DOM. Pour un total, lire `window.__graphViewStoreE2E.getState().reactFlowInstance.getNodes()` (cf. `graph-node-accept-reject.spec.ts`), ou le document persisté via l'API.
- **E2E en local : jamais contre `npm run dev`.** `reuseExistingServer` réutilise tout serveur déjà sur :4243/:3000 ; celui de `npm run dev` a l'auth active, donc chaque seed `request.put/post` sans Bearer prend un **401 « Token manquant »** — symptôme trompeur, vécu en septembre 2026 (deux agents bloqués dessus). Arrêter le dev server (`npm run dev:stop`) et laisser Playwright démarrer les siens (`DISABLE_AUTH=true`, voir `webServer`). Pour enchaîner plusieurs lots sans redémarrer l'API à chaque fichier, lancer une fois un serveur avec **exactement** les variables de `webServer`.
- **Lots e2e en parallèle** : `E2E_API_PORT=4344 E2E_WEB_PORT=3301 node scripts/e2e-dummy-llm.cjs e2e/x.spec.ts --output=tmp/e2e-out-x`, une paire de ports et un dossier par lot. `vite.config.ts` donne un cache à chaque port, sinon Vite refuse le second serveur. Ne pas modifier le frontend pendant ce temps. Les lots partagent `data/` : les specs qui changent le quota (`cost-governance`, `settings`, `scene-opening`) vont dans un même lot, celles qui changent l'apparence (`scene-contrast`, `scene-accessibility`, `scene-ambiance`, `scene-appearance`) dans un autre, sinon l'une défait le réglage de l'autre.
- **Une spec joue en CI par défaut** : `test:e2e:scene` ne liste rien, il joue tout `e2e/` au modèle factice (sauf les exceptions nommées dans `playwright.config.ts`). 25 specs n'avaient aucun job jusqu'au 2026-12-25 parce que la liste était tenue à la main. Pas de `test.skip` quand une condition manque : la spec pose elle-même ce dont elle a besoin (quota, modèle, document), sinon elle se tait au lieu d'échouer.
- **Un toast se cherche par `toastText`** (`e2e/helpers/toast.ts`) : un `getByText` nu trouve aussi sa copie lue par `Announcer`.
- **Fixtures e2e : ids valides au schéma Unity** (`START`, `END`, `node-…`). Le seed (`PUT`, mode draft) accepte `n-cf`, mais l'autosave valide en mode `export` : il échoue, et l'app **auto-sélectionne le premier nœud en erreur** — la sélection et la vue changent sous le test, qui échoue loin de la cause.
- **Budget e2e = budget réel du poste.** `data/cost_budgets.json` (ignoré par git) est celui du compte `admin` local : toute spec qui modifie le quota le restaure à sa valeur **exacte** d'avant, dans un `finally` (cf. `cost-governance.spec.ts`). Un quota laissé à 0,001 $ bloque toute génération suivante.
- **Remplir le store d'une scène (Vitest)** : `loadScene(document, id)` (`testFixtures/loadScene.ts`) l'ouvre par la voie de l'app, `api/documents` simulé ; `openScene({ nodes, edges })` pose des cartes toutes faites. Pas d'action de store réservée aux tests.
- **Formulaires (react-hook-form) + Playwright** : `page.fill()` met à jour le DOM mais RHF peut ne pas mettre à jour son store interne (il écoute le `change` natif). Pour vérifier la persistance après save : soit blur explicite (Tab ou clic canvas) avant de déclencher la sauvegarde, soit asserter via API (GET du fichier sauvegardé) plutôt que via reload de la page.
- **Mocks de store et sélecteurs.** Un store remplacé par `mockReturnValue` ignore le
  sélecteur et renvoie l'objet entier : simuler le store par une fonction qui applique
  le sélecteur (`mockImplementation((selector) => selector(state))`).
- **Seed E2E (PUT document)** : en cas de 409 (optimistic locking), réessayer le PUT avec la `revision` renvoyée dans le corps de la réponse jusqu'à succès. Convention utilisée dans `e2e/documents-layout-adr008.spec.ts`.
- **Vérifications automatiques après modification frontend**:
  1. Typecheck : `cd frontend && npm run typecheck` (`tsc --noEmit`, fichiers de test inclus) — **le seul** contrôle de types du dépôt. ⚠️ `npm run build` = `vite build` : esbuild transpile sans vérifier les types, il ne détecte **aucune** erreur TS ; Vitest non plus. C'est ainsi que 119 erreurs se sont accumulées avant l'ajout du job CI.
  2. Lint check : `cd frontend && npm run lint` (détecte erreurs de code)
  3. Build check : `cd frontend && npm run build` (bundling, assets, PWA — **pas** les types)
  4. Tests unitaires : commandes et contraintes agent → **`workflow.md`**. En local humain : `cd frontend && npm test` ou rapports JSON selon scripts du `package.json`.
  5. Tests E2E : `npm run test:e2e` (si serveurs lancés, tests critiques)
- **Script automatisé**: `.\scripts\test-frontend.ps1` (build + lint + tests unitaires), `.\scripts\test-frontend.ps1 -E2E` (inclut E2E).
- **Navigateur intégré** (`mcp__Claude_Browser__*`) : inspection visuelle, console, requêtes réseau, après `preview_start {name: "dialogue-generator-dev"}` — voir « Preuve UI » dans `.claude/rules/workflow.md`.
- **Quand tester**:
  - Après modification composants : build + lint + tests unitaires
  - Avant commit : `.\scripts\test-frontend.ps1` ou `npm run test:frontend`
  - Pour tests E2E : s'assurer que `npm run dev` est lancé, puis `npm run test:e2e`
- **Commandes**:
  - `npm run test:frontend:vitest` : Vitest **rapide**, reporter JSON → `tmp/vitest-report.json`
  - `npm run test:frontend:vitest:full` : Vitest **complet** (CI) → `tmp/vitest-report-full.json`
  - `npm run test:frontend:vitest:summary` : lit `tmp/vitest-report.json` (rapide)
  - `npm run test:frontend` : Build + lint + tests unitaires frontend (script PowerShell automatisé)
  - `npm run test:e2e` : Tests E2E Playwright
  - `npm run test:all` : Backend + frontend (unitaires uniquement)

## Anti-patterns à éviter absolument

### Tests vacueux via garde optionnelle
```typescript
// ❌ INTERDIT — si querySelector retourne null, le bloc entier est skipé
//    le test "passe" sans rien vérifier
const el = container.querySelector('input[type="checkbox"]')
if (el) {
  await user.click(el)
  expect(mock).toHaveBeenCalled()  // jamais atteint si el est null
}

// ✅ CORRECT — assertion explicite avant l'usage
const el = screen.getByRole('checkbox')  // lève une erreur si absent
await user.click(el)
expect(mock).toHaveBeenCalled()
```

### Sélecteur DOM fragile via `closest('div')?.querySelector()`
`getByText('X').closest('div')` retourne le premier div **ancêtre**, pas le conteneur item. Si la checkbox est **sibling** de ce div (pas enfant), `querySelector` ne la trouve pas.
```typescript
// ❌ FRAGILE — closest('div') peut ne pas être le bon conteneur
screen.getByText('Nom').closest('div')?.querySelector('input[type="checkbox"]')

// ✅ ROBUSTE — utiliser getByRole ou remonter d'un niveau
screen.getByRole('checkbox')                              // si unique dans le scope
screen.getByLabelText('Sélectionner Nom')                 // si aria-label présent
getByText('Nom').closest('div')?.parentElement?.querySelector('input[type="checkbox"]')  // si nécessaire
```

### useCallback avec closure périmée (store Zustand)
```typescript
// ❌ STALE — selections est capturé au dernier render, jamais mis à jour
const fn = useCallback(() => {
  doSomethingWith(selections)  // périmé si selections a changé sans re-render
}, [setSuggestions])           // selections absent des dépendances

// ✅ useRef toujours à jour
const selectionsRef = useRef(selections)
selectionsRef.current = selections  // mis à jour à chaque render
const fn = useCallback(() => {
  doSomethingWith(selectionsRef.current)  // toujours frais
}, [])
```

### Hooks de mesure DOM (`useNarrowInlineSize`, `useViewportMode`) en RTL/jsdom

`useNarrowInlineSize` mesure un nœud via `ResizeObserver` + `readLayoutWidthPx` (parent walker `style.width`). En jsdom :

1. **`offsetWidth` / `clientWidth` valent souvent 0** — le hook retombe sur `style.width` en px (ou % remontée aux parents).
2. **Le `ResizeObserver` vit dans un effet**, pas dans la callback ref (refonte UI 2026). La callback ref ne fait que poser le nœud en state ; c'est un `useLayoutEffect` qui branche l'observateur. Sous `React.StrictMode`, un RO créé dans la callback ref serait déconnecté par le cleanup du démontage simulé et **jamais recréé** — les callback refs ne sont pas ré-invoquées — laissant le hook aveugle après le premier paint. Le montage tardif (onglet, drawer) reste couvert. Cf. `frontend/src/hooks/useNarrowInlineSize.test.tsx` et `.claude/rules/ui_redesign_2026.md`.
3. **`waitFor` long** : si un test attend encore un élément narrow sans que le nœud mesuré ne soit jamais monté ou sans largeur explicite en `style`, vérifier le wiring du test avant de suspecter le hook.

**Patterns de test** :

- **Vrai hook + wrapper dimensionné** : utile pour l'intégration (conteneur `width: 480` / `1440` : le composant se monte et l'effet mesure).
- **Mock du hook** : reste valide pour **accélérer** les suites lourdes ou isoler un composant qui n’a pas besoin de sa page ; utiliser `vi.mock('../../hooks/useNarrowInlineSize', …)` avec des seuils cohérents (`GRAPH_CANVAS_COMFORT_MIN_WIDTH_PX`, etc.).

**Attention** : combiner `useViewportMode` (`window.innerWidth`) et `useNarrowInlineSize` sans fixer **à la fois** le viewport jsdom et les `style.width` pertinents peut rester fragile — préférer un mock ciblé si le test n’a pas vocation à couvrir la mesure.

## Diagnostic d'un test Vitest qui semble "bloqué"

Symptôme : `npx vitest run` tourne plusieurs minutes sans output ni progression. Méthode de tri rapide :

1. **Vérifier le coût de startup** — sur Windows, le pipeline Vitest (Vite + jsdom + setupFiles) prend **20–40 s** sur un fichier moyen au 1er run (cache froid). En dessous, c'est probablement le démarrage. **Ne pas tuer** avant 60 s sur un fichier non-lourd, 2 min sur un fichier de `GraphEditor` complet.
2. **Cibler un fichier minimal** — au lieu de `vitest run -t "pattern"` qui transforme **tous** les fichiers du projet pour matcher, lancer `vitest run path/to/specific.test.tsx --reporter=dot`. Diff de temps typique : 1–5 s vs 30–120 s.
3. **Vérifier la cause d'un `waitFor` long** — si le test attend un élément qui dépend d'un state piloté par un hook DOM (mesure, ResizeObserver, IntersectionObserver, viewport), c'est probablement la cause. Voir section précédente sur `useNarrowInlineSize`.
4. **`Out-String -Width 200`** sur Windows PowerShell — sans ça, la sortie de `node.exe` peut être tronquée ou bufférisée et donner l'impression d'un blocage muet.

Outils :
- `npx vitest run <file> --reporter=dot` : reporter compact, idéal en agent.
- `npx vitest run <file> --reporter=verbose --testTimeout=10000` : timeout par test à 10 s pour forcer un échec rapide.
- `npx vitest list <pattern>` : lister les tests sans les exécuter (utile pour vérifier qu'un nom matche bien).
