# CLAUDE.md

Fichier d'instructions canonique du dépôt. `AGENTS.md` n'est qu'un pointeur vers celui-ci.

DialogueGenerator est une app React + FastAPI de génération de dialogues RPG via LLM. Pas de base de données ni de Docker — toutes les données sont fichiers (JSON dans `data/`).

## Règles toujours actives

Ces dix-là n'ont **pas** de `paths:` : elles se déclenchent sur une **action** — pousser,
ouvrir une PR, déléguer, répondre — et aucun chemin de fichier ne les ferait apparaître au
bon moment. Les imports ci-dessous ne font que fixer leur ordre de priorité ; le chargement
lui-même vient de `.claude/rules/`.

@.claude/rules/application_role.md
@.claude/rules/agentivity.md
@.claude/rules/interaction_style.md
@.claude/rules/shell_discipline.md
@.claude/rules/meta_agent.md
@.claude/rules/env.md
@.claude/rules/branching.md
@.claude/rules/git_commit.md
@.claude/rules/ci_before_push.md
@.claude/rules/workflow.md

## Routage des règles conditionnelles

Ces règles portent un `paths:` et **se chargent toutes seules** quand un fichier
correspondant est lu — c'est le mécanisme natif de `.claude/rules/`. Le tableau reste un
index de lecture pour l'humain, et un moyen d'aller chercher une règle **avant** d'ouvrir le
premier fichier. Voir `.claude/rules/claude_harness_authoring.md`.

| Tu touches à… | Règle chargée |
|---|---|
| `api/**/*.py` (routers, schemas) | `.claude/rules/backend_api.md` |
| `api/schemas/**`, validation Unity, erreurs inline graphe | `.claude/rules/api_validation_errors.md` |
| `frontend/**` (général) | `.claude/rules/frontend.md` |
| **Refonte UI 2026** — tout écran de la maquette (1c, 2a–2e), branche `refonte-ui-2026` | `.claude/rules/ui_redesign_2026.md` — ⚠️ **lire le HTML de `docs/design/refonte-ui-2026/` avant de coder** |
| **Refonte « Scène »** (validée 2026-11-20, **Epic 20 prioritaire**) — scène, vue Script, graphe à texte, barre d'état, ambiance, discussion avec l'IA | `.claude/rules/ui_refonte_scene.md` — remplace la maquette 2026 écran par écran ; lire `docs/design/refonte-scene/README.md` avant de coder |
| `frontend/**/*.{ts,tsx,css}` — layout, mobile, tactile | `.claude/rules/responsive_frontend.md` + skill `dialogue-frontend` |
| `frontend/src/components/graph/**`, `graphStore.ts`, `*Slice.ts` | `.claude/rules/graph_editor.md` |
| `testNodeSync.ts`, `TestNode.tsx` | `.claude/rules/testnode_sync.md` |
| `usePromptPreview.ts`, `StructuredPromptView.tsx` | `.claude/rules/prompt_structure.md` |
| `authStore.ts`, `components/auth/**`, `App.tsx`, `e2e/auth*` | `.claude/rules/guest_first_auth.md` |
| `core/llm/**`, `constants.py`, `llm_config.json`, `factories/**` | `.claude/rules/llm.md` + skill `llm-model-update` |
| `models/dialogue_structure/**`, `unity_dialogue_generation_service.py` | `.claude/rules/unity_dialogue_generation.md` + `.claude/rules/structured_output.md` |
| GDD sur disque, loaders, shards, cache, fingerprints | `.claude/rules/gdd_paths.md` |
| `context_field_detector`, `context_organizer`, `ContextFieldSelector` | `.claude/rules/field_classification.md` |
| `services/notion_api_client.py`, `notion_import_service.py` | `.claude/rules/notion_gdd_content_fetch.md` |
| `services/gdd_notion_sync*.py`, `data/gdd_notion_sync/settings.json` | `.claude/rules/gdd_notion_sync_builder.md` |
| `services/game_systems_*.py`, `mechanics_systems.py`, systems frontend | `.claude/rules/game_systems_integration.md` |
| `tests/**/*.py` | `.claude/rules/tests.md` + `.claude/rules/tests_patterns.md` |
| `tests/**/*integration*.py`, `test_*_real*.py` | `.claude/rules/tests_integration.md` |
| Tests frontend (Vitest, RTL, Playwright), tout bug UI | `.claude/rules/frontend_testing.md` |
| Appeler l'API au lieu de réimplémenter | `.claude/rules/api_usage.md` + skill `api-runbook` |
| Déployer, nginx, systemd, `.env` prod | `.claude/rules/deployment.md` |
| Bump de version, tag, canvas versions | `.claude/rules/app_versioning.md` + skill `prod-release` |
| Logs, archivage, rotation, consultation API | `.claude/rules/logging.md` |
| Flags de verbosité, diagnostic | `.claude/rules/debugging.md` |
| N'importe quel `**/*.py` — imports, types, architecture | `.claude/rules/python.md` |
| `.claude/agents/**` — déléguer, revue multi-agents | `.claude/rules/subagents.md` |
| `.claude/**/*.md` — écrire une règle / skill / commande | `.claude/rules/claude_harness_authoring.md` |
| `.github/workflows/**` — CI, merge `data/`, relais `workflow_dispatch` | `.claude/rules/github_automation.md` |

## Services

| Service | Port | Commande |
|---------|------|----------|
| Backend FastAPI | 4243 | `npm run start:api` (ou `.venv/bin/python -m api.main` avec `API_PORT=4243 RELOAD=true`) |
| Frontend Vite | 3000 | `cd frontend && npx vite --host 0.0.0.0 --port 3000` |

Les deux ensemble : `npm run dev` (via `node scripts/dev.js`).

## Tests — niveaux T0–T3

Grille complète : **`/test-tiers`**. Obligations agents et protocole Vitest : `.claude/rules/workflow.md`.

- **Backend** : `npm run test:backend:smoke` (T0) · `test:backend:fast` (T2) · `test:backend:full` (T3)
- **Agrégat T0** : `npm run test:smoke` · **T2** : `npm run test:premerge`
- **E2E** : `npm run test:e2e:smoke` (fumée) · `npm run test:e2e:verify` (complet) · `npm run test:e2e:pwa` (PWA, non inclus dans verify)
- **Lint frontend** : `npm --prefix frontend run lint` — baseline **zéro erreur**
- **Typecheck frontend** : `npm --prefix frontend run typecheck` (`tsc --noEmit`) — baseline **zéro erreur**, tests inclus. Ni `vite build` (esbuild, transpile seul) ni Vitest ne vérifient les types : c'est le seul garde-fou. Même job CI que l'ESLint.

**Quelle gate selon la cible** — détail : `.claude/rules/branching.md`.

Une seule branche longue, `main`, non protégée sur GitHub (choix assumé) : tout y entre par PR, par convention ; plus de `dev` depuis le 2026-10-29.

| Moment | Attendu |
|---|---|
| Ouvrir une PR vers `main` (**`/pr`**) | **T2** (`npm run test:premerge`, ~7 min) vert avant d'ouvrir + typecheck si le frontend bouge. La CI rejoue T2 et ajoute les e2e. |
| Fusionner | CI de la PR verte ; `ci.yml` rejoue **T3** sur le push `main` |
| Déployer | **T3** local complet — `.claude/rules/ci_before_push.md` |

**Exécuter les tests, pas seulement les suggérer.** Ne jamais annoncer « vert » sans sortie de commande. Quand on te demande de corriger un test, **relance-le après le correctif** et montre la preuve.

**Preuve UI** : pour tout flux utilisateur, une preuve complète exige aussi `npm run dev` + vérification navigateur — pas seulement les tests.

## Appeler l'API

Pour **sync GDD**, **contexte**, **documents**, **graphe** ou toute action backend : **appelle l'API REST**, ne réimplémente pas la logique dans des scripts jetables.

1. **Cookbook d'abord** : `.claude/skills/api-runbook/references/cookbook.md` — si la tâche y figure, **exécute immédiatement** (pas de recherche de code, pas de curl).
2. Invocation unique : `npm run api:invoke -- -Method … -Path …`
3. Sync personnages (Uresaïr, Valkazer…) : health → `POST /api/v1/gdd-notion-sync/sync?category_file=Personnages.json` → `GET …/status` — **3 commandes max**.
4. Commande `/api-runbook` · subagent **`api-operator`**.

## Subagents

Spécialistes dans `.claude/agents/`. Invocables via l'outil `Agent` avec leur `subagent_type`.

| Subagent | Rôle |
|----------|------|
| `api-operator` | Exécute les appels REST (sync, contexte, health) |
| `api-contracts-reviewer` | Dérive schémas / routers / client frontend |
| `graph-editor-reviewer` | Slices Zustand, React Flow, stale closures |
| `llm-pipeline-reviewer` | Streaming SSE, gouvernance des coûts, clients LLM |
| `context-gdd-reviewer` | Cache GDD, pipeline contexte, budget tokens |
| `security-reviewer` | Auth, JWT, secrets, CORS |
| `backend-services-reviewer` | Couche `services/`, sync Notion, export Unity |
| `test-coverage-reviewer` | Trous de couverture pytest + Vitest |
| `playwright-e2e-specialist` | Lance et corrige les specs `e2e/` |
| `transcript-history-researcher` | Fouille les sessions passées (Claude + archive Cursor) |

**Seuil** : **≤ 3 subagents** → autonomie, aucune confirmation. **> 3** → annoncer et demander un feu vert court avant de lancer.

**Revue globale** (« full review », « holistic », « tout le codebase ») → **7 reviewers en parallèle** dans un seul message, puis synthèse : commande **`/full-review`**. Au-dessus du seuil, donc : proposer la commande et attendre — sauf si l'utilisateur a tapé `/full-review` lui-même, ce qui vaut confirmation. Un seul agent qui « fait les sept » n'est pas équivalent.

**E2E en parallèle** → `/playwright-e2e-parallel`. Chaque enfant reçoit des **chemins de specs explicites** ; jamais `npx playwright test` nu.

## BMAD

Deux générations cohabitent (état au 2026-11-26) :

| Source | Version | Ce qu'on en utilise |
|---|---|---|
| Plugins utilisateur `bmad-method` et `bmad-toolbox` | 6.13.0-next | **`bmad-build`** : coder une story d'un seul tenant (spec, approbation, implémentation, revue, `sprint-status`). Aussi `bmad-spec`, `bmad-walkthrough`, `bmad-review`. |
| Installation classique `_bmad/` + `.claude/skills/bmad-*` | 6.10.1-next.20 | Les autres modules (TEA, BMB, CIS, WDS, `bmad-loop`) et **`bmad-dev-auto`**, que lance la boucle |

- **Story d'epic → `bmad-build`.** `bmad-create-story` puis `bmad-dev-story` sont l'ancien cycle : la 6.13 les a retirés, ne plus les recommander. Le catalogue `_bmad/_config/bmad-help.csv` (lu par `/bmad-help`) les donne encore comme parcours obligatoire de la phase 4 : l'ignorer sur ce point.
- **`_bmad/scripts/`** vient du `setup` 6.13 (`render_skill.py`, dont dépend `bmad-build`) ; les skills 6.10 fonctionnent avec (vérifié le 2026-11-26). ⚠️ Sous Windows, `setup.py` 6.13.0-next échoue en `WinError 183` (`replace_dir` renomme `_bmad` vers un dossier que `mkdtemp` vient de créer) : le relancer via un lanceur qui retire ce dossier avant le renommage.
- Boucle **avec suivi en direct** : skill **`/loop-stories [N]`** (Claude Desktop, une session par story, `bmad-build`, vérification et fusion par la conversation cheffe ; journal dans le `.git` commun).
- Boucle non supervisée : **bmad-loop** (`--epic N` filtre sur le préfixe : il saute les stories 18-x rangées dans le bloc epic-20) (`bmad-loop run`, `bmad-loop tui`, préflight `bmad-loop validate`). Config : `.bmad-loop/policy.toml` (gitignoré, à copier dans un worktree). Prérequis : `psmux` **3.4.0 ou plus** (0.13.2 refuse 3.3.8), `pwsh` 7.3+ et le CLI `claude`. Les hooks de `.claude/settings.json` appellent `bmad-loop.exe relay` par **chemin absolu** (écrit par `bmad-loop init`, à relancer sur une autre machine). Le worktree doit être **propre**. La boucle cherche son skill de dev dans **`.claude/skills/`** (`bmad-build-auto`, sinon `bmad-dev-auto`) : le plugin ne la concerne pas.

⚠️ Ne jamais écrire à la main sous `_bmad/` : l'installeur BMAD en est propriétaire et régénère tout. Les surcharges durables vont dans `_bmad/custom/` (un fichier `<nom-du-skill>.toml` par skill surchargé). Epic 20 : `bmad-build.toml`, `bmad-dev-auto.toml` et `bmad-create-story.toml` chargent la même règle `ui_refonte_scene.md`.

**Brownfield** : le dépôt a déjà ~259 fichiers pytest, ~231 Vitest et 20 specs Playwright. La contrainte « ne pas regénérer de tests déjà couverts » est injectée via `_bmad/custom/bmad-testarch-automate.toml` (`persistent_facts`) — elle remplace l'ancienne règle `tea_automate_brownfield.md`, devenue caduque quand les workflows TEA sont passés en skills.

## Caveats non évidents

- **`.env`** : copier depuis `.env.example`. Requis pour JWT et config. Credentials seed : `admin` / `admin123` (ou `ADMIN_PASSWORD`).
- **Auth guest-first** : l'UI démarre en session guest (`POST /api/v1/auth/guest`) sans JWT valide ; bouton Connexion → `/login`. **Pas** de bypass Vite. Défaut applicatif `DISABLE_AUTH=false`. Pytest force `true` via `tests/conftest.py`. Prod : `ENVIRONMENT=production` + `SecurityConfig.validate_config()` refuse `disable_auth`.
- **Pas de clé LLM requise** pour le dev de base : sans `OPENAI_API_KEY`, le backend utilise `DummyLLMClient`.
- **Codebase Windows-first** : beaucoup de scripts npm passent par PowerShell (`scripts/*.ps1`). Sous Linux, utiliser les équivalents Node (`node scripts/dev.js`, `node scripts/getPythonPath.js -m pytest tests/`).
- **`python` en PATH requis sous Linux** : `sudo ln -sf /usr/bin/python3 /usr/local/bin/python`. Et installer `python3.12-venv` avant de créer le venv.
- **SDK mistralai** : le code fait `from mistralai import Mistral`, qui exige mistralai **v1.x** (testé 1.12.4). La v2.x casse cet import. Épingler `mistralai>=1.10.0,<2.0.0`.
- **Suite Vitest complète lente** : 10+ min sur VM contrainte. Préférer les runs ciblés ou `npm run test:frontend:quick`.
- **Notion — corps de page complet** : toute lecture du texte d'une page passe par `NotionAPIClient.get_page_content` (markdown API prioritaire, repli blocs). Ne pas dupliquer un export « full body » basé uniquement sur `blocks/.../children`.
- **Historique Cursor** : le dépôt a migré de Cursor vers Claude Code. Les transcripts Cursor (l'essentiel de l'historique diagnostic) restent sous `%USERPROFILE%\.cursor\projects\f-Projets-DialogueGenerator\agent-transcripts\` — voir le subagent `transcript-history-researcher`.

## Préférences utilisateur apprises

- **Jamais de Ctrl+S ni de bouton « Sauvegarder »** (principe produit, 2026-11-11) : tout ce que l'auteur écrit se sauvegarde seul, au fil de la saisie et au changement de dialogue, de section ou de page, sans dialogue d'avertissement. L'état s'affiche en mono (« ENREGISTRÉ · 11:24 »). Là où l'écriture est impossible (invité, lecture seule), l'interface le dit au lieu de laisser éditer pour rien.
- Ne jamais déléguer à l'API ou au LLM un comportement frontend déterministe ; si l'utilisateur a choisi une option et déclenche une génération IA, la connexion parent→nœud est la responsabilité du front, pas une suggestion d'API.
- Exiger des **logs d'exécution** avant de proposer un correctif de bug ; ne jamais spéculer à partir du code seul.
- Préférer des correctifs SOLID/KISS petits et ciblés plutôt qu'accumuler des gardes défensives issues de plusieurs hypothèses ; **revenir en arrière** sur le code d'une hypothèse rejetée avant d'en poursuivre une autre.
- Créer un test de régression pour tout correctif non trivial, surtout en gestion d'état.
- Pas de commentaires qui narrent ce que fait le code ; un commentaire explique une intention ou une contrainte non évidente.
- Quand un test préexistant échoue, **vérifier si la feature testée a été retirée silencieusement** avant de déclarer le test obsolète ; restaurer la feature si elle a toujours sa place.
- Gros refactors de composants en deux passes : d'abord extraire la logique en hooks, puis extraire les blocs JSX en composants enfants.
- Ne pas exiger une validation UI manuelle après chaque user story ; une validation par lot / fin d'epic suffit sauf demande contraire.
- La preuve E2E finale, ce sont les parcours UI (écrans, clics, libellés) ; les tests API sont un filet de sécurité, pas le « done » produit.
- Questions pré-implémentation : français simple, options concrètes ; jargon technique en annexe courte si nécessaire.
- Captures d'écran proactives (sans qu'on demande) à la clôture de la dernière US d'une epic et après correctifs d'une revue de code externe de PR — protocole dans `.claude/rules/workflow.md` (Preuve UI) et le skill personnel `milestone-screenshots`.

## Faits techniques appris

- **Flush du formulaire de nœud** : utiliser `mergeNodeFormIntoStoreData()` (dialogue : `mergeDialogueNodeFormIntoStoreData()`) au lieu d'un spread `{ ...nodeData, ...formValues }` lors du flush de `NodeEditorPanel` au changement de sélection — le spread écrase `choices[N].targetNode` écrit par `connectNodes` et casse la liaison d'arête.
- **Autosave du graphe (v1.9.3)** : brouillon (`validationMode: 'draft'`), l'export Unity garde la validation stricte. Quitter la scène enregistre au démontage de `GraphEditor` (`saveGraphOnUnmount`, 20.27 lot B). 409 → révision serveur adoptée et une seule relance ; 4xx déterministe → relance à la modification suivante seulement ; `mustExist` dès que le document a été lu ou écrit (supprimé ⇒ 404, jamais recréé). Le retour du PUT ne remet jamais dans le store la copie envoyée si l'auteur a écrit entre-temps (`savedDocument`) : vécu en 18.7, « + Réponse » repartait de ce document en retard et effaçait la réponse tapée pendant l'envoi. Graphe et onglet Édition se préviennent via `graphViewStore.documentSaved`.
- **Jobs batch FR87/FR88** : persistés dans `data/batch_jobs/*.json` (gitignoré) ; après redémarrage un job en cours devient `interrupted`, la reprise ne refait que les parents restants. Suppose **un seul worker** gunicorn (`gunicorn.conf.py`).
- **Worktrees d'agents** : leurs `node_modules`/`.venv` sont des jonctions vers le dépôt principal. Avant `git worktree remove`, retirer chaque jonction avec `cmd /c rmdir <jonction>` (supprime le lien, pas la cible) — une suppression récursive pourrait suivre la jonction et vider les vraies dépendances.
- **Annuler dans un champ = undo du store** (story 18.4) : tout champ dont le texte vit dans le store du graphe porte `data-store-undo` ; CTRL+Z / CTRL+Y / CTRL+MAJ+Z y passent par les raccourcis de `useGraphToolbar` (seul applicateur) et l'undo natif est bloqué. Depuis 18.7, `NodeEditorPanel` n'a plus de tel champ (aucun texte de réplique ne s'y écrit) : un champ à saisie différée qui en porterait un devrait pousser sa saisie avant l'undo. Chaque undo/redo pose `historyAnnouncement`, lu par `GraphHistoryAnnouncer` (région `status`). Nouveau champ d'écriture du graphe sans l'attribut = l'undo natif diverge du store.
- **Glisser = `markDirty` au lâcher** : les frames du glisser posent la position avec `skipMarkDirty` ; au lâcher, `updateNodePosition` voit une position inchangée et ne marque rien. `onNodeDragStop` doit donc marquer lui-même (vécu le 2026-11-18 : aucun glisser de nœud seul n'était sauvegardé, l'en-tête affichait pourtant « ENREGISTRÉ »).
- **Journal local de reprise** (story 20.28, `utils/graphJournal.ts`, IndexedDB v2) : une entrée par document, écrite depuis `buildSavePayload` (la même fonction que le PUT) au départ de chaque `saveDialogue` **et**, depuis 20.27 lot B, par `store/graphJournalWriter.ts` : toute saisie non acquittée y est copiée au plus 150 ms après la frappe (pas de report pendant la rafale) et aussitôt à `visibilitychange: hidden` et `pagehide`, sauf si l'enregistrement a déjà copié le même instantané (`isJournaled`). Sans lui, une frappe faite pendant un PUT en vol, ou dans la fenêtre d'autosave, se perdait onglet fermé (preuve : `journalBeforeNetwork.test.ts`). Effacée à l'acquittement du document et du layout ; toujours rien dans `markDirty` (l'écrivain est un abonnement au store, installé une fois dans `graphStore.ts`). À l'ouverture, une entrée différente de l'état chargé ouvre `JournalRecoveryBanner` (Reprendre / Écarter), jamais de reprise silencieuse ; tant qu'il attend, l'autosave n'écrit ni n'acquitte le journal. IndexedDB refusé → `useJournalAvailability` faux, indicateur `HORS LIGNE — NON ENREGISTRÉ`. Tout champ ajouté au PUT doit passer par `buildSavePayload` (test d'inventaire `journalRecovery.test.ts`).
- **Disposition et tracé des fils (v1.12.0)** : `calculateDagreLayout` ignore dans le calcul des rangs les **renvois** (`findReturnEdges` : cible déjà atteinte plus haut et suivie d'au moins 3 nœuds — « retour au dialogue principal ») et les cibles absentes du canvas (`END`) ; après dagre, `normalizeTestBarsAfterLayout` laisse les barres de test dans la rangée de leurs frères. Les fils ne suivent pas les points de dagre : `StableLabelSmoothStepEdge` choisit le coude (`centerX`/`centerY` de `getSmoothStepPath`) hors des nœuds via `utils/edgeRouting.ts`. Voknir : 8 922 → 5 825 px de haut, 27 → 0 fil sous un nœud.
- **Réplique affichée = `DialogueLineText`** (`components/shared/`) : narration `*…*` en italique grisé, chaque passage narration/parole à la ligne, partout en lecture (cartes, inspecteur, panneau IA, visionneuse, playthrough, options). Les champs d'édition gardent le texte brut. L'estimation de hauteur de dagre compte les mêmes lignes. Découpage : `utils/dialogueLineBlocks.ts` (`parseDialogueLine`, blocs positionnés en UTF-16, aller-retour exact) ; un `*` non fermé reste du texte, d'où `formatNodeLinePreview` qui referme la didascalie coupée par sa troncature.
- **`via_choice_index: null`** : Pydantic sérialise `None` en `null`. Côté front, seul un entier désigne un choix (`normalizedConn`, `connectNodes`) ; tester `!== undefined` laissait passer `null` et « Générer la suite » d'une feuille créait une arête de choix fantôme au lieu de `nextNode` (vécu le 2026-11-19).
- **Flux de connexion à la génération** : réponse API → `connectNodes(parentId, newId, targetChoiceIndex, 'choice')` dans `generationSlice` → `choices[N].targetNode` posé dans `edgeSlice` → le flush de `NodeEditorPanel` doit préserver ce champ.
- **Stale closure React** : dans un `useCallback`, ne jamais capturer des valeurs de store qui changent entre les renders. Utiliser `useRef(value)` (mis à jour à chaque render) pour lire la valeur **courante** à l'appel sans recréer le callback. Ex. `selectionsRef.current` dans `fetchAndSetSuggestions` de `ContextSelector`.
- **Vue Script et graphe masqué** (story 20.6) : dans une scène, `GraphEditor` reste **monté** hors vue Graphe (`scene-graph-pane` en `display: none`) — c'est lui qui charge, enregistre et porte ↶ ↷ et « Actions ▾ » ; ses raccourcis de canvas sont coupés (`canvasHidden`, `deleteKeyCode` nul, P). Le canvas masqué garde les demandes de `focusNode` et les sert une fois affiché ; `SceneShell` ne bascule en Graphe que sur une demande explicite (`graphViewStore.requestRevealGraph` : CTRL+CLIC du Script, palette, PROBLÈMES), jamais sur un `focusNode` seul (erreur d'enregistrement). TAB n'a le sens « suite vide suivante » qu'en Script, sans contrôle focalisé.
- **Cartes de texte de la scène** (story 20.7) : seule la vue Graphe d'une scène dessine les cartes de 360 px (`TextCardNode`, flux gauche → droite, liens sans étiquette) ; la section Graphe de `/` garde `DialogueNode` en haut → bas, et `/graph-editor(/:id)` n'est plus qu'une redirection vers `/scene?scene=<id>&vue=graphe` (lot B). Chrome de la scène (lot B) : barrette « 100 % · ÉCRIRE », carte « CARTE · n RÉPLIQUES », lentille TEXTE · TECHNIQUE (touche L, active depuis 20.9 lot B : vue technique au seul palier « écrire », popover « Mécaniques de la réplique » sur ENTRÉE / POSE), aide de gestes dans la barre d'état ; au palier « situer », cadre « ▲ JAMAIS ATTEINTES — n » calculé dans le front (`utils/unreachedGroups.ts`). Depuis 18.5b, la réplique s'écrit **dans la carte** (palier « écrire », un clic = curseur) et dans le bloc du Script ; depuis 18.6, le texte des réponses aussi (`DialogueChoiceField`, store `updateChoiceText`, clé `choiceKeyOf`, une étape d'undo par réponse ; dans le Script, un clic dans le texte n'y suit pas la réponse). Ajouter et supprimer une réponse ne se fait plus que là (18.6 lot B) : « + Réponse » (`addChoice`, `choiceId` au premier index libre, la première réponse reprend `nextNode`) et le bouton de 24 px au survol (`removeChoice`, test et issues retirés, la suite reste détachée), toast « Annuler » qui ne défait que si la suppression est encore au sommet de la pile (`useChoiceGestures`). Depuis 18.7, locuteur et titre s'écrivent dans l'en-tête de la carte et du bloc (`DialogueSpeakerField`, `DialogueTitleField`, sur `InSituLineField`), qui reste la zone qui se glisse : d3-drag avale le `click` au moindre pixel de mouvement, `InSituLineField` le rejoue si la carte n'a pas été glissée. `NodeEditorPanel` et l'onglet Éditer (avec une scène) montrent tous ces textes en lecture seule avec « Écrire dans la scène », sans ajout ni suppression, et aucun flush du panneau n'écrit `line`, `speaker`, `title` ni `choices[].text`, ni ne recrée une réponse : il part de la liste du store (A14, `mergeNodeEditorForm.ts`). Un ajustement automatique de la vue (chargement, `pendingFitView`) ne se joue plus si la vue a bougé depuis le précédent ou si un `focusNode` a été servi (`GraphCanvas`, `GraphCanvas.loadFit.test.tsx`). Depuis 20.8 (lot A), les 4 issues d'un test sont des sorties de la réponse : les barres restent dans le store mais aucune n'est dessinée sur les cartes (`utils/textCardGraph.ts`), « À ÉCRIRE » ouvre le panneau de génération avec la réponse choisie, un lien lointain s'arrête dans la gouttière sur « → TITRE », et `graphToDocument` lit les `test*Node` dans la réponse (`END` conservé). Depuis 20.8 lot B, « À ÉCRIRE » d'une ligne d'issue n'écrit qu'elle (`target_outcome`, 1 appel), et une réponse sans test peut finir exprès (`intendedEnd`, puce « ■ FIN », hors comptes, TAB et lots, retirée de toute copie d'export ; relier la réponse l'efface). Chemin Script ↔ Graphe : une seule source, `scriptPathStore` ; ALT+2 sélectionne la dernière réplique lue, ALT+1 fait défiler le Script jusqu'à la carte sélectionnée, en gardant le chemin lu s'il y passe, sinon le plus court (`shortestScriptPaths`) (`SceneShell.switchView`) ; « aller à » ne touche pas au chemin. Positions des cartes sous `nodesLR` du layout, celles du graphe historique sous `nodes` : deux vues, un seul document. « Disposer ▾ » en scène : « De gauche à droite » ou « De haut en bas (ordre d'avant) », résultat toujours sous `nodesLR`, direction sous `nodesLRDirection` (absente = LR), que suivent générations et placements ; un nœud sans position sous la clé de la vue ouverte (créé dans l'autre) se pose à côté de son parent. Détail et écart ADR-007 du glisser : `.claude/rules/graph_editor.md`.
- **Vue Jouer** (story 20.24 lot A, ALT+3) : la partie n'est qu'une suite de pas (`store/playStore.ts`, par scène, en mémoire de session : l'aller-retour la reprend, R la recommence), rejouée depuis l'ouverture à chaque rendu par `replayPlaythrough` (`utils/playthroughReplay.ts`, sur `scenarioPlaythroughEngine`). Un test fige le score du moment dans son pas ; l'issue suit le calcul (sans dé) sauf si le pas est `forced`, et forcer tronque la suite. Chaque changement recopie le chemin joué dans `scriptPathStore` (« Continuer » n'y entre pas) ; rien n'est écrit dans le document. Un pas devenu invalide après une édition ailleurs tronque la partie (`replaceSteps`). Touches lues sur `event.code` (AZERTY), hors champ de texte. Lot B (moteur) : à l'entrée d'une réplique, son `consequences.flag` passe à vrai (la case du rail l'emporte à la même position) et sa `visibilityConditions` qui échoue est signalée, jamais bloquante ; respect et influence se cumulent par locuteur (`relations`, base éditable `playStore.relationBase`) ; les traits du PJ (départ = base Notion « Axes de caractère » via `GET /api/v1/gdd-fiches/trait-axes/{entryId}` et `utils/traitAxes.ts`, puis `playStore.traits`) ne verrouillent que les choix de la réplique courante — le moteur ne les vérifie que si on les lui passe (`ctx.traits`), donc pas le rejeu des pas passés. Lot C : la surimpression plein écran (`components/graph/playthrough/`) est retirée ; P, « Jouer » de la barre du graphe et « Preview scénario » posent `graphViewStore.requestPlayView()`, servi par `SceneShell` (vue Jouer) ou, dans la section Graphe de `/`, par `ScenePlayRedirect` (vers `/scene?…&vue=jouer`). Les réglages du rail (réputation, effort, flags compteur/énumération via `utils/playFlagKinds.ts`, issue imposée, effacement de l'historique) ne sont jamais des pas : rangés par position (nombre de pas au moment du réglage), ils tombent quand on revient avant. J = `playPathTo` (plus court chemin, issue imposée sur un test), une réplique jamais atteinte devient le début (`startNodeId`, R le retire) ; G = `onOpenInGraph`. Au téléphone (`compact`, < 768 px) : ni rail ni outils de barre, choix épinglés en bas, cibles de 44 px, barre d'état « PARTIE · N'ÉCRIT RIEN DANS LA SCÈNE ».
- **Clavier de la scène** (story 18.9, lots A et B) : une carte est **un seul arrêt de TAB** (le nœud React Flow, classe `dg-text-card`) ; ses lectures et boutons sont en `tabIndex=-1`. ENTRÉE ou ESPACE sur la carte (capture du conteneur de `GraphCanvas`, avant React Flow) : `enterTextCard` (`components/graph/enterTextCard.ts`) sélectionne la carte seule, zoome à 100 % sous 75 % (au-dessus, recentre une carte qui n'est pas entière dans la vue) et pose `requestNodeEdit` (invité : sélection seule) ; ÉCHAP sur la carte désélectionne sans perdre le focus. Dans la carte et le bloc du Script, TAB suit la chaîne `fieldChain.ts` (`data-field-chain` sur l'hôte, `data-chain-stop` sur chaque arrêt, ouverture par l'événement DOM `dg-chain-open`) ; aux bouts : carte suivante du flux / retour à la carte, ou suite vide suivante dans le Script. Une carte qui a un champ ouvert ou une demande d'édition reste au palier « écrire » quel que soit le zoom. Toute création manuelle en scène passe par `enterCreatedTextCard`. Anneau : token `focus.ring`, `:focus-visible`, et sur un champ seulement s'il a été ouvert au clavier (`utils/inputModality.ts`, `data-focus-ring`). Lot B : TAB / MAJ+TAB sur la carte (même capture) suivent l'ordre du flux, calculé à la touche sur `reactFlowInstance.getNodes()/getEdges()` (`utils/cardFlowOrder.ts` : rang `breadthFirstDepths` depuis `START`, puis y, ou x en `TB`, puis id) ; `components/graph/cardTabOrder.ts` amène la carte en vue sans zoom (`bringCardIntoView`, extrait d'`enterTextCard`), réessaie le focus quelques images (une carte hors vue n'est pas dans le DOM), sort vers l'élément voisin de la page hors des couches `.react-flow__nodes/__edges/__edgelabel-renderer`. `onFocusCapture` de `GraphCanvas` redirige un focus clavier venu d'hors du bloc vers la carte d'entrée (dernière focalisée, sinon sélectionnée, sinon `START` ou dernière du flux) ; jamais au clic ni sur un champ. En scène, `edgesFocusable` faux et « → TITRE » en `tabIndex=-1`.
- **Accueil des scènes** (story 20.26 lot A, `SceneHome`) : le listing `GET /unity-dialogues` calcule sur le JSON déjà parsé `excerpt`, `pending_count`, `open_slot_count`, `empty_choice_count` (`services/unity_dialogue_search_fields.py`, miroir `scriptCounters`, attendus partagés `tests/fixtures/scene_list_aggregates.json`) et lit `cast` dans la fiche (`read_scene_sheet`, `null` sans fiche → `speakers`). « REPRENDRE » lit `localStorage` `ui.sceneResume` (`utils/sceneResume.ts`), écrit seulement par `SceneResumeRecorder` tant qu'une scène est chargée (chemin, fin de lecture, vue, départ) ; jamais dans le document. Lot B : barre « Filtrer et trier » (`SceneHomeFilterBar`, filtrage pur `sceneHomeFilters.ts`), filtres en mémoire de session (`store/sceneHomeStore.ts`, survivent à l'aller-retour dans une scène), tri gardé sous `dialogueGenerator.sceneHomeSort` avec le même comparateur que la liste des dialogues (`compareDialogueListEntries`) ; la recherche passe si le texte local **ou** `GET /unity-dialogues/search` trouve la scène ; pied « n SUR N AFFICHÉES » remonté de `SceneHome` à `SceneStatusBar` par `SceneShell`. Lot C : fonctions de l'ancienne liste des dialogues par un seul hook, `useDialogueBatchActions` (sélection, lot, collections), et `DialogueBatchDialogs`, partagés par `SceneHome` et `UnityDialogueList` ; sélection en mémoire du composant, « Tout sélectionner » = scènes affichées, une scène sortie du listing quitte la sélection ; collections gérées depuis le menu Collection de la barre de filtres (`CollectionFormDialog`, `CollectionDeleteDialog`) ; « ouvrir » d'un rapport de validation = `setPendingValidationFocus` puis la scène ; `/unity-dialogues` redirige vers `/scene` (`replace`). Invité : ni case, ni barre, ni écriture de collection.
- **Réglages** (story 20.27 lot A, `components/settings/`) : écran `/reglages?section=modeles|notion|raccourcis|compte` (section absente ou inconnue → `modeles`), seul point d'entrée des liens `settingsHref` (`settingsModel.ts`) : CTRL+, (scène, `/`, Fiches), classeur, colonne Fiches, palette, en-tête de `/`, « réglages du budget » ; le graphe ouvert s'enregistre au démontage de `GraphEditor` (lot B, ci-dessous). La modale Options n'existe plus. Le quota s'enregistre seul (`BudgetSettings`, 800 ms après la dernière frappe valide, au blur et au démontage) ; état remonté à la barre d'état (`settingsSaveLabel`). Invité : ni entrée ni CTRL+, ; par l'URL, seul Raccourcis se lit.
- **Profils d'auteur** (story 20.27 lot B, `components/profiles/`) : écran `/profils?section=voix|templates` dans la coque des Réglages (voix : `VoiceEditor` qui s'enregistre seul ; templates : `PresetSelector mode="manage"`). `TemplateEditorModal` s'enregistre seul partout (plus d'Enregistrer ni d'Annuler, « Fermer »). Quitter une scène, par n'importe quelle sortie, enregistre au démontage de `GraphEditor` (`useDialogueLoader` → `saveGraphOnUnmount`, après le PUT en vol) : aucune garde lien par lien, `useOpenSettings` ne fait que naviguer. Versions d'un template : une par séance d'écriture (`VERSION_COALESCE_SECONDS`, 10 min, `services/template_service.py`), sinon les enregistrements automatiques évinçaient les dix versions gardées ; une restauration s'archive toujours.
- **Réglages de génération des scènes** (story 20.27 lot C) : règles du jeu, prompt système (vide = celui du serveur), nombre de réponses (libre ou plafonné 0–8) et longueur maximale (AUTO ou 100–128 000) vivent dans Réglages › Modèles et budget (`SceneGenerationSettings`, store `sceneGenerationSettingsStore`, préférence de compte `generation.scene_generation`, copie locale `dialogueGenerator.sceneGeneration.v1`). Toute requête du graphe (suite, test, lot, régénération, estimation, aperçu du tiroir, dont la clé de relance les inclut) les prend dans `graphGenerationSettings` / `currentGraphGenerationSettings` ; le plafond d'un appel passe par `withCallMaxChoices` ; inventaire `graphGeneration.settingsInventory.test.ts` (front) et `tests/api/test_graph_generation_settings.py` (serveur, expand-tree compris). Serveur : `GraphGenerationSettings` porte les quatre champs, `max_completion_tokens` sert de complétion à `estimate-cost` et `prompt-preview`, les issues de test respectent le plafond, le lieu de la fiche est rangé en région + sous-lieu (`place_scene_selections`, expand-tree compris). ⚠️ La longueur passe par `apply_max_completion_tokens` : `FallbackLLMClient` (chaîne de repli, le client réel) porte un `max_tokens` qu'il pose sur chaque client de la chaîne ; sans lui, le réglage était ignoré en production alors que les tests sur `MagicMock` passaient. La page Générer garde ses propres contrôles jusqu'à 20.11. Brouillon du panneau IA (instructions, plafond, panneau ouvert) : `aiPanelDraftStore`, par dialogue, en mémoire de session ; « réglages du budget » ne perd plus la frappe, une génération réussie l'efface.
- **Communication inter-composants du graphe** : via `useGraphViewStore` (store Zustand typé), **pas** d'événements `window` globaux. Tous les `CustomEvent` ont été migrés.
- **Mutations de graphe** : `nodeSlice` et `edgeSlice` passent par `runGraphTransaction()` (undo/sync/dirty cohérents). `layoutSlice` garde sa propre logique.
- **Découpage GraphEditor** : le JSX vit dans `frontend/src/components/graph/` — `GraphEditorHeader` (toolbar), `GraphValidationPanel`, `DialogueCostModal`, `GraphExportFormatDialog`. `GraphEditorHeader` appelle `useGraphStore()` en interne pour éviter le prop drilling.
- **Prompt de génération du graphe** (`generate-node`, régénération, lot, expand-tree) : même construction que « Générer » — `GraphPromptContextFactory` (`services/graph_prompt_context.py`) résout une fois par requête le contexte GDD (`ContextBuilder`) et les catalogues, puis `PromptEngine` enveloppe chaque corps d'appel (historique + consigne). `estimate-cost` mesure ce même prompt (~12–13 k tokens/nœud au budget contexte par défaut, contre ~1 k avant le 2026-11-18). Le chemin ancêtre suit aussi les issues de test (`test*Node`) : `services/dialogue_path_context.py` et son miroir `frontend/src/utils/dialoguePathContext.ts` doivent rester alignés.
- **PJ/PNJ d'une génération du graphe = ceux de la fiche de scène** (story 20.4) : le panneau de contexte est global et garde la scène de « Générer » (vécu le 2026-11-19 : Voknir prolongé avec PNJ = Uresaïr, PJ = L'Éthérée), il n'entre plus dans les générations du graphe. `buildSceneGeneration` (`frontend/src/utils/sceneSheet.ts`) fait parler le locuteur du nœud parent s'il est un PNJ de la fiche, sinon le premier ; PNJ ou PJ absent de la fiche : lu dans le dialogue. Fiches, lieu, brief, tons et profil viennent de la même fiche. Tout nouvel appel de génération du graphe passe par `openSceneGeneration` (`store/slices/sceneSlice.ts`) ou, dans un composant, `useSceneGeneration` (`hooks/useSceneSheet.ts`).
- **Prompt d'une suite dans le graphe** (`generate-node` sans `max_depth`) : pas de beat par profondeur (il imposait un « retournement » à chaque nœud au-delà de 3) mais une consigne de progression ; le reste du dialogue (branches sœurs, `format_dialogue_reference`) est cité avant l'historique ; system prompt = celui de « Générer » (`config/system_prompts/default.txt`). Le dialogue déjà écrit fait foi pour les conventions : PJ en « vous » dans les didascalies, actions *[Vous …]*. Tests : `tests/services/test_graph_continuation_prompt.py`.
- **Emplacements d'un lot et budget** (2026-11-28) : ce qu'un lot écrit se compte à un seul endroit, `services/graph_choice_slots.py` (miroir `frontend/src/utils/graphChoiceLabels.ts`) — un choix testé n'a jamais de `targetNode`, ses issues écrites sont ses champs `test*Node`. Hors lot aussi, « Générer » sur un choix testé ou sa barre de test n'écrit que les issues vides ; s'il n'y en a aucune, 422 avec message et aucun appel (pour réécrire une issue, supprimer son nœud). Le refus de budget (job et tout `generate-node`) porte sur l'estimation d'`estimate-cost` : nœuds à écrire × (prompt complet + réponse). Le forfait du middleware n'est qu'un pré-filtre.
- **Provenance nœud → appel LLM** (2026-11-19) : chaque record d'usage a un `call_id` unique, et `update()` le cible (avant, il écrasait tous les records d'un même `request_id`). Toute nouvelle voie qui crée des nœuds par LLM encadre l'appel de `capture_llm_calls()` **dans sa propre tâche** puis `link_nodes_to_calls(...)` ; le router ouvre `collect_node_provenance()` et annote via `annotate_generated_nodes` (droit d'édition du dialogue exigé). C'est ce lien que lisent coûts par nœud, prompt historique et conversations IA (`/api/v1/ai-conversations`, `docs/architecture/conversations-ia.md`).
- **Export Unity** (bouton dans `GraphEditorHeader`, `useUnityExport`) : `validate-schema` bloquant, puis un dialogue enregistré se sauvegarde par révision et le fichier servi est le rendu serveur `GET /dialogues/{id}/preview-export` (`exportPersistedUnityDocument`, aussi pour « Exporter » de l'aperçu) — même normalisation que l'export par lot ; un graphe neuf passe par `save-and-write`. `exportToUnity` (`persistenceSlice`) n'est que la projection graphe → document, sans normalisation : ne pas la télécharger. Golden des chemins : `tests/fixtures/unity_dialogues/README.md` ; ids `NODE_…` de l'ancien générateur acceptés par le schéma, jamais réécrits.
- **Modèles (v1.11.0, 2026-11-19)** : famille GPT-6.x adressée par rôles (`ModelNames.STANDARD/MID/ECONOMY`) ; `gpt-6.2-astra` retiré du catalogue le 2026-11-19 (migré vers `gpt-6.2-sol` par `LEGACY_MODEL_ID_MAP`, plus de rôle `FLAGSHIP`) ; défaut `gpt-6.2-sol` (jugé 7,3/10 à l'aveugle sur Voknir contre 5,0 pour 5.6 Terra), volume `gpt-6-luna`, repli `gpt-6.2-sol` → `gpt-6-luna` (Mistral : abonnement insuffisant). Jamais `temperature` / `top_p` ; `none` refusé par 6.2 → `low`. Mise à jour : skill `llm-model-update` ; veille hebdomadaire par tâche planifiée (voir `.claude/rules/llm.md`).
- **Game systems FR94** : logique déterministe dans `services/game_systems_{integration,skill_checks,effort,reputation,social_diagnostics}.py` + miroirs `frontend/src/utils/{skillChecks,effortPreview,reputationFr94,socialDiagnostics,previewSimulationLimits}.ts` ; UI `GameSystemsIntegrationPanel`, preview via `graphViewStore.previewGameSystemsState` et `POST /documents/{id}/preview`. Doc : `docs/guides/game-systems-integration.md`. **Reste à faire** : connexion runtime Unity live (`runtime_source.connected`).
- **Templates et profils d'auteur** : **un seul objet réutilisable**. Presets et fiches livrées ont convergé (`services/template_convergence_service.py`, au démarrage, idempotent). Un template n'est qualifié que par son **statut** — `shared` (défaut) ou `private` — et `can_write == can_read` : qui voit peut modifier. Ne pas réintroduire de taxonomie (sections, provenances) : la visibilité est un statut, pas un découpage d'écran. Invité = lecture seule (`.claude/rules/guest_first_auth.md`). Doc : `docs/guides/templates-et-profils-auteur.md`.
