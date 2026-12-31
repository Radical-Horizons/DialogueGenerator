---
description: "Disposition du graphe — positions des cartes, dagre, glisser, tracé des fils"
paths:
  - "frontend/src/utils/{dagreLayout,textCardLayout,graphNodeLayout,manualNodePlacement,choiceEdgeGeometry,layoutIntentionalCycles,syncDocLayout}.ts"
  - "frontend/src/store/slices/layoutSlice.ts"
  - "frontend/src/store/graphViewStore.ts"
  - "frontend/src/store/utils/batchPlacement.ts"
  - "frontend/src/store/persistence/layoutPut.ts"
  - "frontend/src/hooks/useReactFlowHandlers.ts"
  - "frontend/src/components/graph/{GraphCanvas,CanvasViewFraming,useCanvasCards,useCanvasEdges,GraphToolbarLayoutDropdown,nodeDragTooltip}*"
  - "frontend/src/components/graph/edges/**"
---
# Disposition et glisser

- **Positions des cartes (story 20.7)** : `layout.nodes` **en mémoire** porte leurs positions (`nodesLR` côté serveur, quelle que soit leur direction) et `nodesTB` garde celles de la clé `nodes`, écrite par le graphe d'avant les cartes, dont seule la disposition « De haut en bas » lit l'ordre des frères ; `toPersistedLayout` les remet à leur clé avant tout PUT et toute écriture du journal. Un dialogue sans `nodesLR` est disposé à l'ouverture, et cette disposition s'enregistre (écrivain seulement). La direction choisie dans « Disposer ▾ » (« De gauche à droite », « De haut en bas (ordre d'avant) », résultat toujours sous `nodesLR`) se range sous `nodesLRDirection` (`LR` | `TB`, absente = `LR`) ; générations, « Créer une réplique vide », menu du canvas et option cochée la suivent (`textCardsDirection`, `relayoutTextCards`). Un nœud sans position sous `nodesLR` se pose à côté de son parent placé (`placeNodesBesideParents`), jamais à x = 0. Une carte ne se glisse que par son en-tête (`dragHandle`).
- **Disposition** : une seule, dagre côté client (`utils/dagreLayout`), par `relayoutTextCards` (`utils/textCardLayout`), que suivent `layoutSlice.applyAutoLayout`, l'ouverture d'un dialogue sans positions et le placement des nœuds générés. Ne pas en écrire une seconde.
- **Disposition et tracé des fils (v1.12.0)** : `calculateDagreLayout` ignore dans le calcul des rangs les **renvois** (`findReturnEdges` : cible déjà atteinte plus haut et suivie d'au moins 3 nœuds — « retour au dialogue principal ») et les cibles absentes du canvas (`END`) ; après dagre, `normalizeTestBarsAfterLayout` laisse les barres de test dans la rangée de leurs frères. Les fils ne suivent pas les points de dagre : `CardLinkEdge` trace un coude simple entre deux cartes voisines, un lien lointain s'arrête dans la gouttière (`GutterEdge`).
- **Glisser = `markDirty` au lâcher** : les frames du glisser posent la position avec `skipMarkDirty` ; au lâcher, `updateNodePosition` voit une position inchangée et ne marque rien. `onNodeDragStop` doit donc marquer lui-même (vécu le 2026-11-18 : aucun glisser de nœud seul n'était sauvegardé, l'en-tête affichait pourtant « ENREGISTRÉ »).
- **Écart confirmé à ADR-007 (story 20.7)** : pendant un glisser, les positions vivent dans `graphViewStore.dragPositions`, que seul `useCanvasCards` superpose aux nœuds ; le store du graphe les reçoit **une fois, au lâcher** (`moveNodes`, un snapshot undo, `markDirty`). Mesuré en 20.2 : reprojeter le document à chaque image coûtait ~250 ms à 500 répliques. Ne pas étendre ce canal à d'autres mutations.
