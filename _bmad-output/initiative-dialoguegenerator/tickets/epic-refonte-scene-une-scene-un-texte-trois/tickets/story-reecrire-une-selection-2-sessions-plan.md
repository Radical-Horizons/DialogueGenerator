---
title: 'Réécrire une sélection (CTRL+K) — diff dans le texte'
type: feature
ticket: '13'
created: '2026-12-16'
status: done
baseline_revision: '56c340a332aff363a4bcb8e69212a65355b3cb8a'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Reecrire.dc.html
  - docs/design/refonte-scene/Lot.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - .claude/rules/graph_editor.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R14

**Problem:** Pour retoucher un passage, l'auteur doit le réécrire à la main ou régénérer toute la réplique. Il n'existe ni geste « réécrire cette sélection » (CTRL+K, board `Reecrire`), ni endpoint `rewrite-span` (A5), ni bouton « Réécrire CTRL+K » dans la revue en série (board `Lot`, note de 20.12 lot C).

**Approach:** Nouvel endpoint `POST …/graph/rewrite-span` (+ `…/rewrite-span/estimate`, sans appel LLM) qui construit le contexte par `GraphPromptContextFactory` et renvoie trois remplacements de la plage. Côté front, un store de session et une carte inline sous le champ : consigne, estimation, puis diff mot à mot dessiné dans le texte rendu (`DialogueLineText`), accepté d'un coup (TAB), changement par changement (CTRL+→) ou refusé (ÉCHAP), le tout en une étape d'undo. Valable pour la réplique et les réponses, dans le Script, les cartes du graphe et la revue en série.

## Boundaries & Constraints

**Always:**
- Le texte ne s'écrit que par les écrivains existants (`commitNodeText`, `updateChoiceText`) : une acceptation = **une** étape d'undo (`runAsSingleUndoStep`, `lastFieldEdit` remis à zéro avant et après).
- Plage en positions UTF-16 du texte brut (`*…*` compris) ; le diff se dessine dans le rendu, jamais dans le `<textarea>` (D4).
- CTRL+K sans sélection ouvre la palette, comme aujourd'hui. Pendant une proposition, TAB, CTRL+→ et ÉCHAP appartiennent au diff (capture `window`, avant Script, revue et React Flow).
- Invité, lecture seule, téléphone (`compact`) : aucun geste de réécriture. Serveur : invité 403, 403 `dialogue_access_denied` sans droit d'édition, budget 429 sur l'estimation, 422 plage invalide, 502 réponse LLM inutilisable ou erreur fournisseur — sans détail du fournisseur ni secret dans la réponse.
- Raccourcis en CTRL ; libellés en termes techniques usuels (liste en Design Notes), board et README alignés.
- Estimation et coût en euros convertis par le serveur ; aucun taux dans le front.

**Never:**
- Pas de jugement / relecture LLM (20.15–20.16), pas de versions persistées d'une réplique (20.17), pas de geste tactile (20.18).
- Pas de diff stylé dans un `<textarea>`, pas de nouvelle dépendance npm de diff.
- Ne pas déléguer au serveur l'écriture du document : il renvoie du texte, le front pose.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R14 | Sélection dans le champ ouvert | textarea, sélection non vide, CTRL+K | champ fermé, plage projetée dans le rendu (teinte de sélection), carte « CTRL+K · consigne » focalisée, estimation affichée | — |
| R14 | Sélection dans le texte rendu | sélection DOM dans la lecture d'un champ éditable, CTRL+K | même chose (offsets par `projectedSelection`) | sélection hors champ → palette |
| R14 | Lancer | ↵ dans la consigne | 3 propositions ; diff de la 1re dans le texte ; `‹ 1/3 ›`, coût réel, « Réessayer » | 429/502/réseau : message dans la carte, texte intact |
| R14 | Accepter | TAB | plage remplacée, texte accepté teinté, « PASSAGE REMPLACÉ · CTRL+Z ANNULE » ; CTRL+Z rend l'original et ramène la proposition | — |
| R14 | Changement suivant | CTRL+→ ×n | chaque appui accepte le changement suivant (teinté) ; au dernier, état accepté | — |
| R14 | Refuser | ÉCHAP | texte intact, « PROPOSITION REFUSÉE · CTRL+Z LA RÉAFFICHE » + « Revoir la proposition » | — |
| R14 | Texte changé entre-temps | le champ a bougé (autre vue, undo) pendant la proposition | la proposition est fermée sans rien écrire | — |
| R14 | Revue en série | bouton « Réécrire CTRL+K » ou CTRL+K dans la réplique courante | sélection courante, sinon toute la réplique | — |
| R14 | Endpoint | plage hors bornes / vide, `field=choice` sans réponse | 422 | aucun appel LLM |

</frozen-after-approval>

## Code Map

Serveur
- `api/routers/graph_generation.py:86,98-146` — `_reject_guest_user`, `_check_budget_or_raise` (429) : à réutiliser.
- `api/routers/graph_expansion.py:225-240` — motif 403 : `persistence_service.require_edit` + `DialogueAccessDeniedError` → `dialogue_access_denied`.
- `api/routers/ai_conversations.py:134-150`, `services/ai_conversation_service.py:860-905` — appel LLM unique, budget, 502 générique `llm_error`, « réponse inutilisable ».
- `api/routers/graph_cost.py:54,206,278,286,401` — `_USD_TO_EUR_RATE`, `_resolve_model_and_provider`, `estimated_completion_tokens`, EUR.
- `api/routers/graph_router_helpers.py:29,70,100,114` — `resolve_and_enrich_graph_context`, `create_llm_client_for_router`, `apply_max_completion_tokens`, `apply_reasoning_effort`.
- `services/graph_prompt_context.py:51,117,124` — `build(...)` (bloquant → `asyncio.to_thread`), `render(body, max_choices)`, `default_system_prompt()`.
- `services/dialogue_path_context.py:99,241` — `build_ancestor_path_steps`, `format_path_history_lines` (historique jusqu'au nœud).
- `services/llm_call_provenance.py:31`, `services/llm_usage_service.py:225` — `capture_llm_calls`, `annotate_call(call_id, dialogue_id, node_id)`.
- `api/schemas/graph.py:171` (`GenerateNodeRequest`, modèle des champs de contexte), `api/schemas/graph_generation_settings.py:20`.
- `api/middleware/cost_governance.py:23` — liste des pré-contrôles : ajouter la route.
- `api/main.py:790-811` — enregistrement des routers graph.
- Tests modèles : `tests/api/test_graph_single_generation_budget.py:76-82` (`_provide`, 429), `tests/api/test_graph_generation_provenance.py:130-187` (client factice, usage réel, writer-a/writer-b).

Front
- `hooks/useKeyboardShortcuts.ts:129,139` — registre global, `ctrl+k` déjà dans `allowedInInputs` ; `components/layout/Dashboard.tsx:349` (palette).
- `components/scene/InSituTextField.tsx:43-45,171,206,219,293,351,382-413` — champ in-situ (variants), `projectedSelection`, `onKeyDown`, lecture `DialogueLineText`.
- `components/scene/DialogueLineField.tsx:56`, `DialogueChoiceField.tsx:42,75`, `nodeTextField.ts:14` — écrivains `line` / `choices[].text`, `targetKey`.
- `components/shared/DialogueLineText.tsx:19-84`, `utils/dialogueLineBlocks.ts:16-28` — rendu par blocs (`textStart/textEnd`), `Tinted`, `redesignGenerated`.
- `store/slices/undoSlice.ts:131` `runAsSingleUndoStep` ; `store/slices/nodeSlice.ts:821-984` (`lastFieldEdit`, `updateNode`, `updateChoiceText`).
- `components/scene/slot/WriteSlot.tsx:405-408,579`, `hooks/useEstimation.ts:64`, `utils/formatCurrency.ts:67` — affichage « ≈ N TOKENS · ≈ X € ».
- `components/scene/lot/SceneLotReview.tsx:232-267,432-503,718-763` — touches de la revue, pied, réplique et réponses courantes.
- `components/scene/script/ScriptBlock.tsx:284-285`, `script/ScriptResponses.tsx:218-221`, `components/graph/nodes/TextCardNode.tsx:478-480,705-706` — où les champs vivent.
- `utils/sceneSheet.ts` `buildSceneGeneration`, `hooks/useSceneSheet.ts` `useSceneGeneration` — PJ/PNJ, fiches, lieu, tons, profil de la fiche.
- `api/graph.ts:93` (client), `types/graph.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `api/schemas/graph_rewrite.py` -- `RewriteSpanRequest(GraphGenerationSettings)` : `dialogue_id`, `node_id`, `field: 'line'|'choice'`, `choice_id?`, `text`, `start`, `end`, `instruction` (vide = consigne par défaut), champs de contexte de `GenerateNodeRequest` (`context_selections`, PNJ, PJ, tags, profil, `dialogue_nodes`) ; `RewriteSpanEstimate` (tokens, `estimated_cost_usd/eur`, modèle) ; `RewriteSpanResponse` (`variants: [str]×3`, `call_id`, `cost_usd`, `cost_eur`, modèle) -- contrat validé (plage dans le texte, non vide).
- [x] `services/graph_rewrite_span.py` -- prompt : `factory.build` + `render(body, 0)` où le corps donne l'historique du chemin, la réplique / réponse entière avec la plage balisée, la consigne, et impose « trois remplacements de la seule plage, même langue et conventions » ; sortie `RewriteSpanLLMResponse` ; nettoyage (doublons, vides, identiques à l'original) ; < 1 variante utilisable → erreur domaine -- logique testable hors HTTP.
- [x] `api/routers/graph_rewrite.py` + `api/main.py` + `api/middleware/cost_governance.py` -- `POST /graph/rewrite-span/estimate` et `POST /graph/rewrite-span` : invité refusé, `require_edit` → 403, 422, budget 429, `capture_llm_calls` + `annotate_call`, erreurs → 502 génériques.
- [x] `tests/api/test_graph_rewrite_span.py` -- contrat, estimation (coût EUR, aucun appel LLM), 422, 429, 502 (erreur fournisseur, réponse vide), invité 403, 403 sans droit, prompt (contexte de la fiche, plage, consigne, pas de clé ni de secret), provenance du call_id.
- [x] `frontend/src/utils/wordDiff.ts` (+ test) -- découpe mots/espaces, LCS, regroupement en changements `{start,end (original), del, ins}` ; `applyChanges(original, changes, n)` -- base du diff et de l'acceptation partielle.
- [x] `frontend/src/api/graphRewrite.ts`, `types/graph.ts` -- clients `estimateRewriteSpan`, `rewriteSpan` -- appels typés.
- [x] `frontend/src/store/rewriteStore.ts` (+ test) -- une réécriture active `{targetKey, nodeId, field, choiceKey, baseText, start, end, instruction, status, proposals, index, accepted, error, cost}` ; `open`, `launch`/`retry`, `select(±1)`, `acceptAll`, `acceptNext`, `refuse`, `review`, `undoAfterDone`, `close` ; écriture via les écrivains existants en une étape d'undo ; fermeture si le texte du champ ne vaut plus `baseText` -- toute la logique hors composant.
- [x] `frontend/src/components/scene/rewrite/RewriteCard.tsx`, `RewriteDoneBar.tsx`, `useRewriteKeys.ts` -- carte (consigne, estimation, TAB / CTRL+→ / ÉCHAP, `‹ 1/3 ›`, coût, Réessayer, erreurs) et barre d'état après coup ; touches en capture `window` ; CTRL+Z après coup -- board `Reecrire`.
- [x] `frontend/src/components/shared/DialogueLineText.tsx` -- prop `rewrite` (plage, changements, nb acceptés, teinte de sélection, plage acceptée teintée) qui découpe chaque bloc par positions brutes -- diff dans le rendu.
- [x] `frontend/src/components/scene/InSituTextField.tsx`, `DialogueLineField.tsx`, `DialogueChoiceField.tsx` -- CTRL+K avec sélection (champ ouvert ou lecture) → `rewriteStore.open`, carte sous le champ, rendu en lecture forcé pendant la réécriture ; hors scène éditable : rien -- les quatre lieux d'un coup (Script, cartes, réponses, revue).
- [x] `frontend/src/components/scene/lot/SceneLotReview.tsx` -- bouton « Réécrire CTRL+K » après Rejeter (sélection courante sinon toute la réplique) ; G/R/J/K/TAB/ÉCHAP inertes pendant une réécriture -- note de 20.12 lot C.
- [x] Script (fil) -- indications « TAB · ACCEPTER LA RÉÉCRITURE / ÉCHAP · LA REFUSER » pendant une proposition -- board.
- [x] Tests Vitest : `wordDiff`, `rewriteStore` (undo une étape, texte changé, refus/CTRL+Z), `RewriteCard`/champ (CTRL+K avec et sans sélection, TAB/CTRL+→/ÉCHAP), `SceneLotReview` (bouton) ; E2E `e2e/scene-rewrite.spec.ts` sur route factice -- preuve des critères.
- [x] `docs/design/refonte-scene/README.md`, `Reecrire.dc.html`, `Lot.dc.html`, `CLAUDE.md` (fait technique) -- libellés alignés, raccourci « 20.13 » à jour.

**Acceptance Criteria:**
- R14: WHEN l'auteur sélectionne un passage d'une réplique ou d'une réponse (Script, carte au palier écrire, revue) et presse CTRL+K, the system shall ouvrir la carte de consigne sous le texte, avec l'estimation avant tout appel.
- R14: WHEN il lance, the system shall montrer trois propositions une à une en diff dans le texte rendu, avec `‹ k/3 ›`, le coût réel et « Réessayer ».
- R14: WHEN une proposition est acceptée (TAB ou CTRL+→ jusqu'au bout), the system shall remplacer la plage en une seule étape d'undo et teinter le texte accepté jusqu'à sa retouche.
- R14: WHEN l'auteur presse CTRL+K sans sélection, the system shall ouvrir la palette comme avant.
- R14: WHERE l'utilisateur est invité, en lecture seule ou au téléphone, the system shall n'offrir aucune réécriture.

## Design Notes

- **Prompt** : `PromptEngine` porte un contrat « nœud ». Le corps l'écarte explicitement pour cette requête et la sortie est imposée par `response_model` ; `max_choices=0`. Si le contrat reste ambigu à l'essai (Dummy), ajouter à `PromptInput` un drapeau qui le retire — décision à noter.
- **Diff** : changements = suites contiguës non communes ; une insertion pure s'accroche à sa position d'origine. `DialogueLineText` rend chaque bloc en intersectant ses `[start,end)` bruts avec les segments ; l'insertion est dessinée dans le bloc qui contient son ancre. Le texte remplacé peut contenir `*` : il est affiché brut dans le `<ins>`, reparsé une fois accepté.
- **Acceptation partielle** : CTRL+→ écrit à chaque appui `applyChanges(base, changes, n)` dans **une** étape d'undo pour toute la séance (premier appui ouvre l'étape, les suivants remplacent sans nouvelle étape via `skipUndo`) ; ainsi CTRL+Z annule toute la réécriture.
- **Libellés** (avant → après) : « Réécrire une phrase » → « Réécrire une sélection » ; « CTRL+→ MOT PAR MOT » → « CTRL+→ CHANGEMENT SUIVANT » ; « ↵ RELANCER » avant tout lancement → « ↵ LANCER » ; « PHRASE REMPLACÉE · CTRL+Z ANNULE » → « PASSAGE REMPLACÉ · CTRL+Z ANNULE » ; « PROPOSITION REFUSÉE · CTRL+Z LA RAMÈNE » → « PROPOSITION REFUSÉE · CTRL+Z LA RÉAFFICHE » ; aria « Demander à l'IA sur la sélection » → « Réécrire la sélection » ; « Consigne pour la phrase sélectionnée » → « Consigne de réécriture ».
- **Choix tranchés (option la plus complète)** : sélection prise aussi dans le texte rendu, pas seulement dans le `<textarea>` ; bouton de revue sans sélection = toute la réplique ; consigne vide autorisée (consigne par défaut du serveur).

## Review Triage Log

Passe 1 (lentille quick) — high 1, medium 5, low 3, false 0, maybe-false 0.

| # | Constat | Verdict | Route | Preuve / action |
|---|---------|---------|-------|-----------------|
| 1 | `requestSeq` partagé entre estimation et lancement : le minuteur d'estimation (600 ms) jette la réponse payée, carte bloquée sur `loading` | high | patch | `rewriteStore.launch` sort sans changer le statut si `seq !== requestSeq` ; `RewriteCard` relance `refreshEstimate` après chaque frappe. Compteurs séparés + test. |
| 2 | `annotate_call(call_id, dialogue, node)` : l'appel de réécriture devient « la génération du nœud » (prompt historique, conversations IA) | medium | patch | `get_by_dialogue_and_node` (deux dépôts) et `find_node_generation_record` prennent le record le plus récent du nœud, quel que soit l'endpoint. Exclure `graph/rewrite-span` de ces recherches. |
| 3 | Dans la revue, CTRL+K sans sélection réécrit toute la réplique au lieu d'ouvrir la palette | low | rejeté | Conforme à la ligne « Revue en série » de la matrice (« sinon toute la réplique ») ; palette accessible par l'en-tête ; un garde de focus ajouterait une branche pour un cas rare. |
| 4 | `close()` laisse une acceptation partielle (CTRL+→) dans le texte quand la proposition est quittée autrement qu'à ÉCHAP | medium | patch | `close` n'appelle pas `undoPartialAcceptance` ; démontage du champ (ALT+1/2) le déclenche. Défaire l'étape si elle est au sommet de la pile. |
| 5 | ÉCHAP sur la barre « accepté / refusé » ferme aussi la revue | medium | patch | Branche `else` de `handleRewriteKey` sans `consume(event)` ; `SceneLotReview` voit ÉCHAP non empêché. |
| 6 | Brief de la fiche non envoyé au prompt de réécriture | low | rejeté | Historique du chemin, fiches, PNJ/PJ, tons et profil sont envoyés ; ajouter le brief demande un champ d'API (surface publique). Choix noté par l'implémentation. |
| 7 | `dialogueId` lu dans `dialogueMetadata.filename` au lieu d'`openDialogueId` | medium | patch | `openDialogueId` = `documentId || filename`, utilisé par les autres requêtes asynchrones. |
| 8 | `CLAUDE.md` dit encore « Réécrire (CTRL+K) n'y est pas : 20.13 » | low | patch | Tâche de doc du plan ; phrase devenue fausse. |
| 9 | Couleur de barré en dur `rgba(255,255,255,0.5)` dans `DialogueLineText` | low | patch | Les autres couleurs de la réécriture sont des tokens ; correction directe. |
| 10 | Trous de test : sélection dans le texte rendu, absence de secret dans le prompt envoyé, cas « chargement bloqué » | medium | patch | Aucun test ne couvre ces lignes de la matrice / du plan. |

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_graph_rewrite_span.py -q` -- expected: vert
- `cd frontend && npx vitest run src/utils/wordDiff.test.ts src/store/rewriteStore.test.ts src/components/scene/rewrite src/components/scene/lot --reporter=dot` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur
- `npx playwright test e2e/scene-rewrite.spec.ts` -- expected: vert
- `npm run test:premerge` -- expected: vert

**Manual checks (if no CLI):**
- Captures headless (sans LLM facturé, `OPENAI_API_KEY` vidée) : carte de consigne, diff 1/3, texte accepté teinté, pied de revue avec « Réécrire CTRL+K ».
