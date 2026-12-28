# CLAUDE.md

Fichier d'instructions canonique du dépôt. `AGENTS.md` n'est qu'un pointeur vers celui-ci.

DialogueGenerator est une app React + FastAPI de génération de dialogues RPG via LLM. Pas de Docker ni de serveur de base : les scènes sont des fichiers JSON (`Assets/`), le GDD et les réglages des fichiers de `data/`, et une base **SQLite** (`data/app.db`) porte comptes, partages, collections, réglages par compte, conversations et recherche — `.claude/rules/storage.md`.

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

⚠️ Seul l'outil **Read** charge à coup sûr une règle : Grep, Glob et une commande enchaînée ou avec un pipe n'en
chargent aucune, et un fichier créé la reçoit après l'écriture. **Avant de modifier ou de créer un fichier, lire
avec Read un fichier voisin du même thème.**

| Tu touches à… | Règle chargée |
|---|---|
| `api/**/*.py` (routers, schemas) | `.claude/rules/backend_api.md` |
| `services/repositories/**`, base SQLite, migration, nouvel état enregistré | `.claude/rules/storage.md` |
| `api/schemas/**`, validation Unity, erreurs inline graphe | `.claude/rules/api_validation_errors.md` |
| `frontend/**` (général) | `.claude/rules/frontend.md` |
| Tout composant ou style : bouton plein, fenêtre modale, menu, survol, couches, chiffres, espacements, tokens, raccourcis, arbre exponentiel | `.claude/rules/ui_charter.md` |
| **Refonte UI 2026**, remplacée par la refonte Scène ; seul l'écran 2b sert encore | `.claude/rules/ui_redesign_2026.md` — ⚠️ **lire le HTML de `docs/design/refonte-ui-2026/` avant de coder** |
| **Refonte « Scène »** (validée 2026-11-20, **Epic 20 close le 2026-12-23**) — scène, vue Script, graphe à texte, barre d'état, ambiance, discussion avec l'IA | `.claude/rules/ui_refonte_scene.md` — remplace la maquette 2026 écran par écran ; lire `docs/design/refonte-scene/README.md` avant de coder |
| `frontend/**/*.{ts,tsx,css}` — layout, mobile, tactile | `.claude/rules/responsive_frontend.md` + skill `dialogue-frontend` |
| Écrans, coque de la scène, tiroirs, palette, toasts, erreurs d'affichage | `.claude/rules/frontend_shell.md` |
| `frontend/src/components/graph/*` : canvas, vue, sélection, panneaux | `.claude/rules/graph_editor.md` |
| `graphStore.ts`, `*Slice.ts`, document ↔ graphe, undo, nouveau champ d'une réplique | `.claude/rules/graph_store.md` |
| Positions des cartes, « Disposer ▾ », glisser, tracé des fils | `.claude/rules/graph_layout.md` |
| Réponses, issues d'un test, relier et délier, fin voulue | `.claude/rules/graph_links.md` |
| Puces et popovers de mécaniques, lentille Technique | `.claude/rules/scene_mechanics.md` |
| Ouvrir et enregistrer une scène : autosave, conflit et fusion, journal local | `.claude/rules/scene_saving.md` |
| Journal d'édition, versions d'une réplique ou de la scène | `.claude/rules/scene_versions.md` |
| `services/scene_backup_*.py`, Réglages › Sauvegardes | `.claude/rules/scene_backups.md` |
| Cartes de texte du graphe : zones, ports, hauteur, suppression | `.claude/rules/scene_cards.md` |
| Champs écrits sur place (carte et Script), annuler dans un champ | `.claude/rules/scene_fields.md` |
| Clavier de la scène, TAB, focus, anneau | `.claude/rules/scene_keyboard.md` |
| Vue Script, chemin lu, graphe masqué | `.claude/rules/scene_script.md` |
| Vue Jouer (`components/scene/play/**`, `playStore.ts`) | `.claude/rules/scene_play.md` |
| Scène au téléphone ou au doigt | `.claude/rules/scene_mobile.md` |
| Accueil des scènes, listing `unity-dialogues`, anciennes adresses | `.claude/rules/scene_home.md` |
| Réglages, réglages de génération, profils d'auteur, templates, essais A/B | `.claude/rules/settings_profiles_templates.md` |
| `theme/**`, contraste, mode Focus, ambiance, images des fiches | `.claude/rules/appearance_ambiance.md` |
| Import différé d'un écran, rechargement automatique, poids du premier écran | `.claude/rules/frontend_loading.md` |
| Génération dans le graphe : prompt, PJ/PNJ, issues, budget, provenance, diffusion, notes d'intention | `.claude/rules/graph_generation.md` |
| Emplacement à écrire, options d'une réplique, textes payés (`writeSlotStore.ts`) | `.claude/rules/write_slot.md` |
| Lots de génération, tiroir Lot, revue en série, jobs persistés | `.claude/rules/scene_lots.md` |
| CTRL+K, diagnostics Santé, relecture par l'IA, table des raccourcis | `.claude/rules/scene_rewrite_review.md` |
| Discussion, Demander, aide (`ai_conversation*`, `components/help/**`) | `.claude/rules/ai_conversations.md` |
| Fiches du GDD d'une scène : recherche, passages, gardées, écartées, péremption | `.claude/rules/scene_gdd_search.md` |
| Traits, compétences, flags tirés des catalogues ; renommer une mécanique | `.claude/rules/mechanics_catalog.md` |
| Usage des appels LLM, écran `/usage` | `.claude/rules/llm_usage.md` |
| Export Unity | `.claude/rules/unity_export.md` |
| `testNodeSync.ts` | `.claude/rules/testnode_sync.md` |
| `utils/promptSections.ts`, `StructuredPromptView.tsx` | `.claude/rules/prompt_structure.md` |
| `authStore.ts`, `components/auth/**`, `App.tsx`, `e2e/auth*` | `.claude/rules/guest_first_auth.md` |
| `core/llm/**`, `constants.py`, `llm_config.json`, `factories/**` | `.claude/rules/llm.md` + skill `llm-model-update` |
| `models/dialogue_structure/**`, `unity_dialogue_generation_service.py` | `.claude/rules/unity_dialogue_generation.md` + `.claude/rules/structured_output.md` |
| GDD sur disque, loaders, shards, cache, fingerprints | `.claude/rules/gdd_paths.md` |
| `context_field_detector`, `context_organizer`, `ContextFieldSelector` | `.claude/rules/field_classification.md` |
| `services/notion_api_client.py`, `notion_import_service.py` | `.claude/rules/notion_gdd_content_fetch.md` |
| `services/gdd_notion_*.py`, `data/gdd_notion_sync/settings.json` | `.claude/rules/gdd_notion_sync_builder.md` |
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
| `.github/**` — CI, Dependabot, merge `data/`, relais `workflow_dispatch` | `.claude/rules/github_automation.md` |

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
- **E2E** : `npm run test:e2e:smoke` (fumée) · `npm run test:e2e:verify` (complet) · `npm run test:e2e:pwa` (PWA, non inclus dans verify) · `npm run test:e2e:scene` (vrai serveur au modèle factice, ports 4343/3300 ; toutes les specs, une nouvelle y entre seule, joué par la CI en quatre parts ; restent locales `e2e-llm-preflight`, à clé réelle, et `perf-document-load`, une mesure)
- **Lint frontend** : `npm --prefix frontend run lint` — baseline **zéro erreur**
- **Lint Python** : `npm run lint:python` (`ruff.toml` : F et E9, les fautes qui cassent ou qui trompent, et C901, la complexité des fonctions, dont le seuil ne peut que baisser — `.claude/rules/python.md`) — baseline **zéro erreur**, bloquant en CI, premier geste de `test:premerge`
- **Types Python** : `npm run typecheck:python` (mypy, `mypy.ini`, une quinzaine de secondes) — baseline **zéro erreur**, bloquant en CI et dans `test:premerge`
- **Typecheck frontend** : `npm --prefix frontend run typecheck` (`tsc --noEmit`) — baseline **zéro erreur**, tests inclus. Ni `vite build` (transpile seul) ni Vitest ne vérifient les types : c'est le seul garde-fou. Même job CI que l'ESLint.

**Quelle gate selon la cible** — détail : `.claude/rules/branching.md`.

Une seule branche longue, `main`, non protégée sur GitHub (choix assumé) : tout y entre par PR, par convention ; plus de `dev` depuis le 2026-10-29.

| Moment | Attendu |
|---|---|
| Ouvrir une PR vers `main` (**`/pr`**) | **T2** (`npm run test:premerge`, ~11 min) vert avant d'ouvrir + typecheck si le frontend bouge. La CI rejoue T2 et ajoute les e2e. |
| Fusionner | CI de la PR verte ; `ci.yml` rejoue **T3** sur le push `main` |
| Déployer | **T3** local complet — `.claude/rules/ci_before_push.md` |

**Exécuter les tests, pas seulement les suggérer.** Ne jamais annoncer « vert » sans sortie de commande. Quand on te demande de corriger un test, **relance-le après le correctif** et montre la preuve.

**Preuve UI** : pour tout flux utilisateur, une preuve complète exige aussi `npm run dev` + vérification navigateur — pas seulement les tests.

## Appeler l'API

Pour **sync GDD**, **contexte**, **documents**, **graphe** ou toute action backend : **appelle l'API REST**, ne réimplémente pas la logique dans des scripts jetables.

1. **Cookbook d'abord** : `.claude/skills/api-runbook/references/cookbook.md` — si la tâche y figure, **exécute immédiatement** (pas de recherche de code, pas de curl).
2. Invocation unique : `npm run api:invoke -- -Method … -Path …`
3. Sync d'une fiche (Uresaïr, Valkazer…) : `npm run api:invoke -- -Method POST -Path /api/v1/gdd-notion-sync/sync-entity -BodyJson '{"name":"Uresaïr"}'`, une commande par fiche, sans `status`. Jamais `sync?category_file=…` pour une fiche : c'est la base entière.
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

**BMAD 7** depuis le 2026-12-16, outillage et artefacts (migration `migration-1` du même jour, compte rendu : `_bmad-output/migration-v6-v7/migration-v6-v7.md`) :

| Source | Version | Ce qu'on en utilise |
|---|---|---|
| Plugins utilisateur `bmad-core-tools`, `bmad-method`, `bmad-toolsmith` (portée globale) | 7.3.0 | **`bmad-method:bmad-agent-dev`** (Amelia : coder une story, déboguer, simplifier ; `bmad-build` et `bmad-build-auto` sont dépréciés), `bmad-code-review`, `bmad-walkthrough`, `bmad-retrospective`, les agents (Sofia `bmad-agent-po` remplace sprint-planning, create-epics-and-stories, correct-course, spec), `bmad-core-tools:bmad` (aide, setup, doctor, migrate), Toolsmith (remplace BMB) |
| `_bmad/` (scripts partagés, `method/scripts`, config) | 7.3.0 | Écrit par `bmad setup` ; `render_skill.py` est le lanceur de tous les skills 7 |
| `.claude/skills/` du dépôt, installation classique | 6.10.1-next.20 | TEA (`bmad-tea`, `bmad-testarch-*`), CIS (`bmad-cis-*`), WDS (`wds-*`) ; `bmad-loop` 0.13.2 (portée projet) |

- **Suivi = arbre de tickets** : initiative `_bmad-output/initiative-dialoguegenerator/` (PRD, architecture, UX, `tickets/epic-<slug>/` avec enveloppe, `tickets/tickets.toml` et un fichier par story construite : `story-<slug>-result.md`, ou `-plan.md` avant la 7.3) ; `backlog/` pour les specs isolées. Lecture et statuts : `uv run _bmad/method/scripts/tickets.py --project-root <racine> status|next|find 20.12|mark 20.12 done` — **toujours `--project-root`** : sans lui, dans un worktree, il lit l'arbre du dossier principal. `sprint-status.yaml`, `epics/` et les fichiers de build v6 sont dans `archive-v6/`, en lecture seule. Initiative active : `_bmad/custom/config.toml`.
- **Story d'epic → `bmad-method:bmad-agent-dev 20.12`** (la référence suffit) : il lit le ticket par `tickets.py find`, code, fait relire, écrit la preuve dans `-result.md` à côté de l'entrée et s'arrête à `built`, commit local compris. Il ne fait pas approuver de plan ; le passage à `done` (`tickets.py mark`) est posé par la session (brief de `/loop-stories`). Découper, réordonner, ajouter une story : Sofia (`bmad-agent-po`), pas une édition à la main de `tickets.toml`.
- **Mettre à jour / diagnostiquer** : skill `bmad-core-tools:bmad` (« bmad setup », « bmad status »), ou directement `uv run --no-cache <bmad-core-tools>/skills/bmad/scripts/setup.py --project-root <racine> --skill <…/skills/bmad> --root <racine>/.claude/skills --root <cache plugin>/<module>/<version>/skills …` avec `--status` (lecture seule). Les `--root` des plugins sont obligatoires, sinon il ne voit pas les modules. Pas de `WinError 183` en 7 (vérifié le 2026-12-16). Un plugin se met à jour par sa marketplace ; `setup` ne fait que rafraîchir `_bmad/`.
- ⚠️ **Ne pas lancer le nettoyage v6** (`migrate_v6.py --clean`) : il supprime `_bmad/_config/`, `_bmad/bmm/`, `_bmad/core/*.yaml`, que lisent encore `bmad-loop-setup` et des skills 6.10. Ce sont les seuls restes v6 de `_bmad/`.
- Boucle **avec suivi en direct** : skill **`/loop-stories [N]`** (Claude Desktop, une session par story, `bmad-agent-dev`, vérification et fusion par la conversation cheffe ; journal dans le `.git` commun). `loop.py` lit la file et vérifie par `tickets.py` que la story est `done`, sur l'arbre extrait de la ref (`git archive`) ; une story s'y nomme par sa référence (`20.12`).
- **bmad-loop (boucle non supervisée) : hors service en 7.** Il ne cherche son skill de dev (`bmad-build-auto`, sinon `bmad-dev-auto`) que dans `.claude/skills/`, jamais dans un plugin, et en 7 il exige un arbre de tickets. `bmad-dev-auto` 6.10 a été retiré par `bmad setup`. Artefacts migrés le 2026-12-16 ; reste, pour le relancer, à installer le module method en portée projet. Ses hooks `bmad-loop.exe relay` ont été retirés de `.claude/settings.json` le 2026-12-26 : `bmad-loop init` les repose. Le reste de sa doc tient : `psmux` ≥ 3.4.0, `pwsh` 7.3+, `.bmad-loop/policy.toml` gitignoré, worktree propre.
- **Équivalents 7 non installés** : TEA existe en plugin `bmad-tea`, CIS en plugin `bmad-creative` (catalogue `bmad setup`) ; WDS n'en a pas. Les copies 6.10 du dépôt restent utilisées tant que ces plugins ne sont pas ajoutés.
- ⚠️ Le cache du plugin garde ses anciennes versions : si le lanceur échoue, ne jamais y lire un skill à la main (les stories 20.10 → 20.27 ont ainsi tourné en 6.13), relancer `bmad setup`. Un message « scripts missing or out of date » dit que `_bmad/` et le plugin n'ont pas la même version.

⚠️ Ne jamais écrire à la main sous `_bmad/` : `bmad setup` en est propriétaire (seul `_bmad/render/`, gitignoré, est son cache de rendu). Les surcharges durables vont dans `_bmad/custom/` (un fichier `<nom-du-skill>.toml` par skill surchargé). `bmad-agent-dev.toml` (`[agent]`) et `bmad-build-auto.toml` (`[workflow]`) renvoient à `ui_refonte_scene.md`.

**Brownfield** : pytest, Vitest et Playwright couvrent déjà l'essentiel du dépôt. La contrainte « ne pas regénérer de tests déjà couverts » est injectée via `_bmad/custom/bmad-testarch-automate.toml` (`persistent_facts`) — elle remplace l'ancienne règle `tea_automate_brownfield.md`, devenue caduque quand les workflows TEA sont passés en skills.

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

- **Tests LLM en lot sur `gpt-6-luna`**, génération et juge (2026-12-19) : expériences, sondes, A/B, e2e réels à plusieurs générations. Détail : `.claude/rules/llm.md`.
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

## Faits techniques

Chaque fait appris vit dans la règle de son thème (tableau de routage ci-dessus), qui se charge à la lecture d'un fichier du thème. **Un nouveau fait s'ajoute là, jamais ici** ; n'entre ici que ce qu'aucun fichier ouvert ne ferait apparaître.

À savoir **avant** d'ajouter quelque chose, puisqu'aucun fichier existant ne le rappellerait :

| Tu ajoutes… | Obligation | Détail |
|---|---|---|
| un appel LLM | contexte d'action, inscription par `record_off_loop`, provenance s'il crée des nœuds | `llm_usage.md`, `graph_generation.md` |
| une génération dans une scène | `openSceneGeneration` / `useSceneGeneration`, réglages par `currentGraphGenerationSettings`, droits par `require_generation_rights` | `graph_generation.md`, `settings_profiles_templates.md` |
| une route qui reçoit `context_selections` | contexte par `build_scene_context`, ligne dans `tests/api/test_scene_search_inventory.py` | `scene_gdd_search.md` |
| un champ enregistré avec la scène | `buildSavePayload`, seule source du PUT et du journal local ; champ d'éditeur : `EDITOR_ONLY_*_FIELDS`, sinon l'export Unity est refusé ; champ de tête : `MergeableScene`, sinon la fusion le perd | `scene_saving.md`, `unity_export.md`, `graph_store.md` |
| une table, une colonne, un fichier d'état dans `data/` | migration neuve (jamais une ancienne modifiée), écriture par `write_text_atomic`, `.gitignore` | `storage.md` |
| un fichier à côté d'une scène | `scene_companion_paths`, sinon ni archivé ni récupéré | `scene_backups.md` |
| un résultat payé gardé en mémoire | `wouldLoseText()`, sinon un rechargement le perd | `frontend_loading.md` |
| un écran, une vue, un tiroir | import différé, `ViewErrorBoundary` ou `DrawerErrorBoundary`, `drawerStore` | `frontend_shell.md` |
| une couleur, une durée | token de `theme/tokenValues.ts`, jamais en dur | `appearance_ambiance.md` |

- **Worktrees d'agents** : leurs `node_modules`/`.venv` sont des jonctions vers le dépôt principal. Avant `git worktree remove`, retirer chaque jonction avec `cmd /c rmdir <jonction>` (supprime le lien, pas la cible) — une suppression récursive pourrait suivre la jonction et vider les vraies dépendances.
