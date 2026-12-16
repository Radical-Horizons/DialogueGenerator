---
title: 'Story 20.12 lot A — lot serveur par emplacement : portées, exclusions, estimation, job reprenable'
type: feature
ticket: 12
created: '2026-12-16'
status: in-progress
baseline_revision: 57a35b23007faac5e82f35bc10225e090f0a7075
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
- docs/design/refonte-scene/Lot.dc.html
- docs/architecture/refonte-scene-architecture.md
- _bmad-output/test-artifacts/test-design-epic-20.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R20 (parent R141)

**Problem:** Le lot actuel (FR87/FR88) travaille par parent : plancher de 10 parents (en dessous, boucle cliente), tout parent à moitié écrit refait en entier à la reprise, aucune portée ni exclusion, aucune estimation totale avant l'appel, nœuds posés seulement à la fin et perdus si l'on quitte la scène. Le tiroir Lot (board `Lot`) ne peut pas se construire dessus.

**Approach:** Story découpée en trois lots (même schéma que 20.11). **Lot A (celui-ci, serveur seul, aucune interface)** : un énumérateur d'emplacements de la scène (parent, réponse, issue) avec portées, profondeur et exclusions, un aperçu qui rend comptes, exclusions, liste des emplacements et coût total estimé sans aucun appel LLM, et un job de lot persisté qui écrit un emplacement par appel (`execute_generate_node` avec `target_choice_index` / `target_outcome`), enregistre chaque résultat dans son fichier, se reprend sur les seuls emplacements restants et se retrouve par dialogue. **Lot B** : tiroir Lot (réglage, en cours, interrompu, terminé), entrées « Remplir les suites › » / « n SUITES À ÉCRIRE » / CTRL+MAJ+↵, LOT dans la barre d'état, application au fil de l'eau À VALIDER, reprise au rechargement, marques dans le Script. **Lot C** : revue en série (J/K/G/R, TAB · À VALIDER SUIVANTE, correction au clic, Réécrire CTRL+K), e2e, README § 13.

## Boundaries & Constraints

**Always:**
- Un emplacement = (parent, index de réponse, issue ou rien), clé `parent|choix|issue` identique à `scriptSlotKey` du front. Ouvert = règles de `services/graph_choice_slots.py` (cible vide ou `END`, issues vides d'une réponse testée, fin voulue exclue) ; une réponse non testée dont la cible désigne un nœud absent compte ouverte, comme `listOpenSlots`.
- Niveau d'un parent = distance la plus courte depuis `START` (sinon le premier nœud) par réponses et issues, comme `shortestScriptPaths` ; une réplique sans niveau est « jamais atteinte ».
- Portées : `choice` (parent + réponse), `node` (parent), `level` (parents de niveau 1), `scene`. Filtres : `skip_empty_responses`, `skip_unreached`, `max_depth` (0/1/2, niveau du parent, appliqué aux portées `level` et `scene`). Défaut du board : scène, les deux exclusions cochées, profondeur coupée.
- Une seule définition des exclusions : le serveur les calcule et rend, pour chaque portée, le compte brut, le compte retenu, le retrait de chaque filtre seul et celui des deux ensemble ; un test miroir garde l'énumérateur aligné sur `listOpenSlots` / `scriptCounters` du front, sur les fixtures committées.
- Aperçu et lancement ne font aucun appel LLM ; le coût total = somme sur les emplacements retenus de l'estimation d'`estimate-cost` (prompt complet + complétion, `estimate_requests_tokens`), calculée une fois par parent. Le refus de budget (429 `QUOTA_EXCEEDED`, avec sa raison) se calcule sur cette même estimation, avant tout appel ; aucun forfait par parent, aucun seuil en euros.
- Lancement : le front envoie la liste des emplacements obtenue par l'aperçu et une requête de génération par parent (comme `BatchGenerateParentSpec`, construite par `buildGenerateNodeRequest`) ; le serveur revérifie chaque emplacement sur `dialogue_nodes` reçus et refuse (422) un emplacement fermé ou inconnu. Aucun plancher de parents ; plafond `BATCH_GENERATE_HARD_MAX` porté sur les emplacements.
- Un appel LLM par emplacement, en série, un seul job ; chaque résultat (nœud(s), `call_id`, coût réel en dollars, statut `ok|error|skipped`) est écrit dans le fichier du job dès qu'il arrive ; provenance annotée comme le lot actuel.
- Redémarrage : job `interrupted` ; reprise = nouveau passage sur les seuls emplacements sans résultat `ok`. Interrompre = annulation reprenable ; Abandonner = statut terminal, non reprenable. Un dialogue n'a qu'un lot actif (création refusée 409 avec l'id du lot existant).
- Le serveur n'écrit jamais dans le document : le front reste le seul écrivain (liaison parent → nœud par `applyGenerateNodeResponse`, lot B). Les résultats restent lisibles dans le job jusqu'à son expiration.
- Invité refusé (403) ; accès au job réservé à son propriétaire (admin compris comme aujourd'hui).

**Never:**
- Aucune interface ni client front (lots B, C) ; ne pas retirer ni changer `batch-generate-from-nodes/jobs`, `BatchOperationsMenu`, `BatchGenerateFromNodesModal` (gardés pour la sélection multiple).
- Écriture du document par le serveur ; changement du contrat de `generate-node`, `generate-node/jobs` ou `estimate-cost`.
- Réécriture CTRL+K (20.13) ; versions et journal d'édition (20.17) ; diagnostics continus (20.14).
- Aucun appel LLM réel en test (`DummyLLMClient`, ou client simulé).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R20 | Aperçu scène, défaut | forgeron, portée `scene`, deux exclusions | brut = 209 (= `open_slot_count` de `scene_list_aggregates.json`), retenus et retraits calculés et égaux au calcul miroir du front ; coût total = Σ estimations ; aucun appel LLM | — |
| R20 | Portée réponse testée | réponse à 4 issues dont 1 écrite | 3 emplacements, un par issue vide | réponse sans emplacement ouvert : 0, liste vide |
| R20 | Profondeur 0 | portée `scene`, `max_depth=0` | seuls les emplacements de `START` | — |
| R20 | Lancement hors budget | estimation > budget restant | 429 `QUOTA_EXCEEDED` avec `slot_count`, aucun appel, aucun job | — |
| R20 | Emplacement fermé entre aperçu et lancement | liste contenant une issue déjà écrite | 422, rien lancé | — |
| R20 | Lot qui tourne | 5 emplacements | chaque résultat lisible par `GET` dès son arrivée (`results[clé]`), progression `current/total` | échec d'un emplacement : `error` avec message, le lot continue |
| R20 | Redémarrage | job `running` au chargement | `interrupted`, résultats `ok` gardés | — |
| R20 | Reprise | job interrompu, 2 `ok` sur 5 | 3 appels seulement, les 2 `ok` ni refaits ni refacturés | job `abandoned` ou inconnu : 409 / 404 |
| R20 | Lot actif par dialogue | second lancement sur le même dialogue | 409 avec l'id du lot en cours ; `GET ?dialogue_id=` le rend | — |

</frozen-after-approval>

## Code Map

- `services/graph_choice_slots.py` -- règles d'ouverture (`count_open_slots`, `open_test_outcomes`, `is_intended_end`, `TEST_OUTCOMES`) : à réutiliser, pas à changer.
- `frontend/src/utils/scriptPath.ts:346-470` -- `scriptCounters`, `scriptSlotKey`, `shortestScriptPaths`, `listOpenSlots` : référence du parcours (niveau, ordre réponse puis rang d'issue, cible absente = ouvert) ; divergences connues avec `count_open_slots` (cible absente ; réponse testée qui garde `targetNode`) à trancher dans l'énumérateur et à figer par le miroir.
- `services/unity_dialogue_search_fields.py:130-188` -- `count_scene_aggregates` (`_choice_is_empty`) : définition de « réponse vide » à reprendre.
- `tests/fixtures/unity_dialogues/inputs/*.json` (dont `forgeron-itinerant.json`), `tests/fixtures/scene_list_aggregates.json`, `tests/services/test_scene_list_aggregates.py`, `frontend/src/__tests__/sceneListAggregates.mirror.test.ts` -- motif du test miroir à reproduire.
- `api/routers/graph_cost.py:286-340` -- `estimate_tokens_per_node`, `estimate_requests_tokens`, `_resolve_model_and_provider` : source unique de l'estimation.
- `api/routers/graph_generation.py:98-146,241,446-730` -- `_check_budget_or_raise`, `execute_generate_node` (un appel par emplacement), job de lot actuel (création, tâche, `on_item`, `annotate_generated_nodes`, propriétaire, annulation) : modèle du nouveau router, sans le modifier.
- `api/services/in_memory_batch_job_manager.py` -- persistance `data/batch_jobs/`, `record_item`, `interrupted` au chargement, `prepare_resume`, nettoyage TTL : sous-classer comme `batch_node_generation_job_manager.py` ; câblage `api/container.py:370`.
- `api/utils/batch_job_resume.py` -- `resolve_resume_job_id`.
- `api/middleware/cost_governance.py:20-26,257` -- pré-filtre forfaitaire : la nouvelle route n'y est pas ajoutée (son contrôle est l'estimation du router).
- `api/schemas/batch_node_generation.py` -- `BatchGenerateParentSpec`, `GraphGenerationSettings` à réutiliser.
- `tests/api/test_batch_jobs_restart.py`, `test_graph_batch_budget.py`, `tests/services/test_in_memory_batch_job_manager.py` -- motifs de test (redémarrage, budget, client simulé).

## Tasks & Acceptance

**Execution:**
- [x] `services/scene_slots.py` (nouveau) -- `enumerate_scene_slots(nodes)` (clé, parent, réponse, issue, niveau du parent ou `None`, réponse vide) et `select_scene_slots(slots, scope, filters)` rendant retenus, brut et retraits -- définition unique des portées et exclusions.
- [x] `tests/fixtures/scene_slot_scopes.json` (nouveau, généré une fois puis relu) + `tests/services/test_scene_slots.py` + `frontend/src/__tests__/sceneSlots.mirror.test.ts` -- comptes par fixture (brut, atteignables, vides, jamais atteintes, chevauchement, par niveau) calculés côté serveur et recalculés côté front avec `listOpenSlots`/`scriptCounters`/`shortestScriptPaths` ; 209 relu dans `scene_list_aggregates.json`, jamais recopié du README.
- [x] `api/schemas/scene_lot.py` (nouveau) -- requêtes aperçu / lancement / reprise, réponse d'aperçu (comptes, retraits, emplacements, tokens et coût total estimés, modèle), statut du job (`queued|running|completed|cancelled|interrupted|abandoned|error`, progression, `results` par clé).
- [x] `api/services/scene_lot_job_manager.py` (nouveau) + `api/container.py` -- sous-classe persistée (fichier `scene_lot_jobs.json`), recherche du lot actif ou dernier par dialogue, `abandon`.
- [x] `api/routers/scene_lots.py` (nouveau) + `api/main.py` -- `POST /api/v1/unity-dialogues/graph/scene-lots/preview`, `POST …/scene-lots` (création ou `resume_job_id`), `GET …/scene-lots/{id}`, `GET …/scene-lots?dialogue_id=`, `POST …/{id}/cancel`, `POST …/{id}/abandon` ; budget sur l'estimation, tâche en série, `record_item` par emplacement.
- [x] `tests/api/test_scene_lots.py` -- matrice ci-dessus (aperçu sans appel LLM par espion, 429, 422, 409, progression, redémarrage, reprise sans refaire ni refacturer, abandon, invité, propriétaire).
- [x] `_bmad-output/initiative-dialoguegenerator/deferred-work.md`, `CLAUDE.md` -- lots B et C notés ; fait technique « Lot par emplacement ».

**Acceptance Criteria:**
- R20: WHEN the front asks a preview for a scope, the system shall return slot count, raw count, per-filter removals and total estimated tokens and euros without any LLM call.
- R20: WHEN a lot's estimate exceeds the remaining budget, the system shall refuse it with 429 and its reason before any LLM call.
- R20: WHILE a lot runs, the system shall make each slot's result readable as soon as it is written, and after a server restart shall resume only the slots without an `ok` result.

## Implementation Notes

- Énumérateur : `services/scene_slots.py` (`enumerate_scene_slots`, `select_scene_slots`, `parent_levels`, `scope_counts`). Index de réponse = index réel dans `choices` (une entrée non objet est sautée sans décaler les suivantes, contrairement à `choicesOf` du front ; aucun cas dans le corpus). Ordre : répliques atteintes dans l'ordre de découverte, puis jamais atteintes dans l'ordre du document.
- Retraits rendus : `removed_empty` et `removed_unreached` (chaque filtre seul), `removed_both` (union), `removed_depth` (après les exclusions actives, comme `compute()` du board) ; la profondeur retire aussi les jamais atteintes (pas de niveau).
- Aperçu : renvoie les comptes de toutes les portées calculables (`scopes`) avec ceux de la portée demandée (`counts`), pour que le tiroir affiche chaque ligne de portée en un appel. Requête d'un parent : celle de `parents`, sinon `parent_defaults` + son contenu lu dans `dialogue_nodes` (l'aperçu estime quand même sans l'un ni l'autre, à contexte vide ; le lancement refuse en 422).
- Modèle d'estimation et de budget : `_resolve_model_and_provider`, comme `estimate-cost`.
- Lancement : la cible d'un emplacement qui désigne un nœud absent est vidée dans la copie du parent envoyée à `execute_generate_node` (`_open_target_copy`), sinon l'orchestrateur refuserait.
- Reprise : les résultats non `ok` sont effacés puis rejoués ; un emplacement fermé depuis le lancement (posé par le front, écrit à la main) passe `skipped` sans appel au lieu de refuser toute la reprise. Lot bloquant son dialogue = `queued|running|interrupted|cancelled|error` (Reprendre ou Abandonner) ; un lot `completed` ou `abandoned` laisse en créer un autre.
- Interrompre / Abandonner prennent effet entre deux emplacements : l'appel en cours va à son terme et son résultat est gardé.
- Tests : `tests/services/test_scene_slots.py` (21), `tests/api/test_scene_lots.py` (16), `frontend/src/__tests__/sceneSlots.mirror.test.ts` (7).

## Plan Change Log

- 2026-12-16 — Plafond : `SCENE_LOT_HARD_MAX = 500` emplacements au lieu de `BATCH_GENERATE_HARD_MAX` (100). Le lot par défaut du board (scène, deux exclusions) compte 105 emplacements sur la scène de démonstration (`forgeron-itinerant.json`) : le plafond FR88 l'aurait refusé. Changer la constante FR88 est exclu (« ne pas changer `batch-generate-from-nodes/jobs` ») ; la dépense reste bornée par le contrôle de budget sur l'estimation.

## Review Triage Log

Passe 1 (lentille `quick`) — 2 medium, 4 low, 1 low-rejeté, 2 rejetés.

| # | Constat | Verdict | Route | Preuve / action |
|---|---|---|---|---|
| 1 | Abandon pendant un appel : `set_progress` → `_mark_running` repasse en `running`, `complete` écrit `cancelled` (reprenable, bloquant) | medium | patch | Lu dans `scene_lot_job_manager.py` : `set_progress` sans garde de statut ; correctif + test (appel retenu) |
| 2 | Reprise d'un lot annulé dont la tâche finit son appel : seconde tâche, emplacements payés deux fois ; reprises concurrentes non revérifiées après l'estimation | medium | patch | Garde `ACTIVE_STATUSES` seule, `has_live_task` inutilisé ; refus 409 + revérification |
| 3 | Lot d'un autre auteur bloque un dialogue partagé | low | rejeté | Outil mono-auteur en pratique ; le correctif ajoute une règle de droits (lot B l'affichera si besoin) |
| 4 | Cible absente : ouverte pour l'énumérateur, écrite pour `open_slot_count` | false | rejeté | Choix écrit dans le bloc figé (« comme `listOpenSlots` ») ; égalité vérifiée sur le corpus |
| 5 | Miroir sur des agrégats seulement, clés non comparées | low | patch | Lot B lira les résultats par clé ; clés et niveaux ajoutés à la fixture et comparés |
| 5b | Index réel vs ré-indexé pour une entrée de `choices` non objet | low | rejeté | Aucun document Unity n'en contient (schéma) ; correctif non trivial |
| 6 | Plafond 500 au lieu de `BATCH_GENERATE_HARD_MAX` | low | signalé | Écart au bloc figé, imposé par le lot par défaut du board (105) ; soumis à l'auteur au rendu |
| 7 | Invité : 404 au lieu de 403 sur GET / cancel / abandon | low | patch | Dépendance `_reject_guest_user` |
| 8 | `complete()` hors verrou | low | patch | Avec #1 |
| 9 | Réécriture complète du fichier à chaque emplacement | low | rejeté | ≤ 500 écritures de quelques Mo au pire, en série ; aucune mesure de gêne |

## Design Notes

**Pourquoi le front reste le seul écrivain.** Le serveur pourrait poser les nœuds dans le document, mais l'autosave du front adopte la révision serveur au 409 puis renvoie *sa* copie : une arrivée écrite par le serveur pendant l'édition serait écrasée. Les résultats vivent donc dans le fichier du job (déjà persisté, déjà reprenable) ; le front (lot B) les pose par `applyGenerateNodeResponse`, idempotent (un id de nœud déjà présent ou un emplacement fermé n'est pas reposé). « Fermer l'app n'arrête ni ne perd rien » tient : le job continue, ses résultats attendent la réouverture de la scène.

**Requêtes par parent construites par le front.** La fiche de scène, les PNJ/PJ et les réglages de génération passent déjà par `buildGenerateNodeRequest` ; les dupliquer côté serveur créerait une seconde construction. Le serveur calcule *quels* emplacements, le front fournit *comment* générer chaque parent, le serveur ne fait qu'ajouter `target_choice_index` / `target_outcome`.

**Nouveau router plutôt qu'extension du job par parent.** Le job FR88 reste utilisé par « Générer batch depuis sélection » (barre gardée) avec son contrat ; un second contrat sur la même route brouillerait les deux. Le gestionnaire persistant est réutilisé par sous-classe, comme FR88.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_scene_slots.py tests/api/test_scene_lots.py tests/api/test_batch_jobs_restart.py tests/api/test_graph_batch_budget.py tests/services/test_scene_list_aggregates.py -q` -- expected: vert
- `cd frontend && npx vitest run src/__tests__/sceneSlots.mirror.test.ts src/__tests__/sceneListAggregates.mirror.test.ts src/utils/scriptPath.test.ts --reporter=dot` -- expected: vert
- `npm run test:premerge` -- expected: vert
