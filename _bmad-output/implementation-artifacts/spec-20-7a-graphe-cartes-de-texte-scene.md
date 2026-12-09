---
title: 'Story 20.7, lot A — Le graphe de la scène en cartes de texte, de gauche à droite'
type: 'feature'
created: '2026-12-09'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: '8ff08054853fbebbe0104ccdcf12bbb29bf525d3'
context:
  - '{project-root}/docs/design/refonte-scene/Carte.dc.html'
  - '{project-root}/docs/design/refonte-scene/Paliers.dc.html'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-2-preuve-performance-cartes-360.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la vue Graphe d'une scène, les répliques restent tronquées (« carav… ») et il faut ouvrir le panneau pour lire ; la carte de 360 px et le flux gauche → droite existent, prouvés par 20.2, mais seulement derrière un drapeau `localStorage` sans interface.

**Approach:** La vue Graphe de la scène passe aux cartes de texte du prototype (plus de drapeau) : redisposition `LR` à la première ouverture avec retour par « Disposer ▾ », paliers, carte conforme au board `Carte` (fondu « LIRE TOUT », ▲, pied « à valider », port d'entrée « ? », glisser par l'en-tête, liens sans étiquette). Premier lot de 20.7.

## Boundaries & Constraints

**Always:**
- Cartes et flux `LR` **dans la vue Graphe de la scène seulement** (`GraphEditor mode="scene"`) ; `/graph-editor` et la section Graphe de `/` gardent `DialogueNode` en `TB` jusqu'à la redirection (lot B). Le mode est posé par `GraphEditor`, plus par `localStorage` (les deux drapeaux `ui.textCards*` disparaissent).
- Les nœuds de test restent rendus (20.8 les retire) : une réponse testée garde un port unique vers son nœud de test.
- Première ouverture en scène : positions `LR` calculées et enregistrées sous `nodesLR`, `nodes` (positions d'avant) intact ; ouvertures suivantes : `nodesLR` repris sans recalcul.
- Carte, palier « écrire » (board `Carte`) : 360 px ; réplique bornée à 12 lignes ; au-delà, fondu de 46 px et « ▾ LIRE TOUT · CLIC » (mono 10 px) quand la carte n'est pas sélectionnée ; un clic sur le texte sélectionne la carte, dont la réplique défile alors (`nowheel`) ; une carte sélectionnée plus haute que la vue défile en vue ; réponses jamais coupées, un port chacune ; réplique vide : « ▲ RÉPLIQUE VIDE » ; réponse vide : « Réponse vide » + « ▲ RÉPONSE VIDE » (#f5a623).
- Seul l'en-tête se glisse (`dragHandle`) ; le grip « ⋮⋮ » apparaît sur la carte sélectionnée.
- Carte `pending` : pied Garder / Régénérer / Rejeter (26 px, bordure `#2e2e36`), branchés sur `acceptNode`, `RegenerateNodeModal`/`regenerateNode`, `rejectNode` ; absent pour un invité.
- Entrée sous condition de visibilité (`data.visibilityConditions` non vide) : port d'entrée marqué « ? », nom accessible « Entrée sous condition : … » (la condition en clair).
- Liens sans étiquette (déjà `toTextCardEdges`).
- Glisser, journal et validation différés, réutilisation des nœuds (voies courtes de 20.2) conservés : l'écart à ADR-007 (positions du glisser dans `graphViewStore.dragPositions` jusqu'au lâcher) est **confirmé** et écrit dans `graph_editor.md`.
- Export Unity inchangé (golden 20.1 verts sans régénération).

**Décidé à l'approbation (2026-12-09, réponses de l'auteur relayées) :**
- Découpage : lot A (cette spec), puis lot B (chrome du Graphe, « JAMAIS ATTEINTES », chemin Script ↔ Graphe, redirection de `/graph-editor`, mesure de perf).
- **Clic dans le texte d'une carte = sélection seulement** : aucune écriture dans la carte avant 18.5b (le `CardTextEditor` du prototype est retiré) ; on écrit dans le panneau, seul écrivain.
- **« Disposer ▾ › De haut en bas (ordre d'avant) »** : disposition haut → bas recalculée pour les cartes de 360 px (aucun chevauchement), frères dans l'ordre gauche → droite de leurs positions d'avant (`nodes`) ; ce ne sont pas les positions d'avant au pixel. Le résultat s'enregistre sous `nodesLR` (positions de la scène, quelle que soit la direction) ; `nodes` reste intact.

**Never:** retirer les nœuds de test ou dessiner les 4 issues en ports (20.8) ; lentille Technique et popovers (20.9) ; chrome du lot B (zoom « ÉCRIRE », minimap « CARTE · n RÉPLIQUES », bascule TEXTE / TECHNIQUE, aide de gestes, cadre « JAMAIS ATTEINTES », chemin Script ↔ Graphe, redirection de `/graph-editor`) ; insertion par « / » (hors epic) ; appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Première ouverture en scène | layout sans `nodesLR` | dagre `LR`, `PUT` layout (`nodes` intact, `nodesLR` écrit) |
| Ouverture suivante | `nodesLR` présent | positions reprises, aucun recalcul |
| « Disposer ▾ › De haut en bas (ordre d'avant) » | `nodes` présent | dagre `TB` aux hauteurs des cartes, frères ordonnés par leur x d'avant (une étape d'annulation) ; nœud sans position d'avant : à la suite de ses frères |
| « Disposer ▾ › De gauche à droite » | toute disposition | dagre `LR` recalculé (une étape d'annulation) |
| Même dialogue par `/graph-editor` | `nodesLR` présent | `DialogueNode`, positions `nodes` |
| Réplique de 2 400 caractères | non sélectionnée | 12 lignes + fondu « LIRE TOUT » ; sélectionnée : défilement interne |
| Invité | carte `pending` | pas de pied d'actions |

</frozen-after-approval>

## Code Map

- `frontend/src/store/uiLayoutStore.ts:35-157` -- `textCardsPrototype`, `textCardsTestBars` et leurs clés : retirer ; remplacer par un état « cartes de texte » posé par `GraphEditor` selon son `mode` (scène vrai, sinon faux), lu par le canvas et `persistenceSlice`.
- `frontend/src/components/graph/GraphCanvas.tsx:246-692` -- branches du prototype (`TextCardNode`, `toTextCardEdges`, palier, `reuseUnchanged`) ; `:534` retire les nœuds de test : ne plus les retirer (barres de test toujours rendues).
- `frontend/src/store/slices/persistenceSlice.ts:82-114,471,609-621` -- `normalizeGraphForLoad`, `toTextCardsWorkingLayout`, premier `putLayout` `nodesLR`.
- `frontend/src/utils/syncDocLayout.ts:41-72` -- marqueur `textCardsPrototype:true`, `nodesTB` en mémoire, `toPersistedLayout` ; garder les clés persistées `nodes` / `nodesLR`.
- `frontend/src/store/slices/layoutSlice.ts:27-63,119` -- `applyAutoLayout` (`LR` forcé en cartes) ; ajouter la disposition `TB` aux hauteurs des cartes, frères ordonnés par leur x dans `nodesTB`.
- `frontend/src/components/graph/GraphToolbarLayoutDropdown.tsx` -- « Disposer ▾ » : en scène, entrées « De gauche à droite » et « De haut en bas (ordre d'avant) » (espacement gardé ; TB/BT/RL retirés en scène).
- `frontend/src/components/graph/nodes/TextCardNode.tsx` -- carte : fondu, ▲, pied `pending`, port « ? », `dragHandle` sur l'en-tête, grip ; retirer `CardTextEditor` (clic = sélection).
- `frontend/src/components/graph/nodes/DialogueNode.tsx:582-640,889` -- boutons `pending` et `RegenerateNodeModal` à réutiliser. `generationSlice.ts:712,788,916` -- `acceptNode`, `regenerateNode`, `rejectNode`.
- `frontend/src/components/graph/textCardCanvas.tsx:43-49` -- fin d'écriture à la sélection / ouverture d'inspecteur.
- `frontend/src/utils/textCardLayout.ts` -- hauteurs et liens ; la hauteur du pied `pending` entre dans l'estimation.
- `frontend/src/store/slices/nodeSlice.ts:669`, `undoSlice.ts:36`, `hooks/useReactFlowHandlers.ts:72-77` -- voies courtes sous le marqueur : à garder.
- Tests à migrer (le défaut change) : `textCards.layout.test.ts:85`, `GraphCanvas.textCards.test.tsx`, `TextCardNode.test.tsx`, `textCards.fluidity.test.tsx` ; tests du canvas `TB` (`GraphCanvas.virtualization`, `paneContextMenu`…) inchangés, hors scène. Vérifier `GraphEditor.sceneMode.test.tsx`, `SceneShell.test.tsx`, `e2e/scene-script.spec.ts`.
- Environnement : `.venv` et `node_modules` réels (jonctions retirées) ; tout serveur avec `OPENAI_API_KEY` vide.

## Tasks & Acceptance

**Execution:**
- [x] `uiLayoutStore.ts`, `GraphEditor.tsx`, `GraphCanvas.tsx`, `persistenceSlice.ts` (+ tests) -- mode cartes posé par `GraphEditor`, drapeaux retirés, barres de test rendues.
- [x] `layoutSlice.ts`, `syncDocLayout.ts`, `GraphToolbarLayoutDropdown.tsx` (+ tests) -- « Disposer ▾ » de la scène, « De haut en bas (ordre d'avant) ».
- [x] `TextCardNode.tsx`, `textCardLayout.ts` (+ tests) -- fondu, ▲, pied `pending`, port « ? », en-tête seul glissable, défilement en vue.
- [x] `.claude/rules/graph_editor.md` -- écart ADR-007 confirmé ; `CLAUDE.md` -- cartes de texte en scène.
- [x] `e2e/scene-graph.spec.ts` (nouveau) -- scène ouverte en Graphe : carte de 360 px, accepter une carte `pending`, « De haut en bas (ordre d'avant) ».
- [x] `deferred-work.md` -- entrées 20.2 (prototype, ADR-007) closes ; `sprint-status.yaml` → `in-progress`, lot B noté.

**Acceptance Criteria:**
- Given une scène, when on passe en Graphe, then les cartes sont des cartes de texte et les liens partent vers la droite sans étiquette.
- Given une carte, when on tire sur son texte ou ses réponses, then elle ne bouge pas ; when on tire sur l'en-tête, then elle bouge et l'enregistrement suit.
- Given `/graph-editor/{id}` du même dialogue, then le graphe actuel s'affiche, positions `nodes`.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/__tests__/TextCardNode.test.tsx src/__tests__/textCards.layout.test.ts src/components/graph --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; golden Vitest et pytest de 20.1 -- verts sans régénération

**Manual checks:**
- Captures Playwright headless (sans LLM) d'une scène en Graphe aux trois paliers, carte `pending` et port « ? », comparées aux boards `Carte` et `Paliers`.

## Spec Change Log

- **2026-12-09, revue 1 (bad_spec, sans retour arrière)**
  - **Déclencheurs** : (a) un nœud créé dans une vue n'a pas de position dans l'autre clé (`nodesLR` ou `nodes`) et tombe en `{x: 0, y: index × 150}` sous les cartes ; (b) après « De haut en bas (ordre d'avant) », une génération redispose la scène de gauche à droite et place l'enfant à droite ; (c) `textCardChildPosition` empile les frères à 240 px fixes, et les cartes plus hautes se chevauchent.
  - **Amendé** : Tasks (lot de revue ci-dessous). Nœud sans position dans la clé de la vue, alors que d'autres en ont : il se place près de son parent (règle des cartes en scène, règle historique ailleurs), jamais à x = 0. La direction choisie en scène s'enregistre avec les positions des cartes (clé `nodesLRDirection`, `LR` par défaut), et génération, placement d'un enfant, « Disposer » du menu contextuel et option cochée de « Disposer ▾ » la suivent. Écart entre frères calculé sur la hauteur estimée des cartes.
  - **État évité** : des cartes empilées en colonne à x = 0, une disposition choisie défaite par la génération suivante, des cartes sœurs qui se chevauchent.
  - **KEEP** : tout le code du lot A tel qu'il est (mode cartes posé par `GraphEditor`, `setTextCardsMode`, `persistFirstTextCardsLayout`, `TextCardNode`, « Disposer ▾ » de la scène, superposition du glisser, tests migrés, e2e `scene-graph`). Les correctifs s'ajoutent, sans réécriture.

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind, edge | Nœud sans position dans la clé de la vue (`nodesLR` partiel, ou `nodes` pour un nœud créé en scène) | medium | `documentToGraph.getPosition` renvoie `{x:0, y:index*150}` ; `normalizeGraphForLoad` et `setTextCardsMode` ne recalculent que si aucune position n'existe | bad_spec → change log, patch |
| 2 | blind, edge | Direction « De haut en bas » perdue : génération, enfant, menu contextuel, option cochée | medium | `generationSlice.ts:639` appelle `calculateTextCardLayout` sans direction ; `textCardChildPosition` toujours à droite ; `useGraphToolbar(…, 'LR')` | bad_spec → change log, patch |
| 3 | blind | `textCardChildPosition` : pas fixe de 240 px, chevauchement des cartes hautes | medium | `rowGap = 240 * scale` ; une carte à 12 lignes dépasse 300 px | bad_spec → change log, patch |
| 4 | blind, edge | Événements de la modale de régénération (portail) remontent jusqu'au nœud React Flow | medium | les portails React propagent les événements synthétiques dans l'arbre React ; le wrapper de nœud a `onClick`/`onDoubleClick` | patch |
| 5 | blind | `aria-label` du port « ? » sur un `div` sans rôle | low | `Handle` rendu en `div` générique ; correction directe (`role="img"`) | patch |
| 6 | blind | Réponse faite d'espaces ou de `**` : « Réponse vide » sans « ▲ » | low | `!choice.text` contre le texte affiché ; correction directe | patch |
| 7 | edge | `canWrite` vrai quand `user` est nul (amorçage) | low | `TextCardNode.tsx:535` `s.user?.role !== 'guest'` ; correction directe | patch |
| 8 | gap | Placement d'enfant en mode cartes non testé (génération, panneau) | — | gap pré-vérifié | patch (tests) |
| 9 | gap | Branchement de « Disposer ▾ » en scène non testé hors e2e | — | gap pré-vérifié | patch (test `GraphEditor.sceneMode`) |
| 10 | gap | `canEditDocument === false` (pied, `putLayout`) non testé | — | gap pré-vérifié | patch (tests) |
| 11 | blind | Glisser sur une réponse non couvert par l'e2e | low | critère du spec « texte ou réponses » ; ajout d'un pas e2e | patch (test) |
| 12 | gap | Nouvelle barre de test placée sous la carte avec la hauteur d'un `DialogueNode` | medium | `testNodeSync.ts:264-277` ; les barres disparaissent du canevas des cartes en 20.8 | defer |
| 13 | blind, edge | `persistFirstTextCardsLayout` hors de `saveQueue` : course 409 possible, échec seulement journalisé | maybe-false (medium si vrai) | repris tel quel du prototype 20.2 (pré-existant) ; à trancher en provoquant un autosave pendant le premier PUT | defer |
| 14 | blind, gap | Effet « carte haute en vue » : intégration non testée, possible course avec `focusNode` | maybe-false (low) | l'état final visé (haut de carte visible) est celui de l'effet ; aucun cas de conflit montré | rejeté |
| 15 | edge | Hauteur du pied `pending` comptée pour un invité | low | 45 px d'espace, cosmétique ; correctif = paramètre en plus | rejeté |
| 16 | blind, edge | Fondu « LIRE TOUT » non remesuré après chargement de police | low | rare (police chargée au démarrage), correctif = `ResizeObserver` | rejeté |
| 17 | blind | Historique d'annulation vidé à chaque démontage de la scène | low | la scène recharge le dialogue à son retour ; aucun préjudice nommé | rejeté |
| 18 | blind, gap | `e2e/scene-graph.spec.ts` dans aucune gate CI | false | choix de CI pré-existant (seuls auth et PWA en CI) ; le spec est lancé en vérification | rejeté |
| 19 | blind, edge | `loadDialogueFromRawJson` n'enregistre pas la disposition | false | repli sur 404 : le document n'existe pas côté API, un `PUT layout` n'a pas de cible | rejeté |
| 20 | blind | « Ordre d'avant » sans `nodes` | false | tri stable, ordre d'insertion conservé, conforme à la ligne « nœud sans position d'avant » | rejeté |
| 21 | edge | BT/RL remplacés par LR | false | la scène ne propose que LR et TB | rejeté |
| 22 | edge | Direction initiale de `useGraphToolbar` non resynchronisée | false | le `mode` de `GraphEditor` est fixe pour un montage (couvert par #2 pour la direction enregistrée) | rejeté |
| 23 | edge | Graphe remplacé par `loadDialogue` / `resetGraph` en scène sans layout de cartes | maybe-false (low) | la scène charge par `loadDialogueByDocumentId`, qui applique le mode ; aucun chemin montré | rejeté |
| 24 | blind | `PendingFooter` recopie `DialogueNode`, échec seulement en console | low | comportement identique à `DialogueNode` (pré-existant), aucun préjudice nouveau | rejeté |
| 25 | gap | Harnais de perf pose encore les anciennes clés | low | déjà noté au lot B dans `deferred-work.md` | rejeté (déjà différé) |
