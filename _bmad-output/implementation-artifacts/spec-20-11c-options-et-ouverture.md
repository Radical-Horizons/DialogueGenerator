---
title: "Story 20.11 lot C — options sur place, Régénérer en variante, première réplique d'une scène vide"
type: 'feature'
created: '2026-12-12'
status: 'done'
baseline_commit: '6948b7e3860dba71e02c0fa789d7ff0671503f02'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/.claude/rules/graph_editor.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-11b-emplacement-a-ecrire.md'
---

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
