---
title: "Story 20.11 lot A — le graphe diffuse texte et trace en direct, interruption avec texte et coût gardés"
type: 'feature'
created: '2026-12-12'
status: 'done'
baseline_commit: '99f077935c3be71689b0d6dc2a84f212adf199ca'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/.claude/rules/llm.md'
  - '{project-root}/.claude/rules/backend_api.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `generate-node` répond d'un bloc : l'emplacement à écrire (lots B, C) ne peut montrer ni le texte en direct, ni la trace de raisonnement, ni le coût engagé, et rien ne s'interrompt. Seul le flux de la page Générer (`/dialogues/generate/jobs`) diffuse, en JSON brut, sans trace, et une interruption y perd le texte reçu et n'inscrit aucun coût. La réplique d'ouverture (`/dialogues/generate/unity-dialogue`) n'est rattachée à aucun appel.

**Approach:** Un job de génération du graphe (création, flux SSE, interruption) sur le modèle de `streaming.py`, qui diffuse un **brouillon lisible** (titre, réplique, textes des réponses) tiré du JSON partiel, la trace (résumé de raisonnement) et le coût engagé ; interruption et erreur rendent brouillon et coût engagé, inscrits au journal d'usage. Le flux de la page Générer (voie de l'ouverture au lot C) émet les mêmes événements et rattache le nœud créé à son appel.

## Boundaries & Constraints

**Always:**
- Routes (préfixe `/api/v1/unity-dialogues/graph`) : `POST /generate-node/jobs` (corps `GenerateNodeRequest`) → 202 `{job_id, stream_url}` ; `GET /generate-node/jobs/{id}/stream` (SSE, `sse_token` comme `streaming.py`) ; `POST /generate-node/jobs/{id}/cancel` → `{success, draft, cost_engaged_usd}`. Invité refusé, propriétaire seul (admin compris comme aujourd'hui).
- Le contrôle de budget (`_check_budget_or_raise`, 429) a lieu **dans le POST**, avant toute création de job ou appel. Une requête à plusieurs appels (`generate_all_choices`, choix testé sans `target_outcome`) → 422 sans appel : elle reste sur `generate-node`.
- Événements, chacun avec `cost_engaged_usd` : `draft` `{draft: {title, line, choices: [texte]}}` (dernier état complet, pas un delta), `trace` `{delta}`, puis un terminal : `complete` `{result: GenerateNodeResponse, cost_usd, prompt_tokens, completion_tokens, trace}`, `cancelled` `{draft}` ou `error` `{message, code, draft}`. Le job tourne dans sa propre tâche ; fermer le flux ne l'arrête pas ; reconnexion par `Last-Event-ID`.
- Coût engagé = tokens du prompt envoyé + tokens reçus (JSON et trace), au prix du modèle (`LLMPricingService.calculate_cost`) ; coût réel = celui du client à la fin. Interruption ou erreur après le début du flux : une ligne d'usage `success=False` aux tokens estimés est inscrite (compte au budget). Client factice : coûts à 0, rien d'inscrit.
- Provenance comme `generate-node` : `collect_node_provenance` autour de la génération, `annotate_generated_nodes` si `dialogue_id`.
- La trace est demandée au modèle (`reasoning_summary = "auto"`, posé aussi par `FallbackLLMClient` sur chaque client de la chaîne) ; absente : aucun événement `trace`, `trace: null`.
- Page Générer (`/dialogues/generate/jobs`) : mêmes `draft` / `trace` / coût engagé en plus des `chunk` actuels, `cancelled` porte brouillon et coût ; `GenerateUnityDialogueRequest.dialogue_id` optionnel : REST et job rattachent le nœud créé à son appel (`capture_llm_calls`, `annotate_generated_nodes`).
- `DummyLLMClient` diffuse aussi (trace factice puis JSON en morceaux, délai réparti), pour que diffusion et interruption se testent sans clé.

**Never:** aucune interface (lots B–D) ; ne pas changer le contrat de `POST /generate-node` ni le mode non diffusé des autres clients ; ne pas persister les jobs (mémoire, TTL existant) ; aucun appel LLM réel en test.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Suite diffusée | réponse sans suite, client qui diffuse | `trace`…, `draft` croissants, `complete` avec nœud, connexions suggérées, coût réel | N/A |
| Issue seule | choix testé + `target_outcome` | un seul appel diffusé, `complete` | N/A |
| Interruption | cancel en cours de flux | `cancelled` avec dernier brouillon et coût engagé > 0 ; ligne d'usage `success=False` | job déjà fini : `success: false` |
| Erreur | délai, refus, JSON invalide en cours | `error` avec raison, brouillon et coût engagé | N/A |
| Budget | estimation > budget restant | 429 au POST, aucun job | gouvernance existante |
| Plusieurs appels | `generate_all_choices` ou test sans issue | 422 au POST | N/A |
| Sans trace | modèle sans résumé | aucun `trace`, `trace: null` | N/A |

</frozen-after-approval>

## Code Map

- `api/routers/streaming.py` -- modèle à suivre (job, `stream_generation`, `_sse`, heartbeat, `authenticate_sse_stream`, jeton SSE, contexte facturable) ; `run_generation` : brancher le puits et la provenance.
- `api/services/generation_job_manager.py` -- `create_job`, `append_event`, `follow_events`, `register_task`, `cancel_job` (ajoute aujourd'hui `CANCELLED_EVENT` fixe : accepter une charge `cancelled` fournie).
- `api/routers/graph_generation.py:246` -- `generate_node` : budget, client, contexte, provenance, annotation, réponse ; à factoriser pour le job, sans changer son contrat.
- `services/graph_node_orchestrator.py` -- `generate`/`dispatch`, `_generate_and_enrich` (un appel par nœud) ; ne pas toucher à la logique de dispatch.
- `services/unity_dialogue_generation_service.py:67` -- `generate_dialogue_node` (non diffusé) : branche diffusée quand un puits est actif et que le client a `generate_variants_streaming` asynchrone (même test que `unity_dialogue_orchestrator.py:322`).
- `services/unity_dialogue_orchestrator.py:335` -- boucle de diffusion de la page Générer (deltas `function_call_arguments`, reasoning ignoré) ; capture d'appel à ajouter autour de l'appel LLM.
- `core/llm/openai/stream_parser.py` -- `StreamChunk`, types `response.function_call_arguments.delta`, `response.reasoning_summary_text.delta`.
- `core/llm/openai/client.py:291` -- diffusion réelle ; interrompue, n'inscrit rien (`Skip track_usage`).
- `core/llm/fallback_client.py:243` -- diffusion avec repli ; propriétés `reasoning_effort` / `max_tokens` à imiter pour `reasoning_summary`.
- `core/llm/llm_client.py:62` -- `DummyLLMClient` (données factices `UnityDialogueGenerationResponse`).
- `services/llm_call_provenance.py`, `api/routers/graph_router_helpers.py:128` -- provenance et annotation.
- `services/llm_usage_service.py:58` `track_usage`, `services/llm_pricing_service.py:95` `calculate_cost`, `services/token_estimation_service.py` -- coûts.
- `api/schemas/graph.py:171` `GenerateNodeRequest`, `api/schemas/dialogue.py` `GenerateUnityDialogueRequest`.
- Tests à étendre : `tests/api/test_streaming_router.py`, `test_streaming_billable_context.py`, `test_graph_generate_node*.py`, `test_graph_generation_provenance.py`.

## Tasks & Acceptance

**Execution:**
- [x] `services/generation_stream.py` -- nouveau : `extract_partial_node(prefixe_json)` (JSON partiel → titre, réplique, textes des réponses, tolérant aux chaînes et échappements coupés) ; `GenerationStreamSink` (ContextVar) qui reçoit les `StreamChunk`, tient brouillon, trace, tokens, coût engagé, et publie `draft`/`trace` vers un rappel ; estimation d'usage d'un appel interrompu.
- [x] `services/unity_dialogue_generation_service.py` -- branche diffusée sous puits actif, validation commune aux deux branches.
- [x] `core/llm/llm_client.py` -- `DummyLLMClient.generate_variants_streaming` (chunks marqués `simulated`).
- [x] `core/llm/fallback_client.py` -- propriété `reasoning_summary` propagée.
- [x] `api/routers/graph_generation_stream.py` (nouveau, enregistré dans `api/main.py`) + schémas -- les trois routes, tâche de job, budget et 422 au POST, provenance, ligne d'usage à l'interruption/erreur.
- [x] `api/services/generation_job_manager.py` -- `cancel_job(job_id, cancelled_payload=None)`.
- [x] `services/unity_dialogue_orchestrator.py`, `api/routers/streaming.py`, `api/routers/dialogues.py`, `api/schemas/dialogue.py` -- puits et événements dans le flux de la page Générer, `dialogue_id`, capture et annotation (REST et job).
- [x] `tests/services/test_generation_stream.py`, `tests/api/test_graph_generation_stream.py`, extensions de `test_streaming_router.py` et `test_graph_generation_provenance.py` -- matrice ci-dessus sur clients factices (aucune clé).
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- retirer « Voix et templates sans écran après 20.11 » (couverte par 20.27 lot B).

**Acceptance Criteria:**
- Given un job lancé, when un client se reconnecte avec `Last-Event-ID`, then il reçoit la suite sans doublon, et le job n'a fait qu'un appel.
- Given le POST, when il répond, then aucun appel LLM n'est parti si 429 ou 422 (espion sur le client).
- Given `complete`, then `result` est identique à ce que `POST /generate-node` aurait rendu pour la même requête (même schéma, connexions suggérées, `via_choice_index` inchangé).
- Given `dialogue_id`, then le record d'usage du nœud créé est annoté (graphe et ouverture).

## Implementation Notes

- Le job du graphe a son propre gestionnaire (`get_graph_job_manager`), nettoyé par le `lifespan` ; ses routes sont enregistrées hors de la boucle authentifiée de `api/main.py` (le flux s'authentifie par `sse_token`).
- `execute_generate_node` est extrait de `graph_generation.py` et partagé par `POST /generate-node` et le job ; contrat inchangé.
- Page Générer : l'annulation reste un `error` de code `cancelled` (front actuel), avec `draft` et `cost_engaged_usd` en plus ; le job du graphe émet `cancelled`.
- `DummyLLMClient` diffuse désormais : la page Générer prend aussi la branche diffusée sans clé.
- Revue : le job démarre au POST (plus au premier abonné), une interruption arrivée après la fin de l'appel ne jette plus le nœud payé, codes d'erreur (`api_error`) et message générique sans détail technique.

## Review Triage Log

| # | Source | Constat | Verdict | Preuve / suite |
|---|---|---|---|---|
| 1 | blind, edge | Budget contrôlé au POST, job lancé au premier abonné (jusqu'au TTL) : plusieurs jobs en attente dépassent le quota | medium | `stream_graph_generation` lançait `runner` ; patch : démarrage au POST |
| 2 | blind, edge | Interruption après la fin de l'appel (annotation, empreinte) : nœud payé jeté | medium | `CancelledError` pendant `asyncio.to_thread` ; patch : pas d'annulation quand `sink.completed` |
| 3 | blind | Repli de modèle en plein flux : JSON des deux modèles mêlés, coût au mauvais prix | low | rare (échec fournisseur après les premiers morceaux) et correctif = frontière de tentative dans le puits ; rejeté |
| 4 | blind, edge, vgap | Prompt système non compté sans surcharge (page Générer ; `FallbackLLMClient` sans `system_prompt_template`) | low | `begin_call(prompt, request_data.system_prompt_override)` ; patch |
| 5 | edge | Tokens de raisonnement cachés absents de l'estimation | low | la spec définit le coût engagé sur les tokens visibles ; rejeté |
| 6 | blind | Ligne d'usage estimée indiscernable d'une ligne mesurée | low | `error_message` dit l'interruption ; rejeté |
| 7 | blind | Échec fournisseur rendu en code `validation`, message générique avec `str(exc)` | low | `_describe_error` ; patch |
| 8 | blind | Annotation non protégée (REST ouverture, job) | false | `annotate_generated_nodes` attrape toute exception (`graph_router_helpers.py`, `except Exception`) et `annotate_opening_nodes` l'appelle |
| 9 | blind | Admin autorisé sur les jobs du graphe, pas sur ceux de la page Générer | false | la spec demande « admin compris comme aujourd'hui » (règle des jobs de lot du graphe) |
| 10 | blind | Journal en mémoire sans compaction (brouillons, traces) | low | borné par le TTL d'une heure, brouillons espacés de 0,15 s ; rejeté |
| 11 | blind | Arrêt du serveur : jobs en cours non attendus | maybe-false | dépend de l'ordre de démontage de la boucle ; low au pire, rejeté |
| 12 | blind | Imports privés d'autres modules, `_as_float` dupliqué | low | aucune divergence nommée ; rejeté |
| 13 | blind | Contrat SSE ni typé ni documenté (`CLAUDE.md`, `docs/api`) | low | fait ajouté à `CLAUDE.md` à la livraison ; rejeté |
| 14 | blind | Page Générer : flux fournisseur non refermé (`aclose`) sur sortie anticipée | maybe-false | antérieur ; différé (medium non vérifié) |
| 15 | edge | Ouverture du flux sans relance sur 429/5xx transitoire (repli direct) | medium | antérieur (`FallbackLLMClient.generate_variants_streaming`) ; différé |
| 16 | edge | Choix testé avec une seule issue ouverte sans `target_outcome` : 422 | low | le lot B envoie toujours l'issue de l'emplacement ; rejeté |
| 17 | edge | `response.completed` sans objet `response` : aucune ligne d'usage | low | `feed` posait `completed` ; correction directe, patch |
| 18 | edge | Variante finale `dict` ignorée dans la boucle de la page Générer | low | correction directe, patch |
| 19 | edge | Tâche annulée avant son premier pas : reste dans `_tasks` jusqu'au TTL | low | nettoyée au TTL ; rejeté |
| 20 | edge | Événements de la page Générer pas identiques à ceux du job du graphe | low | brouillon, trace et coût y sont ; seul le type de l'annulation diffère, pour le front actuel (noté) ; rejeté |
| 21 | vgap | Chemin d'erreur de la page Générer (usage, brouillon, coût) sans test | patch | test ajouté |
| 22 | vgap | Route SSE du graphe jamais appelée en HTTP (`Last-Event-ID`, 403) | patch | test ajouté |
| 23 | vgap | Deux refus 422 de `_reject_unless_single_call` sans test | patch | cas ajoutés |
| 24 | vgap | Propagation de `reasoning_summary` par `FallbackLLMClient` sans test | patch | test ajouté |

## Design Notes

Le puits passe par une `ContextVar`, comme la provenance : l'orchestrateur du graphe et sa logique de dispatch ne changent pas ; seul `generate_dialogue_node` sait diffuser. Le brouillon est un instantané complet : le front (lot B) remplace au lieu de concaténer, et une reprise après reconnexion reste juste.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_generation_stream.py tests/api/test_graph_generation_stream.py tests/api/test_streaming_router.py tests/api/test_graph_generation_provenance.py -q` -- expected: vert, sans `OPENAI_API_KEY`
- `npm run test:premerge` -- expected: vert (résumé lu)
