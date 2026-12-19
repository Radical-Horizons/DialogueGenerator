---
title: 'Notes d''intention — expérience mesurée'
type: feature
ticket: '23'
created: '2026-12-19'
status: done
baseline_revision: 'dad118d3293fb03e468d3bdcb8437cbd2e79ad0b'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/architecture/conversations-ia.md
  - docs/architecture/refonte-scene-architecture.md
  - docs/design/refonte-scene/Discussion.dc.html
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R23

**Problem:** Le « Pourquoi ? » d'une réplique (20.21) n'est qu'une reconstruction : le raisonnement brut n'est jamais rejoué (étude `conversations-ia.md`). L'option C — l'IA note son intention dans la sortie structurée, au moment où elle écrit — est la seule justification fiable, mais elle change le contrat de génération et peut peser sur la qualité.

**Approach:** Capturer une intention optionnelle dans la sortie structurée du nœud (interrupteur serveur, désactivé tant que l'expérience n'a pas conclu), la renvoyer à côté des nœuds sans jamais l'écrire dans le document, la ranger dans le journal d'édition et la montrer en tête du tiroir Discussion ; outiller une expérience appariée (20 suites, avec et sans intention, juge LLM à l'aveugle) qui décide du défaut.

## Boundaries & Constraints

**Always:** R23. L'intention n'entre jamais dans un nœud, le document, l'export Unity ni le layout (goldens 20.1 inchangés). Défaut serveur `intent_notes_default` (`config/llm_config.json`), surchargeable par requête (`intent_notes`) ; le front n'envoie rien. Activation par défaut seulement si la moyenne du juge avec intention ne baisse pas de plus de 0,3 point sur 10. Aucun appel LLM facturé sans accord explicite de l'auteur (budget annoncé avant). Libellé du tiroir : « INTENTION DÉCLARÉE À LA GÉNÉRATION ». Le tiroir reste lisible sans intention (rien n'apparaît). **Décisions de l'auteur (2026-12-19, « Ok vas y »)** : juge `gpt-6.2-sol` à l'aveugle (ordre tiré au sort puis inversé), 5 paires du rapport relues par l'auteur, seuil 0,3 / 10 ; le rapport mentionne le biais d'un même modèle qui génère et juge. Budget de l'expérience réelle autorisé : ≈ 3 $, plafond dur 5 $ vérifié **avant** chaque appel sur le coût cumulé, réservé à `intent_notes_experiment.py` après T2 vert ; estimation à blanc > 5 $ ⇒ rien n'est lancé, question à l'auteur. Tout autre appel (tests, e2e, captures) se fait avec `OPENAI_API_KEY` vidée.

**Never:** Réglage d'interface pour l'intention (le défaut serveur suffit à l'AC). Affichage de l'intention dans le tiroir Versions, l'emplacement ou les cartes. Changer le contrat des appels sans intention (même schéma qu'aujourd'hui quand l'interrupteur est coupé). Réimplémenter `buildSceneGeneration` côté serveur hors du script d'expérience.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R23 | Intention coupée | `intent_notes` absent, défaut `false` | schéma `UnityDialogueGenerationResponse` inchangé ; `intentions` absent de la réponse | — |
| R23 | Intention active | `intent_notes: true` (ou défaut `true`) | schéma avec `intention` avant `node` ; `GenerateNodeResponse.intentions = {node_id: texte}` ; nœud sans clé `intention` | intention vide ⇒ pas d'entrée |
| R23 | Test à 4 issues / lot / job diffusé | une intention par appel | chaque nœud a la sienne ; `complete` du job et résultats de lot la portent (même `GenerateNodeResponse`) | — |
| R23 | Journal | réplique reçue avec intention | version `generee` / `regeneree` porte `intention` ; l'option affichée la suit | — |
| R23 | Discussion | trace dont la sortie a `intention` | bloc « INTENTION DÉCLARÉE À LA GÉNÉRATION » en tête du tiroir (aperçu et conversation) | trace sans intention ⇒ bloc absent |
| R23 | Export | nœud généré avec intention | export, `preview-export`, goldens identiques | — |
| R23 | Expérience à blanc | `--dry-run` (défaut) | 20 cibles listées, estimation en $ via `estimate-cost`, aucun appel | API injoignable ⇒ message et sortie 1 |
| R23 | Expérience réelle | `--run --max-usd N` | 20 paires générées, jugées à l'aveugle, rapport + décision | dépassement du plafond ⇒ arrêt, rapport partiel |

</frozen-after-approval>

## Code Map

Serveur
- `models/dialogue_structure/unity_dialogue_node.py` L112 -- `UnityDialogueGenerationResponse` ; ajouter `UnityDialogueGenerationWithIntentResponse` (`title`, `intention`, `node`, consigne dans la `description` du champ : rejouer un prompt n'exige rien d'autre).
- `services/unity_dialogue_generation_service.py` L93 `generate_dialogue_node`, L123/L169 (choix du `response_model`), L194 `normalize_generation_response` (accepter la sous-classe) ; L411 autre appelant.
- `services/llm_call_provenance.py` -- modèle à imiter : ContextVar posée par le router, remplie depuis la tâche qui appelle le LLM. Nouveau `services/generation_intention.py` : `intent_notes(enabled)` (drapeau + table `node_id → intention`), `intent_notes_enabled()`, `record_node_intention(node_ids, response)`.
- Sites d'enrichissement : `services/graph_node_orchestrator.py` L802-815 (`_generate_and_enrich`, à côté de `link_nodes_to_calls`), `services/graph_generation_service.py` L223-263 ; vérifier les issues de test (`generate_nodes_for_choice_with_test`).
- `api/schemas/graph.py` L171 `GenerateNodeRequest` (+ `intent_notes: Optional[bool]`), L224 `GenerateNodeResponse` (+ `intentions`) ; `api/routers/graph_generation.py` L241 `execute_generate_node` (ouvre `intent_notes`, remplit `intentions`) ; défaut lu par `config_service.get_llm_setting("intent_notes_default", False)`.
- Correspondances par nom : `core/llm/llm_client.py` L243 (Dummy), `core/llm/openai/response_parser.py` L74, `core/llm/mistral_client.py` L257 → `issubclass(response_model, UnityDialogueGenerationResponse)`.
- `services/generation_stream.py` L225 -- brouillon tiré du JSON partiel : vérifier qu'`intention` ne perturbe ni `title` ni `line`.
- Discussion : `services/generation_trace.py` (`generated_line`, `parse_generation_trace`), `services/ai_conversation_service.py` L374 `_with_output_line` → `generated_intention`, `api/schemas/ai_conversations.py` L134 (+ `intention`).
- Tests : `tests/services/test_unity_export_golden.py`, `tests/api/test_graph_generation*.py`, `tests/services/test_generation_trace*.py`, `tests/api/test_ai_conversations*.py`.

Front
- `frontend/src/types/api.ts` (`GenerateNodeResponse` + `intentions`), `api/aiConversations.ts` L59 (+ `intention`).
- `frontend/src/store/writeSlotStore.ts` -- `settleCreated` L771, `applyVariant` L837, `ReplyOption`, `JobMeta`, `showIndex` : intention lue dans `response.intentions[nodeId]`, portée par l'option et la version.
- `frontend/src/types/editJournal.ts` L12 `JournalVersion` (+ `intention?`), `utils/editJournalModel.ts`.
- `frontend/src/components/scene/discussion/DiscussionDrawer.tsx` L95-160 -- bloc en tête, avant « Ce qui a été généré » ; libellés dans le même objet `L`.

Expérience
- `scripts/llm_probes/` (à côté de `reasoning_replay_probe.py`) ; client HTTP sur `/api/v1/unity-dialogues/graph/{estimate-cost,prompt-preview,generate-node}` ; juge en processus par la fabrique de clients LLM (structured output).

## Tasks & Acceptance

**Execution:**
- [x] `models/…/unity_dialogue_node.py`, `services/generation_intention.py`, `services/unity_dialogue_generation_service.py`, orchestrateurs, `core/llm/*` -- schéma avec intention et capture par ContextVar -- un seul interrupteur, aucune signature d'orchestrateur à traverser.
- [x] `api/schemas/graph.py`, `api/routers/graph_generation.py`, `config/llm_config.json` -- `intent_notes`, `intentions`, défaut `false`.
- [x] `services/generation_trace.py`, `services/ai_conversation_service.py`, `api/schemas/ai_conversations.py` -- `intention` de la trace.
- [x] `tests/…` -- schéma inchangé sans intention, intention capturée par nœud (suite, test à 4 issues), absente du nœud et de l'export golden, trace et conversation.
- [x] `frontend/src/…` (types, `writeSlotStore`, `editJournalModel`, `DiscussionDrawer`) + Vitest -- option, version du journal, bloc du tiroir (présent / absent).
- [x] `scripts/llm_probes/intent_notes_experiment.py` + `tests/scripts/test_intent_notes_experiment.py` -- choix des 20 cibles (bibliothèque de scènes, 4 par scène au plus, graine fixe), requête de scène, `--dry-run` / `--run --max-usd`, juge à l'aveugle, agrégat, règle de décision, rapport ; testé sur client factice.
- [x] **Après accord de l'auteur** : lancer l'expérience sur une API du worktree (port à part, vraie clé), écrire le rapport, poser `intent_notes_default` selon la règle. -- fait le 2026-12-19 : 20/20 cibles, sans 7,42 / avec 7,21 (−0,21 ≥ −0,3) ⇒ `true` ; coût réel 1,98 $ ; rapport `docs/Studies/notes-d-intention-2026-12-19.md`.
- [x] `docs/architecture/conversations-ia.md` (option C : protocole, résultat), `docs/architecture/refonte-scene-architecture.md`, `CLAUDE.md` (Faits techniques), `docs/api/api-contracts-api.md`.

**Acceptance Criteria:**
- R23: WHEN l'interrupteur est coupé, the system shall envoyer au modèle exactement le schéma de sortie d'aujourd'hui.
- R23: WHEN une réplique est générée avec intention, the system shall laisser le document et chaque sortie d'export golden identiques à une génération sans intention.
- R23: WHEN le tiroir Discussion s'ouvre sur une réplique générée avec intention, the system shall montrer l'intention en tête, sous « INTENTION DÉCLARÉE À LA GÉNÉRATION ».
- R23: WHEN l'expérience réelle a tourné, the system shall activer l'intention par défaut si et seulement si la moyenne avec intention ≥ moyenne sans intention − 0,3.

## Design Notes

- **Place du champ** : `intention` avant `node` dans le schéma (le modèle déclare puis écrit) : c'est une intention, pas une justification après coup. Consigne dans la description du champ : 1 à 3 phrases, 60 mots au plus, en français, ce que la réplique cherche à faire dans la scène et les éléments du contexte qu'elle mobilise ; jamais montré au joueur.
- **Brouillon diffusé** : l'intention passe avant la réplique ; le brouillon arrive ≈ 150 tokens plus tard. Accepté.
- **Protocole** : 20 cibles = réponses déjà reliées de vraies scènes (suite régénérée comme si la réponse était vide), même requête pour les deux bras (seul `intent_notes` change), sans `dialogue_id` (rien n'annote les scènes de l'auteur). Requête de scène : PNJ = locuteur du parent s'il est dans la fiche, sinon le premier ; PJ de la fiche ; fiches liées, lieu ; approximation de `buildSceneGeneration` assumée (comparaison appariée), dite dans le rapport. Juge `gpt-6.2-sol` : un appel par cible qui note les deux sorties (étiquettes X/Y tirées au sort, intention retirée, prompt complet du candidat fourni), rejoué une fois en ordre inversé ; note 0–10 par sortie, moyenne des deux passes. Rapport : moyennes, écart, écart-type de la différence, 5 paires tirées au sort pour la relecture de l'auteur, coût réel.
- **Coût annoncé** : ≈ 40 générations × 0,04 $ + 40 jugements × ≈ 0,03 $ ≈ 3 $ ; plafond `--max-usd 5`.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_unity_export_golden.py tests/scripts/test_intent_notes_experiment.py tests/services/test_generation_intention.py -q` -- expected: vert
- `cd frontend && npx vitest run src/store/writeSlotStore.options.test.ts src/components/scene/discussion src/utils/editJournalModel.test.ts --reporter=dot` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur
- `OPENAI_API_KEY= node scripts/getPythonPath.js scripts/llm_probes/intent_notes_experiment.py --dry-run --api-base http://127.0.0.1:<port du worktree>` -- expected: 20 cibles, estimation, aucun appel
- `npm run test:premerge` -- expected: vert

## Implementation Notes

- Implémenteur : ne lance **aucun** appel LLM réel (tout serveur ou script avec `OPENAI_API_KEY` vidée, ports hors 3000 / 4243). La tâche « Après accord de l'auteur » (expérience réelle et défaut) est faite par la session après T2 vert, pas par l'implémenteur ; le script doit seulement être prêt et testé sur client factice.

- Fait (implémenteur, 2026-12-19) : tout sauf « Après accord de l'auteur ». `intention` de la trace lue dans `services/ai_conversation_service.py` (`generated_intention`, branchée dans `_with_output_line`), pas dans `generation_trace.py` : c'est là que naît `output_line`. Couverture d'`intent_notes` : `generate-node`, job diffusé, lots de scène (tous par `execute_generate_node`) ; lot FR88 de sélection, `expand-tree` (`graph_expansion.py`), régénération d'un nœud (`graph_node_history.py`) et ouverture d'une scène vide restent sans intention. `intentions` vaut `null` quand rien n'a été demandé.
- Expérience à blanc faite sur une API du worktree (port 4310, `OPENAI_API_KEY` vidée, `DISABLE_AUTH=true`, copie temporaire de `Assets/Dialogue` du dossier principal, retirée ensuite) : 20 cibles, estimation ≈ 4,54 $ (générations ≈ 2,11 $, jugements ≈ 2,42 $ : le juge relit le prompt complet du candidat, ≈ 25–37 k tokens), au-dessus des ≈ 3 $ annoncés mais sous le plafond de 5 $. Aucune fiche de scène (`Assets/Scenes/`) dans la bibliothèque copiée : toutes les cibles passent par le repli « PNJ = locuteur du parent, sans PJ ». Ce tirage comprenait `voknir_latelier_du_cartographe` (import Notion hors modèle) et `Dialogue_Unity` (exemple) : tous deux écartés d'office depuis la revue, avec les fixtures `e2e-*`. Depuis la revue aussi : cible = seul lien entrant de sa réplique (ni `START`, ni parent, ni renvoi), nœuds envoyés = ceux encore atteints depuis `START`, consigne = `composeSceneInstructions(brief, GRAPH_DEFAULT_REPLY_INSTRUCTION)` ; l'estimation à blanc de 4,54 $ date d'avant ces changements.

## Plan Change Log

## Review Triage Log

Passe `quick` (itération 0), 14 constats. Correctifs confiés à l'implémenteur.

| # | Constat | Verdict | Route | Suite |
|---|---|---|---|---|
| 1 | La docstring de `UnityDialogueGenerationWithIntentResponse` devient la `description` du schéma envoyé : le bras « avec » perd la consigne du parent et reçoit du jargon interne | medium | patch | vérifié (`model_json_schema()['description']`) ; description destinée au modèle = texte du parent + une phrase sur l'intention |
| 2 | Erreur hors plafond (HTTP, juge, API perdue) : traceback, résultats payés perdus, pas de rapport partiel | medium | patch | arrêt par cible avec `stopped_reason`, rapport toujours écrit ; message en `--dry-run` |
| 3 | Juge : `load_dotenv(REPO_ROOT/.env)` ne trouve pas la clé dans un worktree | low | patch | recherche dans les dossiers parents |
| 4 | Juge sous le prompt système d'écriture de dialogue | medium | patch | prompt système de juge explicite |
| 5 | Renvois, `START` et boucles éligibles ; `StopIteration` sur une boucle ; sous-arbre de la cible laissé dans le prompt | medium | patch | cible à référence unique, hors `START` et parent ; nœuds = atteignables depuis `START` réponse vidée |
| 6 | Voknir (import Notion) et `Dialogue_Unity` tirés par défaut | low | patch | exclus par défaut |
| 7 | Consigne du script ≠ emplacement réel ; note d'approximation fausse (aucune fiche) | low | patch | consigne miroir de `composeSceneInstructions` ; note chiffrée |
| 8 | Estimation 4,54 $ > 3 $ annoncés ; complétion du juge sans raisonnement | low | reject | règle de l'auteur relayée : question seulement au-delà de 5 $ ; plafond vérifié avant chaque appel |
| 9 | Défaut `intent_notes_default` pas encore posé | false | reject | tâche « après accord » faite par la session après T2 (prévu par le plan) |
| 10 | Golden : preuve indirecte | low | reject | l'intention n'entre dans aucun nœud (tests du nœud et de l'orchestrateur) ; le golden tourne sur des fixtures sans intention |
| 11 | Docs : `expand-tree` et régénération de nœud absents de la liste des voies sans intention | low | patch | ajoutés |
| 12 | Estimations aveugles à l'interrupteur | low | defer | `deferred-work.md` de l'initiative |
| 13 | `DummyLLMClient` distingue encore par nom de classe, contre le fait ajouté à `CLAUDE.md` | low | patch | `is_unity_generation_model` |
| 14 | Bloc d'intention absent du board et du README Discussion | low | patch | README complété |
