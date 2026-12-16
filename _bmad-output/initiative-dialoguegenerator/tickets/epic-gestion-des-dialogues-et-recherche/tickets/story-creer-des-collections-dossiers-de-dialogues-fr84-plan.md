---
title: Story 8.5 — Créer des collections/dossiers de dialogues (FR84)
type: feature
ticket: 5
created: '2026-08-04'
status: done
baseline_revision: fb9168ca904d54ac59e7cab66712d0f06efd0b47
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/epic-8-context.md'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-trier-les-dialogues-alpha-date-taille-fr83-plan.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** FR84 exige d’organiser les dialogues en collections (N-N) : créer/éditer/supprimer, y ajouter des dialogues, filtrer la bibliothèque, badges cliquables — sans jamais supprimer les dialogues.

**Approach:** SQLite (`collections` + `collection_dialogues`) + API `/api/v1/collections` + sidebar/modal. Réutiliser la sélection batch pour « Ajouter à collection ». Filtre et badges via jointure client sur `document_id`. Privé par `owner_id` ; hors partage et DnD.

## Boundaries & Constraints

**Always:**
- Migration `006_*.sql` ; FK `owner_id→users`, `document_id→dialogues_index` (CASCADE items).
- `CollectionService` + repo (pattern shares) ; scoping `current_user["id"]` ; mutations `require_non_guest`.
- N-N : multi-collections OK ; DELETE collection = liens seulement, jamais les `.json` dialogues.
- UI : sidebar ; modal (nom requis, description + emoji optionnels) ; add via `checkedDocumentIds` ; `activeCollectionId` dans `useDialogueListData` (après search/date/auteur) ; badges sur `UnityDialogueItem`.
- Message delete : compter les memberships retirés.

**Ask First:**
- Partage de collections → hors MVP.
- Enrichir `GET /unity-dialogues` côté serveur → seulement si join client insuffisant.

**Never:**
- Pas de stockage JSON ad-hoc pour membership ; pas de DnD ; pas de cascade fichiers dialogue ; pas de polish toolbar hors besoin.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Behavior |
|----------|--------------|-------------------|
| Créer | POST « Chapitre 1 » + icon | 201 ; sidebar ; vide |
| Ajouter | 2 docs cochés → C | membres 2 ; filtre C = 2 |
| Multi | même doc dans C1+C2 | 2 badges |
| Filtrer / badge | clic sidebar ou badge C | `activeCollectionId=C` |
| Renommer | PUT name | UI à jour ; docs inchangés |
| Supprimer | DELETE C (3 membres) | docs restent ; msg « 3 retirés » |
| Re-add | doc déjà membre | no-op 200 |
| Doc inconnu / non-owner | add bad id / autre user | 404 |
| Guest mutate | POST/PUT/DELETE/add | 403 |

</frozen-after-approval>

## Code Map

- `services/repositories/sqlite/migrations/006_collections.sql` -- tables
- `services/repositories/sqlite/collections_repository.py` -- CRUD + membership
- `services/collection_service.py` -- owner scoping
- `api/schemas/collections.py` + `api/routers/collections.py` -- contrat HTTP
- `api/container.py` + `dependencies.py` + `main.py` -- wiring
- `tests/services/repositories/sqlite/test_migrations.py` + `tests/api/test_collections.py`
- `frontend/src/api/collections.ts` + `types/api.ts`
- `frontend/src/components/unityDialogues/CollectionManager.tsx` -- sidebar + modal
- `UnityDialogueList.tsx` / `UnityDialogueItem.tsx` / `useDialogueListData.ts` -- intégration
- Vitest : manager, item badges, hook filtre

## Tasks & Acceptance

**Execution:**
- [x] Migration 006 + EXPECTED_MIGRATION_VERSIONS
- [x] Repository + CollectionService (CRUD, add/remove, delete count)
- [x] Router/schemas/DI + pytest matrice I/O
- [x] Client API + types
- [x] CollectionManager (sidebar, modal, ConfirmDialog delete)
- [x] Liste : sidebar + « Ajouter à collection » (batch)
- [x] Hook `activeCollectionId` + badges item cliquables
- [x] Vitest ciblés + non-régression liste

**Acceptance Criteria:**
- Given création « Chapitre 1 », when sauvegarde, then sidebar (vide).
- Given docs cochés ajoutés à C, when filtre C, then seuls ces docs.
- Given doc dans 2 collections, when liste, then 2 badges ; clic active le filtre.
- Given delete collection, when confirmé, then liens partis, dialogues intactes, message avec compte.
- Given rename, when sauvé, then libellés à jour sans toucher aux fichiers.

## Design Notes

Clé `document_id` (comme shares). `GET /collections` expose `dialogue_ids[]` ; map client pour badges/filtre. Membres : `POST|DELETE /collections/{id}/dialogues` body `{ document_ids }`.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_collections.py tests/services/repositories/sqlite/test_migrations.py -q` -- pass
- `npm --prefix frontend run test -- --run src/hooks/useDialogueListData.test.ts src/api/collections.test.ts src/components/unityDialogues/` -- pass
- `npm --prefix frontend run lint` -- zéro erreur

## Suggested Review Order

**Persistance & API**

- Tables collections + membership N-N avec FK CASCADE
  [`006_collections.sql:1`](../../../../../services/repositories/sqlite/migrations/006_collections.sql#L1)

- Scoping owner + CRUD métier
  [`collection_service.py:62`](../../../../../services/collection_service.py#L62)

- Contrat HTTP `/api/v1/collections`
  [`collections.py:58`](../../../../../api/routers/collections.py#L58)

**UI bibliothèque**

- Sidebar + modal création/édition
  [`CollectionManager.tsx:47`](../../../../../frontend/src/components/unityDialogues/CollectionManager.tsx#L47)

- Intégration liste, sélection batch, filtre
  [`UnityDialogueList.tsx:490`](../../../../../frontend/src/components/unityDialogues/UnityDialogueList.tsx#L490)

- Filtre `activeCollectionId` post search/date/auteur
  [`useDialogueListData.ts:197`](../../../../../frontend/src/hooks/useDialogueListData.ts#L197)

- Badges collections cliquables
  [`UnityDialogueItem.tsx:204`](../../../../../frontend/src/components/unityDialogues/UnityDialogueItem.tsx#L204)

**Tests**

- Matrice API I/O
  [`test_collections.py:74`](../../../../../tests/api/test_collections.py#L74)

## Critères de l'épic (epics v6, epic-08.md)

As a **utilisateur gérant des dialogues**,
I want **créer des collections ou dossiers pour organiser mes dialogues**,
So that **je peux regrouper des dialogues par projet, chapitre, ou thème pour une meilleure organisation**.

**Acceptance Criteria:**

**Given** j'ai plusieurs dialogues dans le système
**When** je clique sur "Nouvelle collection"
**Then** un modal s'ouvre me demandant un nom pour la collection
**And** je peux optionnellement ajouter une description et une icône emoji

**Given** je crée une collection "Chapitre 1 - Introduction"
**When** la collection est créée
**Then** la collection apparaît dans la sidebar avec une icône dossier
**And** je peux ouvrir la collection pour voir les dialogues qu'elle contient (vide initialement)

**Given** j'ai créé une collection
**When** je sélectionne des dialogues dans la liste et clique sur "Ajouter à collection"
**Then** un menu déroulant liste toutes mes collections
**And** je peux sélectionner une collection pour y ajouter les dialogues sélectionnés

**Given** un dialogue est ajouté à une collection
**When** je consulte la collection
**Then** le dialogue apparaît dans la liste de la collection
**And** le dialogue peut appartenir à plusieurs collections (pas de restriction unique)

**Given** je consulte un dialogue
**When** le dialogue est affiché
**Then** les collections auxquelles il appartient sont affichées (badges "Chapitre 1", "Thème: Trahison")
**And** je peux cliquer sur un badge pour naviguer vers la collection

**Given** je supprime une collection
**When** je confirme la suppression
**Then** la collection est supprimée
**And** les dialogues ne sont PAS supprimés (seulement retirés de la collection)
**And** un message de confirmation s'affiche "Collection supprimée - X dialogues retirés"

**Given** je modifie une collection (renommer, changer description)
**When** je sauvegarde les modifications
**Then** la collection est mise à jour
**And** les dialogues de la collection ne sont pas affectés

**Technical Requirements:**
- Backend : Endpoints `/api/v1/collections` (GET liste, POST créer, PUT modifier, DELETE supprimer)
- Service : `CollectionService` avec méthodes CRUD collections + `add_dialogues_to_collection()`, `remove_dialogues_from_collection()`
- Base de données : Tables `collections` (id, name, description, icon, owner_id, created_at) et `collection_dialogues` (collection_id, dialogue_id)
- Frontend : Composant `CollectionManager.tsx` avec sidebar collections + modal création/édition
- Drag-and-drop : Optionnel, permettre glisser-déposer dialogues dans collections (V1.5+)
- RBAC : Collections privées par défaut, partage possible (voir Epic 7)
- Tests : Unit (gestion collections), Integration (API collections), E2E (workflow collections)

**References:** FR84 (collections dialogues), Story 8.1 (listing), Story 7.6 (partage), NFR-SC1 (1000+ dialogues)

---
