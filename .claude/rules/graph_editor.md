---
description: Règles spécifiques pour l'éditeur de graphe (GraphEditor/GraphCanvas/graphStore + API /graph).
paths:
  - "frontend/src/components/graph/**"
  - "frontend/src/store/**"
---
- **Invariant éditeur de nœud** : au changement de sélection dans `NodeEditorPanel`, flush le formulaire avec **`mergeNodeFormIntoStoreData()`** / **`mergeDialogueNodeFormIntoStoreData()`** (`frontend/src/utils/mergeNodeEditorForm.ts`), pas un spread `{ ...nodeData, ...formValues }` — sinon `choices[i].targetNode` (rempli par `connectNodes` / `edgeSlice`) peut être écrasé, et `choice.test` peut être effacé si le champ formulaire est vide alors que le store l'a encore. Détails du flux dans `CLAUDE.md` (Learned Workspace Facts).
  - **Le formulaire ne s'écrit que dans le nœud dont il porte les valeurs** (`formNodeIdRef`), jamais dans `selectedNodeId` : la sélection peut le devancer (« Nouveau nœud » sélectionné avant d'être rendu, `requestFlush`/`onSubmit`, démontage). Vécu le 2026-11-12 : un nœud créé juste après un nœud à choix en héritait les choix (`texte>undefined`). Garde : `NodeEditorPanel.newNodeNoInheritedChoices.test.tsx` et `e2e/graph-authoring-journey.spec.ts`.

- **Cartes de texte de la scène (story 20.7)** : `GraphEditor mode="scene"` pose `graphStore.setTextCardsMode(true)` (effet de mise en page, retiré au démontage) ; partout ailleurs (section Graphe de `/` ; `/graph-editor` redirige vers la scène depuis le lot B), `DialogueNode` et positions `nodes`. En scène, `layout.nodes` **en mémoire** porte les positions des cartes (`nodesLR` côté serveur, quelle que soit leur direction) et `nodesTB` garde celles du graphe historique ; `toPersistedLayout` les remet à leur clé avant tout PUT et toute écriture du journal. La direction choisie dans « Disposer ▾ » se range sous `nodesLRDirection` (`LR` | `TB`, absente = `LR`) ; générations, « Nœud vide », menu du canvas et option cochée la suivent (`textCardsDirection`, `relayoutTextCards`). Un nœud sans position sous la clé de la vue ouverte (créé dans l'autre vue) se pose à côté de son parent placé (`placeNodesBesideParents`), jamais à x = 0. Changer de mode sur un dialogue ouvert ne reprojette pas le document (l'état « à valider » n'y vit pas) : on ne remplace que les positions et on vide l'historique. Une carte ne se glisse que par son en-tête (`dragHandle`). Depuis 18.5b, la réplique s'écrit dans la carte au palier « écrire » (`DialogueLineField` dans `CardLine`, un clic = curseur, jamais pendant une multi-sélection, lue au clic) et dans le bloc du Script. Depuis 18.6, le texte des réponses suit les mêmes règles (`DialogueChoiceField` dans `ChoiceRow` de la carte et `ScriptResponses`, sur le champ générique `InSituTextField`) : chaque frappe passe par `updateChoiceText(nodeId, choiceKeyOf(choice, i), text)`, qui ne change que ce `text` (en scène, patch direct de la réponse, de la barre de test et de l'étiquette d'arête — égal à la reprojection, testé), garde `choiceId`, ordre, cibles et issues, et coalesce par réponse (`nodeId:choice:<clé>:text`). Une réponse vidée reste (« ▲ RÉPONSE VIDE », `aria-describedby`). `NodeEditorPanel` et `UnityDialogueEditor` (avec une scène) montrent réplique et réponses en lecture seule, et `mergeDialogueNodeFormIntoStoreData` reprend toujours `line` et `choices[].text` du store (A14). Depuis 18.6 lot B, ajouter et supprimer une réponse ne se fait que dans la carte (palier « écrire », jamais en multi-sélection) et le bloc du Script : `addChoice` / `removeChoice` (`nodeSlice`, une étape d'undo chacun, `lastFieldEdit` remis à zéro pour ne jamais fondre avec une frappe ; `choiceId` = `stableChoiceId` au premier index libre ; maximum du schéma `maxChoicesOf`, 8 ou 4 en `cutsceneMode` ; la première réponse reprend `nextNode`, la dernière supprimée rend « SUITE → »), via `useChoiceGestures` (toast « Réponse supprimée · Annuler CTRL+Z », `undo` seulement si la suppression est encore au sommet de la pile) ; le champ de la nouvelle réponse s'ouvre par `graphViewStore.requestChoiceEdit`. Le panneau n'a plus ni « + Ajouter un choix » ni suppression ; la fusion (`mergeDialogueNodeFormIntoStoreData`, `applyStoreConnectionFieldsToDialogueFormChoices`) part de la **liste du store** : une ligne du formulaire absente du store est abandonnée, une ligne dont le `choiceId` désigne une autre réponse ne lui prête rien. En scène, `nodeEditRequest` est servi par le champ du nœud (carte affichée au palier « écrire », ou bloc du Script), plus par le formulaire de l'inspecteur.
  - **Ajustements automatiques de la vue** : le `fitView` de chargement et celui de `pendingFitView` passent par `runAutoFit` (`GraphCanvas`), qui renonce si la vue a bougé depuis le dernier ajustement automatique (référence relevée juste après, durée 0) ou si un `focusNode` a été servi pour ce document. Vécu en 18.6 : le `pendingFitView` repassait la vue au palier « lire » et démontait le champ en pleine frappe.
  - **Chrome et cadre (lot B)** : en scène seulement, `GraphCanvas` rend `SceneCanvasChrome` (barrette « n % · PALIER » au-dessus de la carte de 196 × 118, carte toujours montrée sauf canvas étroit, pas de bouton « Carte »). Au palier `situate`, `unreachedFrameNodes` ajoute des nœuds-cadres (`UNREACHED_FRAME_NODE_TYPE`, ids `unreached-frame:…`) **dérivés à l'affichage** : ni dans le store, ni sélectionnables, et `onCanvasNodesChange` filtre leurs changements avant `onNodesChange`. Atteignabilité = `shortestScriptPaths` (`utils/scriptPath.ts`), la même que le Script.

- **Document ↔ graphe** : le graphe ne porte que les nœuds. Toute reconstruction du document depuis le graphe (`syncDocAndLayout`) reçoit le document courant et en garde les champs de tête (titre…). Vécu le 2026-11-12 : chaque ajout de nœud effaçait le `title`, et l'autosave enregistrait un dialogue sans titre.

- **Validation inline à la sauvegarde** :
  - Échec PUT/save → `persistenceSlice.applySaveFieldValidationErrors` remplit `documentFieldErrors` (`uiSlice`) depuis `structured_errors` API.
  - Affichage : `InlineFieldError` + `fieldErrorBorder` sous le champ (`NodeEditorPanel`, `ChoiceEditor`) ; section liste → champ virtuel `choices`.
  - Premier nœud en erreur : auto-sélection + `graphViewStore.focusNode`. Toast = rappel court, pas le dump JSON.
  - Correction utilisateur → `clearDocumentFieldError(nodeId, field)` sur le champ édité. Mapper : `documentValidationFieldErrors.ts`. Règle API : `.claude/rules/api_validation_errors.md`.

- **Architecture contrôlée React Flow (ADR-007)** :
  - `GraphCanvas` reste en **mode controlled** : `nodes` / `edges` proviennent exclusivement de `useGraphStore`, jamais de `useState` local.
  - Toute mutation de graphe passe par les slices du store (`nodeSlice`, `edgeSlice`, `undoSlice`, `layoutSlice`, `persistenceSlice`, `uiSlice`) et **jamais** par des setters React Flow.
  - Les handlers React Flow (`onNodesChange`, `onEdgesChange`, `onConnect`, drag, context menu…) sont centralisés dans `useReactFlowHandlers` ; ne pas réintroduire de logique événementielle directement dans `GraphCanvas`.
  - **Écart confirmé (story 20.7) — cartes de la scène** : pendant un glisser, les positions vivent dans `graphViewStore.dragPositions`, que seul `GraphCanvas` superpose aux nœuds ; le store du graphe les reçoit **une fois, au lâcher** (`moveNodes`, un snapshot undo, `markDirty`). Mesuré en 20.2 : reprojeter le document à chaque image coûtait ~250 ms à 500 répliques. Limité au layout de travail des cartes (`isTextCardsWorkingLayout`) ; hors scène, le glisser reste entièrement dans le store. Ne pas étendre ce canal à d'autres mutations.

- **Contrôleur de vue typé (`graphViewStore`)** :
  - Toute commande UI inter-composants (focus nœud, fitView, menu contextuel, édition label d'arête, ouverture panneau IA/prompt, flush/save, notification suppression) passe par `useGraphViewStore` (`frontend/src/store/graphViewStore.ts`).
  - **Ne plus utiliser** `window.dispatchEvent(new CustomEvent(...))` ni `window.addEventListener(...)` pour la communication inter-composants du graphe. Ces patterns ont été intégralement remplacés.
  - Les producteurs appellent les actions du store (ex: `useGraphViewStore.getState().focusNode(nodeId)` qui **enqueue** dans `focusQueue`). `GraphCanvas` consomme la tête via `dequeueFocus()` après `fitView`. `clearFocus()` vide toute la file.
  - Le protocole flush/save fonctionne ainsi : `requestFlush()` → `NodeEditorPanel` exécute le flush → `confirmFlush()` → `useDialogueLoader` détecte `flushCompleted` et déclenche la sauvegarde.

- **Helper de transaction graphe (`runGraphTransaction`)** :
  - Toute mutation de store qui doit pousser un snapshot undo + mettre à jour nodes/edges + synchroniser document/layout + marquer dirty doit utiliser `runGraphTransaction` (`frontend/src/store/utils/runGraphTransaction.ts`).
  - Le helper accepte des options (`skipUndo`, `skipSyncDoc`, `skipMarkDirty`) pour les cas spéciaux (ex: undo/redo lui-même).
  - `edgeSlice` (`connectNodes`, `disconnectNodes`, `updateChoiceEdgeLabel`) et `nodeSlice` (`addNode`, `deleteNode`) l'utilisent déjà. `layoutSlice` conserve sa logique custom de sync.

- **Réponse asynchrone et dialogue changé** : les ids de nœuds (`START`…) se répètent d'un dialogue à l'autre. Toute action qui mute le graphe après un `await` capture `captureDialogueOrigin` avant l'appel et vérifie `isOriginStillOpen` avant d'écrire (`frontend/src/store/utils/dialogueOrigin.ts`), rollback et `markDirty` compris, et dit à l'auteur ce qu'est devenue la réponse. Un résultat différé (job batch) garde son `DialogueRef` et attend la réouverture de son dialogue. « Annuler » un lot serveur n'arrête pas le polling : le rapport des nœuds déjà facturés n'arrive qu'après le nœud en cours. Un lot en `error` rend aussi un rapport (reconstruit depuis ses points de reprise), appliqué comme un lot annulé. Avant de remplacer le graphe, `saveBeforeLeaving` réenregistre tant que des modifications arrivent pendant le PUT. Reproduit par test le 2026-11-28 : « Rejeter » supprimait, et la régénération écrasait, le nœud de même id de l'autre dialogue.

- **Flux de données graphe** :
  - Chargement / sauvegarde s'effectuent uniquement via `graphStore` → `graphAPI` → `/api/v1/unity-dialogues/graph/*` (`load`, `save`, `save-and-write`, `validate`, `calculate-layout`, `generate-node`, `accept/reject`).
  - **Ne jamais créer** d'endpoints dédiés `/connections`, `/position`, `/batch-*` : toute persistance se fait via `save-and-write` (ADR-006).
  - La conversion Unity JSON ↔ React Flow reste confinée aux services backend (`GraphConversionService`) et aux schémas `api/schemas/graph.py`.

- **Sélection, multi-sélection et opérations batch** :
  - `selectedNodeId` et `selectedNodeIds` sont la **source de vérité** (slice UI). La multi-sélection se gère via `setSelectedNodes` / `clearSelection` + `multiSelectionKeyCode="Shift"` et `selectionOnDrag` sur `<ReactFlow>`.
  - Les opérations batch (delete/tag/validate) s'appuient sur des actions de store (`batchDeleteNodes`, `batchTagNodes`, etc.) et sur `BatchOperationsMenu` ; ne jamais dupliquer la logique côté composants.
  - Tout nouveau comportement lié à la sélection doit être couvert par des tests `graphStore.*.test.ts` **et** des tests d'intégration `GraphEditor.*.test.tsx`.

- **Recherche, jump, filtres** :
  - Recherche, jump et filtres sont **100 % client** :
    - `searchNodes`, `findNodesByQuery`, `setFilters` / `resetFilters`, `getUniqueSpeakers` vivent dans le slice UI ; aucun appel backend dédié.
    - Les composants `GraphSearchBar`, `JumpToNodeModal`, `GraphFiltersPanel` consomment `useGraphStore` et `useGraphViewStore.focusNode()` pour le centrage.
  - Réutiliser `highlightedNodeIds` pour tous les highlights (search, validation, cycles…), en les dérivant dans `GraphCanvas` plutôt que via des styles locaux ad hoc.

- **Undo/redo et auto-layout** :
  - L'historique undo/redo est géré via `undoSlice` (`undoStack` / `redoStack`, `_pushUndoSnapshot`, `undo`, `redo`) avec limite stricte à 50 snapshots.
  - On ne pousse un snapshot qu'aux **entrées de transactions** (add/delete/connect/disconnect/move stop…), jamais sur chaque frame de drag (utiliser le throttling existant).
  - **Une action utilisateur = un Ctrl+Z.** Plusieurs mutations pour une seule action passent par `runAsSingleUndoStep` (synchrone). `nodeDragThreshold` reste > 0 sur `<ReactFlow>` : à 0, `onNodeDragStart` part au mousedown et chaque clic pousse un snapshot.
  - **Layout** : `layoutSlice.applyAutoLayout` avec algorithme `dagre` utilise **dagre côté client** (`utils/dagreLayout`) pour un recalcul local rapide ; les **autres** algorithmes passent par `POST /graph/calculate-layout`. La **génération de nœuds** peut aussi appliquer dagre client pour lisibilité immédiate. Ne pas dupliquer une troisième variante sans aligner tests et epics.

- **Performances et UX (NFR-P1/P4, NFR-SC3, NFR-A1)** :
  - Garder `onlyRenderVisibleElements={true}`, `minZoom` / `maxZoom` et `autoPanOnNodeDrag` activés sur `<ReactFlow>` ; ne pas les désactiver sans raison forte + tests.
  - Tout nouveau raccourci clavier passe par `useKeyboardShortcuts`, avec vérification explicite du focus (pas d'actions globales quand le focus est dans un input/textarea/select).
  - Les nouveaux comportements du canvas doivent être couverts par des tests ciblés (`GraphCanvas.*.test.tsx`, `GraphEditor.keyboard.test.tsx`, tests de perf/logique sur le store).

- **Tests et non-régression** :
  - Chaque nouvelle story Epic 2+ pour le graphe doit ajouter au moins :
    - 1 test de store (`graphStore.*.test.ts`) pour la logique métier.
    - 1 test de composant (`Graph*.test.tsx`) pour l'intégration UI.
  - Ne jamais supprimer un test graph existant sans vérifier que la feature correspondante est réellement dépréciée et documentée dans les epics.
