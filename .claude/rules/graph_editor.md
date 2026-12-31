---
description: "Canvas du graphe — GraphEditor, GraphCanvas, cartes affichées, sélection, vue, abonnements"
paths:
  - "frontend/src/components/graph/*"
  - "frontend/src/components/graph/nodes/UnreachedFrameNode.tsx"
  - "frontend/src/components/scene/shell/SceneViewBar.tsx"
  - "frontend/src/hooks/{useGraphToolbar,useGraphContextMenuLongPress,useReactFlowHandlers,useTextCardGraph,useBatchOperations,useZoomTierMoveHandlers,useKeyboardShortcuts}.ts"
  - "frontend/src/store/graphViewStore.ts"
  - "frontend/src/store/slices/uiSlice.ts"
  - "frontend/src/utils/{graphStructure,graphExport,graphShortcutKeys,zoomTiers,unreachedGroups,frameWholeGraph,graphPathCrumb,graphValidationSummary}.ts"
---
# Canvas du graphe

Le reste du graphe a ses règles : état et mutations `graph_store.md`, positions `graph_layout.md`, réponses et liens `graph_links.md`, mécaniques `scene_mechanics.md`, cartes `scene_cards.md`, champs `scene_fields.md`, clavier `scene_keyboard.md`, Script `scene_script.md`.

- **Le canvas ne dessine que des cartes de texte** ; `/graph-editor(/:id)` n'est qu'une redirection vers `/scene?scene=<id>&vue=graphe`.
- **Panneaux de la scène** : « Note de qualité », « Tics d'écriture IA », « Coût de chaque réplique générée », « Vérifier l'export Unity » et le panneau de santé s'ouvrent en panneaux flottants. « Actions ▾ » ouvre « Vérifier les chemins », Systèmes de jeu et Règles de contexte (`SceneDrawerModal` en portail dans `body`, le volet du graphe étant masqué hors de la vue Graphe ; l'entrée ne bascule pas en Graphe).
- **Ajustements automatiques de la vue** : le `fitView` de chargement et celui de `pendingFitView` passent par `runAutoFit` (`CanvasViewFraming`), qui renonce si la vue a bougé depuis l'ouverture ou depuis le dernier ajustement automatique (référence relevée juste après, durée 0) ou si un `focusNode` a été servi pour ce document. Vécu en 18.6 : le `pendingFitView` repassait la vue au palier « lire » et démontait le champ en pleine frappe. La référence de l'ouverture se relève une fois React Flow initialisé (`viewportInitialized`), jamais au moment de la demande : relevée là, elle prenait le premier geste de l'auteur pour le point de départ et le reprenait (corrigé le 2026-12-26). Garde : `GraphCanvas.loadFit.test.tsx`.
- **Un seul cadrage du graphe entier** : `frameWholeGraph` (`utils/frameWholeGraph.ts`), pour l'ouverture, AJUSTER et CTRL+0. Il laisse libre le coin de la barre de zoom et de la carte : tout chrome posé dans ce coin porte `CANVAS_CORNER_CHROME` et un fond opaque. Jamais un `fitView` nu pour le graphe entier. `setViewport` ne s'applique qu'au tour suivant, même sans durée : la vue de référence est celle que rend `frameWholeGraph`, pas `getViewport()`. Garde : `graphFraming.test.tsx`.
- **Chrome et cadre (lot B)** : `GraphCanvas` rend `SceneCanvasChrome` (barrette « n % · PALIER », RECENTRER sur la réplique sélectionnée, AJUSTER, au-dessus de la carte de 196 × 118, carte toujours montrée sauf canvas étroit, pas de bouton « Carte »). Au palier `situate`, `useCanvasCards` ajoute des nœuds-cadres (`unreachedFrameNodes`, `UNREACHED_FRAME_NODE_TYPE`, ids `unreached-frame:…`) **dérivés à l'affichage** : ni dans le store, ni sélectionnables, et `onCanvasNodesChange` filtre leurs changements avant `onNodesChange`. Le cadre « ▲ JAMAIS ATTEINTES — n » (`utils/unreachedGroups.ts`) arrête ses marges haute et basse avant la carte voisine (`roomAbove`, `roomBelow`) ; à l'étroit, son libellé déborde sur la première carte de son propre paquet. Atteignabilité = `shortestScriptPaths` (`utils/scriptPath.ts`), la même que le Script.
- **Non-régression de l'écriture (story 18.11)** : tout chrome posé sur le canvas qui ne doit pas sortir dans un export PNG/SVG porte `data-export-exclude` (barrettes de zoom, cadre de la carte ; testé au rendu) ; `graphExport` rend aussi le focus d'un champ ouvert avant la capture. Une sélection qui devient multiple ferme le champ ouvert de la carte (focus rendu à la carte, `focusCard`) et une demande d'édition est consommée sans ouvrir de champ. Champs in-situ en `spellCheck={false}`. Toute disposition ou pile lit `textCardNodeSize` (palier « écrire »), jamais la hauteur mesurée au DOM. Le lasso réel est MAJ + glisser : `selectionOnDrag` reste inerte tant que `panOnDrag` vaut `true`.

- **Architecture contrôlée React Flow (ADR-007)** :
  - `GraphCanvas` reste en **mode controlled** : `nodes` / `edges` proviennent exclusivement de `useGraphStore`, jamais de `useState` local.
  - Toute mutation de graphe passe par les slices du store (`nodeSlice`, `edgeSlice`, `undoSlice`, `layoutSlice`, `persistenceSlice`, `uiSlice`) et **jamais** par des setters React Flow.
  - `GraphCanvas` assemble des hooks et composants d'un seul sujet, et ne porte pas leur logique : ce qui se dessine (`useCanvasCards` : sélection, problèmes, glisser, cadres ; `useCanvasEdges` : fils, fil sélectionné et délier), les gestes React Flow (`useReactFlowHandlers` : `onNodesChange`, `onConnect`, glisser), le lien lâché dans le vide et le choix de l'issue (`useChoiceDrop`), les menus et l'appui long (`useCanvasMenus`), leur fermeture (`useDismissOutside`), le clavier et le focus des cartes (`useCardKeyboard`), le cadrage de la vue (`CanvasViewFraming`), la barrette et la carte (`SceneCanvasChrome`).
  - `CanvasViewFraming` est un composant sans rendu, pas un hook : ses abonnements (file de focus, ajustements demandés) ne redessinent pas le canvas.

- **Contrôleur de vue typé (`graphViewStore`)** :
  - Toute commande UI inter-composants (focus nœud, fitView, menu contextuel, demande d'emplacement à écrire `requestWriteSlot`, ouverture du prompt, enregistrement demandé, notification suppression) passe par `useGraphViewStore` (`frontend/src/store/graphViewStore.ts`).
  - **Ne plus utiliser** `window.dispatchEvent(new CustomEvent(...))` ni `window.addEventListener(...)` pour la communication inter-composants du graphe. Ces patterns ont été intégralement remplacés.
  - Les producteurs appellent les actions du store (ex: `useGraphViewStore.getState().focusNode(nodeId)` qui **enqueue** dans `focusQueue`). `CanvasViewFraming` consomme la tête via `dequeueFocus()`, puis `fitView`. `clearFocus()` vide toute la file.
  - `requestSave()` enregistre aussitôt (`useDialogueLoader`), sans attendre l'autosave ; seuls les tests navigateur l'appellent. `documentSaved` signale chaque enregistrement réussi : classeur et versions de la scène s'y relisent.
  - « Voir le prompt » et la consigne d'une régénération : `.claude/rules/write_slot.md`.

- **Sélection, multi-sélection et opérations batch** :
  - `selectedNodeId` et `selectedNodeIds` sont la **source de vérité** (slice UI). La multi-sélection se gère via `setSelectedNodes` / `clearSelection` + `multiSelectionKeyCode="Shift"` et `selectionOnDrag` sur `<ReactFlow>`.
  - Les opérations batch (delete/tag/validate) s'appuient sur des actions de store (`batchDeleteNodes`, `batchTagNodes`, etc.) et sur `BatchOperationsMenu` ; ne jamais dupliquer la logique côté composants.
  - Tout nouveau comportement lié à la sélection doit être couvert par des tests `graphStore.*.test.ts` **et** des tests d'intégration `GraphEditor.*.test.tsx`.

- **Recherche, jump, filtres** :
  - Recherche, jump et filtres sont **100 % client** :
    - `searchNodes`, `findNodesByQuery`, `setFilters` / `resetFilters`, `getUniqueSpeakers` vivent dans le slice UI ; aucun appel backend dédié.
    - Les composants `GraphSearchBar`, `JumpToNodeModal`, `GraphFiltersPanel` consomment `useGraphStore` et `useGraphViewStore.focusNode()` pour le centrage.
  - Réutiliser `highlightedNodeIds` pour tous les highlights (search, validation, cycles…), en les dérivant dans `useCanvasCards` plutôt que via des styles locaux ad hoc.

- **Performances et UX (NFR-P1/P4, NFR-SC3, NFR-A1)** :
  - **Abonnements au store** : jamais `useGraphStore()` sans sélecteur (refusé par ESLint) : une frappe et son enregistrement font plusieurs `set()`, chacun redessinerait. `GraphEditor`, son en-tête et ses hooks restent montés derrière le Script et Jouer : ils prennent des champs par `useShallow`, jamais `nodes` ni `edges`, qui changent à chaque frappe — une valeur dérivée (`s.nodes.length > 0`), `selectGraphStructure` (`utils/graphStructure.ts`) pour ce qui ne dépend que des ids, types et liens (ses nœuds n'ont ni texte ni position), et `useGraphStore.getState()` dans un geste ou une minuterie. `GraphEditor` est en `memo` : ses props venues de `SceneShell` doivent garder leur identité. Garde : `graphRenders.test.tsx`, qui compte les rendus ; tout nouvel abonné de la barre ou de l'éditeur s'y ajoute. La coque autour a la sienne, `SceneShell.renders.test.tsx` (`frontend_shell.md`, « Coque de la scène et frappe »).
  - **Déplacer la vue ne redessine rien** : jamais la vue de React Flow dans un état de `GraphCanvas` ; ce qui la suit s'y abonne par `useStore`, avec la valeur affichée pour sélecteur (`ZoomLevel` : le pourcentage arrondi). Garde : `GraphCanvas.renders.test.tsx`.
  - Garder `onlyRenderVisibleElements={true}`, `minZoom` / `maxZoom` et `autoPanOnNodeDrag` activés sur `<ReactFlow>` ; ne pas les désactiver sans raison forte + tests.
  - Tout nouveau raccourci clavier passe par `useKeyboardShortcuts`, avec vérification explicite du focus (pas d'actions globales quand le focus est dans un input/textarea/select).
  - Les nouveaux comportements du canvas doivent être couverts par des tests ciblés (`GraphCanvas.*.test.tsx`, `GraphEditor.keyboard.test.tsx`, tests de perf/logique sur le store).

- **Tests et non-régression** :
  - Chaque nouvelle story Epic 2+ pour le graphe doit ajouter au moins :
    - 1 test de store (`graphStore.*.test.ts`) pour la logique métier.
    - 1 test de composant (`Graph*.test.tsx`) pour l'intégration UI.
  - Ne jamais supprimer un test graph existant sans vérifier que la feature correspondante est réellement dépréciée et documentée dans les epics.

- **Découpage GraphEditor** : le JSX vit dans `frontend/src/components/graph/` — `GraphEditorHeader` (commandes, voir « Barre de vue »), `GraphToolPanels` (panneaux d'analyse flottant sur le canvas : un nouveau s'y ajoute), `GraphActionWindows` (fenêtres d'« Actions ▾ », qui survivent à un chargement du graphe), `GraphEmptyState`. L'état d'ouverture de chacun est dans `useGraphToolbar` ; `useSceneCheckRequest` ouvre celui que demande la fenêtre Santé. Chacun s'abonne lui-même au store, par sélecteurs, et `GraphEditor` ne lit que ce qui décide de l'écran : jamais `useGraphStore()` sans argument (ESLint le refuse), ni `nodes` dans ce qui reste monté derrière le Script (`graphRenders.test.tsx` compte les rendus).
- **Barre de vue, seule barre du Graphe** (board `Graphe`) : `GraphEditorHeader` ne rend rien au-dessus du canvas ; ↶ ↷, Disposer ▾, Actions ▾, Qualités ▾, Rechercher, « ? », les problèmes propres au Graphe et la lentille partent par portail dans `viewBarSlot`, le fil (`GraphPathCrumb`, chemin lu jusqu'à la réplique sélectionnée, sans le titre) dans `crumbSlot`. Hors du Graphe, seuls ↶ ↷ et Actions ▾ y restent. La barre ne passe jamais à la ligne : `useBarRoom` mesure sa largeur ; sous 1160 px cèdent « TOUCHE L » et le nom du problème, sous 940 px Rechercher et Qualités passent dans Actions ▾ et la lentille se réduit à TECHNIQUE. L'invité, sans Actions ▾, garde tout. Une commande de plus : revoir ces seuils à 1024 et 1280 px, classeur ouvert. La sélection multiple a sa rangée (`graph-selection-row`), posée sur le canvas sans déplacer les cartes ; la recherche se place dessous.
- **`GraphHealthBadge` ne répète ni ne contredit la barre d'état** : il ne nomme que ce qu'elle ne compte pas (« 1 cycle », lore, schéma) et disparaît quand il n'y a rien ; ni « graphe valide », ni « avertissement ». Le panneau qu'il ouvre n'affiche pas de total.
- **`GraphEditor` reste monté mais masqué (`display: none`) hors de la vue Graphe** : un bandeau, une annonce au lecteur d'écran ou une fenêtre rendus dans son arbre y sont invisibles en Script et en Jouer. Ce que l'auteur doit lire quelle que soit sa vue se monte dans `scene/shell/OpenScene.tsx`, passe par `sceneNoticeSlot` (portail) ou se rend dans `body`. Vécu jusqu'au 2026-12-26 : la reprise après coupure et « Télécharger » après un export lancé du Script ne s'affichaient pas.
