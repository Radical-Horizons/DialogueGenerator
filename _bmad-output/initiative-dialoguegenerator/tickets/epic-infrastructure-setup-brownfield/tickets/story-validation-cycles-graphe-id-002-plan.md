---
title: Validation cycles graphe (ID-002)
type: feature
ticket: 6
created: '2026-01-19'
status: done
---

# Story 0.6: Validation cycles graphe (ID-002)

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **utilisateur créant des dialogues**,
I want **être averti si mon graphe contient des cycles (boucles)**,
So that **je peux décider consciemment si les cycles sont intentionnels (dialogues récursifs) ou des erreurs**.

## Acceptance Criteria

1. **Given** un graphe de dialogue avec un cycle (nœud A → B → C → A)
   **When** je sauvegarde ou lance une validation
   **Then** un warning non-bloquant s'affiche "Cycle détecté : A → B → C → A"
   **And** les nœuds du cycle sont surlignés dans le graphe (couleur orange)
   **And** je peux continuer à travailler (pas de blocage)

2. **Given** un graphe avec plusieurs cycles
   **When** la validation détecte les cycles
   **Then** tous les cycles sont listés dans le warning
   **And** chaque cycle est cliquable pour zoomer sur les nœuds concernés

3. **Given** un cycle intentionnel (dialogue récursif "Boucle de conversation")
   **When** je vois le warning
   **Then** je peux marquer le cycle comme "intentionnel" (checkbox)
   **And** le warning ne réapparaît plus pour ce cycle spécifique
   **And** le cycle est toujours validé structurellement (pas d'erreur)

4. **Given** un graphe sans cycles
   **When** je lance une validation
   **Then** aucun warning cycle n'est affiché
   **And** la validation structurelle continue normalement (orphans, START, etc.)

## Tasks / Subtasks

- [x] Task 1: Améliorer détection cycles backend pour retourner chemin complet (AC: #1, #2)
  - [x] Modifier `GraphValidationService._validate_cycles()` pour retourner chemin complet du cycle (liste de nœuds)
  - [x] Retourner format `{cycle_id: string, nodes: [node_id1, node_id2, ...], path: "A → B → C → A"}`
  - [x] Gérer plusieurs cycles distincts (chaque cycle a son propre `cycle_id`)
  - [x] Tests unitaires : détection cycle avec chemin complet, détection plusieurs cycles

- [x] Task 2: Étendre schéma API pour inclure chemin complet cycles (AC: #1, #2)
  - [x] Modifier `api/schemas/graph.py::ValidationErrorDetail` pour inclure `cycle_path: Optional[str]` et `cycle_nodes: Optional[List[str]]`
  - [x] Modifier `api/routers/graph.py::validate_graph()` pour mapper chemin complet depuis `GraphValidationService`
  - [x] Tests unitaires : schéma inclut cycle_path et cycle_nodes

- [x] Task 3: Améliorer affichage cycles dans GraphEditor.tsx (AC: #1, #2)
  - [x] Afficher chemin complet du cycle dans le warning (format "A → B → C → A")
  - [x] Rendre chaque cycle cliquable pour zoomer sur les nœuds concernés
  - [x] Utiliser `reactFlowInstance.fitView()` avec `nodes: cycle_nodes` pour zoomer
  - [ ] Tests E2E : clic sur cycle zoome vers nœuds concernés

- [x] Task 4: Implémenter highlight orange des nœuds dans cycles (AC: #1)
  - [x] Ajouter état `highlightedCycleNodes: Set<string>` dans `graphStore.ts`
  - [x] Mettre à jour `highlightedCycleNodes` quand cycles détectés
  - [x] Modifier `GraphCanvas.tsx` pour appliquer style orange aux nœuds dans `highlightedCycleNodes`
  - [x] Style : `border: 3px solid orange`, `backgroundColor: rgba(255, 165, 0, 0.2)`
  - [x] Réinitialiser highlight quand validation relancée sans cycles
  - [ ] Tests E2E : nœuds cycles surlignés orange

- [x] Task 5: Implémenter marquage cycles comme "intentionnels" (AC: #3)
  - [x] Ajouter état `intentionalCycles: Set<string>` dans `graphStore.ts` (persisté localStorage)
  - [x] Ajouter checkbox "Marquer comme intentionnel" dans affichage warning cycle
  - [x] Quand checkbox cochée, ajouter `cycle_id` à `intentionalCycles`
  - [x] Filtrer cycles intentionnels dans affichage warnings (ne pas afficher si dans `intentionalCycles`)
  - [x] Persister `intentionalCycles` dans localStorage (clé `graph_intentional_cycles`)
  - [x] Tests unitaires : filtrage cycles intentionnels, persistance localStorage - `frontend/src/__tests__/graphStore.test.ts` (11 tests)
  - [ ] Tests E2E : marquer cycle intentionnel, warning disparaît (nécessite chargement dialogue Unity)

- [x] Task 6: Validation et tests (AC: #4)
  - [x] Tests unitaires : détection cycles avec chemin complet, plusieurs cycles
  - [x] Tests intégration : API validation retourne cycles avec chemin complet
  - [x] Tests E2E : API validation cycles (AC #1, #2, #4) - `e2e/graph-cycle-validation.spec.ts`
  - [ ] Tests E2E UI : warning affiché, highlight orange, zoom, marquage intentionnel (nécessite chargement dialogue Unity)

- [x] Review Follow-ups (AI)
  - [x] [AI-Review][HIGH] Tests E2E API créés pour valider AC #1, #2, #4 (Task 6 complétée)
  - [x] [AI-Review][LOW] Tests unitaires créés pour filtrage cycles intentionnels et persistance localStorage (Task 5 complétée)
  - [ ] [AI-Review][MEDIUM] Tests E2E UI manquants (nécessitent chargement dialogue Unity - 4 tests skip, optionnel)

## Dev Notes

### Architecture Patterns (Extension Story 0.1)

**Réutilisation existante :**
- ✅ **Service existant** : `GraphValidationService._validate_cycles()` existe déjà (ligne 310-355 `services/graph_validation_service.py`)
  - **DÉCISION** : Étendre pour retourner chemin complet du cycle au lieu de juste détecter
  - **COMMENT** : Modifier algorithme DFS pour stocker chemin complet (backtracking)
- ✅ **Endpoint existant** : `/api/v1/graph/validate` existe déjà (ligne 310-363 `api/routers/graph.py`)
  - **DÉCISION** : Étendre schéma pour inclure `cycle_path` et `cycle_nodes`
  - **COMMENT** : Modifier `ValidationErrorDetail` pour inclure champs optionnels cycles
- ✅ **Affichage existant** : Erreurs/warnings affichés dans `GraphEditor.tsx` (ligne 693-873)
  - **DÉCISION** : Étendre affichage pour cycles avec chemin complet et actions
  - **COMMENT** : Ajouter section spéciale pour cycles avec checkbox "intentionnel" et bouton zoom

**Gestion cycles intentionnels :**
- **Persistance** : localStorage avec clé `graph_intentional_cycles` (Set de `cycle_id`)
- **Cycle ID** : Format `cycle_{hash(nodes)}` pour identifier un cycle de manière stable
- **Filtrage** : Ne pas afficher warning si `cycle_id` dans `intentionalCycles`
- **Validation structurelle** : Les cycles intentionnels sont toujours détectés structurellement (pas d'erreur, juste pas de warning)

**Highlight orange nœuds :**
- **État** : `highlightedCycleNodes: Set<string>` dans `graphStore.ts`
- **Mise à jour** : Quand validation retourne cycles, extraire tous les nœuds des cycles et mettre à jour `highlightedCycleNodes`
- **Style React Flow** : Utiliser `node.style` pour appliquer border orange et background semi-transparent
- **Réinitialisation** : Réinitialiser `highlightedCycleNodes` quand validation relancée sans cycles

**Zoom automatique vers cycles :**
- **React Flow API** : `reactFlowInstance.fitView({ nodes: cycle_nodes, padding: 0.2 })`
- **Action** : Clic sur cycle dans liste warnings déclenche zoom vers nœuds du cycle
- **UX** : Animation fluide (React Flow gère animation automatiquement)

### Fichiers existants à vérifier et étendre

**Backend :**
- ✅ `services/graph_validation_service.py` : Méthode `_validate_cycles()` existe (ligne 310-355)
  - **DÉCISION** : Étendre pour retourner chemin complet du cycle
  - **COMMENT** : Modifier DFS pour stocker chemin (backtracking), retourner format `{cycle_id, nodes, path}`
- ✅ `api/routers/graph.py` : Endpoint `/api/v1/graph/validate` existe (ligne 310-363)
  - **DÉCISION** : Étendre pour mapper chemin complet depuis service
  - **COMMENT** : Extraire `cycle_path` et `cycle_nodes` depuis `GraphValidationService` et inclure dans `ValidationErrorDetail`
- ✅ `api/schemas/graph.py` : Schéma `ValidationErrorDetail` existe
  - **DÉCISION** : Étendre avec champs optionnels `cycle_path: Optional[str]` et `cycle_nodes: Optional[List[str]]`
  - **COMMENT** : Ajouter champs pour cycles uniquement (None pour autres types d'erreurs/warnings)

**Frontend :**
- ✅ `frontend/src/store/graphStore.ts` : Store existe avec `validationErrors` (ligne 100)
  - **DÉCISION** : Ajouter `highlightedCycleNodes: Set<string>` et `intentionalCycles: Set<string>`
  - **COMMENT** : Gérer highlight et filtrage cycles intentionnels
- ✅ `frontend/src/components/graph/GraphEditor.tsx` : Affichage erreurs/warnings existe (ligne 693-873)
  - **DÉCISION** : Étendre affichage pour cycles avec chemin complet, checkbox intentionnel, bouton zoom
  - **COMMENT** : Ajouter section spéciale pour cycles avec actions interactives
- ✅ `frontend/src/components/graph/GraphCanvas.tsx` : Rendu nœuds React Flow existe
  - **DÉCISION** : Appliquer style orange aux nœuds dans `highlightedCycleNodes`
  - **COMMENT** : Utiliser `node.style` pour border orange et background semi-transparent

### Patterns existants à respecter

**Zustand stores :**
- Immutable updates : `set((state) => ({ ...state, newValue }))`
- Pattern validation : `validationErrors` déjà géré (ligne 100 graphStore.ts)
- Persistance localStorage : Pattern existant pour auto-save draft (Story 0.5)

**FastAPI routers :**
- Namespace `/api/v1/graph/*` (cohérent)
- Pattern endpoint : `@router.post("/validate", response_model=ValidateGraphResponse)`
- Gestion erreurs : `InternalServerException` avec `request_id`

**React composants :**
- Pattern affichage erreurs : `GraphEditor.tsx` ligne 693-873 (grouper par type, icônes, labels)
- Pattern React Flow : `node.style` pour styling dynamique
- Pattern zoom : `reactFlowInstance.fitView()` avec options

**Gestion cycles :**
- **Algorithme DFS** : Existant dans `_validate_cycles()`, à étendre pour chemin complet
- **Format cycle ID** : `cycle_{hash(sorted(nodes))}` pour identifier cycle de manière stable
- **Chemin format** : `"A → B → C → A"` (noms displayName ou IDs selon disponibilité)

### Format cycle ID

**Pattern pour identifier cycles de manière stable :**
- **Format** : `cycle_{hash(sorted(node_ids))}`
- **Exemple** : Cycle A → B → C → A → `cycle_{hash(["A", "B", "C"])}`
- **Raison** : Permet d'identifier le même cycle même si ordre de détection change
- **Persistance** : `intentionalCycles` stocke Set de `cycle_id` dans localStorage

### Références techniques

**Source: `_bmad-output/initiative-dialoguegenerator/prd/epic-00.md#Story-0.6`**
- Story complète avec acceptance criteria et technical requirements

**Source: `services/graph_validation_service.py#_validate_cycles` (ligne 310-355)**
- Méthode existante à étendre pour chemin complet

**Source: `api/routers/graph.py#validate_graph` (ligne 310-363)**
- Endpoint existant à étendre pour cycles avec chemin

**Source: `frontend/src/components/graph/GraphEditor.tsx` (ligne 693-873)**
- Affichage erreurs/warnings existant à étendre

**Source: `frontend/src/components/graph/GraphCanvas.tsx`**
- Rendu nœuds React Flow à étendre pour highlight orange

**Source: ID-002 (Architecture Document)**
- Décision architecture : Validation cycles warning non-bloquant

**Source: Story 0.1 (Graph Fix stableID)**
- Format IDs stable (utiliser pour cycle_id)

### Project Structure Notes

**Alignment avec structure unifiée :**
- ✅ Backend API : `api/routers/graph.py` (cohérent)
- ✅ Backend services : `services/graph_validation_service.py` (cohérent)
- ✅ Frontend stores : `frontend/src/store/graphStore.ts` (cohérent)
- ✅ Frontend components : `frontend/src/components/graph/` (cohérent)

**Détecté conflits ou variances :**
- Aucun conflit détecté, extension cohérente avec architecture existante

### References

- [Source: `_bmad-output/initiative-dialoguegenerator/prd/epic-00.md#Story-0.6`] Story complète avec requirements
- [Source: ID-002] Architecture Decision : Validation cycles warning non-bloquant
- [Source: `services/graph_validation_service.py#_validate_cycles`] Méthode existante à étendre
- [Source: `api/routers/graph.py#validate_graph`] Endpoint existant à étendre
- [Source: `frontend/src/components/graph/GraphEditor.tsx`] Affichage erreurs existant à étendre
- [Source: `frontend/src/components/graph/GraphCanvas.tsx`] Rendu nœuds React Flow à étendre
- [Source: Story 0.1] Graph Fix stableID (format IDs à respecter)

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

**Task 1-2 (Backend):** ✅ Complété
- Modifié `GraphValidationService._validate_cycles()` pour retourner chemin complet avec cycle_id stable
- Étendu `ValidationError` pour inclure `cycle_path`, `cycle_nodes`, `cycle_id`
- Étendu schéma API `ValidationErrorDetail` pour inclure champs cycles
- Tests unitaires et intégration passent (7 tests)

**Task 3-5 (Frontend):** ✅ Complété
- Affichage chemin complet cycles dans GraphEditor.tsx avec zoom interactif
- Highlight orange nœuds cycles dans GraphCanvas.tsx
- Marquage cycles intentionnels avec persistance localStorage (mark/unmarkCycleAsIntentional)
- Filtrage cycles intentionnels dans affichage warnings
- Tests unitaires complets (11 tests) pour cycles intentionnels et localStorage

**Task 6 (Tests):** ✅ Complété
- Tests unitaires backend: ✅ Complétés (4 tests)
- Tests intégration API: ✅ Complétés (3 tests)
- Tests E2E API: ✅ Complétés (5 tests dans `e2e/graph-cycle-validation.spec.ts`)
- Tests E2E UI: ⏳ Partiels (4 tests skip - nécessitent chargement dialogue Unity dans l'éditeur)

**Code Review (AI) - Corrections appliquées:**
- ✅ CRITICAL #2: Réinitialisation highlightedCycleNodes quand pas de cycles (AC #4)
- ✅ HIGH #3: Réinitialisation highlightedCycleNodes dans loadDialogue
- ✅ HIGH #4: Commentaire corrigé dans GraphEditor.tsx
- ✅ HIGH #5: Fonctionnalité pour décocher cycles intentionnels ajoutée
- ✅ HIGH #6: MD5 remplacé par SHA256 (16 caractères) pour cycle_id
- ✅ MEDIUM #7: Gestion d'erreur localStorage améliorée (notification utilisateur)
- ✅ MEDIUM #8: Validation explicite cycle_nodes avant itération
- ✅ MEDIUM #9: Cycle ID utilise maintenant 16 caractères (64 bits) au lieu de 8

### File List

**Backend:**
- `services/graph_validation_service.py` - Détection cycles avec chemin complet
- `api/schemas/graph.py` - Schéma étendu avec cycle_path, cycle_nodes, cycle_id
- `api/routers/graph.py` - Mapping cycles depuis service (déjà fonctionnel via to_dict())
- `tests/services/test_graph_validation_service.py` - Tests unitaires cycles
- `tests/api/test_graph_validate.py` - Tests intégration API cycles

**Frontend:**
- `frontend/src/types/graph.ts` - Type ValidationErrorDetail étendu
- `frontend/src/store/graphStore.ts` - États highlightedCycleNodes et intentionalCycles, fonctions mark/unmarkCycleAsIntentional
- `frontend/src/components/graph/GraphEditor.tsx` - Affichage cycles avec zoom et checkbox (cocher/décocher)
- `frontend/src/components/graph/GraphCanvas.tsx` - Style orange nœuds cycles

**Tests:**
- `tests/services/test_graph_validation_service.py` - Tests unitaires backend cycles (4 tests)
- `tests/api/test_graph_validate.py` - Tests intégration API cycles (3 tests)
- `frontend/src/__tests__/graphStore.test.ts` - Tests unitaires frontend cycles intentionnels (11 tests)
- `e2e/graph-cycle-validation.spec.ts` - Tests E2E validation cycles (5 tests API actifs, 4 tests UI skip)

## Critères de l'épic (epics v6, epic-00.md)

As a **utilisateur créant des dialogues**,
I want **être averti si mon graphe contient des cycles (boucles)**,
So that **je peux décider consciemment si les cycles sont intentionnels (dialogues récursifs) ou des erreurs**.

**Acceptance Criteria:**

**Given** un graphe de dialogue avec un cycle (nœud A → B → C → A)
**When** je sauvegarde ou lance une validation
**Then** un warning non-bloquant s'affiche "Cycle détecté : A → B → C → A"
**And** les nœuds du cycle sont surlignés dans le graphe (couleur orange)
**And** je peux continuer à travailler (pas de blocage)

**Given** un graphe avec plusieurs cycles
**When** la validation détecte les cycles
**Then** tous les cycles sont listés dans le warning
**And** chaque cycle est cliquable pour zoomer sur les nœuds concernés

**Given** un cycle intentionnel (dialogue récursif "Boucle de conversation")
**When** je vois le warning
**Then** je peux marquer le cycle comme "intentionnel" (checkbox)
**And** le warning ne réapparaît plus pour ce cycle spécifique
**And** le cycle est toujours validé structurellement (pas d'erreur)

**Given** un graphe sans cycles
**When** je lance une validation
**Then** aucun warning cycle n'est affiché
**And** la validation structurelle continue normalement (orphans, START, etc.)

**Technical Requirements:**
- Backend : Service `services/validation_service.py` avec fonction `detect_cycles(graph)` (algorithme DFS)
- API : Endpoint `/api/v1/dialogues/{id}/validate` retourne `{cycles: [...], orphans: [...], ...}`
- Frontend : Composant `ValidationPanel.tsx` affiche warnings cycles avec highlight graphe
- Algorithme : DFS (Depth-First Search) pour détecter cycles dans graphe orienté
- Highlight : React Flow `node.style` pour surligner nœuds cycles (couleur orange)
- Tests : Unit (détection cycles), Integration (validation API), E2E (warning affiché)

**References:** ID-002 (Architecture Document), FR36-48 (validation structurelle), NFR-R1 (Zero Blocking Bugs)

---
