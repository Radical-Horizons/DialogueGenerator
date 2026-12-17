---
title: 'Discuter d''une réplique avec l''IA (tiroir Discussion)'
type: feature
ticket: '21'
created: '2026-12-17'
status: done
baseline_revision: 'b4181d3c90cacdf818c7bdd1895287396282bd03'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Discussion.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - docs/architecture/conversations-ia.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R23

**Problem:** Le back-end des conversations IA (PR #103) existe sans aucune interface : l'auteur ne peut pas demander à l'IA pourquoi elle a écrit une réplique avant de la garder, la retoucher ou la régénérer.

**Approach:** Un tiroir Discussion de 380 px (board `Discussion.dc.html`, états `conversation`, `premier`, `invite`, `lecture`, `budget`, `plein`, `erreur`, `sans-generation`), ouvert par « Pourquoi ? » dans l'en-tête du bloc (Script), au pied de la carte (Graphe) et depuis la palette ; deux routes sans appel LLM (aperçu de la génération avant le premier envoi, estimation d'un tour) pour montrer la trace et le coût avant d'écrire quoi que ce soit.

## Boundaries & Constraints

**Always:** La maquette prime (libellés, ordre du tiroir : généré en diff → résumé de réflexion → ligne fixe de limite → fil → champ). Aucun appel LLM avant le clic Envoyer / CTRL+↵ ; estimation en tokens et **€** (convertie par le serveur), coût réel par réponse en **$** (`cost_usd`). Conversation créée au premier envoi seulement. Tours en série : champ verrouillé jusqu'à la réponse. Invité : aucun `POST`, aucun appel aux routes de conversation. Codes d'erreur lus sur `error.code` (le 409 `conversation_full` n'est jamais traité comme un conflit de révision). Un seul tiroir à la fois (Contexte, Lot, Discussion). ÉCHAP ferme, focus rendu au déclencheur (`useModalDrawer`). Raccourcis en CTRL.

**Never:** Liste des discussions dans le tiroir Versions (20.17). Questions sur l'interface ou le GDD depuis la palette, résolveurs `ui_help` / `gdd_query` (20.22). Notes d'intention (20.23). Tactile et téléphone (20.18) : le tiroir suit les règles de Contexte (pas en `compact`). Persister la provenance ou le `call_id` dans le document. Supprimer une discussion depuis l'UI. Toucher au contrat de génération.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R23 | Premier ouvert | Réplique dans `breakdown` (`success`, non `deleted`), aucune discussion | Tiroir état `premier` : diff déplié, modèle, heure (date hors du jour), option « n SUR N » si connue, résumé ou « PAS DE RÉSUMÉ DE RÉFLEXION », ligne de limite, 3 questions suggérées, « 0 / 40 MESSAGES », estimation ≈ tokens · € | Aperçu en échec : message dans le tiroir, rien n'est envoyé |
| R23 | Premier envoi | Question tapée, CTRL+↵ | `POST /ai-conversations` puis `POST …/messages` ; « MODÈLE RÉPOND… », champ verrouillé ; réponse avec heure · `x $` ; « ◆ 1 » apparaît | voir lignes d'erreur |
| R23 | Réouverture | La réplique a des discussions | Rouvre la plus récente (`updated_at`) avec ses messages ; « Nouvelle discussion » repart à l'état `premier` | — |
| R23 | Sans génération | Réplique absente du `breakdown` | « Pourquoi ? » grisé (`aria-disabled`), note « POURQUOI ? INDISPONIBLE · AUCUNE GÉNÉRATION RATTACHÉE » | — |
| R23 | Trace introuvable | Aperçu ou création → 404 `generation_trace_not_found` | Message du serveur affiché, « Pourquoi ? » grisé pour la session | — |
| R23 | Invité | Rôle `guest` | Tiroir verrouillé « LECTURE SEULE · MODE INVITÉ », lien « Se connecter pour discuter » (`/login`), aucun champ | Aucun appel aux conversations |
| R23 | Lecteur | `canEditDocument === false` ou 403 `dialogue_access_denied` | Tiroir verrouillé « LECTURE SEULE · SCÈNE PARTAGÉE » | 403 jamais affiché brut |
| R23 | Budget | 429 `QUOTA_EXCEEDED` | « BUDGET MENSUEL ATTEINT » (plafond, réglages du budget), champ verrouillé, question gardée | — |
| R23 | Pleine | 409 `conversation_full` ou 40 messages | « LIMITE ATTEINTE · 40 / 40 MESSAGES » + « Nouvelle discussion » | — |
| R23 | Erreur modèle | 502 `llm_error` ou réseau | « ÉCHEC · LE MODÈLE N'A PAS RÉPONDU », question remise dans le champ, bouton « Réessayer » | Message générique, jamais le texte brut |

</frozen-after-approval>

## Code Map

Back-end
- `api/routers/ai_conversations.py` -- routeur mince, `_raise_http` mappe les erreurs de domaine ; ajouter deux routes ici, déclarer `/preview` **avant** `/{conversation_id}`.
- `services/ai_conversation_service.py` -- `DialogueNodeSubjectResolver.resolve` (exige l'édition, 404 sans trace) ; `_estimate_turn_cost` (chars/4 + 1000 tokens de sortie) ; `_prepare_turn` (contexte du tour). Réutiliser, ne pas changer le contrôle de budget.
- `api/schemas/ai_conversations.py` -- `AIConversationGenerationResponse`, `AIConversationResponse`.
- `services/llm_usage_service.py` -- `record_option_kept` pose `record.option_rank` / `option_count` sur le record trouvé par `find_node_generation_record`.
- `api/routers/graph_cost.py:54` `_USD_TO_EUR_RATE` -- taux unique, déjà importé par `graph_rewrite.py`.
- `models/dialogue_structure/unity_dialogue_node.py` -- `output_text` = arguments `{title, node: {line, …}}` : la réplique d'origine est `node.line`.
- Tests : `tests/api/test_ai_conversations.py` (fixture `env`, `_seed_generation`, `ScriptedClient` qui compte les appels).

Front
- `frontend/src/api/llmUsage.ts:140` `getDialogueCosts` -- signal a priori (`breakdown[].node_id`, `success`, `deleted`).
- `frontend/src/components/scene/shell/SceneShell.tsx` -- montage des tiroirs (732-745), `contextDrawerAllowed` (438), exclusivité faite à la main (265-278, 407-410, 444-456), `paletteCommands` (529-578).
- `frontend/src/components/scene/shell/useModalDrawer.ts`, `contextDrawerStyles.ts` (`CONTEXT_DRAWER_WIDTH`, `DRAWER_SHADOW`, `monoCaps`, `formatTokens`, `formatEuros`), cadre d'`aside` de `SceneContextDrawer.tsx:125-187` -- recopier ce cadre et cet en-tête.
- `frontend/src/components/scene/shell/SceneStatusBar.tsx:91-108`, `lot/SceneLotStatus.tsx:58` -- autres ouvreurs qui ferment les tiroirs.
- `frontend/src/components/scene/script/ScriptBlock.tsx` -- `ScriptSpeakerHeader` prop `aside` (79-127, 263-296) : place de « Pourquoi ? ».
- `frontend/src/components/graph/nodes/TextCardNode.tsx` -- `WriteBody` (913-1007), `PendingFooter` (546-623), `chainStopProps`, `nodrag`, garde `canWrite`/`useSceneReadOnly`.
- `frontend/src/utils/wordDiff.ts` (`diffWords`), `components/shared/DialogueLineText.tsx` (`rewrite: {mode: 'diff', changes}`), `utils/dialogueLineBlocks.ts` -- base du composant de diff.
- `frontend/src/store/writeSlotStore.ts` -- `useReplyOptions` (`options[].callId`, `shown`), `arrivals` (nouvelle génération ⇒ relire les coûts).
- `frontend/src/components/graph/BudgetReachedNotice.tsx`, `utils/budgetReached.ts` (`isQuotaExceededError`, `isBudgetReached`), `api` `getBudget` -- état budget (comme `sceneLotStore.ts:278-287`).
- `frontend/src/components/scene/slot/useWriteSlotEstimate.ts:111` -- libellé de modèle (`display_name` en capitales).
- `frontend/src/hooks/useSceneReadOnly.ts`, `store/utils/dialogueOrigin.ts` (`openDialogueId`), `useGraphStore.selectedNodeId`, `scriptPathStore`.
- `frontend/src/components/shared/generalShortcuts.ts` + `__tests__/singleKeyShortcuts.textarea.test.tsx` -- CTRL+↵ n'est pas une touche seule.

## Tasks & Acceptance

**Execution:**
- [x] `api/schemas/ai_conversations.py`, `services/ai_conversation_service.py`, `api/routers/ai_conversations.py` -- `generation` gagne `output_line` (tiré de `output_text` à la lecture, donc aussi pour les discussions existantes) et `option_rank`/`option_count` (copiés du record à la création) ; `max_messages` sur la conversation ; `POST /ai-conversations/preview` `{subject, content?}` → `{generation, estimate, max_messages}` (mêmes contrôles que la création, rien d'écrit, aucun appel) ; `POST /ai-conversations/{id}/estimate` `{content?}` → `estimate` ; `estimate = {model_name, prompt_tokens, completion_tokens, estimated_cost_usd, estimated_cost_eur}` ; invité refusé sur les deux -- trace et coût avant l'écriture.
- [x] `tests/api/test_ai_conversations.py` -- aperçu (200, `output_line`, option, aucun appel LLM ni conversation créée), 403 lecteur, 404 sans trace, invité refusé, estimation d'un tour, `max_messages`.
- [x] `frontend/src/api/aiConversations.ts` -- client et types des 7 routes utilisées.
- [x] `frontend/src/store/discussionStore.ts` -- tiroir (nœud ouvert), aperçu, conversation active, envoi (création au premier envoi), état d'erreur par code, nœuds indisponibles pour la session, discussions par nœud (une liste `?dialogue_id=` par scène, comptée par `node_id`), estimation (après chaque tour et 400 ms après la frappe) ; vidé au changement de dialogue.
- [x] `frontend/src/hooks/useDiscussionAvailability.ts` -- un `getDialogueCosts` par scène, relu à chaque `arrivals` ; rend l'état d'une réplique (`available` | `none` | `lost`).
- [x] `frontend/src/components/shared/LineDiff.tsx` -- diff mot à mot de deux répliques brutes (rendu `DialogueLineText` en mode diff, légende « barré / teinté », comptes −n · +m mots) ; réutilisable par 20.17.
- [x] `frontend/src/components/scene/discussion/` -- `DiscussionDrawer.tsx` (cadre et en-tête des tiroirs, sections du board, champ, CTRL+↵), `WhyButton.tsx` (actif, grisé avec raison, « ◆ n »), libellés réunis dans `discussionLabels.ts`.
- [x] `ScriptBlock.tsx`, `TextCardNode.tsx` -- « Pourquoi ? » dans l'`aside` de l'en-tête du bloc et dans un pied de carte (palier « écrire », hors chaîne de TAB comme les boutons du pied).
- [x] `SceneShell.tsx`, `SceneStatusBar.tsx`, `SceneLotStatus.tsx` -- montage, exclusivité avec Contexte et Lot, commande de palette « Pourquoi cette réplique ? » (réplique sélectionnée, sinon dernière lue du Script ; absente si indisponible).
- [x] `generalShortcuts.ts` -- CTRL+↵ « Envoyer la question (Discussion) ».
- [x] Vitest : `discussionStore.test.ts` (mapping 404/403/409/429/502, verrou pendant le tour, création au premier envoi, réouverture), `DiscussionDrawer.test.tsx` (les 8 états), `LineDiff.test.tsx`, `WhyButton.test.tsx`, cas Script/carte/palette.
- [x] `e2e/scene-discussion.spec.ts` + `e2e/helpers/` -- routes simulées (`page.route`) : ouvrir, envoyer, lire réponse et coût ; aucun appel réel.
- [x] `docs/architecture/conversations-ia.md`, `docs/api/api-contracts-api.md`, `CLAUDE.md` (Faits techniques) -- nouvelles routes et front.

**Acceptance Criteria:**
- R23: WHEN l'auteur clique « Pourquoi ? », the system shall ouvrir le tiroir sans aucun appel LLM et sans créer de conversation.
- R23: WHILE un tour est en cours, the system shall verrouiller champ et bouton, et n'envoyer qu'une question à la fois.
- R23: WHEN un tiroir Contexte ou Lot s'ouvre, the system shall fermer le tiroir Discussion, et inversement.
- R23: WHEN une génération arrive dans la scène, the system shall rendre « Pourquoi ? » actif sur sa réplique sans recharger la page.

## Design Notes

- Option « n SUR N » : `generation.option_rank/option_count` (option gardée), sinon rang de l'option dont `callId === generation.call_id` dans `useReplyOptions`, sinon segment omis.
- « EN ANGLAIS » est la mention fixe de la maquette à côté du résumé (« OPENAI · EN ANGLAIS »).
- Questions suggérées génériques : « Qu'est-ce qui vient des fiches ? », « Qu'as-tu ajouté que la consigne ne demandait pas ? », « Pourquoi finir ainsi ? ».
- Exclusivité des tiroirs : on garde le motif existant (chaque ouvreur ferme les autres) ; une consolidation en store serait un refactor hors périmètre.
- Pas de liste de discussions dans le tiroir : « Nouvelle discussion » (en-tête et état plein) suffit, la liste est à 20.17.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_ai_conversations.py tests/services/test_ai_conversation_service.py -q` -- expected: vert
- `cd frontend && npx vitest run src/store/discussionStore.test.ts src/components/scene/discussion src/components/shared/LineDiff.test.tsx src/__tests__/singleKeyShortcuts.textarea.test.tsx --reporter=dot` -- expected: vert
- `npx playwright test e2e/scene-discussion.spec.ts` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur

**Manual checks:**
- Navigateur intégré (`dialogue-generator-dev-sans-llm`) : tiroir ouvert sur une réplique générée, diff, coût estimé, réponse factice avec son coût.

## Review Triage Log

Lentille `quick` (1 relecteur, revue par inspection). Les 10 constats sont vérifiés dans le code. Tous ont été corrigés en `patch` par la session, faute de pouvoir reprendre l'implémenteur après compaction. Aucun `defer`, aucun bouclage.

| # | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|
| 1 | Discussion remplacée par Lot (CTRL+MAJ+↵, palette) : l'enveloppe perd `inert` | medium | Le nouveau tiroir monte pendant que l'ancien est encore là (`wasInert` vrai). Le cleanup de l'ancien retire `inert`. La fermeture se faisait par effet, contre la Design Note « chaque ouvreur ferme les autres ». | patch : `toggleLot`, `toggleContext`, `openLot` et la palette « Pourquoi » ferment les autres tiroirs dans le même rendu ; test `SceneShell` « inerte derrière lui » |
| 2 | 404 `generation_trace_not_found` à la création : rien n'est affiché, l'envoi est muet | medium | Le drawer exigeait `!generation` pour `failed` ; `send` revenait sans rien dire. La ligne « Trace introuvable » de la matrice n'était pas tenue. | patch : `failed` ne dépend plus de la génération, le champ est verrouillé ; test drawer |
| 3 | « Pourquoi ? » actif sur une réplique seulement réécrite (CTRL+K) | medium | `breakdown` citait les appels `rewrite-span` ; le résolveur les ignore, d'où un 404 au clic. | patch : `node_generation` dans `NodeCostEntry` (vient de `NOT_NODE_GENERATION_ENDPOINTS`) et filtre dans `generatedNodeIds` ; tests pytest et hook |
| 4 | AC « génération arrivée ⇒ actif sans recharger » non tenu hors emplacement et lot de scène | medium | `arrivals` n'est incrémenté ni par le lot de la sélection multiple ni par `generateFromNode`. | patch : relecture 500 ms après l'apparition d'une réplique sans génération connue ; test hook |
| 5 | Fermer puis rouvrir pendant un tour rouvre le champ (deux questions à la fois) | medium | `close` remettait `sending` à faux ; `send` abandonnait la réponse (`stillOn`). | patch : `turnsInFlight` par dialogue et réplique ; la réponse se pose dans le tiroir rouvert ; test store |
| 6 | Tout 429 traité comme budget atteint | low | `failTurn` ne lisait pas `error.code`, contre la contrainte « codes lus sur `error.code` ». | patch : `isQuotaExceededError` ; un autre 429 devient « Réessayer » ; test store |
| 7 | Légende du diff différente du board | low | Le board écrit sans 12 px `muted`, `ins` en `dia` avec un padding `0 3px` ; le code avait mono 10 px. | patch : valeurs du board |
| 8 | Libellé « INCHANGÉE DEPUIS » absent du board et tronqué | low | Le board ne connaît que « COMPARÉE À L'ACTUELLE ». | patch : libellé retiré |
| 9 | Documentation « hors chaîne de TAB » fausse pour le bouton de la carte | low | Le bouton est un arrêt de la chaîne de la carte, comme « + Réponse », mais reste hors de l'ordre de TAB de la page. | patch : texte de `CLAUDE.md` et de `conversations-ia.md` |
| 10 | JSDoc orpheline au-dessus de `footRowStyle` | low | Commentaire de « + Réponse » rattaché au mauvais style. | patch : remis sur `addChoiceButtonStyle` |
