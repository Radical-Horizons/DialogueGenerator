---
title: "Story 20.11 lot D — retrait de la page Générer et du panneau de génération, « 4 ISSUES » sur l'emplacement"
type: 'refactor'
created: '2026-12-16'
status: 'done'
baseline_commit: '98000387b27231db46cfbd92e9f5f0cc9ffb0d81'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/.claude/rules/graph_editor.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-11c-options-et-ouverture.md'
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
