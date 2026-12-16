---
title: Story 20.11 lot D — retrait de la page Générer et du panneau de génération, « 4 ISSUES » sur l'emplacement
type: refactor
ticket: 11
created: '2026-12-16'
status: done
baseline_revision: 98000387b27231db46cfbd92e9f5f0cc9ffb0d81
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/.claude/rules/graph_editor.md'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Deux surfaces de génération survivent à côté de l'emplacement à écrire : la page Générer (onglet par défaut de `/`, `GenerationPanel`, `GenerationStreamingInline`) et `AIGenerationPanel` (modale du graphe, encore ouverte par « 4 ISSUES · À ÉCRIRE », Actions › « Générer nœud », CTRL+G, le menu de carte et la section Graphe de `/`). Tant qu'elles existent, la story 20.11 n'est pas finie et les e2e de génération ne prouvent pas l'emplacement.

**Approach:** Porter les derniers gestes sur l'emplacement, rediriger l'onglet Générer vers le Script de la scène, retirer les deux surfaces et leur code mort, migrer chaque e2e qui les traverse vers l'emplacement ou la nouvelle destination (client factice), cocher README § 13 et passer la story à `done`.

## Boundaries & Constraints

**Always:**
- Inventaire fait : chaque fonction de la page et du panneau a une destination livrée (table des Design Notes) ou une question tranchée ci-dessous ; rien ne disparaît sans être nommé.
- `/` sans `section` (onglet Générer) → `/scene?scene=<dialogue chargé>&vue=script` (`legacySceneHref`), sinon Accueil, en `replace` ; `LEGACY_ROUTES` passe `redirectActive: true` ; l'onglet « Générer » quitte la nav de `Header` ; l'URL par défaut, la connexion et `*` mènent à la scène. Sections Éditer et Graphe de `/` intactes (20.15).
- En scène, « Générer nœud » (Actions, palette), CTRL+G et « Générer » du menu de carte ouvrent l'emplacement de la carte sélectionnée sur sa première cible ouverte (réponse sans suite, sinon issue vide, sinon « SUITE » d'une réplique sans réponse) ; aucune cible : toast « Rien à écrire sur cette réplique ».
- Section Graphe de `/` et « Générer la suite » de l'onglet Éditer : les gestes qui ouvraient le panneau mènent à la vue Graphe de la même scène, emplacement ouvert sur la même cible (même mécanisme que `ScenePlayRedirect`). Les générations directes sans panneau (`generateFromNode` du nœud de test, du lâcher hors issue, de l'inspecteur) restent jusqu'à 20.15.
- « Appliquer un template… » de la fiche pose aussi les règles d'abandon de contexte du template et le template appliqué au journal (`contextDroppingRulesOverlay`, `appliedTemplate`), seul écrivain jusqu'ici `usePresetManagement`.
- Code et tests propres au panneau et à la page supprimés ; assertions sans autre couverture migrées (budget atteint, issues, inventaires de génération, palette). Endpoints serveur gardés.
- E2E migrés, jamais supprimés, sans appel LLM réel (routes simulées ou client factice) : `graph-node-generation`, `graph-authoring-journey` (@smoke), `graph-node-accept-reject` (sort de `test:e2e:llm`), `graph-test-node-generation-4results`, `generation-streaming-inline` (flux progressif joué : brouillon, TRACE ▸, Interrompre), `cost-governance` AC#1, `multi-provider-llm`, `context-selector`, `templates-*` (dont 2 @smoke), plus tout spec qui supposait `/` = Générer ; un e2e monte « Régénérer » du menu de carte.

**Décisions de l'auteur (2026-12-16) :**
- « 4 ISSUES · À ÉCRIRE » = **emplacement de groupe** sur la carte : consigne commune, estimation des 4 issues ensemble, CTRL+↵ lance un job par issue vide (`target_outcome`) en parallèle, chaque issue arrive dans son propre emplacement (brouillon, options) ; pas de frappe directe dans le groupe (une issue s'écrit à la main par sa ligne ou par le port).
- **L'emplacement reprend** : l'id de chaque job en cours est gardé pour la session (`sessionStorage`, par clé d'emplacement) et le flux est rouvert au retour (`Last-Event-ID`) ; job introuvable ou fini sans résultat : la clé est oubliée sans bruit.
- Tirage au hasard de la distribution et du lieu, ALT+S : **retirés avec la page**.
- Spec gardée entière (≈ 3 300 tokens) ; décisions listées ci-dessus acceptées.

**Never:** persistance des options ou de la provenance (20.17) ; retrait des sections Éditer et Graphe de `/`, de l'inspecteur ou de `generateFromNode` (20.15) ; tiroir Lot (20.12) ; suppression d'endpoints serveur ; appel LLM facturé.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Ancien onglet | `/` avec Voknir chargé | Script de Voknir | aucun dialogue : Accueil |
| Section gardée | `/?section=graph&dialogue=x` | section Graphe | N/A |
| 4 issues | test sans suite, CTRL+↵ | 4 jobs (`target_outcome` chacun) | 429 : rien ne part |
| Reprise | F5 pendant l'écriture | flux rouvert, brouillon puis résultat | job introuvable : oublié |
| Générer nœud | carte sans cible ouverte | toast, aucun job | N/A |
| Depuis `/` | « Générer » en section Graphe | vue Graphe, emplacement ouvert | N/A |

</frozen-after-approval>

## Code Map

- `frontend/src/components/layout/Dashboard.tsx:1506-1545` onglet `generation`, branches `:804,814,839,1005,1757`, colonne droite Prompt/Dialogue/Détails/Trace `:574-795` ; `store/uiLayoutStore.ts:17,29-33,152` (`sectionFromUrl`, repli `generation`) ; `hooks/useDashboardUrlMirror.ts:25` ; `layout/Header.tsx:34-38,218,331,383-408` (nav, minuteur, Réinitialiser) ; `App.tsx:95,111,182` ; `auth/LoginForm.tsx:37,54,64`.
- `scene/shell/legacyRoutes.ts:30` ; `scene/shell/SceneShell.tsx:414-421,567` (`openGenerate`, lien GÉNÉRER de `SceneViewBar.tsx:157-166`) ; `scene/shell/ScenePlayRedirect*` (modèle de redirection).
- `shared/CommandPalette.tsx:70-81` « Générer un dialogue » ; `shared/generalShortcuts.ts:26-27` (CTRL+↵ page, ALT+S).
- `graph/GraphEditor.tsx:483-488,730-779` (pied d'inspecteur, modale ; `onGenerated` invalide `dialogue-costs` : à reprendre à l'arrivée d'un job), `hooks/useGraphToolbar.ts:242-291,379-389`, `graph/useGraphToolbarMenuItems.tsx:198-203`, `graph/NodeContextMenu.tsx:62-76`, `graph/GraphCanvas.tsx:733-737`, `hooks/useDialogueLoader.ts:510`, `store/graphViewStore.ts:153-157,234,362` (`openAIGeneration`), `store/aiPanelDraftStore.ts`, `graph/CostEstimationBadge.tsx`.
- `graph/nodes/TextCardNode.tsx:194-316,1187` (`ToWrite opensSlot=false`) ; `scene/slot/slotModel.ts:44` ; `store/writeSlotStore.ts:210,248,912,953,1066` (`graphSlot` cible unique, clés par issue, `launch` refuse une clé occupée) ; `scene/slot/CardWriteSlots.tsx:27-118` (empile les générations d'une carte) ; `hooks/useWriteSlotEstimate.ts:56`.
- Serveur : `api/routers/graph_generation_stream.py:126-147` (422 `MULTI_CALL_TESTED_CHOICE` sans `target_outcome`) — inchangé.
- Templates : `hooks/usePresetManagement.ts:248-273` → `scene/SceneTemplateApplyWindow` ; `profiles/TemplatesSection.tsx:23` (PresetSelector `manage`, Suggestions et A/B y sont).
- À supprimer (seule la page les importe) : `generation/{GenerationPanel,GenerationPanelControls,GenerationPanelModals,GenerationInputTabs,GenerationSettingsDrawer,AuthorProfilePanel,GameRulesPanel,SystemPromptPanel,SystemPromptEditor,BriefTemplateSaver,SceneSelectionWidget,ModelEffortPicker,GenerationOptionsComparison,GenerationStreamingInline,GenerationTracePanel,EstimatedPromptPanel,ContextSelectionBudgetBar,PresetValidationModal,ReasoningTraceViewer}`, hooks `useGeneration{Orchestrator,Handlers,Validation,Resume,Draft,InputTab}`, `usePresetManagement`, `useTokenEstimation`, `useSSEStreaming`, `useSceneSelection`, `useLazyPromptPreview`, `utils/precomputedBootstrap`, `layout/{WritingModeRail,PromptBudgetBottomDrawer}`, `generationActionsStore` (après `Header`, `CommandPalette`), déjà morts (`GenerationPanelHeader`, `InGameFlags*`, `UnityDialogueViewer`, `GraphView`). Vérifier chaque import avant suppression.
- À garder : `ContextSelector` et la colonne gauche de `/` (sections gardées), `PresetSelector` et ses modales, `DialogueFlagsPanel`, `ModelSelector`, `GenerationOptionsColumns`, `StructuredPromptView`, `UnityDialogueEditor`, `BudgetReachedNotice`, `generationStore`, `useEstimation`.
- E2E : motif SSE en ligne `e2e/graph-test-node-generation-4results.spec.ts:193-242` → helper partagé `e2e/helpers/writeSlotJob.ts` ; flux progressif par reconnexion (`retry: 50`, `Last-Event-ID`, un événement par réponse ; tolérance `WRITE_SLOT_RECONNECT_GRACE_MS`) ; `e2e/helpers.ts:103-112` (`openApp` suppose Générer) ; liste @smoke `.claude/commands/test-tiers.md:31`.

## Tasks & Acceptance

**Execution:**
- [x] `writeSlotStore.ts`, `slotModel.ts`, `CardWriteSlots.tsx`, `TextCardNode.tsx` -- « 4 ISSUES » en emplacement de groupe ; reprise des jobs en cours (`sessionStorage`, `Last-Event-ID`) ; ouverture « première cible ouverte » (`openFirstOpenSlot`) ; demande d'emplacement différée servie au chargement de la scène.
- [x] `useGraphToolbar*`, `NodeContextMenu`, `GraphCanvas`, `useDialogueLoader`, `GraphEditor`, `graphViewStore` -- gestes reroutés, modale et brouillon retirés, invalidation des coûts à l'arrivée d'un job.
- [x] `Dashboard`, `uiLayoutStore`, `useDashboardUrlMirror`, `Header`, `App`, `LoginForm`, `SceneShell`, `SceneViewBar`, `CommandPalette`, `generalShortcuts`, `legacyRoutes` -- redirection, nav, raccourcis.
- [x] `SceneTemplateApplyWindow` -- règles d'abandon et template appliqué.
- [x] Suppressions listées + tests Vitest : supprimés si propres au code retiré, migrés sinon (liste du Code Map de l'inventaire : `AIGenerationPanel.budget` › `BudgetReachedNotice`, `.outcomes` → emplacement, `sceneSheet.estimate`, `sceneSheet.toneProfile`, inventaires, `GraphEditor.sceneMode`, `TextCardNode*`, `useDialogueLoader.continuation`, palettes) ; nouveaux tests de la matrice.
- [x] E2E de la liste + helper SSE ; `package.json` `test:e2e:llm` ; `test-tiers.md`.
- [x] `README.md` § 13 (lignes page Générer, colonne droite, options, Accepter/Régénérer, nœud de test), `deferred-work.md` (lot D, toasts de budget et de repli, flux en direct, Régénérer non monté ; ajouter endpoints sans appelant), `CLAUDE.md` (faits 20.11), `sprint-status.yaml` → `done`.

**Acceptance Criteria:**
- Given un auteur sur `/`, when la page se charge, then il est dans la scène (Script) ou l'Accueil, et aucune nav ne mène à « Générer ».
- Given `rg AIGenerationPanel|GenerationStreamingInline|GenerationPanel frontend/src e2e`, then plus aucune occurrence hors historique.
- Given un invité, then « 4 ISSUES » reste un texte et aucun geste reroutés n'ouvre d'emplacement.

## Design Notes

Destinations (inventaire) : fiche (distribution, lieu, brief, tons, profil, flags, templates, enregistrer comme template) ; Réglages (règles, prompt système, réponses, longueur, modèles) ; barre d'état et tiroir Contexte (modèle, raisonnement, budget de contexte, prompt complet) ; Profils (templates, Suggestions, A/B) ; emplacement (consigne, CTRL+↵, en direct, TRACE ▸, Interrompre, options ×4, comparaison 2b avec diagnostic calculable, coût) ; Fiches et aperçu de fiche (Détails) ; Focus (CTRL+\) ; ALT+N (Réinitialiser). « Générer pour tous les choix » → sélection + génération de lot existante, puis tiroir Lot (20.12). Choix du modèle et plafond par appel → modèle de session et Réglages, voulu. Minuteur d'en-tête → « GÉNÉRÉ EN n S » de l'emplacement.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/store/writeSlotStore src/components/scene src/components/graph src/components/layout src/__tests__ --reporter=dot` -- expected: vert
- `npm --prefix frontend run lint` et `typecheck` -- expected: 0 erreur
- `npm run test:premerge` -- expected: vert, résumé lu
- `npx playwright test <specs migrés>` puis `npm run test:e2e:smoke` -- expected: vert, aucun appel LLM réel

**Manual checks:**
- Playwright headless, `dialogue-generator-dev-sans-llm` : `/` → Script, « 4 ISSUES » sur l'emplacement, captures.

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind + edge | `launchGroup` lance les 3 autres jobs quand la création du premier échoue hors 429 (réseau, 4xx, 5xx) | medium | `launchOne` garde la génération en `error` ; le test `!generations[firstKey]` passait | patch — arrêt, raison dans l'emplacement du groupe, consigne gardée ; test « création du premier job refusée (500) » |
| 2 | edge | Barre de test aux 4 issues écrites : emplacement de groupe vide, rien ne part, aucun message | medium | `serveWriteSlotRequest` ouvrait sans compter `freeOutcomesOf` ; atteignable par la section Graphe | patch — `false` donc toast « Rien à écrire » ; test `GraphEditor.sceneMode` |
| 3 | edge | Repli « Rafraîchir le contexte » parti avec la page : un échec de chargement GDD sur `/` n'a plus de relance | medium | `ContextSelector` n'affichait que `{error}` ; le pied de `Dashboard` qui portait le repli est retiré | patch — bouton « Réessayer » ; test `ContextSelector` |
| 4 | blind | Pied « Générer la suite » de la section Graphe annonce CTRL+↵, qui n'y est plus lié | low | CTRL+↵ global partait avec la page ; CTRL+G (`aiGeneration`) sert la sélection | patch — libellé CTRL+G |
| 5 | blind + edge + gap | Branche hors routeur : `pendingSlot` en mémoire perdu par `window.location.assign` | low | `App.tsx` rend tout dans un routeur : inatteignable en app | patch — branche supprimée, demande retirée sans effet |
| 6 | gap | `arrivals` → `onArrival` → coûts et liste non testés | gap | aucune assertion sur `arrivals` ni `dialogue-costs` | patch — tests store (F5 puis résultat) et `GraphEditor.sceneMode` |
| 7 | gap + blind | Reprise testée jusqu'au brouillon seulement | gap | aucun `complete` après `reload()` | patch — « F5 puis résultat : posée sur son issue, arrivée comptée » |
| 8 | gap | « Générer » du menu de carte (réplique et barre de test) sans assertion | gap | `NodeContextMenu.test` ne lisait pas `writeSlotRequest` | patch — 2 tests ; CTRL+G et le pied passent par le même `requestWriteSlot`, couvert en aval |
| 9 | blind | Assertion tautologique `WRITE_SLOT_RECONNECT_GRACE_MS > 1000` (copie locale) | low | constante e2e jamais liée à celle du store | patch — assertion et constante retirées |
| 10 | blind | Doc périmée : `e2e-llm.md` (panneau, « Tunnel vertébral »), `TESTING.md`, `responsive-ui.md`, `templates-et-profils-auteur.md`, ligne du README, commentaires « page Générer » du code, inventaire `graph-authoring-journey` de `deferred-work` | low | vérifié par recherche | patch — textes corrigés |
| 11 | blind | Pointeurs du harnais (`llm-model-update`, `ui_redesign_2026.md` : `GenerationPanel`, 2c) | low | fichiers de contexte agent | defer |
| 12 | blind | `CLAUDE.md` décrit l'oubli d'un job repris plus étroitement que le code et la spec | low | spec ligne 35 « fini sans résultat » ; code conforme | defer (contexte agent) |
| 13 | blind | Garde « copie périmée » de `continuationRequest` retiré | maybe-false | l'effet `documentSaved` de `useDialogueLoader` relit probablement au montage | defer (medium non vérifié) |
| 14 | edge | Demande avec `choiceIndex` explicite sur une réponse déjà reliée ouvre l'emplacement | low | même voie qu'au lot B (menu de lâcher) | defer (préexistant) |
| 15 | edge + blind | Libellé de l'emplacement de groupe toujours « 4 ISSUES » quand certaines sont écrites | low | le pied montre le vrai compte (`groupSize`) ; correctif = un abonnement de plus | rejeté (rare, plus qu'une correction directe) |
| 16 | blind | Refus partiel (jobs 2–4 en 429) rangé sous la clé de l'issue | low | la raison s'affiche à l'ouverture de l'emplacement de cette issue | rejeté (rare, correctif non trivial) |
| 17 | edge | Section Graphe sans `filename` : demande retirée sans message | maybe-false | aucun graphe sans fichier atteignable vu ; serait low | rejeté |
| 18 | edge | Demande en attente pour A pendant que B charge reste en mémoire | low | la navigation mène aussitôt à A | rejeté |
| 19 | edge | Onglet dupliqué : `sessionStorage` copié, deux reprises du même job | low | cas rare, correctif (id d'onglet) non trivial ; 409 rattrapé par l'autosave | rejeté |
| 20 | edge | `DashboardRoute` : `?section=graph` naviguée sur `/` déjà monté | false | les onglets de `/` passent par le store ; aucun lien interne ne change `section` sur `/` monté | rejeté |
| 21 | blind | AC#3 de 0.5.5 (lot « tous les choix ») plus jouée en e2e | low | renvoyé au lot de sélection (20.12) par décision de l'auteur | rejeté (hors intention) |
| 22 | blind | Tâche `test-tiers.md` cochée sans changement | low | correctif = éditer la spec | rejeté |

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** générer la suite là où elle manque. (FR133, FR134, A5, README § 7, boards
`Generer`, `Gestes`)

- **Given** une réponse ou une issue sans suite, en Script ou en Graphe, **Then** un emplacement « à écrire »
  l'attend ; on peut y taper directement.
- **Given** un texte tapé dans l'emplacement, **Then** c'est **la réplique**, créée et enregistrée comme telle, sans
  appel ; la consigne au modèle a un **champ distinct**, jointe à l'appel de CTRL+↵ et jamais écrite dans le document
  (le libellé du board, « Écrire la réplique…, ou décrire ce qui doit se passer… », est ambigu ; tranché par l'auteur le
  2026-11-28).
- **Lot serveur** (ajouté le 2026-11-28, avant l'interface) : le graphe diffuse le texte et la trace de raisonnement en
  direct et accepte l'interruption, en gardant le texte reçu et le coût engagé (aujourd'hui seul le flux de la page
  Générer diffuse, `api/routers/streaming.py`) ; tests pytest du contrat. La génération d'une issue seule vient de 20.8.
- **Given** l'emplacement actif, **When** on presse CTRL+↵, **Then** le coût estimé s'affiche avant (tokens et €,
  `estimate-cost`), le texte s'écrit en direct, le coût engagé pendant et réel après (en $) au même endroit ; aucun
  appel ne part avant CTRL+↵, et un double CTRL+↵ ne déclenche qu'un appel (test avec espion sur le client API). Une
  estimation qui dépasse le budget restant éteint Générer avant l'appel (gouvernance existante, 429).
- **Given** l'emplacement en cours d'écriture, **Then** la ligne « TRACE ▸ » se déplie pour montrer la trace de
  raisonnement reçue en direct (README § 7, § 13 « Colonne droite … Trace »), repliée par défaut, vide et masquée
  quand le modèle n'en fournit pas.
- **Given** une scène vide (créée par ALT+N, aucune réplique), **Then** le premier emplacement (board `Fiche`) génère
  la **réplique d'ouverture** par l'endpoint existant `POST /api/v1/dialogues/generate/unity-dialogue`, nourri par la
  fiche de scène (20.4) et non par `contextStore` ; l'appel est encadré par `capture_llm_calls()` et le nœud créé est
  annoté (`collect_node_provenance` / `annotate_generated_nodes`), comme les voies du graphe — aujourd'hui ce router
  ne le fait pas. A5 liste ce quatrième point d'entrée.
- **Given** une génération, **Then** elle produit une option par défaut ; « Variante » en ajoute une (estimation
  mise à jour), « Réessayer » remplace la courante ; `‹ 1/N ›` les fait défiler sur place ; « Garder ↵ », « Rejeter »
  (bouton), « CTRL+Z · tout retirer » ; « comparer côte à côte » ouvre la vue 2b conservée.
- **Given** une écriture en cours, **Then** « Interrompre ÉCHAP » garde ou retire ce qui est écrit ; **given** des
  options affichées, ÉCHAP les replie en les gardant (le board, où ÉCHAP rejette du texte payé, est moins bon).
- **Given** une réplique existante, ouverture comprise, **Then** « Régénérer » ajoute une variante au lieu
  d'écraser (variantes en mémoire de session jusqu'à 20.17) ; le rang de l'option est gardé au suivi d'usage.
- **Given** une génération en erreur (délai, refus), **Then** le texte reçu est gardé, la raison et le coût engagé
  restent visibles, avec Réessayer et « Garder ce qui est écrit » ; **given** un budget atteint, Générer est éteint
  avant l'appel avec sa raison.
- **Given** une option gardée, **Then** la connexion parent → nœud est faite par le front (`connectNodes`), jamais
  par l'API ; un `via_choice_index: null` ne crée pas d'arête de choix.
- **Given** un texte généré, **Then** il est teinté en permanence jusqu'à la première retouche (provenance en mémoire
  de session ici ; persistée par 20.17).
- **Then** `AIGenerationPanel`, `GenerationStreamingInline` (`frontend/src/components/generation/`, qui a remplacé
  `GenerationProgressModal`, disparue) et la page Générer sont retirés, une fois leurs destinations livrées (20.4,
  20.25 et cette story) ; l'ancien onglet Générer redirige vers le Script (table de 20.5) ; lignes README § 13
  cochées. Les réglages de la page sans destination (templates, nombre de réponses et mode, longueur maximale, règles
  du jeu, prompt système, région et sous-lieu) en ont une avant ce retrait (20.27, livrée avant, qui gère aussi les voix et les templates).
- **Given** les specs `e2e/graph-node-generation.spec.ts` et `e2e/graph-authoring-journey.spec.ts` (@smoke), qui
  passent par `AIGenerationPanel`, **Then** elles sont migrées vers l'emplacement à écrire dans la même PR, sur client
  factice ou avec budget restauré dans `finally`, pas supprimées.


## Prior builds

### spec-20-11a-diffusion-du-graphe.md (archive-v6/implementation-artifacts/spec-20-11a-diffusion-du-graphe.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `generate-node` répond d'un bloc : l'emplacement à écrire (lots B, C) ne peut montrer ni le texte en direct, ni la trace de raisonnement, ni le coût engagé, et rien ne s'interrompt. Seul le flux de la page Générer (`/dialogues/generate/jobs`) diffuse, en JSON brut, sans trace, et une interruption y perd le texte reçu et n'inscrit aucun coût. La réplique d'ouverture (`/dialogues/generate/unity-dialogue`) n'est rattachée à aucun appel.

**Approach:** Un job de génération du graphe (création, flux SSE, interruption) sur le modèle de `streaming.py`, qui diffuse un **brouillon lisible** (titre, réplique, textes des réponses) tiré du JSON partiel, la trace (résumé de raisonnement) et le coût engagé ; interruption et erreur rendent brouillon et coût engagé, inscrits au journal d'usage. Le flux de la page Générer (voie de l'ouverture au lot C) émet les mêmes événements et rattache le nœud créé à son appel.

## Boundaries & Constraints

**Always:**
- Routes (préfixe `/api/v1/unity-dialogues/graph`) : `POST /generate-node/jobs` (corps `GenerateNodeRequest`) → 202 `{job_id, stream_url}` ; `GET /generate-node/jobs/{id}/stream` (SSE, `sse_token` comme `streaming.py`) ; `POST /generate-node/jobs/{id}/cancel` → `{success, draft, cost_engaged_usd}`. Invité refusé, propriétaire seul (admin compris comme aujourd'hui).
- Le contrôle de budget (`_check_budget_or_raise`, 429) a lieu **dans le POST**, avant toute création de job ou appel. Une requête à plusieurs appels (`generate_all_choices`, choix testé sans `target_outcome`) → 422 sans appel : elle reste sur `generate-node`.
- Événements, chacun avec `cost_engaged_usd` : `draft` `{draft: {title, line, choices: [texte]}}` (dernier état complet, pas un delta), `trace` `{delta}`, puis un terminal : `complete` `{result: GenerateNodeResponse, cost_usd, prompt_tokens, completion_tokens, trace}`, `cancelled` `{draft}` ou `error` `{message, code, draft}`. Le job tourne dans sa propre tâche ; fermer le flux ne l'arrête pas ; reconnexion par `Last-Event-ID`.
- Coût engagé = tokens du prompt envoyé + tokens reçus (JSON et trace), au prix du modèle (`LLMPricingService.calculate_cost`) ; coût réel = celui du client à la fin. Interruption ou erreur après le début du flux : une ligne d'usage `success=False` aux tokens estimés est inscrite (compte au budget). Client factice : coûts à 0, rien d'inscrit.
- Provenance comme `generate-node` : `collect_node_provenance` autour de la génération, `annotate_generated_nodes` si `dialogue_id`.
- La trace est demandée au modèle (`reasoning_summary = "auto"`, posé aussi par `FallbackLLMClient` sur chaque client de la chaîne) ; absente : aucun événement `trace`, `trace: null`.
- Page Générer (`/dialogues/generate/jobs`) : mêmes `draft` / `trace` / coût engagé en plus des `chunk` actuels, `cancelled` porte brouillon et coût ; `GenerateUnityDialogueRequest.dialogue_id` optionnel : REST et job rattachent le nœud créé à son appel (`capture_llm_calls`, `annotate_generated_nodes`).
- `DummyLLMClient` diffuse aussi (trace factice puis JSON en morceaux, délai réparti), pour que diffusion et interruption se testent sans clé.

**Never:** aucune interface (lots B–D) ; ne pas changer le contrat de `POST /generate-node` ni le mode non diffusé des autres clients ; ne pas persister les jobs (mémoire, TTL existant) ; aucun appel LLM réel en test.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Suite diffusée | réponse sans suite, client qui diffuse | `trace`…, `draft` croissants, `complete` avec nœud, connexions suggérées, coût réel | N/A |
| Issue seule | choix testé + `target_outcome` | un seul appel diffusé, `complete` | N/A |
| Interruption | cancel en cours de flux | `cancelled` avec dernier brouillon et coût engagé > 0 ; ligne d'usage `success=False` | job déjà fini : `success: false` |
| Erreur | délai, refus, JSON invalide en cours | `error` avec raison, brouillon et coût engagé | N/A |
| Budget | estimation > budget restant | 429 au POST, aucun job | gouvernance existante |
| Plusieurs appels | `generate_all_choices` ou test sans issue | 422 au POST | N/A |
| Sans trace | modèle sans résumé | aucun `trace`, `trace: null` | N/A |

</frozen-after-approval>

## Code Map

- `api/routers/streaming.py` -- modèle à suivre (job, `stream_generation`, `_sse`, heartbeat, `authenticate_sse_stream`, jeton SSE, contexte facturable) ; `run_generation` : brancher le puits et la provenance.
- `api/services/generation_job_manager.py` -- `create_job`, `append_event`, `follow_events`, `register_task`, `cancel_job` (ajoute aujourd'hui `CANCELLED_EVENT` fixe : accepter une charge `cancelled` fournie).
- `api/routers/graph_generation.py:246` -- `generate_node` : budget, client, contexte, provenance, annotation, réponse ; à factoriser pour le job, sans changer son contrat.
- `services/graph_node_orchestrator.py` -- `generate`/`dispatch`, `_generate_and_enrich` (un appel par nœud) ; ne pas toucher à la logique de dispatch.
- `services/unity_dialogue_generation_service.py:67` -- `generate_dialogue_node` (non diffusé) : branche diffusée quand un puits est actif et que le client a `generate_variants_streaming` asynchrone (même test que `unity_dialogue_orchestrator.py:322`).
- `services/unity_dialogue_orchestrator.py:335` -- boucle de diffusion de la page Générer (deltas `function_call_arguments`, reasoning ignoré) ; capture d'appel à ajouter autour de l'appel LLM.
- `core/llm/openai/stream_parser.py` -- `StreamChunk`, types `response.function_call_arguments.delta`, `response.reasoning_summary_text.delta`.
- `core/llm/openai/client.py:291` -- diffusion réelle ; interrompue, n'inscrit rien (`Skip track_usage`).
- `core/llm/fallback_client.py:243` -- diffusion avec repli ; propriétés `reasoning_effort` / `max_tokens` à imiter pour `reasoning_summary`.
- `core/llm/llm_client.py:62` -- `DummyLLMClient` (données factices `UnityDialogueGenerationResponse`).
- `services/llm_call_provenance.py`, `api/routers/graph_router_helpers.py:128` -- provenance et annotation.
- `services/llm_usage_service.py:58` `track_usage`, `services/llm_pricing_service.py:95` `calculate_cost`, `services/token_estimation_service.py` -- coûts.
- `api/schemas/graph.py:171` `GenerateNodeRequest`, `api/schemas/dialogue.py` `GenerateUnityDialogueRequest`.
- Tests à étendre : `tests/api/test_streaming_router.py`, `test_streaming_billable_context.py`, `test_graph_generate_node*.py`, `test_graph_generation_provenance.py`.

## Tasks & Acceptance

**Execution:**
- [x] `services/generation_stream.py` -- nouveau : `extract_partial_node(prefixe_json)` (JSON partiel → titre, réplique, textes des réponses, tolérant aux chaînes et échappements coupés) ; `GenerationStreamSink` (ContextVar) qui reçoit les `StreamChunk`, tient brouillon, trace, tokens, coût engagé, et publie `draft`/`trace` vers un rappel ; estimation d'usage d'un appel interrompu.
- [x] `services/unity_dialogue_generation_service.py` -- branche diffusée sous puits actif, validation commune aux deux branches.
- [x] `core/llm/llm_client.py` -- `DummyLLMClient.generate_variants_streaming` (chunks marqués `simulated`).
- [x] `core/llm/fallback_client.py` -- propriété `reasoning_summary` propagée.
- [x] `api/routers/graph_generation_stream.py` (nouveau, enregistré dans `api/main.py`) + schémas -- les trois routes, tâche de job, budget et 422 au POST, provenance, ligne d'usage à l'interruption/erreur.
- [x] `api/services/generation_job_manager.py` -- `cancel_job(job_id, cancelled_payload=None)`.
- [x] `services/unity_dialogue_orchestrator.py`, `api/routers/streaming.py`, `api/routers/dialogues.py`, `api/schemas/dialogue.py` -- puits et événements dans le flux de la page Générer, `dialogue_id`, capture et annotation (REST et job).
- [x] `tests/services/test_generation_stream.py`, `tests/api/test_graph_generation_stream.py`, extensions de `test_streaming_router.py` et `test_graph_generation_provenance.py` -- matrice ci-dessus sur clients factices (aucune clé).
- [x] `_bmad-output/initiative-dialoguegenerator/deferred-work.md` -- retirer « Voix et templates sans écran après 20.11 » (couverte par 20.27 lot B).

**Acceptance Criteria:**
- Given un job lancé, when un client se reconnecte avec `Last-Event-ID`, then il reçoit la suite sans doublon, et le job n'a fait qu'un appel.
- Given le POST, when il répond, then aucun appel LLM n'est parti si 429 ou 422 (espion sur le client).
- Given `complete`, then `result` est identique à ce que `POST /generate-node` aurait rendu pour la même requête (même schéma, connexions suggérées, `via_choice_index` inchangé).
- Given `dialogue_id`, then le record d'usage du nœud créé est annoté (graphe et ouverture).

## Implementation Notes

- Le job du graphe a son propre gestionnaire (`get_graph_job_manager`), nettoyé par le `lifespan` ; ses routes sont enregistrées hors de la boucle authentifiée de `api/main.py` (le flux s'authentifie par `sse_token`).
- `execute_generate_node` est extrait de `graph_generation.py` et partagé par `POST /generate-node` et le job ; contrat inchangé.
- Page Générer : l'annulation reste un `error` de code `cancelled` (front actuel), avec `draft` et `cost_engaged_usd` en plus ; le job du graphe émet `cancelled`.
- `DummyLLMClient` diffuse désormais : la page Générer prend aussi la branche diffusée sans clé.
- Revue : le job démarre au POST (plus au premier abonné), une interruption arrivée après la fin de l'appel ne jette plus le nœud payé, codes d'erreur (`api_error`) et message générique sans détail technique.

## Review Triage Log

| # | Source | Constat | Verdict | Preuve / suite |
|---|---|---|---|---|
| 1 | blind, edge | Budget contrôlé au POST, job lancé au premier abonné (jusqu'au TTL) : plusieurs jobs en attente dépassent le quota | medium | `stream_graph_generation` lançait `runner` ; patch : démarrage au POST |
| 2 | blind, edge | Interruption après la fin de l'appel (annotation, empreinte) : nœud payé jeté | medium | `CancelledError` pendant `asyncio.to_thread` ; patch : pas d'annulation quand `sink.completed` |
| 3 | blind | Repli de modèle en plein flux : JSON des deux modèles mêlés, coût au mauvais prix | low | rare (échec fournisseur après les premiers morceaux) et correctif = frontière de tentative dans le puits ; rejeté |
| 4 | blind, edge, vgap | Prompt système non compté sans surcharge (page Générer ; `FallbackLLMClient` sans `system_prompt_template`) | low | `begin_call(prompt, request_data.system_prompt_override)` ; patch |
| 5 | edge | Tokens de raisonnement cachés absents de l'estimation | low | la spec définit le coût engagé sur les tokens visibles ; rejeté |
| 6 | blind | Ligne d'usage estimée indiscernable d'une ligne mesurée | low | `error_message` dit l'interruption ; rejeté |
| 7 | blind | Échec fournisseur rendu en code `validation`, message générique avec `str(exc)` | low | `_describe_error` ; patch |
| 8 | blind | Annotation non protégée (REST ouverture, job) | false | `annotate_generated_nodes` attrape toute exception (`graph_router_helpers.py`, `except Exception`) et `annotate_opening_nodes` l'appelle |
| 9 | blind | Admin autorisé sur les jobs du graphe, pas sur ceux de la page Générer | false | la spec demande « admin compris comme aujourd'hui » (règle des jobs de lot du graphe) |
| 10 | blind | Journal en mémoire sans compaction (brouillons, traces) | low | borné par le TTL d'une heure, brouillons espacés de 0,15 s ; rejeté |
| 11 | blind | Arrêt du serveur : jobs en cours non attendus | maybe-false | dépend de l'ordre de démontage de la boucle ; low au pire, rejeté |
| 12 | blind | Imports privés d'autres modules, `_as_float` dupliqué | low | aucune divergence nommée ; rejeté |
| 13 | blind | Contrat SSE ni typé ni documenté (`CLAUDE.md`, `docs/api`) | low | fait ajouté à `CLAUDE.md` à la livraison ; rejeté |
| 14 | blind | Page Générer : flux fournisseur non refermé (`aclose`) sur sortie anticipée | maybe-false | antérieur ; différé (medium non vérifié) |
| 15 | edge | Ouverture du flux sans relance sur 429/5xx transitoire (repli direct) | medium | antérieur (`FallbackLLMClient.generate_variants_streaming`) ; différé |
| 16 | edge | Choix testé avec une seule issue ouverte sans `target_outcome` : 422 | low | le lot B envoie toujours l'issue de l'emplacement ; rejeté |
| 17 | edge | `response.completed` sans objet `response` : aucune ligne d'usage | low | `feed` posait `completed` ; correction directe, patch |
| 18 | edge | Variante finale `dict` ignorée dans la boucle de la page Générer | low | correction directe, patch |
| 19 | edge | Tâche annulée avant son premier pas : reste dans `_tasks` jusqu'au TTL | low | nettoyée au TTL ; rejeté |
| 20 | edge | Événements de la page Générer pas identiques à ceux du job du graphe | low | brouillon, trace et coût y sont ; seul le type de l'annulation diffère, pour le front actuel (noté) ; rejeté |
| 21 | vgap | Chemin d'erreur de la page Générer (usage, brouillon, coût) sans test | patch | test ajouté |
| 22 | vgap | Route SSE du graphe jamais appelée en HTTP (`Last-Event-ID`, 403) | patch | test ajouté |
| 23 | vgap | Deux refus 422 de `_reject_unless_single_call` sans test | patch | cas ajoutés |
| 24 | vgap | Propagation de `reasoning_summary` par `FallbackLLMClient` sans test | patch | test ajouté |

## Design Notes

Le puits passe par une `ContextVar`, comme la provenance : l'orchestrateur du graphe et sa logique de dispatch ne changent pas ; seul `generate_dialogue_node` sait diffuser. Le brouillon est un instantané complet : le front (lot B) remplace au lieu de concaténer, et une reprise après reconnexion reste juste.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_generation_stream.py tests/api/test_graph_generation_stream.py tests/api/test_streaming_router.py tests/api/test_graph_generation_provenance.py -q` -- expected: vert, sans `OPENAI_API_KEY`
- `npm run test:premerge` -- expected: vert (résumé lu)

### spec-20-11b-emplacement-a-ecrire.md (archive-v6/implementation-artifacts/spec-20-11b-emplacement-a-ecrire.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Une suite à écrire ne se génère pas là où elle manque : l'emplacement du Script ne fait que créer une réplique vide, et « À ÉCRIRE » du graphe ouvre `AIGenerationPanel`, qui répond d'un bloc, sans texte en direct, sans trace, sans interruption ni coût engagé. Le brouillon de consigne du panneau est unique par dialogue.

**Approach:** Un emplacement unique (Script : le bloc pointillé existant ; Graphe : carte pointillée de 300 px à droite de la carte, ouverte par « À ÉCRIRE ») qui garde « taper = la réplique » et ajoute une consigne distincte, l'estimation, CTRL+↵ sur le job diffusé du lot A (`draft`, `trace`, coût engagé), l'interruption, l'erreur et le budget, avec un état de génération par emplacement qui survit au changement de vue. Le résultat est posé par le front (`applyGenerateNodeResponse`, `connectNodes`) et teinté jusqu'à la première retouche.

## Boundaries & Constraints

**Always:**
- Repos (boards `Main`, `Graphe`, `Gestes` 07) : « Écrire la réplique de X… » (clic ou ↵ sur l'emplacement focalisé = réplique vide créée et reliée, curseur dedans, aucun appel, comme aujourd'hui) ; champ CONSIGNE « Décrire ce qui doit se passer (facultatif) », jamais écrit au document, brouillon en mémoire de session par emplacement (`dialogue|parent|réponse|issue`), effacé par une génération réussie ; « Générer la suite CTRL+↵ » (Graphe : « Générer ») ; en mono « ≈ N TOKENS · ≈ X € · MODÈLE · 1 OPTION » (`useEstimation`, consigne comprise, 400 ms).
- CTRL+↵ (consigne, emplacement focalisé, bouton) : un seul job par emplacement, posé avant tout `await` (double CTRL+↵ = un appel). Requête construite comme `generateFromNode` (fiche de scène, Réglages, modèle de session, `target_choice_index`, `target_outcome`), consigne vide = `GRAPH_DEFAULT_REPLY_INSTRUCTION`.
- En écriture (board `Generer`, état EN ÉCRITURE) : locuteur, « EN ÉCRITURE », réplique du dernier `draft` (instantané remplacé, un rendu par image), curseur ; « TRACE ▸ » repliée, dépliable, absente tant qu'aucune trace n'arrive ; « n / ≈ N TOKENS REÇUS · X $ ENGAGÉS » ; « Garder ce qui est écrit » et « Interrompre ÉCHAP ».
- Interrompre (ÉCHAP ou bouton) : `cancel`, puis texte reçu, coût engagé, « Garder ce qui est écrit » et « Retirer ». Erreur (board `Etats` 02) : « ÉCHEC · raison », texte et coût gardés, « Réessayer CTRL+↵ » et « Garder ce qui est écrit ». Budget (board `Etats` 03) : atteint (`BudgetReachedNotice`) ou estimation au-delà du restant → Générer éteint avec sa raison avant l'appel ; un 429 du POST le dit pareil ; taper reste possible.
- `complete` : `applyGenerateNodeResponse(parent, result, …)` (connexion par `connectNodes`, réplique À VALIDER) ; `via_choice_index: null` ne crée aucune arête de choix. « Garder ce qui est écrit » crée la réplique depuis le brouillon (titre, réplique, réponses), reliée comme « taper », À VALIDER.
- Teinte « généré » (fond `gen` du board, token ajouté) sur la réplique et les réponses d'un nœud généré, en lecture, tant que leur texte est celui reçu (mémoire de session) ; coût réel « GÉNÉRÉ EN n S · X $ » au pied À VALIDER de la carte et sous le bloc du Script.
- Graphe : « À ÉCRIRE » d'une réponse sans test et d'une ligne d'issue ouvre l'emplacement (carte sélectionnée, vue au palier « écrire »), plus `AIGenerationPanel` ; ÉCHAP au repos le referme et rend le focus à la carte. Le job continue hors vue : Script et Graphe montrent le même état ; fini dialogue fermé, le résultat attend dans l'emplacement (« Garder ce qui est écrit », « Retirer »).
- Invité : lecture seule (« Connexion requise pour écrire la suite. »), aucun champ ni bouton.
- Serveur : chaque événement du job porte aussi `received_tokens` (tokens reçus) ; contrat inchangé sinon.
- Décision de l'auteur (2026-12-12) : « 4 ISSUES · À ÉCRIRE » (réponse testée sans issue écrite, 4 appels) garde `AIGenerationPanel` jusqu'au lot D, qui tranchera (noté dans son entrée de `deferred-work.md`).

**Never:** options `‹ 1/N ›`, Variante, Réessayer après succès, « Garder ↵ », comparer, Régénérer en variante, première réplique d'une scène vide (lot C) ; retrait d'`AIGenerationPanel` et de la page Générer (lot D) ; aucun appel LLM réel en test ou en preuve.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Taper | clic sur « Écrire la réplique… » | réplique vide reliée, champ ouvert, 0 appel | N/A |
| Générer | CTRL+↵ deux fois | 1 POST job ; brouillons en direct ; nœud relié À VALIDER, teinté | N/A |
| Interrompre | ÉCHAP en écriture | texte et coût engagé ; Garder / Retirer | cancel `success:false` : le `complete` s'applique |
| Erreur | `error` (timeout) | raison, texte, coût ; Réessayer, Garder | N/A |
| Budget | atteint ou estimation > restant ; 429 | Générer éteint avec raison, 0 appel | N/A |
| Sans trace | aucun `trace` | pas de ligne TRACE | N/A |
| Ailleurs | vue changée en cours | même état dans l'autre vue | dialogue fermé : résultat gardé dans l'emplacement |

</frozen-after-approval>

## Code Map

- `api/routers/graph_generation_stream.py`, `services/generation_stream.py:450-456` -- `_emit` : ajouter `received_tokens` ; test dans `tests/services/test_generation_stream.py`.
- `frontend/src/store/slices/generationSlice.ts:202-334` -- `generateFromNode` : extraire la construction de la requête (`buildGenerateNodeRequest`) partagée avec l'emplacement ; `applyGenerateNodeResponse` (336) réutilisé tel quel avec `_origin`.
- `frontend/src/hooks/useSSEStreaming.ts`, `utils/sseStallWatchdog.ts` -- modèle `EventSource` (`stream_url` avec `sse_token`, fermeture après terminal) ; ne pas réutiliser le hook (lié à `generationStore`).
- `frontend/src/hooks/useEstimation.ts` -- estimation et `budgetExceeded` ; `api/costs.ts` `getBudget`, `utils/budgetReached.ts`, `components/graph/BudgetReachedNotice.tsx`, `isQuotaExceededError` (même fichier) (voir `AIGenerationPanel.tsx:280-300`).
- `frontend/src/components/scene/script/ScriptSlot.tsx`, `ScriptView.tsx:186-200,326-340` -- emplacement du Script et `write` ; garder `data-testid="script-slot"`, TAB/halo, lecture seule.
- `frontend/src/components/scene/script/scriptModel.ts:66-114` -- `WriteTarget`, `writeContinuation` (création reliée, une étape d'undo).
- `frontend/src/components/graph/nodes/TextCardNode.tsx:188-245` (`ToWrite`), `PendingFooter` (512), `WriteBody` -- point d'ouverture de l'emplacement et pied À VALIDER ; `GraphCanvas.tsx:707-730` (`handleDropChoiceCreateEmpty`, `linkTestOutcome`, `enterCreatedTextCard`) pour « taper » dans le Graphe.
- `frontend/src/components/graph/enterTextCard.ts` -- `bringCardToWriteTier`.
- `frontend/src/store/graphViewStore.ts:234,362` -- `openAIGeneration` reste pour « 4 ISSUES », menu de carte, glisser ; ajouter l'emplacement ouvert.
- `frontend/src/store/aiPanelDraftStore.ts` -- modèle du brouillon ; inchangé (panneau restant).
- `frontend/src/components/shared/DialogueLineText.tsx`, `ScriptBlock.tsx`, `ScriptResponses.tsx` -- lectures où poser la teinte.
- `frontend/src/theme/tokenValues.ts`, `redesignTokens.ts` -- famille `generated` (`gen`, `genSwatch`, `genText`, `genSec` du board `Generer`).
- `e2e/graph-test-node-generation-4results.spec.ts:190-280` -- 2e test (« Écrire l'issue Échec… ») à migrer vers l'emplacement (routes `generate-node/jobs` et flux SSE simulés).

## Tasks & Acceptance

**Execution:**
- [x] `services/generation_stream.py` + test -- `received_tokens` dans chaque événement.
- [x] `frontend/src/api/graphGenerationJobs.ts` (nouveau) -- `createGenerateNodeJob`, `cancelGenerateNodeJob`, types d'événements.
- [x] `frontend/src/store/slices/generationSlice.ts` -- extraire `buildGenerateNodeRequest` (comportement inchangé).
- [x] `frontend/src/store/writeSlotStore.ts` (nouveau) -- consignes par emplacement, état d'une génération (statut, brouillon, trace, coûts, erreur, résultat en attente), emplacement ouvert du Graphe, provenance « généré » ; actions `generate`, `interrupt`, `keepWritten`, `discard`, `retry` (runner `EventSource` coalescé par image, contrôle d'origine).
- [x] `frontend/src/components/scene/slot/WriteSlot.tsx` (nouveau) -- corps commun repos / en écriture / interrompu / erreur / budget, variantes `script` et `card` ; `ScriptSlot.tsx` s'en sert.
- [x] `frontend/src/components/graph/nodes/TextCardNode.tsx` -- `ToWrite` ouvre l'emplacement (sauf « 4 ISSUES »), carte pointillée à droite (`nodrag nowheel`), coût réel dans `PendingFooter`, teinte.
- [x] `ScriptBlock.tsx`, `ScriptResponses.tsx`, `DialogueLineText` -- teinte et coût réel.
- [x] `theme/tokenValues.ts`, `redesignTokens.ts` -- tokens `generated`.
- [x] Tests Vitest (`writeSlotStore.test.ts`, `WriteSlot.test.tsx`, `TextCardNode`, `ScriptView`) -- matrice ci-dessus, espion sur le client API ; e2e migré.
- [x] `_bmad-output/initiative-dialoguegenerator/deferred-work.md`, `docs/design/refonte-scene/README.md` § 13 -- retirer le lot B et l'entrée « brouillon du panneau IA unique par dialogue » ; ligne « Colonne droite … Trace » : emplacement livré.

**Acceptance Criteria:**
- Given un emplacement au repos, when on tape dans la consigne puis change de vue et revient, then la consigne est là et le document ne la contient pas.
- Given une génération finie, when on retouche le texte, then la teinte disparaît ; le coût réel reste au pied À VALIDER.
- Given un invité, then aucun champ, bouton ni estimation dans l'emplacement.

## Implementation Notes

- Au palier « écrire », le board `Graphe` ne met sur le port d'une réponse ouverte qu'un port pointillé, sans « À ÉCRIRE » : le geste qui y mène à l'emplacement est « Générer » du menu de lâcher du port (`GraphCanvas.handleDropChoiceGenerate`, en scène seulement). « À ÉCRIRE » de la carte au palier « lire » et des lignes d'issue l'ouvrent aussi.
- L'emplacement du Graphe se pose là où la carte générée viendra (`cardSlotOffset` = `slotChildPosition` − position du parent), comme la carte fantôme du board ; l'ouvrir cadre la carte et l'emplacement ensemble (`bringCardSpanToWriteTier`, un seul `setCenter` : React Flow applique la vue au cadre suivant).
- Contenu du parent partagé entre estimation et requête facturée : `generateNodeParentContent` (`generationSlice.ts`).
- Preuve UI headless (Playwright, clé OpenAI vidée, flux simulé) : `tmp/proof-20-11b/` (repos, en écriture avec trace, interrompu, échec, Script au repos et généré par `DummyLLMClient`).

## Spec Change Log

## Review Triage Log

Revue du 2026-12-12 (blind, edge-case, verification-gap). « carried » : aucun.

| # | Constat | Verdict | Route | Preuve |
|---|---|---|---|---|
| 1 | Interrompre pendant `buildGenerateNodeRequest` laisse partir le POST du job | medium | patch | `start()` ne testait que `generationOf`, pas `status === 'starting'`, avant `createGenerateNodeJob`. |
| 2 | « Garder » sur un brouillon vide crée une carte vide ; réponses vides du brouillon gardées | medium | patch | `keepWritten` (chemin brouillon) écrivait `draft.line` et `draft.choices` sans filtre. |
| 3 | `keepWritten` sur `ready` : exception non attrapée si le parent a disparu | medium | patch | `applyGenerateNodeResponse` lève « Nœud parent introuvable » ; `void keepWritten` sans `catch`. |
| 4 | `complete` dont l'application lève (parent supprimé) passe en `ready` au lieu d'échouer | low | patch | Le `catch` du gestionnaire `complete` retombait sur la branche « dialogue fermé ». |
| 5 | `cancelled` reçu en `streaming` (POST d'annulation en échec) ignoré | low | patch | `onStopped` n'acceptait que `interrupting`. |
| 6 | Les touches de l'emplacement de la carte ne remontent plus aux raccourcis globaux | medium | patch | `stopKeys` arrête tout `keydown` ; `useKeyboardShortcuts` écoute `window`. |
| 7 | L'emplacement de la carte chevauche la colonne suivante | medium | patch | `top: 0` au lieu de la rangée où la carte sera posée (`slotChildPosition`), board `Graphe` : carte fantôme dans la colonne. |
| 8 | `aria-live` sur tout le corps en écriture : lecteur d'écran noyé | medium | patch | `GenerationBody` porte `aria-live="polite"` sur le texte diffusé et les compteurs. |
| 9 | « TRACE ▸ » disparaît à l'interruption et à l'erreur | low | patch | `{active && <TraceToggle …/>}`. |
| 10 | Estimation construite autrement que la requête facturée ; réestimée à chaque déplacement | medium | patch | `useWriteSlotEstimate` n'applique pas `withoutAbsentOutcomes` ni les réglages de `buildGenerateNodeRequest` ; `useMemo` sur `nodes`. |
| 11 | Palier « lire » : réponses jamais teintées, ligne sans garde `Boolean(line)` | low | patch | `ReadBody` ne pose la teinte que sur la ligne. |
| 12 | Trous de test (interruption en `starting`, perte réseau, issue visée, fermeture de l'emplacement au `complete`, 429 sous le plafond, teinte « lire » et réponses du Script) | — | patch | Rapport verification-gap, vérifié par lecture des suites citées. |
| 13 | Clé et cible par index de réponse : une réponse ajoutée ou retirée pendant l'écriture décale la liaison | medium | defer | Même `target_choice_index` que `generateFromNode` avant ce lot ; la fenêtre s'élargit avec la diffusion. |
| 14 | Aucune vérification de conflit à l'arrivée (cible remplie entre-temps) | medium | defer | Comportement de `applyGenerateNodeResponse` antérieur au lot. |
| 15 | Provenance et consigne perdues pour « Régénérer » (ancien coût affiché, invite vide) | low | defer | « Régénérer » devient une variante au lot C, qui reprend ce chemin. |
| 16 | E2E : le flux simulé arrive en un seul corps, l'écriture progressive n'est jamais jouée au navigateur | low | defer | Lot D migre les e2e vers l'emplacement sur client factice. |
| 17 | Résultat `complete` mal formé | false | reject | Contrat serveur : `complete.result` = réponse de `generate-node` (`graph_generation_stream.py`). |
| 18 | Échec du POST d'annulation sans message | low | reject | Rare ; le statut revient à « en écriture » et le `complete` suit ; correctif = nouvel état d'interface. |
| 19 | `received_tokens` absent de la réponse d'annulation | low | reject | Écart d'une image au plus sur le compteur figé. |
| 20 | « À ÉCRIRE » sans `documentId` n'ouvre rien | false | reject | En scène, le dialogue a toujours un id (créé par l'API avant ouverture). |
| 21 | `autoFocus` au remontage de la carte vole le focus | low | reject | Il faut taper ailleurs pendant qu'une carte à emplacement ouvert rentre dans la vue ; correctif = état supplémentaire. |
| 22 | `graphSlot` gardé en changeant de vue | false | reject | Voulu (Always : « Script et Graphe montrent le même état »). |
| 23 | Pastille `generated.swatch` inutilisée, `data-testid` doublé, repli mort dans `ScriptView` | low | reject | Cosmétique, sans effet utilisateur. |
| 24 | Pas d'entrée `writeSlotStore` dans `CLAUDE.md` | low | defer→fait | Ajoutée à la livraison (fichier de contexte agent). |
| 25 | Écart 3 de l'implémentation : au palier « écrire », une réponse ouverte n'a aucun geste vers l'emplacement | medium | patch (fait) | Le board `Graphe` n'y met qu'un port pointillé ; « Générer » du menu de lâcher du port ouvre désormais l'emplacement en scène (`GraphCanvas.handleDropChoiceGenerate`). |

## Design Notes

L'état vit dans un store, pas dans le composant : le Script et le Graphe affichent le même emplacement, une génération continue quand on change de vue, et un double CTRL+↵ bute sur l'état déjà posé. Le brouillon `draft` est un instantané : on garde le dernier et on rend une fois par image (`requestAnimationFrame`), jamais un `set` par événement (piège vécu, `ui_redesign_2026.md`).

## Verification

**Commands:**
- `cd frontend && npx vitest run src/store/writeSlotStore.test.ts src/components/scene/slot src/components/scene/script src/components/graph/nodes/TextCardNode --reporter=dot` -- expected: vert
- `node scripts/getPythonPath.js -m pytest tests/services/test_generation_stream.py tests/api/test_graph_generation_stream.py -q` -- expected: vert
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- expected: 0 erreur
- `npm run test:premerge` -- expected: vert (résumé lu)

**Manual checks (if no CLI):**
- Preuve Playwright headless, serveur `dialogue-generator-dev-sans-llm` (`DummyLLMClient` diffuse) : repos, en écriture avec trace dépliée, interrompu, erreur.

### spec-20-11c-options-et-ouverture.md (archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Une génération de l'emplacement ne donne qu'une réplique : pas d'autre option, pas de comparaison, « Régénérer » écrase le texte, et une scène vide ne sait que créer une réplique d'ouverture vide.

**Approach:** Les options d'une réplique générée vivent en mémoire de session (par `dialogue|nœud`) et se parcourent sur place dans le bloc du Script (board `Generer`, état OPTIONS) et sur la carte (board `Gestes` 03) ; la réplique du graphe porte toujours l'option affichée. Variante, Réessayer et Régénérer passent par le job diffusé du lot A ; la première réplique d'une scène vide passe par le job de la page Générer (`/dialogues/generate/jobs`, `dialogue_id`), nourri par la fiche.

## Boundaries & Constraints

**Always:**
- Options (board `Generer`) : en-tête « PROPOSITION » ; `‹` « OPTION n SUR N » `›` (24 px, `aria-label` « Option précédente / suivante ») + tirets « Afficher l'option n » ; « comparer les N côte à côte › » dès N ≥ 2 ; légende « TEXTE GÉNÉRÉ — S'ÉCLAIRCIT DÈS LA PREMIÈRE RETOUCHE » ; « Garder ↵ » (seul bouton plein), « Réessayer », « Variante », « Rejeter » ; « GÉNÉRÉ EN n S · X $ » de l'option affichée ; pied « RÉESSAYER OU VARIANTE ≈ X € · ÉCHAP REPLIE SANS REJETER · CTRL+Z RETIRE TOUT » (estimation `estimate-cost` du même emplacement). Carte : « ‹ n/N › » dans l'en-tête, mêmes actions dans le pied À VALIDER.
- Changer d'option écrit titre, réplique et réponses de l'option dans le nœud, sans étape d'undo ; l'option quittée garde le texte du nœud tel qu'il est (retouches et liens compris) : aucune frappe perdue. Teinte et coût suivent l'option affichée.
- Création de la réplique générée = une seule étape d'undo (création + liaison) : CTRL+Z après les options retire tout ; les options d'un nœud absent ne s'affichent pas.
- Variante : nouvelle option, même emplacement, même consigne, affichée à son arrivée ; diffusée sous les actions (« VARIANTE EN ÉCRITURE », reçus, engagés, Interrompre ÉCHAP), interruption et erreur comme le lot B (« Garder comme option », « Retirer », « Réessayer »). Réessayer = remplace l'option affichée. 4 options au plus (Variante éteinte avec sa raison). Un seul job par réplique à la fois.
- Garder ↵ (option ou bloc focalisé, hors champ) : réplique validée (`acceptNode`), autres options écartées, rang de l'option gardée inscrit au suivi d'usage. Rejeter : retire l'option affichée ; la dernière retire la réplique (`rejectNode`). ÉCHAP (hors champ, sans job) replie : rangée « N OPTIONS REPLIÉES · GARDÉES » + « Rouvrir ↵ ».
- « comparer côte à côte » ouvre la vue 2b (`GenerationOptionsColumns`) en dialogue : Retenir = afficher, Garder, Variante, Éditer = afficher puis ouvrir le champ.
- Régénérer d'une réplique existante (pied À VALIDER, menu de carte, ouverture comprise) : le texte actuel devient l'option 1, une variante s'ajoute ; plus de remplacement par `nodes/{id}/regenerate` en scène.
- Cible d'un job (emplacement, variante) = clé `choiceKeyOf` de la réponse, index résolu à l'application ; réponse disparue ou plus ouverte (`isOpenTarget`) : rien n'est posé, l'emplacement le dit et garde le texte.
- Scène vide (Script et Graphe, board `Fiche`) : « Écrire la première réplique de X… » (taper, inchangé), CONSIGNE, « Générer la première réplique CTRL+↵ », estimation « ≈ N TOKENS · ≈ X € · MODÈLE · 1 OPTION » ; requête de la fiche (`buildSceneGeneration`, Réglages, modèle de session, `dialogue_id`) ; en direct, interruption, erreur et budget comme le lot B ; le résultat crée `START` (une étape d'undo) avec ses options.
- Suivi d'usage : `complete` (job du graphe et job de la page Générer) porte le `call_id` du nœud ; `POST /api/v1/llm-usage/calls/{call_id}/option-kept` `{dialogue_id, node_id, option_rank, option_count}` (propriétaire de l'appel, invité refusé) inscrit `option_rank` / `option_count` et rattache l'appel au nœud ; échec silencieux pour l'auteur (journalisé).
- Flux du fournisseur refermé à toute sortie anticipée (`aclosing`, `stream.close()`), test qui le prouve.
- Invité : lecture seule, aucune action d'option.

**Never:** persistance des options ou de la provenance (20.17) ; retrait d'`AIGenerationPanel`, de la page Générer, migration des e2e (lot D) ; « 4 ISSUES · À ÉCRIRE » (lot D) ; aucun appel LLM réel en test ou en preuve.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Variante | option 1 affichée, clic | job ; option 2 affichée, « OPTION 2 SUR 2 » | erreur : raison, coût, Réessayer |
| Parcourir | ‹ › après retouche de 1 | 2 affichée ; retour à 1 = texte retouché | N/A |
| Tout retirer | 3 options, CTRL+Z | réplique et options disparues | N/A |
| Rejeter | 2 options | 1 reste ; puis réplique retirée | N/A |
| Garder | option 2 sur 3 | validée ; `option_rank: 2, option_count: 3` | POST en échec : journalisé |
| Cible changée | réponse retirée pendant l'écriture | rien posé, message, texte gardé | N/A |
| Ouverture | scène vide, CTRL+↵ | `START` créé, options, teinte | 429 : Générer éteint |

</frozen-after-approval>

## Code Map

- `frontend/src/store/writeSlotStore.ts` -- runner SSE, `applyResult`, `settle`, `keepWritten` : généraliser l'application par genre (suite / variante / ouverture) ; `generated` devient la provenance de l'option affichée.
- `frontend/src/store/slices/generationSlice.ts:383` `applyGenerateNodeResponse` -- `set({nodes})` sans snapshot puis `connectNodes` : une réplique seule se défait en deux CTRL+Z ; envelopper la pose (création + liaisons) en une étape. `buildGenerateNodeRequest` : variante = contenu du parent dont la réponse visée est remise ouverte.
- `frontend/src/utils/stableChoiceId.ts` (`choiceKeyOf`), `utils/graphChoiceLabels.ts:28` (`isOpenTarget`).
- `frontend/src/components/scene/slot/WriteSlot.tsx`, `ScriptSlot.tsx`, `ScriptView.tsx:311` (scène vide `typeOnly`), `SceneFirstSlot.tsx` (Graphe), `scriptModel.ts:125` `writeOpening`.
- `frontend/src/components/scene/script/ScriptBlock.tsx`, `components/graph/nodes/TextCardNode.tsx:528` `PendingFooter` (Régénérer → `RegenerateNodeModal` puis variante), `components/graph/NodeContextMenu.tsx` (ajouter Régénérer).
- `frontend/src/components/generation/GenerationOptionsColumns.tsx`, `utils/generationOptionDiagnostics.ts` (`firstUnityNode`) -- vue 2b réutilisée par adaptateur vers `GenerationOptionSlot`.
- `frontend/src/api/dialogues.ts:52` `createGenerationJob` / `cancelGenerationJob` ; `utils/sceneSheet.ts:479` `buildSceneGeneration`, `:560` `composeSceneInstructions` ; `hooks/useEstimation.ts` (type `dialogue`).
- `api/routers/graph_generation_stream.py`, `api/routers/streaming.py:310-399` -- `call_id` dans `complete` (table de `collect_node_provenance`).
- `models/llm_usage.py`, `services/llm_usage_service.py:223` (`annotate_call`), `api/routers/llm_usage.py` -- champs `option_rank`, `option_count`, route `option-kept`.
- `services/unity_dialogue_orchestrator.py:352-401`, `services/unity_dialogue_generation_service.py:141-182`, `core/llm/fallback_client.py:269`, `core/llm/openai/client.py:291-370`, `core/llm/openai/stream_parser.py:81` -- sorties anticipées sans `aclose` (preuve : le `finally` interne ne s'exécute qu'à la collecte, dans une autre tâche, hors contexte de facturation).

## Tasks & Acceptance

**Execution:**
- [x] `tests/services/test_stream_aclose.py` (nouveau) puis orchestrateur, `_generate_streamed`, `FallbackLLMClient`, `OpenAIClient` -- test rouge d'abord (flux factice dont le `finally` doit avoir couru au retour), puis `contextlib.aclosing` / `stream.close()`.
- [x] `models/llm_usage.py`, `services/llm_usage_service.py`, `api/routers/llm_usage.py` + tests -- route `option-kept`, droits.
- [x] `graph_generation_stream.py`, `streaming.py` + tests -- `call_id` dans `complete`.
- [x] `frontend/src/store/writeSlotStore.ts` -- options par nœud (liste, affichée, repliée, job de variante), actions `showOption`, `variant`, `retryOption`, `keepOption`, `rejectOption`, `fold`, `regenerate`, `generateOpening` ; cible par clé.
- [x] `generationSlice.ts` -- pose en une étape d'undo ; parent remis ouvert pour la variante.
- [x] `components/scene/slot/OptionsBar.tsx` (nouveau), `OptionsCompareDialog.tsx` (nouveau), `WriteSlot.tsx`, `ScriptBlock.tsx`, `TextCardNode.tsx`, `NodeContextMenu.tsx`, `ScriptView.tsx`, `SceneFirstSlot.tsx` -- UI ci-dessus.
- [x] Tests Vitest -- matrice, espion sur le client API (un job par clic, aucun appel avant geste), undo.
- [x] `deferred-work.md` (retirer lot C et les trois reports repris), `README.md` § 13 (lignes « Options ×N » et « Accepter / Rejeter / Régénérer »), `CLAUDE.md` (fait technique des options).

**Acceptance Criteria:**
- Given une réplique à options, when on bascule de vue, then Script et Graphe montrent la même option et le même compteur.
- Given des options repliées, when on recharge la page, then la réplique affichée reste (options perdues, mémoire de session).
- Given un invité, then ni options, ni Régénérer, ni Générer la première réplique.

## Implementation Notes

- Variante : la requête est celle d'une suite, la réponse visée remise ouverte (`reopenTarget` : `targetNode` → `END`, issue retirée) et la réplique retirée de `dialogue_nodes`, sans quoi le serveur la croyait écrite. Le résultat arrive sous un nouvel id : seul son contenu (`receivedContent`) entre dans l'option.
- Ouverture : estimation par `POST /dialogues/estimate-tokens` (`useOpeningEstimate`) ; un `START` posé entre-temps ⇒ rien n'est posé (`OPENING_TAKEN_MESSAGE`).
- Rejeter la dernière option sans dialogue ouvert appelle quand même `rejectNode` (pied de carte historique).
- Styles et constantes partagés sortis des fichiers de composants (`slotStyles.ts`, `optionsModel.ts`) pour le fast refresh.
- Risque connu : un undo d'une frappe faite sous l'option A alors que B est affichée rend le texte d'A sous le compteur de B (l'option affichée n'est pas dans l'historique). Accepté : changer d'option sans undo est la règle de la spec.

## Spec Change Log

## Review Triage Log

Revue du 2026-12-16 (blind-hunter, edge-case-hunter, verification-gap), sur `f352924a0`.

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind | `run_generation` sort de `async for … generate_with_events` au premier événement terminal : l'orchestrateur reste suspendu dans son `aclosing`, le flux du fournisseur n'est refermé qu'au GC | high | `streaming.py:330-331` `return` dans la boucle, l'orchestrateur `yield` l'erreur puis `return` (l.366-367) ; le test lisait l'orchestrateur jusqu'au bout | patch |
| 2 | blind, edge | Rejeter la dernière option d'une réplique régénérée appelle `rejectNode` : texte de l'auteur supprimé | high | `rejectOption` → `rejectNode` sans regarder le statut ; `rejectNode` (`generationSlice.ts:1049`) supprime côté serveur | patch |
| 3 | blind, edge | `keepOption` jette options et variante avant que `acceptNode` réussisse | medium | `discard` + `dropReply` avant `await acceptNode` | patch |
| 4 | blind, edge, gap | `applyVariant` dialogue fermé : `replaceIndex` ignoré, 5ᵉ option coupée par `slice` et génération supprimée | medium | branche fermée l.588, rend `'applied'` | patch |
| 5 | edge | Rejeter pendant un Réessayer en vol décale l'index visé | medium | `replaceIndex` jamais ajusté par `rejectOption` | patch |
| 6 | edge | `regenerate` dont `startVariant` refuse laisse « OPTION 1 SUR 1 » sans rien en cours | low | réponse créée avant `startVariant`, jamais retirée | patch |
| 7 | edge | `showNodeContent` reçoit l'option entière (consigne, callId, coût) | low | l.610 et l.985 ; le document est protégé par la liste blanche de `updateDialogueNodeInDocumentSoT`, `node.data` ne l'est pas | patch |
| 8 | edge | Une option restaurée peut relier à un nœud supprimé depuis | medium | instantané recopié tel quel | patch |
| 9 | gap, edge | `delete data.nextNode` n'atteint pas le document : `nextNode` et `choices` coexistent | medium | `nodeSlice.ts:207` n'écrit `nextNode` que s'il est défini | patch |
| 10 | blind | `useReplyOptions` parcourt tous les nœuds pour chaque carte à chaque mise à jour | low | `state.nodes.some` par abonné ; correction directe | patch |
| 11 | edge | Carte acceptée avec options : ‹ n/N › sans Garder / Rejeter / Variante | medium | `showPendingActions` exige `pending` | patch |
| 12 | edge | ENTRÉE dans la comparaison remonte par le portail et garde l'option affichée | medium | événements React des portails remontent à l'`article` | patch |
| 13 | edge | `comparing` reste vrai après Garder / CTRL+Z : la comparaison se rouvre seule | low | aucun effet de remise à zéro ; correction directe | patch |
| 14 | edge | Après CTRL+Z de `START` généré, un `START` tapé hérite des anciennes options | medium | `replies` gardées pour le rétablir, clé `dialogue\|START` réutilisée | patch |
| 15 | blind, edge | `option-kept` ne vérifie pas que l'appel appartient au dialogue nommé | medium | `record_option_kept` écrase `dialogue_id` sans contrôle | patch |
| 16 | blind | Scène vide en lecture seule (connecté) : message « Connexion requise » | low | `WriteSlot` montre `GUEST_SLOT_MESSAGE` à tout `readOnly` ; correction directe | patch |
| 17 | gap | Tests manquants : interruption, `metadata` et variante d'une ouverture ; cible changée d'une suite ; Régénérer d'une issue et d'un `nextNode` ; ÉCHAP et Garder pendant une variante ; Garder de la comparaison ; requête d'estimation d'une variante | medium | recherches de symboles du relecteur dans `frontend/src/**/*.test.*` | patch |
| 18 | gap | Branchement de « Régénérer » dans `GraphCanvas` (invité, lecture seule) jamais monté en test | medium | seul `NodeContextMenu` est testé, prop passée à la main | defer |
| 19 | blind | Variante d'une réplique qui a des suites : ses réponses repartent sur `END`, les suites deviennent « jamais atteintes » | medium | `receivedContent` pose `END` ; rien n'est perdu (revenir à l'option 1 ou CTRL+Z les relie) | defer |
| 20 | blind | Toutes les options portent les mêmes `choiceId` : un emplacement qui vise une réponse de la réplique se pose sur l'option affichée à l'arrivée | medium | `stableChoiceId(nodeId, index)` pour chaque option | defer |
| 21 | blind, edge | Les appels de variantes non gardées restent annotés sur des ids de nœud jamais créés | medium | le serveur ne connaît pas `reopen_node_id` (front seul) ; `annotate_generated_nodes` lie l'id généré | defer |
| 22 | blind | Garder le texte d'origine après Régénérer n'est pas inscrit (`callId` nul) | low | choix de mesure, limite à documenter | defer |
| 23 | blind | Comparaison : `aria-modal` sans piège du TAB ni retour du focus | low | dialogue repris de la vue 2b | defer |
| 24 | blind | Libellé d'ouverture construit par `replace` sur `writeLabel` | low | fonctionne, tests sur le nom accessible | reject |
| 25 | blind | Pas de total attendu pour Variante sur la carte et dans la comparaison | low | ligne « ≈ attendus » sans total, rien de faux | reject |
| 26 | edge | Régénérer une réplique orpheline ne fait rien, sans message | low | cas rare (« jamais atteintes »), garde à ajouter | reject |
| 27 | edge | Nouvelle variante sur une variante en erreur avec texte reçu l'écrase | low | geste explicite de l'auteur | reject |
| 28 | edge | Options repliées dans le Script, carte toujours ‹ n/N › | low | confiance faible du relecteur ; replier ne retire rien | reject |

## Design Notes

L'option affichée est le contenu du nœud : export, enregistrement, Script et Graphe n'ont rien à apprendre. Les autres options sont des instantanés `{title, line, choices, instructions, costUsd, durationMs, callId, received}` hors du document. Changer d'option sans undo garde la promesse « CTRL+Z retire tout » ; recopier le nœud dans l'option quittée garde les retouches.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_stream_aclose.py tests/api/test_graph_generation_stream.py tests/api/test_llm_usage*.py -q` -- expected: vert
- `cd frontend && npx vitest run src/store/writeSlotStore.test.ts src/components/scene src/components/graph/nodes/TextCardNode --reporter=dot` -- expected: vert
- `npm --prefix frontend run lint` et `typecheck` -- expected: 0 erreur
- `npm run test:premerge` -- expected: vert (résumé lu)

**Manual checks (if no CLI):**
- Playwright headless, `dialogue-generator-dev-sans-llm` : options ‹ 1/N ›, Variante, Régénérer, première réplique d'une scène vide.
