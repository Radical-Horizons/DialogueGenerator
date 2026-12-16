---
title: Créer connexions entre nœuds manuellement (FR26)
type: feature
ticket: 5
created: '2026-03-11'
status: done
---

# Story 2.5: Créer connexions entre nœuds manuellement (FR26)

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **utilisateur créant des dialogues**,
I want **créer des connexions entre nœuds manuellement**,
so that **je peux définir le flux narratif et les relations entre les dialogues**.

## Acceptance Criteria

1. **Given** je suis dans l'éditeur de graphe  
   **When** je survole un nœud  
   **Then** des handles de connexion apparaissent (points de connexion sur les bords du nœud)  
   **And** les handles sont visibles et cliquables

2. **Given** je veux créer une connexion  
   **When** je clique et maintiens sur un handle de connexion, puis glisse vers un autre nœud  
   **Then** une ligne de prévisualisation suit le curseur (edge preview)  
   **And** quand je relâche sur un handle de l'autre nœud, la connexion est créée

3. **Given** je crée une connexion  
   **When** la connexion est créée  
   **Then** la connexion apparaît dans le graphe comme une flèche (edge)  
   **And** la connexion est sauvegardée dans le dialogue (persistée)  
   **And** l'auto-save (Epic 0 Story 0.5) sauvegarde la connexion

4. **Given** je crée une connexion avec un label (texte choix joueur)  
   **When** je crée la connexion  
   **Then** je peux éditer le label de la connexion (double-clic sur edge)  
   **And** le label s'affiche sur la connexion (ex: "Accepter", "Refuser")

5. **Given** je crée une connexion qui crée un cycle  
   **When** la connexion est créée  
   **Then** un warning s'affiche "Cycle détecté" (non-bloquant, voir Epic 0 Story 0.6)  
   **And** la connexion est créée quand même (cycles autorisés)

## Tasks / Subtasks

- [x] Task 1: Vérifier handles, onConnect et persistance (AC: #1, #2, #3)
  - [x] 1.1 (TDD) Exécuter ou étendre tests : `onConnect` appelle `connectNodes` avec source, target, choiceIndex, connectionType ; après connexion, `markDirty` déclenché ; auto-save enchaîne
  - [x] 1.2 Vérifier dans `GraphCanvas.tsx` que `onConnect` (l.362+) mappe correctement `sourceHandle` (choice:, choice-N, success, failure) vers `connectNodes(source, target, choiceIndex?, connectionType)`
  - [x] 1.3 Vérifier que les handles sont présents et visibles dans `DialogueNode.tsx`, `TestNode.tsx`, `EndNode.tsx` (Handle React Flow sur les bords)
  - [x] 1.4 (TDD) Exécuter `graphStore.controlledMode.test.ts`, `useGraphStore.test.ts` (connectNodes, markDirty) pour régression
- [x] Task 2: Édition du label edge par double-clic (AC: #4)
  - [x] 2.1 (TDD) Test : double-clic sur une edge choice ouvre un moyen d’éditer le label (inline ou modal) ; la modification met à jour le store (choix parent ou edge data) et marque dirty
  - [x] 2.2 Implémenter `onEdgeDoubleClick` dans `GraphCanvas.tsx` (ou handler délégué) : pour les edges de type choice, ouvrir édition du label (texte du choix) — soit inline sur l’edge, soit modal/popover
  - [x] 2.3 S’assurer que la mise à jour du label persiste via le store (mise à jour du choix parent dans `node.data.choices[].text` ou équivalent) et déclenche `markDirty()` ; pas d’endpoint dédié
  - [x] 2.4 Vérifier que `StableLabelSmoothStepEdge` affiche bien le label (déjà en place) et que l’édition le reflète après sauvegarde
- [x] Task 3: Warning « Cycle détecté » après création (AC: #5)
  - [x] 3.1 Vérifier que `validateGraph()` (ou équivalent) est appelé après une connexion créée (post-connect ou au prochain save) et que la réponse inclut les warnings `cycle_detected`
  - [x] 3.2 Vérifier que le panneau de validation dans `GraphEditor.tsx` affiche bien « Cycle détecté » pour les cycles (déjà implémenté : type `cycle_detected`, cycle_path, intentionalCycles)
  - [x] 3.3 (TDD) Test : créer une connexion qui forme un cycle → validation retourne un warning cycle_detected ; l’edge reste créée (non-bloquant)
- [x] Task 4: Régression et qualité
  - [x] 4.1 Exécuter tous les tests graphe : `graphStore.controlledMode.test.ts`, `useGraphStore.test.ts` (connectNodes, disconnectNodes), `useGraphStore.testNodeSync.test.ts` (TestNode connections)
  - [x] 4.2 Vérifier qu’aucun endpoint dédié `/connections` n’est créé ; persistance uniquement via `saveDialogue()` → `POST /api/v1/unity-dialogues/graph/save-and-write`

## Dev Notes

- **Objectif US (vérification existant):** Création de connexions (handles, onConnect, connectNodes, types choice/success/failure), labels edge et persistance sont **déjà en place**. L’US vise **vérification + polish** : édition du label par double-clic sur l’edge si manquante, et affichage warning « Cycle détecté » (Epic 0.6).
- **RÉUTILISER** entièrement le mécanisme existant : `onConnect` + `connectNodes` + `markDirty` + auto-save. Ne pas créer d’endpoint POST dédié `/connections` : la connexion est persistée dans le JSON complet via `save-and-write` (ADR-006).
- **Epic 0 Story 0.6** : Validation cycles (validateGraph → warnings cycle_detected) et affichage dans le panneau validation existent ; s’assurer que la création d’une connexion qui introduit un cycle déclenche bien la validation (ex. au save ou après connect).

### Project Structure Notes

- **Fichiers concernés :** `frontend/src/components/graph/GraphCanvas.tsx` (onConnect, optionnel onEdgeDoubleClick), `frontend/src/store/slices/edgeSlice.ts` (connectNodes), `frontend/src/components/graph/edges/StableLabelSmoothStepEdge.tsx` (affichage label), `frontend/src/components/graph/nodes/DialogueNode.tsx`, `TestNode.tsx`, `EndNode.tsx` (handles). Édition label : soit dans GraphCanvas (onEdgeDoubleClick + modal/inline), soit composant dédié léger.
- **Aucun nouveau endpoint** : persistance via save-and-write uniquement.
- **Architecture :** ADR-007 (controlled) : les edges proviennent du store ; onConnect ne fait qu’appeler connectNodes. ADR-006 : persistance par auto-save global.

### Architecture Compliance

- **ADR-007 (React Flow controlled):** Les nodes/edges passés à `<ReactFlow>` proviennent uniquement du store. `onConnect` doit uniquement appeler `connectNodes(...)` du store, jamais de setState local pour edges.
- **ADR-006 (auto-save):** La persistance des connexions passe par `markDirty()` puis `saveDialogue()` → `POST /api/v1/unity-dialogues/graph/save-and-write`. Pas d’endpoint dédié pour les connexions.
- **NFR-P4 (UI Responsiveness <100ms):** Ne pas bloquer le main thread dans onConnect ; connectNodes est synchrone et léger.

### Library / Framework Requirements

- **React Flow (xyflow):** `onConnect(connection)` fournit source, target, sourceHandle ; le mapping choice:/success/failure vers connectNodes est déjà dans GraphCanvas. Pour édition label : `onEdgeDoubleClick` (vérifier API React Flow 11.x) ou wrapper sur l’edge custom.
- **Zustand (graphStore):** `connectNodes(sourceId, targetId, choiceIndex?, connectionType, sourceHandle?)` dans edgeSlice ; buildChoiceEdge / stableChoiceEdgeId pour les edges choice ; mise à jour du choix parent pour le label = modifier `node.data.choices[].text` puis mise à jour du store.

### File Structure Requirements

- Modifications limitées à : `GraphCanvas.tsx` (onConnect vérification, onEdgeDoubleClick si absent), éventuellement un petit composant ou modal pour édition label edge ; `edgeSlice.ts` uniquement si extension (ex. updateEdgeLabel) nécessaire. Tests dans `frontend/src/__tests__/` (graphStore.controlledMode, useGraphStore, useGraphStore.testNodeSync).
- Ne pas créer de router ou endpoint backend pour les connexions.

### Testing Requirements

- **Unit / intégration :** onConnect → connectNodes ; connectNodes → markDirty ; pas de régression sur controlled mode (edges depuis le store). Si édition label : action store update (choix ou edge data) + markDirty.
- **Régression :** `graphStore.controlledMode.test.ts`, `useGraphStore.test.ts` (connectNodes, markDirty), `useGraphStore.testNodeSync.test.ts` (connexions TestNode) doivent rester verts.
- **E2E (optionnel) :** Workflow « ouvrir graphe → drag d’un handle vers un nœud → relâcher → vérifier edge visible et sauvegarde (auto-save ou indicateur dirty) ».

### Previous Story Intelligence

- **Story 2.4 (Drag-and-drop FR25):** onNodeDragStop, updateNodePosition, RAF throttle, snapToGrid, autoPanOnNodeDrag. Fichiers : GraphCanvas.tsx, graphStore. **À réutiliser :** ne pas toucher à onNodesChange/onNodeDragStop ; le flux connexions est indépendant (onConnect → connectNodes). Persistance uniquement via save-and-write.
- **Stories 2.1–2.3 :** Virtualisation, focus-generated-node, store controlled. **Pattern établi :** toute modification de nodes/edges passe par le store ; pas d’état local nodes/edges dans le canvas.
- **Patterns établis :** onConnect mappe sourceHandle → choiceIndex/connectionType ; connectNodes normalise TestBars et marque dirty ; pas d’endpoint dédié ; auto-save via saveDialogue().

### Git Intelligence Summary

- Travail récent sur GraphCanvas (onConnect, onEdgesChange), edgeSlice (connectNodes, disconnectNodes), testNodeSync pour TestNode. Respecter le même pattern : pas de setEdges local ; tout passe par le store.

### Latest Tech Information

- **React Flow 11.x :** `onConnect(connection)` avec `connection.sourceHandle` pour distinguer choice/success/failure. Pour édition edge : vérifier si `onEdgeDoubleClick` existe sur `<ReactFlow>` ou si il faut utiliser un edge type custom avec gestion double-clic dans StableLabelSmoothStepEdge.
- **Labels edge :** Les edges choice sont construites avec `buildChoiceEdge` (choiceText, choiceId) ; le label affiché vient de `edge.data.label` ou équivalent consommé par StableLabelSmoothStepEdge. Éditer le label = mettre à jour le choix parent `choices[].text` et rafraîchir l’edge (store).

### Project Context Reference

- [Source: _bmad-output/project-context.md] — Stack frontend (React 18, TypeScript, Zustand, React Flow 11.11), règles tests (Vitest, RTL, Playwright), pas de logique métier dans le frontend hors store/API.
- [Source: _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-02.md#Story-2.5] — Story 2.5 complète, AC, contraintes techniques, Epic 0.6 (validation cycles).
- [Source: _bmad-output/initiative-dialoguegenerator/architecture/v10-architectural-decisions-adrs.md#ADR-007] — React Flow controlled ; nodes/edges depuis le store ; onConnect appelle le store.
- [Source: frontend/src/components/graph/GraphCanvas.tsx] — onConnect (l.362+), edgeTypes smoothstep (StableLabelSmoothStepEdge).
- [Source: frontend/src/store/slices/edgeSlice.ts] — connectNodes, buildChoiceEdge, stableChoiceEdgeId.

## Dev Agent Record

### Agent Model Used

Amelia (Dev Story workflow)

### Debug Log References

- Handles vérifiés : DialogueNode (choice:, nextNode), TestNode (critical-failure, failure, success, critical-success), EndNode (target).
- onConnect : mapping sourceHandle → choiceIndex/connectionType + passage de sourceHandle en 5e param pour TestNode ; critical-success / critical-failure ajoutés.

### Completion Notes List

- Task 1 : onConnect étendu (critical-success, critical-failure), connectNodes reçoit sourceHandle ; test connectNodes + markDirty étendu ; graphState.connectNodes typé avec sourceHandle optionnel.
- Task 2 : double-clic sur edge choice → événement `edge-label-edit` ; EdgeLabelEditModal + updateChoiceEdgeLabel dans edgeSlice ; StableLabelSmoothStepEdge envoie l’event pour data.edgeType === 'choice'. Tests : updateChoiceEdgeLabel.
- Task 3 : validateGraph appelé au save (GraphEditor) ; panneau affiche « Cycles détectés » (cycle_detected) ; test : connexion formant cycle → validateGraph retourne cycle_detected, edge conservée.
- Task 4 : tous les tests graphe passent ; aucun endpoint POST /connections (persistance via save-and-write).

### Code Review (AI) – correctifs appliqués

- **disconnectNodes** (edgeSlice) : pour une edge de type choice (DialogueNode → DialogueNode), nettoyage de `choice.targetNode` sur le nœud source en plus de la suppression de l’edge (cohérence du store). Test ajouté : « disconnectNodes on choice edge clears source choice targetNode ».
- **EdgeLabelEditModal** : piège à focus (focus initial sur l’input, Tab/Shift+Tab restent dans la modale) pour l’accessibilité.

### File List

- frontend/src/components/graph/GraphCanvas.tsx
- frontend/src/components/graph/EdgeLabelEditModal.tsx (new)
- frontend/src/components/graph/edges/StableLabelSmoothStepEdge.tsx
- frontend/src/store/slices/edgeSlice.ts
- frontend/src/store/types/graphState.ts
- frontend/src/__tests__/useGraphStore.test.ts

## Critères de l'épic (epics v6, epic-02.md)

As a **utilisateur créant des dialogues**,
I want **créer des connexions entre nœuds manuellement**,
So that **je peux définir le flux narratif et les relations entre les dialogues**.

**Acceptance Criteria:**

**Given** je suis dans l'éditeur de graphe
**When** je survole un nœud
**Then** des handles de connexion apparaissent (points de connexion sur les bords du nœud)
**And** les handles sont visibles et cliquables

**Given** je veux créer une connexion
**When** je clique et maintiens sur un handle de connexion, puis glisse vers un autre nœud
**Then** une ligne de prévisualisation suit le curseur (edge preview)
**And** quand je relâche sur un handle de l'autre nœud, la connexion est créée

**Given** je crée une connexion
**When** la connexion est créée
**Then** la connexion apparaît dans le graphe comme une flèche (edge)
**And** la connexion est sauvegardée dans le dialogue (persistée)
**And** l'auto-save (Epic 0 Story 0.5) sauvegarde la connexion

**Given** je crée une connexion avec un label (texte choix joueur)
**When** je crée la connexion
**Then** je peux éditer le label de la connexion (double-clic sur edge)
**And** le label s'affiche sur la connexion (ex: "Accepter", "Refuser")

**Given** je crée une connexion qui crée un cycle
**When** la connexion est créée
**Then** un warning s'affiche "Cycle détecté" (non-bloquant, voir Epic 0 Story 0.6)
**And** la connexion est créée quand même (cycles autorisés)

**Technical Requirements:**
- Frontend : `onConnect` handler **existant** dans `GraphCanvas.tsx:298-323` — gère types `choice`, `success`, `failure`, `default`
- Handles : Composants `Handle` React Flow **déjà présents** dans `DialogueNode.tsx`, `TestNode.tsx`, `EndNode.tsx`
- Store : `useGraphStore.connectNodes(fromNodeId, toNodeId, choiceIndex?, connectionType)` **existant** dans `graphStore.ts:1042` — normalise les TestBars et marque dirty
- Persistance : Via auto-save `saveDialogue()` → `POST /api/v1/unity-dialogues/graph/save-and-write` (pas d'endpoint dédié `/connections`)
- Labels : Edge via `StableLabelSmoothStepEdge` **existant** dans `frontend/src/components/graph/edges/`
- Validation cycles : Via `validateGraph()` → `POST /api/v1/unity-dialogues/graph/validate` après création
- Tests : Unit (création connexion + connectNodes), Integration (auto-save déclenché), E2E (workflow connexion)

**Dev Notes:**
- RÉUTILISER entièrement le mécanisme existant — `onConnect` + `connectNodes` + `markDirty` + auto-save.
- Pas d'endpoint POST dédié `/connections` : la connexion est persistée dans le JSON complet via `save-and-write`.

**Objectif US (vérification existant):** Création de connexions (handles, onConnect, connectNodes, types choice/success/failure), labels edge et persistance sont **déjà en place**. L’US vise **vérification + polish** : édition du label par double-clic sur l’edge si manquante, et affichage warning « Cycle détecté » (Epic 0.6).

**References:** FR26 (créer connexions), Epic 0 Story 0.5 (auto-save), Epic 0 Story 0.6 (validation cycles)

---
