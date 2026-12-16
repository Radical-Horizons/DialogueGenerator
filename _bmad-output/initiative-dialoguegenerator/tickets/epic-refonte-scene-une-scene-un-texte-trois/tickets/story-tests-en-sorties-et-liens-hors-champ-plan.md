---
title: Story 20.8 lot B — Écrire une seule issue d'un test, fin voulue « ■ FIN »
type: feature
ticket: 8
created: '2026-12-10'
status: done
baseline_revision: eddbd78ab311c5129ba16a32f461c6812b0a43ee
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/docs/design/refonte-scene/Graphe.dc.html'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md'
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

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** voir les 4 issues d'un test comme sorties de la réponse. (FR136, A9, board
`Graphe`)

Deux lots : **A**, l'affichage, les gestes et l'enregistrement (`spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`) ;
**B**, écrire une seule issue (« Lot serveur ») et la fin voulue « ■ FIN »
(`spec-20-8b-une-issue-a-la-fois-et-fin-voulue.md`). Les deux sont faits.

- **Given** une réponse à test, **Then** ses 4 issues (É. CRIT, ÉCHEC, RÉUSSITE, R. CRIT) sont 4 handles colorés de
  la réponse ; plus aucun `TestNode` n'est rendu sur les cartes de la scène (il reste dans le store, dérivé de la
  réponse, et à l'écran dans la section Graphe de `/`) ; `testNodeSync.ts` et l'export sont inchangés (fixtures 20.1).
- **Given** les `TestNode` qui ne sont plus rendus, **When** on exporte, **Then** les 4 issues `test*Node` de chaque
  réponse à test restent dans l'export, `END` compris : `graphToDocument` les lit dans les champs de la réponse, leur
  source de vérité, et non plus sur les arêtes sortant d'un `TestNode`. Le golden Vitest de 20.1 échoue tant que ce n'est pas fait ; un contrôle par mutation (retirer cette lecture fait
  échouer le golden) est fait une fois.
- **Given** les specs `e2e/graph-4-test-results.spec.ts` et `e2e/graph-test-node-generation-4results.spec.ts`, qui
  pilotent le `TestNode`, **Then** elles sont migrées vers les handles d'issue dans la même PR, pas supprimées.
- **Given** une issue sans suite, **Then** elle porte « À ÉCRIRE » ; jusqu'à 20.11 elle ouvre le panneau de génération
  actuel, réponse déjà choisie, qui annonce combien d'issues il écrira (toutes celles qui sont vides, jusqu'au lot B).
- **Given** un test sans aucune suite, **Then** il tient en une ligne « 4 ISSUES · À ÉCRIRE » qui garde un port : il
  génère les 4 issues d'un coup (coût annoncé) ; ensuite chaque issue se génère seule (lot serveur ci-dessous). Un lien
  tiré de ce port demande d'abord quelle issue relier.
- **Lot serveur** (lot B, ajouté le 2026-11-28, fait) : `generate-node` et `estimate-cost` acceptent `target_outcome`
  (une issue précise d'une réponse à test ou d'une barre) et n'écrivent qu'elle, compté 1 appel ; une issue déjà écrite
  n'est ni écrasée ni repayée (422 sans appel) ; tests pytest.
- **Given** une réponse que l'auteur déclare « fin voulue » (lot B), **Then** une métadonnée d'éditeur, retirée à l'export,
  la marque « ■ FIN » ; elle sort des comptes « à écrire » et des lots. `END` posé par défaut reste « à écrire ».
  Fait : `intendedEnd: true` sur la réponse (cible `END`), posé par « ■ Fin » au survol, retiré par un clic sur la
  puce ou en reliant la réponse ; retiré de toute copie d'export, gardé à l'enregistrement.
- **Given** le début de la story, **Then** une fixture golden avec une issue à `END` existe (`deferred-work.md`).
- **Given** un renvoi, une boucle ou une cible hors de la colonne suivante, **Then** le lien s'arrête dans la gouttière
  droite de la carte sur un bout court « → TITRE DE LA CARTE », bouton qui centre la cible ; aucun long fil ne traverse
  le graphe (décision de l'auteur, 2026-12-10 ; critère de structure, pas de fenêtre).


## Prior builds

### spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md (archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans le graphe d'une scène, chaque réponse à test passe par une barre de test intermédiaire, qui éloigne la réponse de ses suites. Une issue qui vaut `END` est en plus perdue dès que le front relit et réécrit le dialogue.

**Approach:** Faire partir les 4 issues de la réponse elle-même, retirer les barres du canvas des cartes, lire les issues dans la réponse à l'enregistrement, et sortir les liens lointains par la gouttière droite de la carte.

## Boundaries & Constraints

**Always:**
- Valeurs du board `Graphe` : É. CRIT, ÉCHEC, RÉUSSITE, R. CRIT, une ligne et un port coloré par issue ; port plein si l'issue est écrite, pointillé et « À ÉCRIRE » sinon. `END`, vide ou cible absente = à écrire.
- Test sans aucune suite : une seule ligne « 4 ISSUES · À ÉCRIRE » et un port.
- « À ÉCRIRE » est un bouton (clavier compris) qui ouvre le panneau de génération actuel, réponse déjà choisie. Le panneau annonce combien d'issues il va écrire, et le coût : jusqu'au lot B, le serveur écrit toutes les issues encore vides. Invité ou sans droit : texte seul.
- Tirer un lien d'un port d'issue relie cette issue ; dans le vide, le menu actuel (nœud vide, générer). Depuis le port unique « 4 ISSUES », relier ou créer demande d'abord quelle issue.
- Palier « lire » : les 4 liens partent de la ligne de la réponse, et la carte d'arrivée dit son issue en couleur dans l'en-tête (board `Paliers`). Aux trois paliers, aucun lien ne disparaît.
- Lien lointain (cible hors de la colonne suivante : renvoi, boucle, carte déjà atteinte plus haut ; critère de structure) : **bout court**, décision de l'auteur du 2026-12-10. Le fil s'arrête dans la gouttière droite sur « → TITRE DE LA CARTE », bouton qui centre la cible ; aucun long fil ne traverse le graphe. Board `Graphe` corrigé.
- Les barres restent dans le store, dérivées de la réponse : `testNodeSync.ts`, génération, Script et lecture inchangés. Le canvas des cartes ne les rend, ne les sélectionne et ne les compte nulle part ; une demande de centrage sur une barre vise sa carte.
- Disposition et hauteur des cartes sans barres. Aucune carte déjà placée ne bouge à l'ouverture.
- Export : attendus golden existants inchangés au caractère près.

**Never:** écrire une seule issue, « ■ FIN » (lot B) ; changer la section Graphe de `/`, qui garde `DialogueNode` et ses barres ; popover Mécaniques, libellé des puces (20.9) ; toucher au serveur.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Test entièrement écrit | 4 cibles | 4 lignes, 4 ports pleins, 4 liens colorés, aucune barre |
| Test en partie écrit | réussite seule | 4 lignes, 3 « À ÉCRIRE » |
| Issue à `END` | enregistrée puis exportée | `END` conservé, affichée « À ÉCRIRE » |
| Carte d'arrivée supprimée | issue vers elle | l'issue redevient « À ÉCRIRE » ; CTRL+Z rétablit |
| Lien d'issue supprimé | confirmé | seule cette issue se vide |
| Test retiré de la réponse | inspecteur | un seul port, aucune issue à l'enregistrement |
| Deux issues vers la même carte | même cible | deux liens distincts |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `components/graph/nodes/TextCardNode.tsx` -- `ChoiceRow` (port unique à remplacer), `CompactRow` (mêmes ids aux autres paliers), `portStyle`, `isWritten`.
- `components/graph/GraphCanvas.tsx:~443-900` -- `visibleStoreNodes`, `canvasEdges`, menu au lâcher, centrage, `unreachedFrameNodes`. Projeter ici les liens `barre/issue` vers `carte/choice:<clé>:<issue>` en gardant leur `id` de store (suppression inchangée) et la réutilisation d'identité de 20.2.
- `hooks/useReactFlowHandlers.ts` -- `onConnect`, `onConnectStart`, `onConnectEnd` : retraduire le port d'issue vers `connectNodes(barre, cible, undefined, 'test-<issue>', <issue>)`.
- `utils/choiceHandleIndex.ts` -- lecture des ids de port ; y écrire et lire la forme à issue (suffixe connu).
- `utils/graphEdgeBuilders.ts` `TEST_RESULT_EDGE_CONFIG` -- champs, ports, couleurs d'arête.
- `utils/textCardLayout.ts` -- `estimateTextCardHeight`, `calculateTextCardLayout`, `toTextCardEdges`.
- `utils/dagreLayout.ts` -- `breadthFirstDepths`, `findReturnEdges` ; `components/graph/edges/` -- nouvelle arête de gouttière.
- `utils/documentToGraph.ts` `graphToDocument` -- efface les `test*Node` puis les relit sur les arêtes des barres : c'est la perte de `END`. `edgeSlice` et `deleteNode` tiennent déjà ces champs à jour dans la réponse.
- `components/graph/AIGenerationPanel.tsx`, `GraphEditor.tsx:~730`, `store/graphViewStore.ts` `openAIGeneration` -- ouvrir sur une réponse donnée ; `countOpenTestOutcomes`.
- `components/graph/ChoiceEditor.tsx:211` -- « Destinations du test » : reste le chemin de l'inspecteur.

## Tasks & Acceptance

**Execution:**
- [x] `tests/fixtures/unity_dialogues/inputs/` -- fixture au modèle actuel (réponses uniques, 4 issues) avec une issue à `END`, attendus générés, README -- d'abord, pour voir la perte avant de la corriger.
- [x] `utils/documentToGraph.ts` -- issues lues dans la réponse, jamais sur une réponse sans test.
- [x] `utils/choiceHandleIndex.ts`, `textCardLayout.ts` -- ports d'issue, projection des liens, hauteur, disposition sans barres.
- [x] `TextCardNode.tsx`, `GraphCanvas.tsx`, `useReactFlowHandlers.ts`, arête de gouttière -- affichage et gestes.
- [x] `AIGenerationPanel.tsx`, `graphViewStore.ts` -- réponse présélectionnée, nombre d'issues annoncé.
- [x] Vitest -- matrice ci-dessus, trois paliers, invité, gestes de liaison.
- [x] `e2e/graph-4-test-results.spec.ts`, `e2e/graph-test-node-generation-4results.spec.ts` -- migrées vers la scène et les ports d'issue, mêmes assertions de persistance.
- [x] `epic-20.md`, README du design § 13, boards, `graph_editor.md`, `testnode_sync.md`, `CLAUDE.md`, `deferred-work.md` -- texte aligné, lot B noté.

**Acceptance Criteria:**
- Given la lecture des issues retirée de `graphToDocument`, when le golden Vitest tourne, then il échoue (contrôle fait une fois, consigné).
- Given 500 répliques sans barres, when le protocole de 20.2 est rejoué, then p95 glisser < 200 ms et p95 frappe < 100 ms ; sinon l'écart est mesuré, expliqué et remonté.

## Implementation Notes

**Enregistrement.** Avant correction, le golden de `passeur-du-gue.json` perdait `testCriticalFailureNode: "END"`.
`graphToDocument` lit maintenant les issues dans la réponse. Aucun attendu existant n'a changé. Contrôle par mutation
(lecture retirée, fichier restauré ensuite) : golden Vitest à 8 échecs sur 30, sur 4 fixtures.

**Canvas.** `projectTextCardGraph` (`utils/textCardGraph.ts`, `useTextCardGraph`) retire les barres et fait partir leurs
liens de `choice:<clé>:<issue>` ; le store garde tout. `linkTestOutcome` relie une issue en une étape d'undo.

**Performance** (protocole de 20.2, 500 répliques, 1 234 tests ; médiane des p95 sur 5 passages [min – max], en ms).
« Avant » = `2494f89e9`, passages alternés.

| Série | Charge pendant le glisser | Frappe (< 100) | Glisser à 100 % (< 200) | Glisser, vue ajustée (< 200) |
|---|---|---|---|---|
| Poste calme, après | 2 cœurs | 75,1 [65 – 88] | **185,7** [185 – 198] | **193,8** [186 – 207] |
| Poste calme, avant | 2 cœurs | 54,5 [52 – 71] | 214 [209 – 224] | 356,7 [252 – 407] |
| Poste chargé, code final, après | 15 cœurs | 66,4 [53 – 97] | **226,6** [205 – 264] | **299,9** [262 – 421] |
| Poste chargé, avant | 17 cœurs | 85 [77 – 112] | 357,3 [253 – 442] | 455,4 [423 – 768] |
| Toutes étapes, code final, après | 11 cœurs, GPU 67 % | 58,7 [42 – 127] | **208,2** [202 – 305] | **316,6** [202 – 378] |

- Seuils tenus poste calme (`PERF_STRICT=1` vert), **dépassés pour le glisser poste chargé** (`PERF_STRICT=1` rouge),
  toujours mieux qu'avant dans la même série. Témoin de 2 répliques : 184 à 190, soit 10 à 16 ms de marge au plus.
- La série calme précède un dernier changement, le compte de mots gardé par carte : le code final exact n'a pas été
  mesuré poste calme.
- Ouvertures (2 877 et 2 204) et zoom tenus dans la série « toutes étapes ». Une ouverture a échoué une fois
  (« Graphe non affiché en 90 s »), échec déjà vu en 20.2 sur le build de référence, cause inconnue.
- Causes trouvées au profil, hors du canvas : fiche de scène et compte de mots recalculés au lâcher et au retour de
  l'enregistrement. Corrigé par `selectContentNodes` (`useSceneSheet.ts`) et un compte gardé par carte.
- Harnais : à 10 %, le geste visait le corps de la carte au lieu de l'en-tête (échec aussi sur « avant ») ; corrigé.

**Écarts mineurs.** Au palier « lire », l'en-tête garde « n RÉP. » à côté de l'issue. Au palier « situer », le titre du
bout de gouttière est très tronqué ; le titre entier est dans l'infobulle et le nom accessible.

**Vérifications, après les correctifs de revue.** `npm run test:premerge` vert (pytest 2 992, Vitest 3 195), typecheck et
lint sans erreur. E2e headless, clés LLM vidées : specs migrées, `scene-graph`, `scene-script`, `scene-palette` et
`scene-context-drawer` vertes. `graph-authoring-journey` est instable : 2 échecs sur 7 passages (une API injoignable un
instant, un zoom repris par l'ajustement automatique) ; le second échoue aussi sur `2494f89e9`, 1 fois sur 4. Captures aux
trois paliers refaites sur le code final et comparées aux boards. Performance non remesurée après la revue.

## Spec Change Log

## Review Triage Log

Passage 1 (2026-12-10) : A = relecture aveugle, C = cas limites, V = trous de vérification.

- A1, C10 · medium · patch — un invité ou un compte sans droit peut tirer un lien d'un port : `Handle` vaut `isConnectable = true` par défaut et `TextCardNode` ne le passe pas.
- A2 · low · defer — le graphe de mesure (500 répliques) est un arbre strict : aucun lien lointain n'y est dessiné.
- A3 · medium · defer — cartes déjà placées et hauteur de 88 px en plus par test : chevauchement possible à l'ouverture. Conséquence de l'intention figée (aucune carte ne bouge) ; « Disposer » le règle.
- A4, C1, C12 · low · defer — id de carte contenant `-choice-` : `parseTestNodeId` le refuse. 0 cas dans 63 documents, et `testNodeSync.ts` est figé.
- A5, C2, C8 · medium · patch — « cible absente = à écrire » manque au lot de plusieurs cartes et à la réponse sans test.
- A6, C9 · low · rejeté — 63 px réservés en trop si toutes les cibles sont absentes : un vide, aucun chevauchement.
- A7 · low · patch (nom accessible) — au palier « lire », le bouton d'un test vide annonce « la suite » au lieu des 4 issues. Le test en partie écrit garde un port plein : la spec ne demande rien d'autre à ce palier.
- A8, C3, C13 · low · patch — deux définitions de « porte un test » (`"  "`).
- A9 · medium · patch — glisser une carte entraîne la cible de ses liens lointains, sans fil visible qui l'explique.
- A10, A14 · medium · patch — SUPPR pressé sur le bouton « → TITRE » ou dans la fenêtre des issues atteint la carte sélectionnée derrière.
- A11, V11 · medium · patch — les barres de `/` n'ont plus de test de « Connexions de test » ni de « Générer ».
- A12, V1 · medium · patch — l'assertion « carte d'arrivée supprimée » passe aussi avec un id orphelin, désormais enregistré.
- A13, C6 · low · rejeté — `choiceId` importé finissant par `:success` : 0 cas réel, effet de couleur seulement.
- A15 · low · patch — le message de succès annonce le nombre prévu d'issues, pas le nombre écrit.
- C4, C5 · low · patch — problème porté par une barre : id ancien non résolu, compteurs de la sélection à zéro.
- C7 · false — issue reliée à `END` affichée « À ÉCRIRE » : c'est la spec, « ■ FIN » est au lot B.
- C11 · low · rejeté — ports non remesurés si deux paliers ont exactement la même hauteur : déjà vrai avant, position seule touchée.
- V2 à V9 · medium · patch — comportements justes mais gardés par aucun test des gates (17 régressions injectées, aucune vue).
- V10 · low · patch — vérifier en e2e que le premier lien d'une issue est dessiné.
- V12 · medium · patch — vider dans l'inspecteur une issue à `END` ou vers une carte absente ne fait rien, et la valeur est désormais conservée.

## Design Notes

La story demande à la fois `testNodeSync.ts` inchangé, donc des barres dans le store, et une lecture « depuis les handles de la réponse ». Les deux tiennent si le port n'est qu'un affichage et si l'enregistrement lit les champs `test*Node` de la réponse, déjà source de vérité (`testnode_sync.md`).

## Verification

**Contraintes du poste :** Playwright headless seulement, jamais `preview_start` ni fenêtre de navigateur. Tout serveur lancé a `OPENAI_API_KEY` vidée dans son environnement (le `.env` hérité porte la vraie clé) ; aucun appel LLM facturé. N'arrêter que ses propres processus. Pas de `git stash`, ni commit ni push. Commandes longues au premier plan.

**Commands:**
- `npm run test:premerge` et `npm --prefix frontend run typecheck` -- verts.
- `npx playwright test e2e/graph-4-test-results.spec.ts e2e/graph-test-node-generation-4results.spec.ts` -- verts, API lancée avec `OPENAI_API_KEY` vide.
- `PERF_STRICT=1 npm run test:perf:graph` -- seuils tenus.

**Manual checks:**
- Captures headless aux trois paliers, comparées aux boards `Graphe` et `Paliers`.
