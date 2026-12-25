---
title: 'Savoir ce que durent les générations'
type: feature
ticket: '1'
created: '2026-12-24'
status: done
baseline_revision: 'fa4f30b403850beeff51c5132b0a9e28a6fc2240'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Usage.dc.html
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Reglages.dc.html
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R1

**Problem:** Usage et coûts ne donne qu'une durée moyenne, tous modèles et actions mêlés. Le serveur n'inscrit ni le type d'action ni la cause d'un arrêt, et l'invité voit encore l'entrée et quatre lectures de coûts.

**Approach:** Inscrire type d'action et issue avec chaque appel, calculer médiane et durée à 95 % par action et par modèle sur un même jeu d'appels filtré (période, modèle, compte), refaire l'écran selon le board `Usage` (état `durees`), fermer à l'invité ce qui reste ouvert.

## Boundaries & Constraints

**Always:**
- Tous les chiffres de l'écran portent sur les mêmes comptes et la même période, budget et courbe du mois exceptés.
- Le calcul du budget et le contrôle des dépenses ne changent pas.
- Les appels déjà enregistrés restent lisibles et comptés, sans réécriture des fichiers.
- Durée à 95 % : la plus petite durée réussie que ne dépassent pas 95 % des réussis (20 appels : la 19e). Vaut aussi pour l'ensemble de la période.
- Un compte connecté voit les mêmes chiffres et les mêmes lignes que les autres ; seul le lien suit le droit de lire la scène.

**Never:**
- Courbes par jour, écarts avec la période précédente, export CSV : `13.2`, déjà dessinés sur le board (état `evolution`).
- Temps de réponse de l'API, chronomètre en direct, alertes, durée des étapes.
- Étendre l'ancien éditeur (`NodeEditorPanel`, sections Éditer et Graphe de `/`), qu'une autre session retire.
- Changer la valeur d'`endpoint` d'un appel : d'autres lectures s'en servent.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R1 | Calcul | Durées connues, 2 modèles, 3 actions | Médianes et 95 % exacts, ensemble et par groupe | — |
| R1 | Types | Une suite, une variante, un lot de deux, une recherche de trois tours | « Suite » 1, « Variante » 1, « Lot » 2, « Recherche de fiches » 1, durée et coût sommés | — |
| R1 | Petit groupe | 19 puis 20 réussis | Médiane seule, puis les deux | — |
| R1 | Tri par durée | Historique sur plusieurs pages | Toute la période du plus long au plus court, retour page 1 | — |
| R1 | Filtre compte | Un compte choisi | Chiffres, tableaux et historique de ce compte | Compte sans appel : écran vide dit |
| R1 | Interruption | Un échec, un arrêt par l'auteur | Comptés à part, coût des deux gardé | Arrêt du serveur ou délai dépassé : échec |
| R1 | Réplique existante | Appel lié | Lien « scène · réplique », ouvre la vue Graphe sur elle | — |
| R1 | Réplique disparue | Réplique ou scène supprimée, option non gardée | « Réplique absente de la scène », sans lien | — |
| R1 | Scène d'un autre | Réplique dans une scène non partagée | Titre de la scène et de la réplique en texte simple, suivi de « (non partagée) », sans lien | — |
| R1 | Anciens appels | Sans compte, sans type | « Autre » ; type déduit d'`endpoint` quand il le dit | — |
| R1 | Invité | Toute route `llm-usage` ou `costs` | 403 | — |

</frozen-after-approval>

## Code Map

Déjà livré par la PR 250 (v1.14.7), à ne pas refaire : écritures refusées par défaut à l'invité (`mark-deleted` comprise) ; `history`, `statistics`, `generation-logs` et pertinence du contexte fermés (`api/authz.py`) ; écran `/usage` « réservé aux comptes » sans requête ; Réglages masqués.

- `models/llm_usage.py` -- `LLMUsageRecord` ; constantes d'`endpoint`.
- `services/llm_usage_service.py` -- `track_usage`, seul point d'inscription ; `get_usage_history`, `get_statistics`.
- `services/repositories/llm_usage_repository.py` -- agrégats actuels.
- `services/llm_call_provenance.py`, `api/middleware/billable_user_context.py` -- modèle de `ContextVar`. `FallbackLLMClient` transmet par `track_usage`, donc couvert.
- `api/routers/graph_generation.py:233` `execute_generate_node` -- partagé par la suite, le job diffusé et le lot ; lot FR88 (`_runner`, ~583) ; `graph_expansion.py:294` ; `graph_node_history.py:333` ; `scene_lots.py:486`. Tous inscrivent `endpoint="unknown"`.
- `api/routers/graph_generation_stream.py:316`, `api/routers/streaming.py:441` -- `is_cancelled(job_id)` : l'auteur, sinon l'arrêt du serveur ; `services/generation_stream.py` `record_interrupted_usage`.
- `services/gdd_passage_selector.py` -- un appel par recherche depuis le 2026-12-24 ; les anciennes en ont plusieurs, même `request_id`. Un appel parti va au bout : une recherche arrêtée reste un appel réussi.
- `api/routers/llm_usage.py`, `api/schemas/llm_usage.py`, `frontend/src/api/llmUsage.ts` -- contrat à étendre.
- `services/document_persistence_service.py` `read_document` -- lecture avec droit ; refus et absence distincts.
- `api/authz.py` `GUEST_DENIED_READS` ; `tests/api/test_guest_deny_by_default.py` attend deux de ces lectures ouvertes.
- `frontend/src/store/writeSlotStore.ts` `createJob`, `store/slices/generationSlice.ts` `buildGenerateNodeRequest` -- la variante n'est pas dite au serveur.
- `frontend/src/components/usage/*` -- écran, aussi intégré dans `settings/SettingsModelsSection.tsx`.
- `frontend/src/utils/pendingValidationFocus.ts` + `buildSceneHref` -- ouvrir une scène sur une réplique (déjà utilisé par `SceneShell.openValidatedScene`).
- Entrées encore vues par l'invité : `SceneBinder`, `SceneShell` (palette), `FichesCategoryColumn`, `GddFichesPage`, `ProfilesSectionsColumn`, `ProfilesPage`, `SettingsSectionsColumn`, `SettingsPage`, `CommandPalette`, « Coûts » d'Actions ▾, `DialogueMetadataPanel`.

## Tasks & Acceptance

**Execution:**
- [x] `models/llm_usage.py`, `services/llm_usage_action.py` (nouveau), `services/llm_usage_service.py` -- champs optionnels `action` et `interrupted`, contexte d'action, type déduit pour les anciens -- un seul endroit nomme les types
- [x] routers de génération -- poser `continuation`, `variant`, `lot`, `regeneration` ; inscrire l'arrêt par l'auteur -- le serveur seul inscrit
- [x] `api/schemas/graph.py`, `writeSlotStore.ts` -- champ optionnel disant la variante -- absent : suite
- [x] `services/llm_usage_stats.py` (nouveau) -- regrouper les recherches, filtrer, calculer médiane, 95 %, groupes, comptes et modèles présents -- fonctions pures, communes aux chiffres et à l'historique
- [x] `api/routers/llm_usage.py`, schémas, `llmUsage.ts` -- `account`, `sort`, groupes, état de la réplique pour la page servie
- [x] `api/authz.py` -- fermer coûts d'un dialogue, coûts de tous, `costs/usage`, `costs/budget`
- [x] `components/usage/*` -- écran du board, deux thèmes, largeur de Réglages et téléphone
- [x] entrées ci-dessus -- masquées par `selectIsGuest`
- [x] tests pytest et Vitest de la matrice ; `e2e/usage-durations.spec.ts` (modèle factice) : tri, lien, réplique supprimée, invité

**Acceptance Criteria:**
- R1: WHEN un appel se termine, the system shall inscrire son type d'action, et sa cause s'il n'aboutit pas.
- R1: WHILE l'utilisateur est invité, the system shall ne montrer aucune entrée vers l'usage ou les coûts, ni en demander un.
- R1: WHEN un filtre ou le tri change, the system shall revenir à la première page.
- R1: The system shall reprendre les libellés, l'ordre et les états du board `Usage` (`durees`, `vide`).

## Implementation Notes

- **Type d'action** : la `ContextVar` de `services/llm_usage_action.py` l'emporte sur le type déduit d'`endpoint` ; les libellés viennent du serveur.
- **Arrêts d'avant ce champ** : `interrupted` absent, donc comptés en échecs.
- **Option non gardée** : un appel est remplacé dès qu'une option plus récente de la même réplique est gardée, quelle que soit la période affichée. Une variante pas encore gardée mène à sa réplique, trouvée par `callId` dans le journal d'édition (`variants`).
- **Lignes de coût** : chiffres et historique lisent `get_cost_lines()` (arrivé de `main` pendant la story), jamais les prompts ni les réponses.
- **Scène non partagée** : `read_document_for_titles` lit la scène et rend le droit à part ; ni identifiant ni extrait du texte ne sortent. Une réplique sans titre n'y montre que la scène. Une réplique ou une scène supprimée y est dite absente, comme ailleurs.
- **Tri à l'ouverture** : du plus récent au plus ancien ; le board montre l'état trié par durée.
- **Invité** : le listing des scènes et le détail d'un dialogue lui rendent un coût nul (`null`), en plus des quatre lectures fermées.
- **`LLM_USAGE_DIR`** (nouveau) : dossier du suivi d'usage, temporaire sous pytest et sous le serveur e2e ; absent, `data/llm_usage` comme avant.
- **Retirés** : `UsageStatsCard`, `UsageStatsModal`, `components/usage/index.ts`, sans autre utilisateur.

## Plan Change Log

- **2026-12-25, bloc gelé, approuvé par l'utilisateur** (réponse relayée par la session cheffe) : ligne « Scène d'un autre ». Avant : « Scène non partagée avec vous », sans lien ni titre. Après : titres montrés en texte simple, sans lien, parce que les comptes forment une seule équipe. Aucun droit d'ouverture ne change ; l'invité reste refusé. Trois preuves de test ajoutées : budget et refus de dépense identiques avec et sans les nouveaux champs, types gardés par deux générations simultanées, ancien fichier lu sans réécriture.

## Review Triage Log

| # | Lentille | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | quick | `llm_usage_reply.py` : réplique gardée, régénérée puis gardée à nouveau : l'ancien appel garde son lien | medium | `_replaced` sort dès qu'`option_rank` est posé ; `record_option_kept` n'efface jamais celui de l'appel précédent | patch |
| 2 | quick | Variante affichée mais pas encore validée : « Réplique absente de la scène » | medium | Le job annote un nœud à identifiant neuf (`node-<uuid4>`), que le front ne garde pas ; rattachement au vrai nœud seulement par `option-kept`. Le journal d'édition (`variants`) connaît l'option et son `callId` | patch |
| 3 | quick | Variante de la première réplique inscrite « Première réplique » | medium | `createJob` passe par `buildOpeningRequest` sans dire la variante ; type déduit d'`OPENING_ENDPOINT` | patch |
| 4 | quick | État d'une réplique dépendant de la période filtrée | medium | Options gardées cherchées dans la période ± 1 jour seulement | patch |
| 5 | quick | Cache des requêtes commun à deux comptes du même onglet | medium | Clés sans compte, `QueryClient` jamais vidé à la déconnexion : budget « VOTRE COMPTE » d'un autre jusqu'à la relecture | patch |
| 6 | quick | Appel non diffusé coupé par l'arrêt du serveur : échec sans raison | low | `generate_variants` inscrit dans `finally`, `CancelledError` n'est pas une `Exception` : `error_message` nul. Une clause suffit | patch |
| 7 | quick | Période par défaut du serveur : 31 jours, en heure locale | low | `end - 30 jours`, bornes incluses, `date.today()` ; contrat et écran disent 30 jours UTC | patch |
| 8 | quick | Documentation en retard (inventaire des composants, case de preuve `/usage`, `LLM_USAGE_DIR`) | low | Relu dans les quatre fichiers cités | patch |

## Design Notes

- **Contexte plutôt que paramètre** : `endpoint` est posé à la création du client et vaut `unknown` pour tout le graphe ; une `ContextVar` posée par la route couvre appels, replis et lignes d'arrêt sans toucher aux clients.
- **Types affichés** : Suite, Variante, Lot, Régénération, Première réplique, Réécriture, Relecture de la scène, Recherche de fiches, Discussion, Évaluation de qualité, Essai de template, Autre.
- **Retirés de l'écran** : durée moyenne (remplacée), colonne Variantes (le type le dit), colonne Endpoint (devient Action), saisie libre du modèle (devient une liste).
- **Risque medium** (ticket : low) : la story touche l'inscription de chaque appel et les droits de l'invité.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_llm_usage.py tests/api/test_guest_deny_by_default.py tests/services -k "usage or guest" -q` -- expected: vert
- `npm run test:premerge` -- expected: vert
- `npm --prefix frontend run typecheck` -- expected: zéro erreur
- `npx playwright test e2e/usage-durations.spec.ts` (clés LLM vidées) -- expected: vert

**Contraintes d'exécution:**
- Aucun appel LLM facturé : le worktree hérite du `.env` du dépôt principal ; tout serveur se lance avec `OPENAI_API_KEY` et `MISTRAL_API_KEY` vidées (modèle factice). Ne jamais lire `.env`.
- Dépôt public : ni vraie scène, ni vrai prompt, ni compte réel dans les tests ; données d'usage toujours dans un dossier temporaire, jamais `data/llm_usage` du dépôt.
- Playwright headless seulement, ni `preview_start` ni fenêtre de navigateur ; arrêter ses propres serveurs, jamais un processus d'autrui ; ne pas supposer un poste au repos.
- Tests ciblés pendant le travail ; jamais deux suites pytest complètes à la fois. Ni commit, ni push, ni `git stash` ; travailler dans ce worktree seulement, rien à la main sous `_bmad/`.
