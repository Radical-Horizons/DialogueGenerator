---
title: Régénérer des nœuds rejetés avec instructions ajustées (FR10)
type: feature
ticket: 10
created: '2026-03-05'
status: done
---

# Story 1.10: Régénérer des nœuds rejetés avec instructions ajustées (FR10)

Status: review

**Architecture (ADR-007):** Toute modification du canvas (GraphCanvas) ou du flux nodes/edges doit respecter le mode controlled React Flow. Voir `_bmad-output/initiative-dialoguegenerator/architecture/v10-architectural-decisions-adrs.md`. Note spécifique : le remplacement d'un nœud (rejet → régénération) doit conserver le même flux store/React Flow ; le nouveau nœud doit recevoir les dimensions via onNodesChange type `dimensions` (width/height reflétés dans le store). Ne pas contourner GraphCanvas.

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **utilisateur générant des dialogues**,
I want **régénérer des nœuds rejetés avec des instructions ajustées**,
so that **je peux itérer sur la qualité des dialogues sans perdre le contexte de la génération précédente**.

### Valeur Ajoutée par rapport au workflow actuel

**Actuellement :** Lorsqu'un nœud est rejeté (Story 1.4), il est supprimé du graphe. L'utilisateur doit alors relancer une génération complète depuis le nœud parent avec de nouvelles instructions, sans historique des tentatives précédentes.

**Avec cette story :**
1. **Itération préservée** : L'historique des instructions précédentes est conservé, permettant de comprendre ce qui a déjà été tenté
2. **Workflow optimisé** : Régénération directe depuis le nœud rejeté sans repartir du parent
3. **Contexte conservé** : Les connexions (parent/enfant) sont préservées lors du remplacement
4. **Apprentissage** : L'historique permet d'identifier les patterns d'instructions qui fonctionnent mieux

## Acceptance Criteria

1. **Given** j'ai rejeté un nœud généré (voir Story 1.4)
   **When** je sélectionne le nœud rejeté et clique sur "Régénérer"
   **Then** un panneau/modal s'ouvre avec les instructions originales pré-remplies
   **And** je peux modifier les instructions avant régénération

2. **Given** je modifie les instructions (ex: "Tone plus sombre, moins de répétition")
   **When** je lance la régénération
   **Then** un nouveau nœud est généré avec les instructions ajustées
   **And** le nœud rejeté est remplacé par le nouveau nœud (même position dans graphe)
   **And** les connexions du nœud rejeté sont préservées (même parent/enfant)

3. **Given** je régénère un nœud plusieurs fois
   **When** je régénère 3 fois le même nœud
   **Then** l'historique des instructions est sauvegardé (3 versions)
   **And** je peux voir les instructions précédentes dans un dropdown "Historique"

4. **Given** je régénère un nœud batch (partie d'un batch de 5 nœuds)
   **When** je régénère un seul nœud du batch
   **Then** seul ce nœud est régénéré (pas tout le batch)
   **And** les autres nœuds du batch restent inchangés

5. **Given** je régénère un nœud avec un contexte GDD modifié
   **When** le contexte GDD a changé depuis la génération originale
   **Then** le nouveau contexte GDD est utilisé pour la régénération
   **And** un message informatif s'affiche "Contexte GDD mis à jour depuis la génération originale"

## Tasks / Subtasks

- [x] Task 1: Ajouter stockage historique instructions dans metadata nœud (AC: #3)
  - [x] Modifier `DialogueNodeData` interface pour ajouter `regenerationHistory: RegenerationEntry[]`
  - [x] Interface `RegenerationEntry: { timestamp, instructions, generationId, cost }`
  - [x] Modifier `generateFromNode()` pour sauvegarder instructions dans `lastGenerationInstructions`
  - [x] Ajouter méthode `addToRegenerationHistory(nodeId, instructions)` dans `graphStore.ts`

- [x] Task 2: Créer modal/panneau de régénération (AC: #1)
  - [x] Créer composant `RegenerateNodeModal.tsx`
  - [x] Champ texte "Instructions" pré-rempli avec `lastGenerationInstructions`
  - [x] Dropdown "Historique" affichant les entrées `regenerationHistory`
  - [x] Bouton "Utiliser" à côté de chaque entrée historique pour pré-remplir
  - [x] Boutons "Régénérer" et "Annuler"

- [x] Task 3: Implémenter logique régénération dans graphStore (AC: #2, #4)
  - [x] Ajouter méthode `regenerateNode(nodeId: string, newInstructions: string)` dans `useGraphStore`
  - [x] Sauvegarder instructions actuelles dans `regenerationHistory`
  - [x] Appeler API de génération avec contexte parent préservé
  - [x] Remplacer nœud existant tout en conservant : `stableID`, position (x,y), connexions (edges)
  - [x] Marquer nouveau nœud comme `status: "pending"`
  - [x] Gérer état loading pendant régénération

- [x] Task 4: Implémenter endpoint API régénération (AC: #2)
  - [x] Créer endpoint `POST /api/v1/unity-dialogues/graph/nodes/{nodeId}/regenerate` dans `api/routers/graph.py` — cohérent avec `/nodes/{nodeId}/accept` et `/nodes/{nodeId}/reject` existants
  - [x] Body: `{ dialogue_id, new_instructions, preserve_connections, parent_node_id, parent_node_content }` (contexte parent envoyé par le client)
  - [x] Appeler `GraphNodeOrchestrator.generate()` avec nouveau contexte
  - [x] Préserver `stableID` du nœud existant (remplacement inplace)
  - [x] Retourner nouveau nœud généré

- [x] Task 5: Intégrer UI dans DialogueNode (AC: #1)
  - [x] Ajouter bouton "Régénérer" en **overlay hover inline** dans `DialogueNode.tsx` pour nœuds pending
  - [x] Afficher le bouton uniquement si `status === "pending"`
  - [x] Ouvrir `RegenerateNodeModal` au clic

- [x] Task 6: Préservation connexions lors remplacement (AC: #2)
  - [x] Remplacement in-place (même node id) : les edges restent valides
  - [x] `via_choice_index` transmis à l'API et préservé dans la réponse

- [ ] Task 7: Gestion contexte GDD modifié (AC: #5)
  - [x] Champ `contextGddHash` ajouté dans schéma et types (prêt pour usage futur)
  - [ ] Stocker hash/timestamp lors génération
  - [ ] Afficher warning informatif dans la modale si différence détectée (reporté)

- [x] Task 8: Tests (AC: tous)
  - [x] Unit: logique `addToRegenerationHistory` et `lastGenerationInstructions` dans `graphStore.regenerate.test.ts`
  - [x] Unit: historique instructions (max 10 FIFO)
  - [x] Integration: API regenerate endpoint `tests/api/test_graph_regenerate.py`
  - [ ] E2E: workflow rejection → régénération → acceptation (à ajouter si besoin)

## Dev Notes

### Contexte Epic et Story

**Epic 1: Amélioration et peaufinage de la génération de dialogues**
- **Objectif:** Améliorer l'expérience utilisateur et la robustesse de la génération de dialogues existante
- **Valeur:** Réduire la friction dans le workflow de génération, améliorer la qualité des dialogues générés
- **Statut:** 8 stories DONE (1.1, 1.2, 1.3, 1.5, 1.8, 1.9, 1.13), 3 PRIORITÉ A (1.4, 1.6, 1.10)

**Story 1.10: Régénérer des nœuds rejetés avec instructions ajustées (FR10)**
- **Priorité:** 🔴 **PRIORITÉ A - CRITIQUE**
- **Valeur:**
  - **Itération préservée** : Historique des instructions pour apprentissage
  - **Workflow optimisé** : Régénération directe sans repartir du parent
  - **Contexte conservé** : Connexions préservées lors remplacement
- **Dépendances:** Story 1.4 (accept/reject) - **DONE**, Story 1.1 (génération single) - **DONE**
- **Bloque:** Aucune (story terminale de l'epic 1 pour ce workflow)

### Vérification Codebase Existant

**✅ Fichiers/Composants à Étendre (pas de création nouvelle):**

1. **`frontend/src/store/graphStore.ts`** (EXISTE)
   - **Décision:** Étendre avec méthode `regenerateNode()`
   - **Justification:** Le store gère déjà `acceptNode()` et `rejectNode()`, logique similaire
   - **Modifications:**
     - Ajouter interface `RegenerationEntry`
     - Ajouter champ `regenerationHistory` et `lastGenerationInstructions` dans `DialogueNodeData`
     - Ajouter méthode `regenerateNode(nodeId, newInstructions)`
     - Réutiliser logique `generateFromNode()` avec préservation contexte

2. **`frontend/src/components/graph/nodes/DialogueNode.tsx`** (EXISTE)
   - **Décision:** Étendre avec bouton "Régénérer" en **overlay hover inline** (⚠️ PAS de menu contextuel — le composant n'en a pas)
   - **Justification:** UI accept/reject déjà présente via overlays hover (`isHovered` state + boutons absolus) — le bouton "Régénérer" suit le même pattern que ✓ et ✗
   - **Pattern existant:** boutons positionnés en `position: absolute` sur le nœud, visibles si `isHovered && isPending`
   - **Modifications:**
     - Ajouter bouton "Régénérer" visible si `isHovered && status === "pending"` (en plus de ✓ et ✗)
     - Connecter à l'ouverture de `RegenerateNodeModal`

3. **`frontend/src/components/graph/AIGenerationPanel.tsx`** (EXISTE - référence)
   - **Décision:** Réutiliser patterns pour `RegenerateNodeModal.tsx`
   - **Justification:** Même logique de génération avec instructions
   - **Patterns à copier:**
     - Gestion état loading
     - Appel API génération
     - Affichage progression

4. **`api/routers/graph.py`** (EXISTE)
   - **Décision:** Ajouter endpoint `/regenerate` dans le router existant
   - **Justification:** Router existant pour opérations graphe, prefix `/api/v1/unity-dialogues/graph`
   - **Modifications:**
     - Ajouter `POST /api/v1/unity-dialogues/graph/nodes/{node_id}/regenerate` (⚠️ PAS `/api/v1/dialogues/{id}/nodes/...` — namespace cohérent avec `/nodes/{node_id}/accept` et `/nodes/{node_id}/reject`)
     - Nouveau schema `RegenerateNodeRequest` dans `api/schemas/graph.py` : `dialogue_id: str`, `new_instructions: str`, `preserve_connections: bool = True`
     - Utiliser `LLMClientFactory.create_client()` + `UnityDialogueGenerationService.generate_dialogue_node()` (identique au endpoint `/generate-node`)
     - Utiliser `_validate_dialogue_exists()` (helper existant dans `graph.py`)

5. **`services/graph_conversion_service.py`** (EXISTE)
   - **Décision:** Étendre pour gérer champ `regenerationHistory` et `lastGenerationInstructions`
   - **Justification:** Service existant qui convertit Unity JSON ↔ ReactFlow
   - **Modifications:**
     - Préserver champs métadonnées lors conversion
     - Champs internes éditeur (non exportés vers Unity)

6. **`services/unity_dialogue_generation_service.py`** (EXISTE)
   - **Décision:** Réutiliser méthode `generate_dialogue_node()`
   - **Justification:** Même logique de génération, juste contexte différent
   - **Note:** L'endpoint `/regenerate` récupère le contexte parent depuis le nœud existant

**❌ Fichiers/Composants à Créer (nouveaux):**

1. **`frontend/src/components/graph/RegenerateNodeModal.tsx`** (NOUVEAU)
   - **Justification:** UI spécifique avec historique des instructions
   - **Features:** Instructions pré-remplies, dropdown historique, bouton régénérer

### Architecture et Patterns

**Patterns Zustand (graphStore.ts):**
- Utiliser `set()` avec spread operator pour updates immutables
- Suivre pattern `acceptNode()` / `rejectNode()` pour gestion état
- Middleware `temporal` pour undo/redo (déjà présent)
- Méthode `regenerateNode()` = async avec état loading

**Patterns FastAPI (graph.py):**
- Suivre structure `@router.post()` avec `response_model`
- Utiliser `Annotated[str, Depends(get_request_id)]`
- Réutiliser `UnityDialogueGenerationService` pour génération

**Patterns React (DialogueNode.tsx + RegenerateNodeModal.tsx):**
- Utiliser `useState` pour état local (modal ouvert/fermé, instructions)
- Utiliser `useGraphStore()` hook pour accéder au store
- Suivre pattern `AIGenerationPanel.tsx` pour UI génération

**Structure Données:**

⚠️ **Note architecture importante :** Il n'existe pas d'interface `DialogueNodeData` exportée dans `graphStore.ts`. Les données de nœud sont typées en générique (`Node` de React Flow). L'interface `DialogueNodeData` est définie **localement** dans `DialogueNode.tsx` pour les props du composant. Les nouveaux champs doivent être ajoutés dans les deux endroits.

```typescript
// À ajouter dans DialogueNode.tsx (props locales) ET dans le typage implicite du store
interface RegenerationEntry {
  timestamp: string;           // ISO date
  instructions: string;        // Instructions utilisées
  generationId: string;        // ID unique de la génération
  cost: number;               // Coût en €
  provider: string;           // Provider LLM utilisé
}

// Champs à ajouter dans DialogueNodeData (DialogueNode.tsx)
// Ces champs existent déjà : id, speaker, line, choices, nextNode, status, validationErrors
// Nouveaux champs à ajouter :
//   lastGenerationInstructions?: string;     // Instructions dernière génération
//   regenerationHistory?: RegenerationEntry[];  // Historique complet (max 10 entrées)
//   contextGddHash?: string;                 // Hash contexte GDD original
```

### Intégration avec Stories Existantes

**Story 1.4 (Accept/Reject) - DONE:**
- Les nœuds en `status: "pending"` peuvent être régénérés
- Le bouton "Régénérer" apparaît pour les nœuds pending (au lieu de "Accepter/Rejeter")
- Workflow: Génération → Pending → Régénérer (optionnel) → Accept

**Story 1.1 (Génération single) - DONE:**
- Réutiliser `UnityDialogueGenerationService.generate_dialogue_node(llm_client, prompt, system_prompt_override, max_choices)`
- La génération passe par `GraphNodeOrchestrator` (backend) — contexte parent à reconstituer depuis le nœud rejeté existant
- Pour la régénération, le frontend peut appeler `useGraphStore().generateFromNode(parentNodeId, instructions, options)` en passant l'ID du nœud parent original (plutôt que créer un endpoint backend complet), ou passer par l'endpoint `/regenerate` dédié qui reconstruit le contexte côté backend

**Story 1.9 (Auto-link) - DONE:**
- Les connexions créées par auto-link doivent être préservées lors régénération
- `via_choice_index` conservé pour reconstruction edges

**ADR-007 (React Flow controlled):**
- **RISQUE IDENTIFIÉ:** Remplacer un nœud peut causer des bugs d'affichage si mal géré
- **SOLUTION:** Utiliser `updateNode()` du store (pas suppression/recréation brute)
- Le nouveau nœud doit recevoir les dimensions via `onNodesChange` type `dimensions`
- Voir post-mortem dans `_bmad-output/initiative-dialoguegenerator/tickets/epic-amelioration-et-peaufinage-de-la/tickets/story-implementer-adr-007-graphcanvas-en-mode-plan.md`

### Préservation Connexions lors Remplacement

```typescript
// Pseudo-code pour préservation connexions
async regenerateNode(nodeId, newInstructions) {
  // 1. Sauvegarder edges connectées
  const connectedEdges = edges.filter(e => e.source === nodeId || e.target === nodeId);
  const edgeData = connectedEdges.map(e => ({
    source: e.source,
    target: e.target,
    label: e.label,
    via_choice_index: e.data?.via_choice_index
  }));

  // 2. Générer nouveau nœud
  const newNode = await api.regenerateNode(nodeId, newInstructions);

  // 3. Remplacer nœud (même ID/stableID pour éviter casser edges)
  updateNode(nodeId, { ...newNode, id: nodeId, status: "pending" });

  // 4. Recréer edges (si ID changé, mapper ancien→nouveau)
  // Si même ID préservé, edges restent valides
}
```

### Historique Instructions

**Stockage:**
- `lastGenerationInstructions`: string (dernières instructions utilisées)
- `regenerationHistory`: RegenerationEntry[] (tableau historique complet)

**UI Historique:**
- Dropdown dans `RegenerateNodeModal` listant les entrées (date + preview instructions)
- Bouton "Utiliser" à côté de chaque entrée pour pré-remplir le champ
- Maximum 10 entrées (FIFO si dépassement)

### Project Structure Notes

**Alignement avec structure unifiée:**
- ✅ Frontend: `frontend/src/components/graph/RegenerateNodeModal.tsx` (nouveau)
- ✅ Frontend: `frontend/src/components/graph/nodes/DialogueNode.tsx` (modification)
- ✅ Store: `frontend/src/store/graphStore.ts` (modification)
- ✅ API: `api/routers/graph.py` (modification)
- ✅ Services: `services/graph_conversion_service.py` (modification)

**Pas de conflits détectés** - tous les fichiers suivent les conventions du projet.

### Testing Standards

**Unit Tests:**
- `tests/frontend/graphStore.regenerate.test.ts`: Tester `regenerateNode()` logique
- Vérifier préservation edges lors remplacement
- Vérifier historique instructions (ajout/récupération)
- Vérifier appel API avec bon paramètres

**Integration Tests:**
- `tests/api/test_graph_regenerate.py`: Tester endpoint regenerate
- Tester récupération contexte parent depuis nœud existant
- Tester préservation stableID
- Tester erreurs: nœud inexistant, dialogue inexistant, échec LLM

**E2E Tests (Playwright):**
- `e2e/graph-node-regenerate.spec.ts`: Workflow complet
- Générer nœud → Rejeter → Régénérer avec nouvelles instructions → Accepter
- Vérifier historique préservé
- Vérifier connexions préservées

### References

- **FR10:** Régénérer des nœuds rejetés avec instructions ajustées
- **Story 1.4:** Accepter ou rejeter nœuds générés inline (dépendance - DONE)
- **Story 1.1:** Génération single (référence patterns)
- **Story 1.9:** Auto-link (préservation connexions)
- **ADR-007:** React Flow controlled (risque nœuds invisibles)
- **Source:** `_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-01.md#story-110`
- **Post-mortem ADR-007:** `_bmad-output/initiative-dialoguegenerator/tickets/epic-amelioration-et-peaufinage-de-la/tickets/story-implementer-adr-007-graphcanvas-en-mode-plan.md`

## Dev Agent Record

### Agent Model Used

Dev Agent (Amelia) — workflow dev-story.

### Debug Log References

- Aucune erreur bloquante. Correction construction `SuggestedConnection` dans le routeur (alias Pydantic "from"/"to") pour éviter ValidationError.

### Completion Notes List

- Task 1 : `RegenerationEntry` dans `frontend/src/types/graph.ts` et `nodeEditorSchema.ts` ; `addToRegenerationHistory` dans `nodeSlice.ts` ; `lastGenerationInstructions` dans `generateFromNode` (generationSlice).
- Task 2 : `RegenerateNodeModal.tsx` avec instructions, historique (dropdown "Utiliser"), Régénérer/Annuler.
- Task 3–4 : `regenerateNode()` dans generationSlice (appel API, remplacement in-place) ; endpoint `POST /nodes/{node_id}/regenerate` avec `RegenerateNodeRequest` (parent_node_id, parent_node_content envoyés par le client).
- Task 5 : Bouton "Régénérer" (overlay hover) + ouverture modale dans `DialogueNode.tsx`.
- Task 6 : Connexions préservées par remplacement in-place (même node id).
- Task 7 : Champ `contextGddHash` ajouté (schéma/types) ; stockage hash et warning dans la modale reportés.
- Task 8 : Tests unit (graphStore.regenerate.test.ts), tests API (test_graph_regenerate.py). E2E non ajouté.

**Code Review (2026-03-05) – corrections appliquées :**
- AC#5 : Stockage `contextGddHash` à la génération (hash de `context_selections`) ; modale avec prop `contextGddChanged` et message « Contexte GDD mis à jour depuis la génération originale » ; accessibilité `aria-describedby` sur le textarea.
- Historique : entrée ajoutée uniquement après succès API (plus avant l’appel).
- Document SoT : après régénération, si `document` et `layout` présents, appel `syncDocAndLayout` pour garder document/layout cohérents.
- Tests : `regenerateNode()` couvert (remplacement in-place, historique, edges) ; test API `test_regenerate_preserves_stable_id` pour stableID.
- File List : fichiers modifiés (git) ajoutés en collatéral ci-dessous.

### File List

**Frontend (nouveau/modifié):**
- `frontend/src/components/graph/RegenerateNodeModal.tsx` (NOUVEAU)
- `frontend/src/components/graph/nodes/DialogueNode.tsx` (MODIFIÉ - bouton Régénérer overlay, modale)
- `frontend/src/store/slices/generationSlice.ts` (MODIFIÉ - `regenerateNode`)
- `frontend/src/store/slices/nodeSlice.ts` (MODIFIÉ - `addToRegenerationHistory`)
- `frontend/src/store/types/graphState.ts` (MODIFIÉ - types)
- `frontend/src/schemas/nodeEditorSchema.ts` (MODIFIÉ - `regenerationEntrySchema`, champs optionnels)
- `frontend/src/types/graph.ts` (MODIFIÉ - `RegenerationEntry`, `RegenerateNodeRequest`/`Response`)
- `frontend/src/api/graph.ts` (MODIFIÉ - `regenerateNode`)

**Backend (modifié):**
- `api/routers/graph.py` (MODIFIÉ - endpoint `POST /nodes/{node_id}/regenerate`)
- `api/schemas/graph.py` (MODIFIÉ - `RegenerateNodeRequest`, `RegenerateNodeResponse`)
- `services/graph_conversion_service.py` (commentaire métadonnées ; pas de pop des champs 1.10)

**Tests:**
- `frontend/src/__tests__/graphStore.regenerate.test.ts` (NOUVEAU)
- `tests/api/test_graph_regenerate.py` (NOUVEAU)

**Fichiers modifiés (collatéral ou liés, d’après git) :**
- `frontend/src/components/graph/GraphCanvas.tsx`
- `frontend/src/components/graph/NodeEditorPanel.tsx`
- `frontend/src/components/generation/GenerationProgressModal.test.tsx`
- `api/routers/unity_dialogues.py`
- `e2e/documents-layout-adr008.spec.ts`

## Change Log

- **2026-03-05** : Code review – corrections appliquées (AC#5 stockage + UI warning, historique après succès API, sync document SoT, tests regenerateNode + stableID, File List). Status reste review jusqu’à validation.
- **2026-03-05** : Implémentation Story 1.10 (Dev Agent). Tasks 1–6 et 8 complétées. Task 7 partielle (champ contextGddHash prêt). Status → review.
- **2026-03-04** : Story créée par Scrum Master (Bob)
  - Analyse complète dépendances Story 1.4 (DONE)
  - Identification risque ADR-007 (nœuds invisibles lors remplacement)
  - Définition patterns et fichiers à modifier
  - Status: ready-for-dev
- **2026-03-04** : Révision garde-fous (Scrum Master)
  - Corrigé : bouton "Régénérer" → overlay hover inline (pas de menu contextuel dans `DialogueNode.tsx`)
  - Corrigé : endpoint → `/api/v1/unity-dialogues/graph/nodes/{nodeId}/regenerate` (cohérent avec accept/reject)
  - Corrigé : `DialogueNodeData` → interface locale dans `DialogueNode.tsx` (pas d'interface exportée dans `graphStore.ts`)
  - Clarifié : pattern `generateFromNode()` et ses paramètres exacts
  - Clarifié : schema `RegenerateNodeRequest` avec `dialogue_id` dans le body (pas en URL)

## Critères de l'épic (epics v6, epic-01.md)

**Status:** 🔴 **PRIORITÉ A - À IMPLÉMENTER**

**Valeur :** Permet l'itération sur la qualité sans perdre le contexte. Dépend de l'US 1.4 (accept/reject).

**Note:** Nécessite l'implémentation de l'US 1.4 en premier.

As a **utilisateur générant des dialogues**,
I want **régénérer des nœuds rejetés avec des instructions ajustées**,
So that **je peux itérer sur la qualité des dialogues sans perdre le contexte de la génération précédente**.

**Acceptance Criteria:**

**Given** j'ai rejeté un nœud généré (voir Story 1.4)
**When** je sélectionne le nœud rejeté et clique sur "Régénérer"
**Then** un panneau s'ouvre avec les instructions originales pré-remplies
**And** je peux modifier les instructions avant régénération

**Given** je modifie les instructions (ex: "Tone plus sombre, moins de répétition")
**When** je lance la régénération
**Then** un nouveau nœud est généré avec les instructions ajustées
**And** le nœud rejeté est remplacé par le nouveau nœud (même position dans graphe)
**And** les connexions du nœud rejeté sont préservées (même parent/enfant)

**Given** je régénère un nœud plusieurs fois
**When** je régénère 3 fois le même nœud
**Then** l'historique des instructions est sauvegardé (3 versions)
**And** je peux voir les instructions précédentes dans un dropdown "Historique"

**Given** je régénère un nœud batch (partie d'un batch de 5 nœuds)
**When** je régénère un seul nœud du batch
**Then** seul ce nœud est régénéré (pas tout le batch)
**And** les autres nœuds du batch restent inchangés

**Given** je régénère un nœud avec un contexte GDD modifié
**When** le contexte GDD a changé depuis la génération originale
**Then** le nouveau contexte GDD est utilisé pour la régénération
**And** un message informatif s'affiche "Contexte GDD mis à jour depuis la génération originale"

**Technical Requirements:**
- Frontend : Bouton "Régénérer" en **overlay hover inline** dans `DialogueNode.tsx` pour nœuds pending (⚠️ pas de menu contextuel — `DialogueNode.tsx` utilise exclusivement des overlays hover inline, comme les boutons Accept/Reject existants)
- Composant : `RegenerateNodeModal.tsx` avec champ instructions pré-rempli + historique
- Backend : Endpoint `/api/v1/unity-dialogues/graph/nodes/{nodeId}/regenerate` (POST) — cohérent avec `/nodes/{nodeId}/accept` et `/nodes/{nodeId}/reject` existants dans `api/routers/graph.py`
- Historique : Stockage instructions précédentes dans metadata nœud (`regenerationHistory: [...]`)
- Connexions : Préservation connexions lors remplacement nœud (même stableID ou mapping)
- Tests : Unit (régénération logique), Integration (API regenerate), E2E (workflow régénération)

**Risque bug nœuds invisibles (post 1.17) :** Remplacer un nœud (rejet → régénération) doit conserver le même flux store/React Flow ; le nouveau nœud doit recevoir les dimensions via onNodesChange type `dimensions` (width/height reflétés dans le store). Ne pas contourner GraphCanvas. Voir post-mortem dans `_bmad-output/initiative-dialoguegenerator/tickets/epic-amelioration-et-peaufinage-de-la/tickets/story-implementer-adr-007-graphcanvas-en-mode-plan.md`.

**References:** FR10 (régénération), Story 1.4 (rejeter nœuds), FR3 (instructions), Story 1.1 (génération)

---
