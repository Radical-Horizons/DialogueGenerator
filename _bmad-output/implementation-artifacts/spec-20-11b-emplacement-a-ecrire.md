---
title: "Story 20.11 lot B — l'emplacement à écrire, Script et Graphe : taper, ou générer en direct avec trace, interruption et coût"
type: 'feature'
created: '2026-12-12'
status: 'in-progress'
baseline_commit: 'e0477ea2723ad4a1597c64dc93322336280a3196'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/.claude/rules/graph_editor.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-11a-diffusion-du-graphe.md'
---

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
- [x] `_bmad-output/implementation-artifacts/deferred-work.md`, `docs/design/refonte-scene/README.md` § 13 -- retirer le lot B et l'entrée « brouillon du panneau IA unique par dialogue » ; ligne « Colonne droite … Trace » : emplacement livré.

**Acceptance Criteria:**
- Given un emplacement au repos, when on tape dans la consigne puis change de vue et revient, then la consigne est là et le document ne la contient pas.
- Given une génération finie, when on retouche le texte, then la teinte disparaît ; le coût réel reste au pied À VALIDER.
- Given un invité, then aucun champ, bouton ni estimation dans l'emplacement.

## Implementation Notes

## Spec Change Log

## Review Triage Log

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
