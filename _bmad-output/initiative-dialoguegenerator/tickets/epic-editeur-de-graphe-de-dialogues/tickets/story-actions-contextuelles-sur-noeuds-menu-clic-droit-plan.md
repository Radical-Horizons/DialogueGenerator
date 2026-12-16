---
title: Actions contextuelles sur nœuds (menu clic droit) (FR33)
type: feature
ticket: 12
created: '2026-03-12'
status: done
---

# Story 2.12: Actions contextuelles sur nœuds (menu clic droit) (FR33)

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **utilisateur créant des dialogues**,
I want **accéder à des actions contextuelles sur les nœuds et le fond du graphe via un menu clic droit**,
so that **je peux accéder rapidement aux opérations courantes (éditer, dupliquer, supprimer, créer, auto-layout) sans naviguer dans l'interface**.

## Acceptance Criteria

1. **Given** je suis dans l'éditeur de graphe  
   **When** je fais un clic droit sur un nœud  
   **Then** le menu contextuel existant (`NodeContextMenu`) s'affiche avec les options : "Éditer", "Générer", "Voir le prompt", "Dupliquer", "Supprimer"  
   **And** "Éditer" est présent et ouvre le `NodeEditorPanel` (via `setSelectedNode`)

2. **Given** je sélectionne "Éditer" dans le menu contextuel d'un nœud  
   **When** l'option est cliquée  
   **Then** `setSelectedNode(id)` est appelé et le panneau `NodeEditorPanel` s'ouvre  
   **And** le menu contextuel se ferme

3. **Given** je fais un clic droit sur un espace vide du graphe (pane)  
   **When** le menu contextuel du pane s'affiche  
   **Then** des options globales s'affichent : "Nouveau nœud", "Auto-layout"  
   **And** le menu est positionné à la position du curseur (coordonnées canvas converties en position graphe)

4. **Given** je sélectionne "Nouveau nœud" dans le menu pane  
   **When** l'option est cliquée  
   **Then** `createEmptyNode(position)` est appelé avec la position du clic convertie en coordonnées graphe  
   **And** le nœud créé apparaît à l'endroit du clic  
   **And** le menu se ferme

5. **Given** je sélectionne "Auto-layout" dans le menu pane  
   **When** l'option est cliquée  
   **Then** `applyAutoLayout('TB', 'dagre')` est appelé (même action que le bouton toolbar)  
   **And** le menu se ferme

6. **Given** un menu contextuel (nœud ou pane) est ouvert  
   **When** je clique ailleurs sur le graphe (pane click) ou j'appuie sur Escape  
   **Then** le menu contextuel se ferme  
   **And** aucune action n'est déclenchée

## Tasks / Subtasks

- [x] Task 1 : Ajouter "Éditer" dans le menu contextuel de nœud (AC: #1, #2)
  - [x] 1.1 (TDD) Test : clic "Éditer" dans `NodeContextMenu` appelle `setSelectedNode(id)` et `onClose()`
  - [x] 1.2 Ajouter bouton "Éditer" dans `NodeContextMenu.tsx` (première entrée du menu, avant "Générer") — appelle `setSelectedNode(id)` puis `onClose()`

- [x] Task 2 : Créer `PaneContextMenu.tsx` (AC: #3, #4, #5)
  - [x] 2.1 (TDD) Test : `PaneContextMenu` affiche "Nouveau nœud" et "Auto-layout" ; clic "Nouveau nœud" appelle `onCreateNode()` ; clic "Auto-layout" appelle `onAutoLayout()` ; `onClose` appelé après chaque action
  - [x] 2.2 **CRÉER** `frontend/src/components/graph/PaneContextMenu.tsx` — composant menu avec position absolue, même style que `NodeContextMenu.tsx` ; props : `{ top, left, onCreateNode, onAutoLayout, onClose }`
  - [x] 2.3 Bouton "Nouveau nœud" : appelle `onCreateNode()` puis `onClose()`
  - [x] 2.4 Bouton "Auto-layout" : appelle `onAutoLayout()` puis `onClose()`

- [x] Task 3 : Intégrer `onPaneContextMenu` dans `GraphCanvas.tsx` (AC: #3, #4, #5, #6)
  - [x] 3.1 (TDD) Test : `onPaneContextMenu` appelle `event.preventDefault()` et ouvre le pane menu avec les bonnes coordonnées ; `onPaneClick` ferme le menu pane ; `setMenu(null)` appelé sur pane click
  - [x] 3.2 **ÉTENDRE** `GraphCanvas.tsx` : ajouter `paneMenu` state distinct (`{ top, left, position: { x, y } } | null`) à côté du `menu` existant (nœud)
  - [x] 3.3 Ajouter handler `onPaneContextMenu` : `event.preventDefault()`, calculer `position` graphe via `screenToFlowPosition({ x: event.clientX, y: event.clientY })`, stocker dans `paneMenu`
  - [x] 3.4 Rendre `<PaneContextMenu>` quand `paneMenu !== null` ; passer `onCreateNode={() => { createEmptyNode(paneMenu.position); setPaneMenu(null) }}` et `onAutoLayout={() => { applyAutoLayout('TB', 'dagre'); setPaneMenu(null) }}`
  - [x] 3.5 S'assurer que `onPaneClick` ferme aussi `paneMenu` (appel `setPaneMenu(null)`)
  - [x] 3.6 Fermer les deux menus (nœud et pane) sur `Escape` — useEffect keydown dans `GraphCanvas`

- [x] Task 4 : Tests et régression (AC: tous)
  - [x] 4.1 Tests unitaires `NodeContextMenu` : présence de "Éditer", appel `setSelectedNode` + `onClose`
  - [x] 4.2 Tests unitaires `PaneContextMenu` : présence des deux options, callbacks corrects
  - [x] 4.3 Tests d'intégration `GraphCanvas` : `onPaneContextMenu` affiche le menu pane ; clic extérieur le ferme ; `onNodeContextMenu` toujours fonctionnel (non-régression)
  - [x] 4.4 Non-régression `NodeContextMenu` : options existantes (Générer, Voir le prompt, Dupliquer, Supprimer) toujours présentes après ajout de "Éditer"

## Dev Notes

- **Objectif US (vérification existant) :** **Enrichissement.** `NodeContextMenu.tsx` est déjà en place avec : Générer, Voir le prompt, Dupliquer, Supprimer. `onNodeContextMenu` est déjà branché sur `<ReactFlow>` dans `GraphCanvas.tsx` (ligne 306). Il manque : (1) entrée "Éditer" dans le menu nœud, (2) menu pane sur clic droit fond.
- **`NodeContextMenu.tsx` existant** : Ajouter seulement le bouton "Éditer" en première position (appel `setSelectedNode(id)` + `onClose()`). Ne pas refactoriser le menu existant.
- **`createEmptyNode(position?)` existe** dans `nodeSlice.ts` (ligne 421). Accepte une position optionnelle `{ x, y }` — passer la position graphe issue de `screenToFlowPosition`.
- **`applyAutoLayout`** existe dans le store et est déjà appelé dans `GraphEditor.tsx` (`handleAutoLayout`). Passer `'TB'` et `'dagre'` comme arguments par défaut (même chose que le bouton existant).
- **`screenToFlowPosition`** : API React Flow via `useReactFlow()` — convertit les coordonnées écran en coordonnées canvas. Disponible dans `GraphCanvas.tsx` qui importe déjà `useReactFlow`.
- **State pane menu** : Séparer `paneMenu` de `menu` (nœud) pour éviter les conflits. Les deux peuvent coexister dans `GraphCanvasInner` où réside le state `menu` existant.
- **Pas de modifications store** : toutes les actions (`createEmptyNode`, `applyAutoLayout`, `setSelectedNode`) existent déjà.
- **ADR-007 (mode controlled)** : `createEmptyNode` passe par le store → React Flow re-rend depuis le store. Conforme.
- **ADR-006 (auto-save)** : `createEmptyNode` et `applyAutoLayout` appellent `markDirty()` en interne. Pas d'appel supplémentaire nécessaire.

### Project Structure Notes

- **Fichier à créer :** `frontend/src/components/graph/PaneContextMenu.tsx`
- **Fichiers à modifier :**
  - `frontend/src/components/graph/NodeContextMenu.tsx` — ajouter bouton "Éditer" (avant "Générer")
  - `frontend/src/components/graph/GraphCanvas.tsx` — ajouter `paneMenu` state, `onPaneContextMenu` handler, rendu `<PaneContextMenu>`, fermeture sur Escape
- **Réutiliser :** `theme` (styles), `useGraphStore()`, `useReactFlow()` — déjà importés dans `GraphCanvas.tsx`
- **Ne pas toucher :** `graphStore.ts`, `nodeSlice.ts`, backend — aucune action store nouvelle requise
- **Tests à créer :** dans `frontend/src/__tests__/` — nouveau fichier `NodeContextMenu.test.tsx` ou section dans fichier existant, et `PaneContextMenu.test.tsx`

### Architecture Compliance

- **ADR-007 (React Flow controlled) :** `createEmptyNode` passe par le store ; aucun état nœud géré localement dans le composant menu. Conforme.
- **ADR-006 (auto-save) :** `createEmptyNode` et `applyAutoLayout` marquent `dirty` en interne via le store. Conforme.
- **NFR-P4 (UI Responsiveness <100ms) :** Menus positionnés en CSS absolu — aucun calcul lourd. Fermeture instantanée sur click/Escape.
- **NFR-A1 (Keyboard Navigation) :** Menu fermable par Escape. Les boutons de menu ont `role="menuitem"` et sont accessibles au clavier (existant dans `NodeContextMenu.tsx`).

### Library / Framework Requirements

- **React Flow (`useReactFlow`)** : `screenToFlowPosition` pour convertir les coordonnées clic pane → position graphe. Disponible depuis `reactflow@11`. **Ne pas utiliser `project()` (déprécié)** — utiliser `screenToFlowPosition`.
- **Zustand (`useGraphStore`)** : `createEmptyNode`, `applyAutoLayout`, `setSelectedNode` — tous disponibles, pas de nouvelles actions.
- **Aucune nouvelle dépendance** npm requise.

### Previous Story Intelligence (2.11)

- **Pattern menu contextuel** : `NodeContextMenu.tsx` utilise `position: 'fixed'` + coordonnées `clientX/clientY`. `PaneContextMenu.tsx` doit suivre le même pattern stylistique (fond panel, bordure, boxShadow, `theme.background.panel`).
- **`onPaneClick` → ferme le menu nœud** : le pattern `setMenu(null)` dans `onPaneClick` (`GraphCanvas.tsx:197-200`) doit être étendu pour aussi faire `setPaneMenu(null)`.
- **Fermeture sur Escape** : L'event `graph-node-contextmenu` est écouté via `useEffect` dans `GraphCanvas`. Ajouter un `useEffect` similaire pour écouter `keydown` + `Escape` et fermer les deux menus.
- **Fichiers récemment modifiés (2.11)** : `nodeSlice.ts`, `graphState.ts`, `BatchOperationsMenu.tsx`, `GraphEditorHeader.tsx`. Ces fichiers sont stables — ne pas les toucher sauf nécessité absolue.

### Git Intelligence Summary

- Commit récent pertinent : `d487301 Enhance GraphEditor and GraphCanvas functionality` (inclut vraisemblablement des ajouts post-2.10/2.11)
- Convention fichiers : composants graphe dans `frontend/src/components/graph/`, tests dans `frontend/src/__tests__/`
- Pattern `NodeContextMenu` : composant fonctionnel pur, props explicites, pas de context/store direct sauf via `useGraphStore()` et `useReactFlow()`

### Latest Tech Information

- **`screenToFlowPosition`** (React Flow ≥11.10) : remplace `project()` déprécié. Usage : `const { screenToFlowPosition } = useReactFlow()` puis `screenToFlowPosition({ x: e.clientX, y: e.clientY })`. Retourne `{ x, y }` en coordonnées canvas.
- Aucune autre dépendance externe à mettre à jour.

### Project Context Reference

- [Source: _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-02.md#Story-2.12] — Exigences AC, objectif "enrichissement", `NodeContextMenu.tsx` existant
- [Source: frontend/src/components/graph/NodeContextMenu.tsx] — Menu clic droit nœud existant : Générer, Voir le prompt, Dupliquer, Supprimer
- [Source: frontend/src/components/graph/GraphCanvas.tsx:181-184] — `onNodeContextMenu` handler existant + `openContextMenu` helper
- [Source: frontend/src/components/graph/GraphCanvas.tsx:197-200] — `onPaneClick` → `setMenu(null)` (pattern à étendre pour `paneMenu`)
- [Source: frontend/src/store/slices/nodeSlice.ts:421] — `createEmptyNode(position?)` — crée un nœud dialogue vide
- [Source: frontend/src/store/graphStore.ts:2076] — `applyAutoLayout(algorithm, direction)` — layout backend
- [Source: _bmad-output/initiative-dialoguegenerator/architecture/v10-architectural-decisions-adrs.md#ADR-007] — Mode controlled : mutations via store uniquement
- [Source: _bmad-output/initiative-dialoguegenerator/tickets/epic-editeur-de-graphe-de-dialogues/tickets/story-appliquer-operations-a-noeuds-selectionnes-delete-plan.md] — Patterns 2.11 : `BatchOperationsMenu`, styles theme, `useToast`

## Dev Agent Record

### Agent Model Used
claude-4.6-sonnet-medium-thinking — 2026-03-12

### Debug Log References
Aucun blocage. `screenToFlowPosition` appelé via `reactFlowInstanceRef` (stocké dans `onInit`) pour éviter le problème de double contexte ReactFlowProvider (outer provider vs inner ReactFlow context).

### Completion Notes List
- Task 1: Bouton "Éditer" ajouté dans `NodeContextMenu.tsx` en première position (avant "Générer"), appelle `setSelectedNode(id)` + `onClose()`. Tests TDD: `NodeContextMenu.test.tsx` (4 tests).
- Task 2: `PaneContextMenu.tsx` créé avec boutons "Nouveau nœud" et "Auto-layout", style identique à `NodeContextMenu`. Tests TDD: `PaneContextMenu.test.tsx` (4 tests).
- Task 3: `GraphCanvas.tsx` étendu — state `paneMenu`, handler `onPaneContextMenu` (preventDefault + position via `reactFlowInstanceRef.current.screenToFlowPosition`), `onPaneClick` étend fermeture à `paneMenu`, `useEffect` keydown pour Escape. Tests d'intégration: `GraphCanvas.paneContextMenu.test.tsx` (4 tests).
- Task 4: Suite complète — 556 tests, 71 fichiers, 100% pass. Aucune régression.

### Code Review Fixes (2026-03-13)
- H1: `applyAutoLayout('TB', 'dagre')` → `applyAutoLayout('dagre', 'TB')` (ordre algorithm, direction).
- H2: Type `contains()` : import React Flow `Node` renommé en `ReactFlowNode` ; cast `e.target as globalThis.Node` (DOM).
- M1: Position pane : si `reactFlowInstanceRef.current` null → `position` undefined (plus de coordonnées écran).
- M2: Test AC #6 Escape ferme le menu pane ajouté (`GraphCanvas.paneContextMenu.test.tsx`).
- M3: Test AC #4 createEmptyNode avec position ajouté (nouveau nœud en store avec position x,y).
- Correctif supplémentaire : appel `addNode(node)` après `createEmptyNode()` dans GraphCanvas (le nœud était créé mais pas ajouté au store).

### File List
- `frontend/src/components/graph/NodeContextMenu.tsx` (modifié — ajout bouton "Éditer")
- `frontend/src/components/graph/PaneContextMenu.tsx` (créé)
- `frontend/src/components/graph/GraphCanvas.tsx` (modifié — paneMenu state, onPaneContextMenu, Escape handler, PaneContextMenu render, addNode, applyAutoLayout args, type Node, position fallback)
- `frontend/src/__tests__/NodeContextMenu.test.tsx` (créé)
- `frontend/src/__tests__/PaneContextMenu.test.tsx` (créé)
- `frontend/src/__tests__/GraphCanvas.paneContextMenu.test.tsx` (créé)
- `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/sprint-status.yaml` (mis à jour → review)
- `_bmad-output/initiative-dialoguegenerator/tickets/epic-editeur-de-graphe-de-dialogues/tickets/story-actions-contextuelles-sur-noeuds-menu-clic-droit-plan.md` (mis à jour)

## Change Log
- 2026-03-12: Implémentation story 2.12 — menu contextuel clic droit nœud (bouton "Éditer") + menu contextuel pane (Nouveau nœud, Auto-layout) + fermeture Escape. 12 nouveaux tests ajoutés.
- 2026-03-13: Code review (AI) — correctifs H1/H2/M1–M3 appliqués + addNode manquant ; 2 tests ajoutés (Escape, createEmptyNode position). Status → done.

## Critères de l'épic (epics v6, epic-02.md)

As a **utilisateur créant des dialogues**,
I want **accéder à des actions contextuelles sur les nœuds via un menu clic droit**,
So that **je peux accéder rapidement aux opérations courantes sans naviguer dans l'interface**.

**Acceptance Criteria:**

**Given** je suis dans l'éditeur de graphe
**When** je fais un clic droit sur un nœud
**Then** un menu contextuel s'affiche avec options : "Éditer", "Dupliquer", "Supprimer", "Valider", "Voir prompt", etc.

**Given** je sélectionne "Éditer" dans le menu contextuel
**When** l'option est cliquée
**Then** le panneau d'édition s'ouvre pour ce nœud (voir Story 1.5), y compris s'il était déjà sélectionné (Story 18.9)
**And** le menu contextuel se ferme

**Given** je sélectionne "Dupliquer" dans le menu contextuel
**When** l'option est cliquée
**Then** le nœud est dupliqué (voir Story 1.7)
**And** le menu contextuel se ferme

**Given** je sélectionne "Voir prompt" dans le menu contextuel
**When** l'option est cliquée
**Then** le modal de prompt transparency s'ouvre (voir Story 1.14)
**And** le prompt de génération de ce nœud est affiché

**Given** je fais un clic droit sur un espace vide (pane)
**When** le menu contextuel s'affiche
**Then** des options globales s'affichent : "Nouveau nœud", "Auto-layout", etc.
**And** les options sont adaptées au contexte (pane vs nœud)

**Technical Requirements:**
- Frontend : **CRÉER** composant `ContextMenu.tsx` dans `frontend/src/components/graph/` — menu custom avec position absolue calculée depuis l'event clic droit
- Handlers : **ÉTENDRE** `GraphCanvas.tsx` — ajouter `onNodeContextMenu` et `onPaneContextMenu` props sur `<ReactFlow>` + état local `contextMenuState` (nodeId, position x/y)
- Actions "Éditer" : `requestNodeEdit(nodeId)` puis `setSelectedNode(nodeId)` — `setSelectedNode` seul n'ouvre que la vue lecture et ne fait rien sur le nœud déjà sélectionné (corrigé en Story 18.9)
- Actions "Supprimer" : `setShowDeleteNodeConfirm(true)` **existant** dans le store
- Actions "Dupliquer" : dispatch event `open-ai-generation-panel` **existant** ou action dédiée selon Story 1.7
- Actions "Voir prompt" : dépend de Story 1.14 (prompt transparency)
- Actions "Nouveau nœud" (pane) : `createEmptyNode()` + `addNode()` **existants** dans le store
- Tests : Unit (menu contextuel + actions), Integration (interactions nœuds), E2E (workflow menu contextuel)

**Dev Notes:**
- Le menu contextuel **nœud** existe déjà : `NodeContextMenu.tsx` (Dupliquer, Supprimer, Générer, Voir le prompt). Ne pas recréer — étendre si besoin.
- ÉTENDRE `GraphCanvas.tsx` : ajouter `onPaneContextMenu` et état pour menu sur le **pane** (clic droit sur le fond). Menu pane : « Nouveau nœud », « Auto-layout ».
- Optionnel : ajouter entrée « Éditer » explicite dans le menu nœud (équivalent au clic = ouvrir NodeEditorPanel via `setSelectedNode`).
- Fermer le menu sur `onPaneClick` et sur `Escape` via `useKeyboardShortcuts`.

**Objectif US (vérification existant):** **Enrichissement.** Le menu contextuel sur nœud est **déjà en place** (`NodeContextMenu.tsx` : Dupliquer, Supprimer, Générer, Voir le prompt). Il manque : menu sur le **pane** (clic droit fond) avec « Nouveau nœud », « Auto-layout », et éventuellement l’entrée « Éditer » explicite.

**References:** FR33 (actions contextuelles), Story 1.5 (éditer), Story 1.7 (dupliquer), Story 1.14 (prompt)

---
