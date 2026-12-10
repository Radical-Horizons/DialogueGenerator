---
title: 'Story 20.8 lot B — Écrire une seule issue d''un test, fin voulue « ■ FIN »'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: 'eddbd78ab311c5129ba16a32f461c6812b0a43ee'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Graphe.dc.html'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md'
  - '{project-root}/.claude/rules/graph_editor.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sur une réponse à test, « À ÉCRIRE » écrit toujours toutes les issues vides à la fois, et l'auteur ne peut pas dire qu'une réponse termine la scène : elle reste « SUITE À ÉCRIRE » et gonfle les comptes et les lots. En plus, « Exporter » un dialogue sans `documentId` perd une issue de test qui vaut `END`.

**Approach:** `generate-node` et `estimate-cost` acceptent une issue précise, et « À ÉCRIRE » sur une ligne d'issue n'écrit qu'elle. Une métadonnée d'éditeur sur la réponse porte la fin voulue, retirée à l'export, hors des comptes et des lots. Le rendu serveur `graph_to_unity_json` lit les issues dans la réponse.

## Boundaries & Constraints

**Always:**
- `target_outcome` (`critical-failure` | `failure` | `success` | `critical-success`, absent = toutes les issues vides) sur `GenerateNodeRequest` et `EstimateCostRequest`, pour un choix testé visé par `target_choice_index` ou pour une barre de test. Une issue déjà écrite (cible ni vide ni `END`) donne 422 avec message, sans appel LLM ni dépense ; `target_outcome` sur un choix sans test donne 422.
- Coût et budget comptent 1 appel pour une issue visée (`count_generation_calls`, miroir front `graphChoiceLabels.ts`).
- « 4 ISSUES · À ÉCRIRE » ouvre le panneau sur les 4 issues ; « À ÉCRIRE » d'une ligne d'issue l'ouvre sur cette seule issue. Le panneau annonce l'issue ou les issues qu'il écrira et le coût estimé correspondant.
- Fin voulue : `intendedEnd: true` sur le choix, réponse sans test seulement. `targetNode` reste `END` (le jeu la lit comme une fin). Elle ne compte que tant que la réponse n'a pas de suite écrite ; relier la réponse retire la marque. Poser et retirer : une transaction du store, CTRL+Z compris.
- Une réponse en fin voulue affiche la puce « ■ FIN » (board `Graphe`, puce de 24 px, mono) sur la carte et dans le bloc du Script, à la place de « SUITE À ÉCRIRE » ; à la carte, pas de port de suite pointillé. Invité ou sans droit : la puce se lit, rien ne se pose.
- Hors comptes et lots : `scriptCounters`, `listOpenSlots` (TAB), `choiceState`, `countExpandedBatchNodesForChoices`, `count_open_slots` côté serveur (lot de choix).
- Retirée par `normalize_unity_export_document` hors `keep_author_input` (aperçu « Exporter », lot, `save-and-write`) ; gardée à l'enregistrement. Attendus golden existants inchangés, sauf `python-graphe/passeur-du-gue.json`, qui retrouve son `END`.
- `END` posé par défaut, sans marque, reste « à écrire ».
- **Geste (décision de l'auteur, 2026-12-10)** : un bouton « ■ Fin » sur la réponse, dans la carte (palier « écrire ») et dans le bloc du Script, montré au survol ou au focus comme le × de suppression, pour une réponse sans test et sans suite ; un clic sur la puce « ■ FIN » retire la fin.
- **Portée (décision de l'auteur, 2026-12-10)** : la réponse entière seulement ; une issue de test ne peut pas être une fin voulue et, sans suite, reste « À ÉCRIRE ».

**Never:** popover Mécaniques et puce cliquable vers un éditeur (20.9) ; fin voulue sur une réplique sans réponses ; régénérer une issue déjà écrite ; changer le contrat du lot asynchrone (20.12) ; toucher à `testNodeSync.ts`.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Test vide, « 4 ISSUES · À ÉCRIRE » | 0/4 | 4 nœuds, coût de 4 appels |
| « À ÉCRIRE » sur ÉCHEC | réussite écrite | 1 nœud relié à ÉCHEC seulement, coût d'un appel |
| Issue visée déjà écrite | `testFailureNode` = carte | 422, aucun appel, rien d'écrit |
| Issue visée à `END` | `testFailureNode: "END"` | à écrire : 1 nœud |
| Fin voulue posée | réponse sans suite | « ■ FIN », hors TAB et compteurs, export sans `intendedEnd`, `targetNode: "END"` |
| Fin voulue puis liaison | lien tiré vers une carte | marque retirée, suite écrite |
| Lot de choix | 1 réponse en fin voulue | réponse sautée, coût sans elle |
| Export sans `documentId` | issue à `END` | `END` conservé |

</frozen-after-approval>

## Code Map

- `api/schemas/graph.py` `GenerateNodeRequest`, `EstimateCostRequest` -- champ `target_outcome`.
- `services/graph_choice_slots.py` -- `TEST_OUTCOMES`, `open_test_outcomes`, `count_open_slots`, `count_generation_calls` : filtre d'issue, `intendedEnd` hors lot ; message 422 à côté d'`ALL_OUTCOMES_WRITTEN`.
- `services/graph_node_orchestrator.py` `generate` (dispatch), `_generate_from_test_node`, `_generate_for_choice`, `_generate_choice_with_test` -- passer `outcomes=[target_outcome]` ; `generate_nodes_for_choice_with_test` accepte déjà une liste d'issues.
- `api/routers/graph_generation.py:~300`, `api/routers/graph_cost.py` `_calls_from_request` et refus de budget -- relayer le champ.
- `services/graph_conversion_service.py:~350` `graph_to_unity_json` -- ne plus vider les `test*Node` d'un choix testé : les arêtes les remplacent quand elles existent (`_rebuild_connections`).
- `services/unity_export_normalizer.py` `_clean_choice` -- retirer `intendedEnd` hors `keep_author_input`.
- Front : `utils/graphChoiceLabels.ts` (`countOpenSlots`, nouveau `isIntendedEnd`), `utils/scriptPath.ts` (`choiceState`, `listOpenSlots`, `scriptCounters`), `store/slices/generationSlice.ts` (option `target_outcome`), `store/graphViewStore.ts` `openAIGeneration(nodeId, choiceIndex, outcome?)`, `components/graph/AIGenerationPanel.tsx` (`openOutcomes`, `estimateRequest`, annonce), `components/graph/nodes/TextCardNode.tsx` (`ToWrite`, `OutcomeRows`, `ChoiceRow`, `textCardChips`), `components/scene/script/ScriptResponses.tsx`, `store/slices/edgeSlice.ts` (liaison retire la marque), store `nodeSlice` (action qui pose ou retire, via `runGraphTransaction`).
- Ne pas changer : `testNodeSync.ts`, `documentToGraph.ts` (garde déjà les champs inconnus du choix — à vérifier par test), la section Graphe de `/`.

## Tasks & Acceptance

**Execution:**
- [x] `tests/services/test_graph_conversion_service_4_results.py` -- issue `END` sans arête conservée ; régénérer `python-graphe/passeur-du-gue.json` -- d'abord, échec avant correctif.
- [x] Serveur -- `target_outcome`, comptes, 422, normaliseur, `intendedEnd` hors lot ; pytest : `test_graph_node_orchestrator.py`, `test_graph_generate_node.py`, `test_graph_estimate_cost.py`, `test_unity_export_normalizer.py`, `test_graph_choice_slots.py` (nouveau si absent).
- [x] Front -- comptes, Script, carte, panneau, store, liaison ; Vitest sur la matrice.
- [x] `e2e/graph-test-node-generation-4results.spec.ts` -- une issue générée seule (API simulée), les autres restent « À ÉCRIRE ».
- [x] `epic-20.md`, README § 13, `graph_editor.md`, `CLAUDE.md`, `deferred-work.md`, `sprint-status.yaml` -- lot B fait, report du lot A marqué fait.

**Acceptance Criteria:**
- Given un test à 0/4, when on écrit ses 4 issues puis l'une est supprimée, then « À ÉCRIRE » de cette ligne génère 1 nœud et l'estimation annonce 1 appel.
- Given une fin voulue, when on exporte par l'aperçu, le lot ou `save-and-write`, then aucun fichier ne contient `intendedEnd`.

## Implementation Notes

- **Conversion serveur** : `graph_to_unity_json` retire toujours les issues de la réponse avant de relire les arêtes, puis remet celles d'une réponse testée par `setdefault` : une arête l'emporte, l'ordre des clés des attendus existants ne bouge pas (seul `python-graphe/passeur-du-gue.json` change). Une réponse testée garde donc ses `test*Node` même sans arête : le front doit garder ces champs à jour, ce que fait déjà `graphToDocument` (lot A).
- **Validation tôt** : `GraphNodeOrchestrator.generate` refuse `target_outcome` sur une réponse sans test, et `_outcomes_to_write` refuse une issue écrite, avant tout appel (`ValueError` → 422 par le router existant). Message : « L'issue ÉCHEC de ce test est déjà écrite… ».
- **Fin voulue inerte si périmée** : `isIntendedEnd` (front) et `is_intended_end` (serveur) exigent une réponse sans test et une cible ouverte. Une marque restée sur une réponse reliée ou testée ne compte nulle part ; `connectNodes` la retire quand même en reliant.
- **Script** : une lecture qui suit une réponse en fin voulue se termine sans emplacement (`ending: { kind: 'none' }`).
- **Tirer un port d'issue dans le vide** (`GraphCanvas`) : « Générer l'issue Échec (IA)… » ouvre le panneau sur cette issue seule, comme « À ÉCRIRE » de sa ligne ; issue déjà écrite, le menu ne propose pas de générer.
- **Placement du bouton « ■ Fin »** (choix d'implémentation, aucun board ne le dessine) : carte, en haut à droite de la ligne, au survol ou au focus comme × ; Script, colonne avant ×. La puce « ■ FIN » reprend le style des puces de la carte (24 px, mono 10,5 px) et remplace l'état dans le Script.
- **Export** : test API `tests/api/test_intended_end_export.py` sur l'enregistrement (gardée), l'aperçu, l'archive du lot et `save-and-write` (retirée).

## Spec Change Log

## Review Triage Log

Revue 1 (blind, edge-case, verification-gap), 2026-12-10.

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | verification-gap | Le contrôle de budget de `generate-node` compte 1 appel pour une issue seule, sans test | medium | `graph_generation.py:271-276` copie `target_outcome` par `model_dump(include=…)` ; aucun test de quota avec `target_outcome` | patch (test) |
| 2 | verification-gap | Le passage `initialOutcome` de `GraphEditor` au panneau n'est couvert que par un e2e hors CI | medium | Retirer la prop laisse tout Vitest vert ; `GraphEditor.sceneMode.test.tsx:173` ne pose pas `aiGenerationOutcome` | patch (test) |
| 3 | blind, edge-case | `graph_to_unity_json` remet une issue périmée (id d'une carte supprimée ou déliée) faute d'arête | medium | `setdefault` remet toute valeur gardée ; avant, les arêtes faisaient foi | patch |
| 4 | edge-case | Script : réponse vide en fin voulue, bouton « ■ Fin » inerte et pas de puce | low | `choiceState` rend RÉPONSE VIDE d'abord, `state.intendedEnd` absent ; le store refuse (déjà posée) | patch |
| 5 | blind | JSDoc de `useFocusAddAfterRemoval` décalée sur `intendedEndButtonStyle` | low | Insertion entre la doc et la fonction dans `choiceRowGestures.ts` | patch |
| 6 | blind | Commentaire `_OUTCOME_LABELS` cite un `OUTCOME_LABELS` inexistant ; `TEST_OUTCOME_NAMES` inutilisé | low | Aucun symbole de ce nom dans `graphChoiceLabels.ts` ; aucun usage de la constante | patch |
| 7 | blind, edge-case, verification-gap | `estimate-cost` chiffre `target_outcome` sur une réponse sans test ou avec `generate_all_choices`, que `generate-node` refuse | low | Réel, mais le front n'envoie jamais ce cas (`requestedOutcome` exige un test) ; corriger ajoute une branche d'erreur | rejeté |
| 8 | blind, edge-case | Script et carte divergent sur « ■ Fin » quand la cible est une carte absente | low | Le Script lit `isOpenTarget` (une cible absente y est « SUITE ÉCRITE », sémantique du lot A) ; rare, corriger demande la liste des cartes au Script | rejeté |
| 9 | blind, edge-case | Une marque devenue inerte (test ajouté) revient si le test est retiré | low | Réel ; ajouter puis retirer un test sur une fin voulue est rare, et l'état rendu est celui d'avant le test | rejeté |
| 10 | blind | Libellés du refus différents entre panneau (« Échec ») et serveur (« ÉCHEC ») | low | Le panneau désactive « Générer » avant tout envoi : l'auteur ne voit pas le 422 serveur | rejeté |
| 11 | blind | Le panneau de génération liste une réponse « ■ FIN » comme ouverte ; générer dessus efface la fin | false | Choisir cette réponse et générer est une demande explicite de suite ; « relier la réponse l'efface » est la règle du frozen | rejeté |
| 12 | blind | Pas d'e2e « ■ FIN », lecture `documentToGraph` non testée | false | `ScriptView.test` (invité) charge un document portant la marque ; export couvert par `test_intended_end_export.py` sur les 4 voies | rejeté |
| 13 | blind | L'e2e réajuste la vue en boucle : recentrage de l'app non corrigé | false | Après une génération, la vue se pose sur la carte générée (comportement voulu) ; le test revient sur START | rejeté |
| 14 | blind | Bouton « ■ Fin » de la carte couvre la fin de la première ligne ; pas d'alternative tactile | low | Montré au survol/focus comme ×, déjà accepté en 18.6 (même `useRowReveal`) ; recouvrement transitoire | rejeté |
| 15 | blind | Depuis une barre de test, le front n'envoie jamais l'issue ; progression non bornée | false | Les barres ne sont plus rendues en scène (lot A) ; le graphe historique garde « toutes les issues vides », comportement inchangé | rejeté |
| 16 | blind | Doc « seuls écrivains » inexacte (branche barre de test de `connectNodes`, flush) | false | Sur une réponse testée la marque est inerte ; le flush recopie le store sans l'écrire | rejeté |
| 17 | blind | Test vide mesuré deux façons côté serveur (barre : `bool`, choix : `choice_has_test`) | low | Écart sur un test fait d'espaces seulement, jamais produit par l'UI | rejeté |
| 18 | edge-case | `save-and-write` d'un graphe neuf enregistre le document sans `intendedEnd` | medium | Préexistant : la même voie retire déjà `scene` et les autres métadonnées d'auteur (fixtures README, « à ramener à une seule liste ») | defer |
| 19 | blind | `CLAUDE.md` recopie le texte de `graph_editor.md` | low | Fichier de contexte agent | defer |

## Verification

**Contraintes du poste :** Playwright headless seulement, jamais `preview_start`. Tout serveur lancé a `OPENAI_API_KEY` vidée. N'arrêter que ses propres processus. Pas de `git stash` nu, ni commit ni push. Commandes longues au premier plan. Le worktree installe `.venv` et `node_modules` (racine) en arrière-plan : n'en lancer aucune autre installation, et attendre `.venv/Scripts/python.exe` avant pytest (`frontend/node_modules` est déjà là pour Vitest).

**Commands:**
- `npm run test:premerge` et `npm --prefix frontend run typecheck` -- verts.
- `npx playwright test e2e/graph-4-test-results.spec.ts e2e/graph-test-node-generation-4results.spec.ts e2e/scene-graph.spec.ts e2e/scene-script.spec.ts` -- verts.

**Manual checks:**
- Captures headless : carte avec « ■ FIN », ligne d'issue seule générée, Script ; comparées au board `Graphe`.
