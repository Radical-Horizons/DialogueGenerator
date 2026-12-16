---
title: Story 8.7 — Afficher les métadonnées d’un dialogue (nodes, coût, last edited) (FR86)
type: feature
ticket: 7
created: '2026-08-04'
status: done
baseline_revision: 384afaa1799e64c5593cd62caf8bb07b64ecebe0
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/epic-8-context.md'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-indexer-les-dialogues-pour-recherche-rapide-1000-plan.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** FR86 exige d’évaluer taille, coût LLM et fraîcheur d’un dialogue sans l’ouvrir — la liste a nodes/dates/auteur mais pas de coût ni panneau métadonnées, et `last_modified_by` n’est pas exposé.

**Approach:** Service d’agrégation + `GET /dialogues/{id}/metadata` ; enrichir le listing (coût EUR, last editor) ; UI compacte + tooltip hover + panneau détail réutilisant breakdown coûts (1.12) et permissions (Epic 7). Statut éditorial et historique des mods différés.

## Boundaries & Constraints

**Always:**
- `DialogueMetadataService.get_dialogue_metadata(document_id)` : index SQLite (`created_at`, `updated_at`, `owner_*`, `last_modified_by`) + `node_count` + agrégat coûts via `LLMUsageService.get_dialogue_costs` (EUR, coût/nœud) — pas de nouveau store de coûts.
- `GET /api/v1/dialogues/{document_id}/metadata` authentifié, scoped RBAC (même accès lecture que le document) ; 404 si inconnu/interdit.
- Listing `UnityDialogueMetadata` : champs optionnels `total_cost_eur`, `last_modified_by` / username (ou équivalent) pour vue compacte ; coût 0 / absent si aucun usage.
- Front liste : affichage compact nodes + coût + last edit ; tooltip hover (« N nœuds, X€, modifié il y a … par … ») disparaît après ~3 s ou clic/leave.
- Panneau « Métadonnées dialogue » : nom, auteur, dates création/modif, last editor, nodes, coût total, coût/nœud ; lien/embed breakdown 1.12 ; section permissions via API/UI Epic 7 existante.
- `document_id` = stem filename (aligné `dialogue_id` llm-usage).

**Ask First:**
- Nouveau modèle de statut éditorial (déjà différé 8.3).
- Historique détaillé des modifications (Story 10.5).
- Cache serveur dédié au-delà du best-effort listing.

**Never:**
- Pas de statut Validé/En cours/Brouillon dans cette story.
- Pas d’historique timeline mods ; pas de table `cost_logs` SQL ni duplication du calcul coûts.
- Pas de régression listing/filtres/search/collections (8.1–8.6).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Behavior |
|----------|--------------|-------------------|
| Meta OK | GET metadata doc accessible | 200 : nodes, coûts EUR, dates, owner, last_editor |
| Coût absent | doc sans usage LLM | total 0 ; coût/nœud 0 ou N/A |
| Coût + nodes | usage + N nodes | total + cost_per_node = total/N (N&gt;0) |
| RBAC | doc privé autre user | 404/403 cohérent documents |
| Liste enrichie | page unity-dialogues | items avec cost + last editor si dispo |
| Tooltip | hover item | aperçu ; auto-hide ~3s / leave / clic |
| Partagé | panneau meta | creator + last editor + permissions Epic 7 |
| Guest lecture | doc partagé visible | meta lecture OK ; pas de mutate |

</frozen-after-approval>

## Code Map

- `services/dialogue_metadata_service.py` -- agrégation index + LLMUsage + usernames
- `api/schemas/dialogue.py` (+ schema metadata dédié si besoin) -- contrat réponse
- `api/routers/dialogues.py` -- `GET /{id}/metadata`
- `api/routers/unity_dialogues.py` -- enrichissement listing
- `api/container.py` + `dependencies.py` -- wiring
- `frontend/src/api/dialogueMetadata.ts` (+ types)
- `frontend/src/components/unityDialogues/DialogueMetadataPanel.tsx` -- panneau détail
- `UnityDialogueItem.tsx` / `UnityDialogueList.tsx` / `UnityDialogueDetails.tsx` -- compact + tooltip + ouverture panneau
- `useDialogueListData.ts` -- si merge coûts côté client nécessaire
- Réutiliser : `LLMUsageService`, `DialogueCostBreakdown`, `DialoguePermissionsPanel`
- Tests : `tests/api/test_dialogue_metadata.py`, Vitest panel + item tooltip

## Tasks & Acceptance

**Execution:**
- [x] `DialogueMetadataService` + DI -- agrégation + résolution usernames
- [x] `GET /dialogues/{id}/metadata` + schemas -- contrat FR86 détail
- [x] Enrichir listing Unity -- cost + last_modified_by exposés
- [x] Client API + types front
- [x] `DialogueMetadataPanel` + entrée depuis détails/liste
- [x] Compact liste + tooltip hover 3s
- [x] Brancher breakdown coûts + permissions existants
- [x] Tests matrice I/O (pytest) + Vitest ciblés

**Acceptance Criteria:**
- Given un dialogue avec nœuds et usages LLM, when je vois la liste, then nodes, coût total € et last edit sont visibles (compact et/ou tooltip).
- Given ouverture « Métadonnées dialogue », when le panneau s’affiche, then nom, auteur, dates, nodes, coût total, coût/nœud, last editor (sans statut éditorial ni historique).
- Given usages LLM, when je consulte le panneau, then je peux ouvrir le breakdown par génération (1.12).
- Given dialogue partagé, when panneau, then creator + last editor + permissions (Epic 7).
- Given doc sans coût / inaccessible, when liste ou GET metadata, then 0€ ou 404/403 sans crash UI.

## Design Notes

Réutiliser `get_dialogue_costs` / `get_all_dialogues_costs` (EUR via facteur existant). Enrichissement listing : préférer agrégat batch côté service listing plutôt que N appels HTTP front. Tooltip custom (pas seulement `title=`) pour contrôle 3 s. Statut éditorial déjà en deferred-work (8.3) ; historique → 10.5.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_dialogue_metadata.py -q` -- pass
- `npm --prefix frontend run test -- --run src/components/unityDialogues/` -- pass (ciblé panel/item)
- `npm --prefix frontend run lint` -- zéro erreur

## Suggested Review Order

**Service d'agrégation**

- Point d'entrée métier : index + coûts EUR + usernames
  [`dialogue_metadata_service.py:55`](../../../../../services/dialogue_metadata_service.py#L55)

- Dates index normalisées ISO-UTC
  [`dialogue_metadata_service.py:73`](../../../../../services/dialogue_metadata_service.py#L73)

**API**

- GET metadata RBAC + pas de fuite `storage_path`
  [`dialogues.py:136`](../../../../../api/routers/dialogues.py#L136)

- Enrichissement listing après filtre RBAC
  [`unity_dialogues.py:315`](../../../../../api/routers/unity_dialogues.py#L315)

**Frontend**

- Panneau détail + breakdown 1.12 + permissions
  [`DialogueMetadataPanel.tsx:30`](../../../../../frontend/src/components/unityDialogues/DialogueMetadataPanel.tsx#L30)

- Compact + tooltip 3s (coût omis si absent/0)
  [`UnityDialogueItem.tsx:118`](../../../../../frontend/src/components/unityDialogues/UnityDialogueItem.tsx#L118)

**Tests**

- Matrice API/service
  [`test_dialogue_metadata.py:1`](../../../../../tests/api/test_dialogue_metadata.py#L1)

## Critères de l'épic (epics v6, epic-08.md)

As a **utilisateur gérant des dialogues**,
I want **voir les métadonnées d'un dialogue (nombre nœuds, coût LLM, dernière modification)**,
So that **je peux évaluer rapidement la taille, le coût, et l'état d'un dialogue sans l'ouvrir**.

**Acceptance Criteria:**

**Given** j'ai créé un dialogue avec plusieurs nœuds
**When** je consulte la liste de dialogues
**Then** chaque dialogue affiche : nombre de nœuds, coût total LLM, date dernière modification
**And** les métadonnées sont visibles dans une vue compacte (tooltip ou colonnes)

**Given** je consulte les détails d'un dialogue
**When** j'ouvre "Métadonnées dialogue"
**Then** un panneau s'affiche avec : nom, auteur, date création, date modification, nombre nœuds, coût total, coût par nœud, statut (Validé/En cours/Brouillon)

**Given** un dialogue a été généré avec LLM
**When** je consulte les métadonnées
**Then** le coût total LLM est affiché (ex: "12.45€")
**And** le coût par nœud est calculé et affiché (ex: "0.15€/nœud")
**And** je peux voir le breakdown par génération (voir Story 1.12)

**Given** un dialogue a été modifié plusieurs fois
**When** je consulte les métadonnées
**Then** la date de dernière modification est affichée avec auteur de la modification
**And** je peux voir l'historique des modifications (voir Story 10.5 pour historique détaillé)

**Given** je consulte les métadonnées depuis la liste
**When** je survole un dialogue
**Then** un tooltip s'affiche avec aperçu métadonnées : "45 nœuds, 8.20€, modifié il y a 2h par Marc"
**And** le tooltip disparaît après 3 secondes ou clic

**Given** je consulte les métadonnées d'un dialogue partagé
**When** le panneau s'affiche
**Then** je vois qui a créé le dialogue et qui l'a modifié en dernier
**And** je vois les permissions (qui a accès, voir Epic 7)

**Technical Requirements:**
- Backend : Endpoint `/api/v1/dialogues/{id}/metadata` (GET) retourne métadonnées complètes
- Service : `DialogueMetadataService` avec méthode `get_dialogue_metadata(dialogue_id)` pour calcul métadonnées
- Calcul coûts : Agréger coûts depuis `cost_logs` (voir Epic 1 Story 1.12-1.13)
- Base de données : Requêtes JOIN `dialogues` + `cost_logs` + `users` pour métadonnées complètes
- Frontend : Composant `DialogueMetadataPanel.tsx` avec affichage métadonnées + tooltip sur liste
- Performance : Métadonnées calculées côté backend, cache optionnel pour <200ms
- Tests : Unit (calcul métadonnées), Integration (API metadata), E2E (affichage métadonnées)

**References:** FR86 (métadonnées dialogue), Story 1.12 (breakdown coûts), Story 8.1 (listing), Story 7.7 (permissions)

---
