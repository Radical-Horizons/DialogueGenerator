---
title: Story 8.6 — Indexer les dialogues pour recherche rapide 1000+ (FR85)
type: feature
ticket: 6
created: '2026-08-04'
status: done
baseline_revision: 7ff39d341869ba43e5b488f7aa429a838b46c40c
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/epic-8-context.md'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-creer-des-collections-dossiers-de-dialogues-fr84-plan.md'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-rechercher-des-dialogues-nom-personnage-lieu-plan.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** FR85 exige une recherche &lt;200 ms à 1000+ dialogues. Aujourd’hui chaque listing re-parse les JSON et le filtre FR81 reste 100 % client — trop lent et non indexé.

**Approach:** Index SQLite **FTS5** + `DialogueIndexService` (upsert/delete sur write/delete document). `GET` search serveur + front debouncé. Admin : `POST /admin/reindex` (background) + panneau stats. Pas d’Elasticsearch/Whoosh.

## Boundaries & Constraints

**Always:**
- Migration `007_*.sql` : contenu indexable (document_id, title, speakers, search_text, …) + table virtuelle FTS5 liée ; FK/cascade cohérente avec `dialogues_index`.
- Extraire `_extract_speakers_and_text` (+ title/node_count) vers module partagé réutilisé par listing Unity et l’indexeur (même troncature ~2000 car.).
- Hooks dans `DocumentPersistenceService.write_document` / `delete_document` — pas dans chaque router.
- Search API authentifiée, scoped RBAC (mêmes documents visibles que le listing). Query `q` ; réponse ids/filenames + métadonnées légères pour hydrater la liste.
- Front : debounce search (≥250 ms) → API ; si `q` vide, comportement listing actuel (pas de round-trip search).
- Admin only : reindex 202 + job unique (`asyncio.create_task` + `to_thread`, pas de double run) ; stats : count indexés, last_rebuild_at, taille approx, last_search_ms (best-effort).
- Lieu/thème absents du JSON Unity → hors index (comme 8.2).

**Ask First:**
- Elasticsearch / service externe.
- Remplacer entièrement `GET /unity-dialogues` par search-only (garder listing pour browse/filtres date/auteur/collections).

**Never:**
- Pas de Whoosh/ES ; pas de re-parse N fichiers à chaque frappe search.
- Pas de régression filtres FR82 / tri FR83 / collections FR84 quand `q` est vide.
- Pas d’exiger un corpus de 1000 fichiers en CI : tester logique FTS + micro-bench / seuil unitaire, pas un dump prod.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Behavior |
|----------|--------------|-------------------|
| Index write | PUT document nouveau/modifié | upsert FTS ; searchable immédiatement |
| Index delete | DELETE document | retiré FTS ; plus dans search |
| Search hit | `q` match title/speaker/line | résultats &lt;200 ms cible ; casse-insensitive |
| Search empty q | `q` blanc | 400/422 ou front n’appelle pas |
| Search no hit | terme inconnu | `[]` 200 |
| RBAC | writer B cherche doc privé A | absent des résultats |
| Reindex | admin POST | 202 ; rebuild scan disque ; status idle→running→done |
| Reindex concurrent | 2e POST pendant run | 409 |
| Reindex non-admin | writer/guest | 403 |
| Stats | admin GET | count, last_rebuild, size, last_search_ms |
| Legacy files | JSON hors `dialogues_index` | inclus au reindex si lisibles ; sinon skip + log |

</frozen-after-approval>

## Code Map

- `services/repositories/sqlite/migrations/007_dialogues_search_fts.sql` -- FTS5 + meta
- `services/unity_dialogue_search_fields.py` -- extracteur partagé
- `services/repositories/sqlite/dialogues_search_repository.py` -- upsert/delete/search/stats
- `services/dialogue_index_service.py` -- index/remove/search/rebuild/get_stats
- `services/document_persistence_service.py` -- hooks write/delete
- `api/routers/unity_dialogues.py` -- consomme extracteur partagé
- `api/routers/dialogues.py` ou search dédié -- `GET .../search?q=`
- `api/routers/admin.py` -- reindex + search-stats
- `api/container.py` + `dependencies.py` -- wiring
- `frontend/src/api/dialogueSearch.ts` (+ admin client)
- `frontend/src/hooks/useDialogueListData.ts` -- debounce → API si q non vide
- `frontend/src/components/admin/` -- onglet index / stats + bouton réindexer
- Tests : migrations, index service, API search/reindex/stats, Vitest debounce hook + admin panel

## Tasks & Acceptance

**Execution:**
- [x] Migration 007 FTS5 + EXPECTED_MIGRATION_VERSIONS
- [x] Extracteur partagé + repo search + DialogueIndexService
- [x] Hooks DocumentPersistenceService
- [x] GET search + admin reindex/stats + DI
- [x] Front search debouncée + panneau admin stats/reindex
- [x] Tests matrice I/O (pytest) + Vitest ciblés

**Acceptance Criteria:**
- Given un dialogue sauvegardé, when je cherche un mot de sa réplique, then il apparaît via l’API search sans re-parser toute la bibliothèque.
- Given suppression, when je cherche, then il n’apparaît plus.
- Given admin, when je lance réindexer, then job background unique et stats mises à jour à la fin.
- Given `q` vide dans la bibliothèque, when j’utilise filtres/tri/collections, then comportement 8.2–8.5 inchangé.

## Design Notes

FTS5 `unicode61` + colonnes title/speakers/body. Content table miroir pour stats/count. Listing Unity peut continuer à exposer speakers/search_text (compat) mais la frappe search ne doit plus filtrer localement le corpus complet. Perf CI : assert MATCH sur fixture ~N docs + chronométrage soft (warning si &gt;200 ms local, fail seulement si absurde).

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_dialogue_search.py tests/services/test_dialogue_index_service.py tests/services/repositories/sqlite/test_migrations.py -q` -- pass
- `npm --prefix frontend run test -- --run src/hooks/useDialogueListData.test.ts src/components/admin/` -- pass
- `npm --prefix frontend run lint` -- zéro erreur

## Suggested Review Order

**Index FTS**

- Service d'indexation / search / rebuild
  [`dialogue_index_service.py:42`](../../../../../services/dialogue_index_service.py#L42)

- Migration FTS5 + meta rebuild
  [`007_dialogues_search_fts.sql:1`](../../../../../services/repositories/sqlite/migrations/007_dialogues_search_fts.sql#L1)

- Hooks write/delete document
  [`document_persistence_service.py:486`](../../../../../services/document_persistence_service.py#L486)

**API & admin**

- `GET /unity-dialogues/search`
  [`unity_dialogues.py:357`](../../../../../api/routers/unity_dialogues.py#L357)

- Reindex 202 + stats admin
  [`admin.py:174`](../../../../../api/routers/admin.py#L174)

**Frontend**

- Debounce + FTS aligné sur query
  [`useDialogueListData.ts:141`](../../../../../frontend/src/hooks/useDialogueListData.ts#L141)

- Panneau admin index
  [`SearchIndexPanel.tsx:1`](../../../../../frontend/src/components/admin/SearchIndexPanel.tsx#L1)

**Tests**

- Matrice API search / reindex
  [`test_dialogue_search.py:1`](../../../../../tests/api/test_dialogue_search.py#L1)

## Critères de l'épic (epics v6, epic-08.md)

As a **utilisateur recherchant des dialogues**,
I want **que la recherche soit rapide même avec 1000+ dialogues**,
So that **je peux trouver des dialogues instantanément sans attendre plusieurs secondes**.

**Acceptance Criteria:**

**Given** le système contient 1000+ dialogues
**When** je lance une recherche
**Then** la recherche se termine en <200ms (NFR-P3)
**And** les résultats sont affichés instantanément

**Given** les dialogues sont indexés
**When** un nouveau dialogue est créé
**Then** le dialogue est automatiquement ajouté à l'index de recherche
**And** il devient immédiatement recherchable

**Given** un dialogue est modifié (nom, métadonnées)
**When** le dialogue est sauvegardé
**Then** l'index est automatiquement mis à jour
**And** la recherche reflète les modifications immédiatement

**Given** un dialogue est supprimé
**When** le dialogue est supprimé
**Then** le dialogue est retiré de l'index
**And** il n'apparaît plus dans les résultats de recherche

**Given** l'index est corrompu ou obsolète
**When** je détecte un problème de recherche
**Then** je peux forcer une réindexation complète (bouton "Réindexer" admin)
**And** la réindexation se fait en arrière-plan sans bloquer l'application

**Given** je consulte les statistiques de l'index
**When** j'ouvre "Statistiques recherche" (admin)
**Then** je vois : nombre dialogues indexés, dernière mise à jour, taille index
**And** je peux voir les performances de recherche (temps moyen, requêtes récentes)

**Technical Requirements:**
- Backend : Service `DialogueIndexService` avec indexation automatique (création, modification, suppression)
- Index : Utiliser moteur de recherche (ex: Whoosh, Elasticsearch, ou SQL full-text search selon scale)
- Indexation : Indexer champs : nom, personnages, lieux, thèmes, métadonnées (tags, description)
- Performance : Index en mémoire ou disque rapide (SSD), requêtes optimisées pour <200ms
- Auto-update : Écouter événements création/modification/suppression dialogues pour mise à jour index
- Réindexation : Endpoint `/api/v1/admin/reindex` (POST) pour réindexation complète (admin uniquement)
- Tests : Unit (indexation logique), Integration (API search performance), E2E (recherche 1000+ dialogues)

**References:** FR85 (indexation 1000+), Story 8.2 (recherche), NFR-P3 (API Response <200ms), NFR-SC1 (Dialogue Storage Scalability 1000+)

---
