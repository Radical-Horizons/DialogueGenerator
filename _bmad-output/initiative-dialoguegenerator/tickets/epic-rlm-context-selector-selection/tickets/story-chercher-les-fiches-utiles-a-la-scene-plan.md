---
title: 'Chercher les fiches utiles à la scène'
type: feature
ticket: '4'
created: '2026-12-24'
status: done
review: quick
review_source: pinned
lenses_ran: ['quick']
baseline_revision: '6bba531abfd058e3ab37aeceb5cc8f75e6c6adf9'
route: full
route_source: auto
risk: medium
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Contexte.dc.html
  - _bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-chercher-les-fiches-utiles-a-la-scene.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/field_classification.md
  - .claude/rules/frontend_testing.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R1

**Problem:** La recherche de 15.3 choisit bien les fiches et sections utiles, mais rien ne l'appelle, et une génération de scène n'accepte que des noms de fiches entières ou en extrait.

**Approach:** Le tiroir Contexte lance la recherche et garde la sélection dans la fiche de scène. Le front la joint à `context_selections` de chaque appel ; le serveur la fusionne avec les fiches de la scène **au moment de construire le contexte**, en un seul endroit. Sans sélection jointe, le code suit exactement le chemin actuel.

**Règles de fusion**

| Fiche | Part ainsi |
|---|---|
| Fiche de l'auteur, imposée au lancement et toujours dans la fiche de scène | Extrait habituel, plus les sections ajoutées par le modèle |
| Fiche de l'auteur ajoutée après, ou que la recherche n'a pas retrouvée | Règles d'aujourd'hui |
| Imposée, puis retirée de la fiche de scène | N'est plus envoyée |
| Choisie par le modèle | Envoyée avec ses sections ; si l'auteur l'ajoute ensuite lui-même, sa règle l'emporte |
| PNJ ou PJ absent de la fiche, lu dans le dialogue | Règles d'aujourd'hui |
| Région du lieu | En extrait ; si le modèle l'a choisie, avec ses sections en plus |
| Flags, règles du jeu | Après les fiches, servis après PNJ, PJ et lieux si le BUDGET manque |
| Personnage tiré au hasard, « dialogue précédent » d'une autre génération | Absents |

**Décisions**

- **Interrompre :** le front nomme sa recherche ; le serveur ne lance plus de tour après l'arrêt. L'appel déjà parti se termine, pour que sa dépense soit comptée.
- **Coûts :** le serveur donne le maximum (0,039 €) et le réel, en euros.
- **Ouverture d'une scène vide :** avec une recherche, elle reçoit la région du lieu ; sans, elle reste sans région, comme aujourd'hui.
- **Expansion :** défaut trouvé, ses nœuds enfants perdent aujourd'hui toutes les fiches (aucun écran ne l'appelle). Corrigé quand la scène porte une recherche ; sans recherche, laissé tel quel et signalé, pour tenir « rien ne change ».
- **Contrôle du lore :** avec une recherche, il lit les mêmes fiches que la génération ; sans, inchangé.
- **« Contexte non repris » (détection) :** compte aussi les fiches choisies. L'alerte « fiche modifiée depuis » reste à 15.6.

## Boundaries & Constraints

**Always:** Une scène sans recherche envoie exactement le même contexte qu'avant. Aucune recherche sans geste de l'auteur. Rien de la recherche dans l'export Unity. PNJ qui parle, PJ et lieu toujours présents. Un seul bouton plein par écran. BUDGET plafond, priorités actuelles. Écran conforme au board `Contexte`.

**Never:** Régler, garder ou écarter une fiche (15.5) ; péremption (15.6) ; recherche au téléphone ; ajout manuel d'un flag ou d'une règle ; taux de change dans le front ; appel LLM facturé hors de l'accord de l'auteur.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R1 | Sans recherche | Vraies scènes et vrai GDD | Prompt identique, octet pour octet, avant et après | — |
| R1 | Tous les appels | Scène avec recherche, chaque route de l'inventaire | Mêmes fiches et sections partout, sans figurant ni nouvelle recherche | — |
| R1 | Budget serré | BUDGET 10 000, 20 000 tokens choisis dont un flag | Plafond tenu | Fiches abrégées ou retirées, nommées |
| R1 | Scène qui bouge | Lieu remplacé, PNJ retiré, fiche ajoutée | Règles de fusion | — |
| R1 | Sans brief | Cinq premières répliques jointes | Recherche lancée | Ni brief ni réplique : bouton inactif, raison affichée |
| R1 | Réussite | Sélection reçue | Enregistrée avec heure, coût et point de départ ; relue après rechargement | Aucune fiche de plus : le tiroir le dit |
| R1 | Interrompre | Pendant un tour | Contexte d'avant, aucun tour de plus | Arrêt reçu avant la recherche : aucun tour |
| R1 | Autre scène | Résultat arrivé ailleurs | Scène ouverte intacte ; posé au retour | — |
| R1 | Échec ou repli | Délai, limites, erreur du modèle, réseau | Contexte d'avant, cause en français, « Réessayer » | Quota : avis de budget ; aucun modèle : cause sans « Réessayer » |
| R1 | Droits | Invité, lecteur | Ni bouton, ni effacement, ni appel | 403 côté serveur |
| R1 | Effacer | Recherche gardée | Prompt d'avant la recherche | — |

</frozen-after-approval>

## Code Map

- `services/scene_dramatis.py`, `api/routers/graph_router_helpers.py` -- PNJ, PJ, lieu, région, figurant
- `services/graph_prompt_context.py` -- suite, jobs, lots, variante, régénération, réécriture, relecture, estimation, aperçu
- `services/unity_dialogue_orchestrator.py` (ouverture), `api/routers/dialogues.py` (son estimation), `services/dialogue_tree_expansion_service.py`, `services/lore_contradiction_validator.py` -- quatre autres constructions
- `services/selected_context_service.py`, `services/rlm_context_selector.py`, `api/routers/context_select.py` -- recherche et rendu de 15.3
- `services/context_budget_allocator.py`, `services/graph_prompt_preview.py`, `api/routers/graph_cost.py` -- parts, aperçu
- `frontend/src/utils/sceneSheet.ts` (`buildSceneGeneration`) -- source de `contextSelections`
- `frontend/src/components/scene/shell/SceneContext*.tsx`, `sceneContextSources.ts`, `hooks/useSceneReplyEstimate.ts` -- tiroir, suggestions, OPTIMISER, compte

**Appels serveur à couvrir** (routes sous `/api/v1/unity-dialogues/graph` sauf mention) :

| Construction | Routes et points d'entrée |
|---|---|
| Graphe : `resolve_and_enrich_graph_context` puis `GraphPromptContextFactory.build` | `generate-node` (`graph_generation.py:379`, `:413` contrôle du budget), jobs diffusés (`graph_generation_stream.py`), lots de scène aperçu, lancement et reprise (`scene_lots.py`), lot de sélection (`graph_generation.py:458`), `nodes/{id}/regenerate` (`graph_node_history.py`), `rewrite-span` et `scene-review` avec leurs `/estimate`, `estimate-cost`, `prompt-preview` (`graph_cost.py`) |
| Ouverture : `UnityDialogueOrchestrator.generate_with_events` | `/dialogues/generate/unity-dialogue`, `/dialogues/generate/jobs` |
| Estimation de l'ouverture : `dialogues.py` `_build_prompt_from_request` | `/dialogues/preview-prompt`, `/dialogues/estimate-tokens` |
| Expansion | `expand-tree`, son `dry_run` (`graph_expansion.py`), `template_ab_testing_service.py` |
| Lore : `merge_lore_facts_with_context_builder` | `validate-lore-explicit` |
| Lit les sélections sans construire de contexte | `detect-context-dropping` (`graph_quality.py`) ; `gdd-content-fingerprint` reste à 15.6 |

**Appels front** : tous passent par `buildSceneGeneration` (`sceneSheet.ts:512`) : `generationSlice.ts`, `writeSlotStore.ts`, `sceneLotRequest.ts`, `sceneLotStore.ts`, `useBatchGenerateFromNodes.ts`, `rewriteStore.ts`, `sceneReviewStore.ts`, `uiSlice.ts`, `GraphContextDroppingPanel.tsx`, `NodeEditorPanel.tsx`, `useSceneReplyEstimate.ts` (la clé de relance et `countContextFiches` doivent compter la recherche), `useWriteSlotEstimate.ts`, `useScenePromptPreview.ts`, `useGddStaleIndicator.ts`. Tests d'inventaire à étendre : `graphGeneration.settingsInventory.test.ts`, `graphGeneration.contextInventory.test.ts`.

**Modèles à suivre** : `discussionStore.ts` (tour qui survit à la fermeture du tiroir), `store/utils/conversationErrors.ts`, `utils/budgetReached.ts` et `BudgetReachedNotice.tsx`, `resolveScriptPath` (`utils/scriptPath.ts`, cinq premières répliques), `useSceneReadOnly.ts` (droits), `API_TIMEOUTS` (`constants.ts`).

## Tasks & Acceptance

**Execution** (le plus risqué d'abord) :
- [x] Hors dépôt : relever, avant tout code, les prompts de vraies scènes pour chaque route, sans modèle
- [x] `services/scene_search_context.py` (nouveau), `api/schemas/{context,dialogue}.py` -- `ContextSelection.gdd_search` et fusion unique
- [x] Les cinq constructions du Code Map -- passer par la fusion ; pas de figurant avec une recherche
- [x] `tests/api/test_scene_search_inventory.py` -- toutes les routes, plus un garde qui échoue si une route nouvelle porte `context_selections` sans y être
- [x] Comparer les prompts avant et après ; **ne pas commencer l'interface avant l'identité prouvée**
- [x] `context_budget_allocator.py`, `graph_prompt_preview.py`, `api/schemas/graph.py` -- fiches abrégées nommées, fiches choisies et flags dans l'aperçu
- [x] `context_select.py`, `rlm_context_selector.py`, `selected_context_service.py` -- estimation, coût réel, arrêt, sections ajoutées et leurs titres
- [x] `frontend/src/api/context.ts`, `store/sceneSearchStore.ts` (nouveau), `utils/sceneSheet.ts`, `utils/sceneSearchRequest.ts` (nouveau) -- lancer (délai 150 s), interrompre, poser, effacer
- [x] Tiroir : `SceneContextSearch.tsx` (nouveau), sections, suggestions, OPTIMISER, barre d'état
- [x] Vitest par ligne de la matrice ; `e2e/scene-context-search.spec.ts` (client factice) : recherche, aperçu, rechargement, changement de scène
- [x] `docs/api/api-contracts-api.md`, règles, README du board, `CLAUDE.md`

**Acceptance Criteria:**
- R1: WHILE une scène porte une recherche, « Voir le prompt complet » shall montrer mot pour mot le contexte de la génération suivante.
- R1: WHEN Uresaïr et L'Éthérée sont imposées, le contexte de ces deux fiches shall rester sous 15 000 tokens (vrai GDD, sans modèle).
- R1: WHILE la recherche tourne, l'auteur shall pouvoir fermer le tiroir et écrire.

## Implementation Notes

- **Coût réel** : `capture_llm_calls()` ne voit que les appels réussis ; `capture_llm_cost()` (même module) additionne tout appel facturé, échecs compris.
- **Clé absente** : `gdd_search` et les champs nouveaux de l'aperçu sont exclus de la réponse quand ils valent `None` (`Field(exclude_if=…)`), ce qui demande `pydantic>=2.12` (`requirements.txt`).
- **Aperçu** : `items[].fiche_id` accompagne `chosen`, pour retrouver la raison d'un homonyme.
- **Nœuds** : la sélection gardée par un nœud (`gddContextSelectionsSnapshot`) reste sans la recherche.
- **Arrêt** : registre en mémoire par auteur et `search_id` ; un arrêt reçu avant la recherche l'empêche de partir. Délai ou réseau coupé côté front : l'arrêt est aussi demandé.
- **Taille** : Uresaïr et L'Éthérée imposées = 3 625 tokens (46 980 en fiches entières), `tests/services/test_scene_search_real_gdd.py`.
- **Laissé tel quel** : sans recherche, les enfants d'une expansion ne reçoivent toujours aucune fiche.
- **Trois vraies recherches** (2026-12-24, `gpt-6-luna`, 0,0155 € au total, aucun repli, aucune réplique générée) :

| Scène | Durée | Coût | Fiches du contexte | PNJ | Voix du PNJ dans le prompt |
|---|---|---|---|---|---|
| Rencontre avec le forgeron itinérant | 16,3 s | 0,0043 € | 9 040 → 9 696 | Grish T'vok 6 105 → 2 429 | voix, registre, expressions, exemples |
| Rencontre dans la galerie | 14,9 s | 0,0051 € | 22 917 → 20 028 | Korga 6 679 → 2 694 | voix, expressions ; **registre et exemples absents** |
| Rencontre dans les Plis d'ossements | 17,9 s | 0,0061 € | 35 381 → 23 281 | Zaehria 16 213 → 4 009 | voix, registre, champs lexicaux, expressions ; 2 passages d'exemples sur 31 |

## Plan Change Log

## Review Triage Log

| Constat | Verdict | Route | Preuve |
|---|---|---|---|
| Flag ou règle homonyme affiché par son id, 0 token (`scene_search_context.py`) | medium | patch | Réel : 30 noms de flags en double dans le GDD. Nom lu sur la page (`system_page_name`), test ajouté |
| Page système retirée du GDD encore comptée comme choisie | medium | patch | Même branche, même correctif : page absente, plus comptée |
| Région du lieu envoyée entière si le modèle l'a prise en `full` | medium | patch | Contraire à la règle de fusion ; toujours en extrait, test ajouté |
| Région comptée comme fiche choisie par le tiroir, pas par le serveur | low | patch | Le tiroir prend le compte de l'aperçu serveur dès qu'il est à jour |
| « SECTIONS ENVOYÉES » de la région sans son extrait habituel | low | patch | Panneau « Extrait habituel, <sections ajoutées> », test ajouté |
| Homonymes narratifs comparés par nom côté front | low | rejeté | Aucun homonyme narratif dans le GDD (seuls des flags) ; le correctif demanderait des ids dans toutes les listes |
| 403 serveur absent pour un lecteur | medium | patch | La matrice le demande et `require_generation_rights` est la règle des routes de génération ; `dialogue_id` facultatif ajouté à la requête, test ajouté |

## Design Notes

Sélection jointe à chaque appel (le reste de la fiche de scène ne part pas) :

```json
"gdd_search": {"selected_elements": {"species": {"Moribandons": {"id": "…", "mode": "excerpt",
  "section_filters": {"include": ["Nom", "sections.croyances_et_pratiques_partage_es"]},
  "justification": {"reason": "mentioned_explicitly", "proof": "…"}}}}}
```

`justification.reason = hint_explicit` désigne une fiche imposée. La fiche de scène garde en plus l'heure, le coût, le point de départ et les titres des sections, sans la trace des outils.

**Pièges vérifiés dans le code**

- Pydantic ignore en silence un champ inconnu : `gdd_search` se déclare dans `ContextSelection`, se retire de `to_service_dict()`, et ne doit pas entrer dans la graine du figurant ni dans aucun chemin quand il est absent.
- `build_context_json_with_previous_dialogue` ne transmet pas `section_filters` ; `build_context_json` les accepte (type → nom → filtre).
- `_settle_excerpts` écrit déjà « habituel + ajouté » dans `include` : pour marquer les sections ajoutées, le résultat doit les distinguer explicitement.
- Fiche choisie par le modèle que l'auteur ajoute lui-même : comparer par id de page, puis retirer la version choisie ; sinon son filtre par id s'applique à la fiche nommée.
- Les pages système (flags, règles) s'ajoutent après `build_context_json` ; leurs balises XML existent déjà (`context_serializer.py`).
- `prompt-preview` tire ses fiches de la sélection enrichie, pas du contexte rendu : une fiche choisie doit y porter son nom, pas son id.
- `allocate_context_budget` ne fait que journaliser les coupes ; il doit les rendre pour nommer les fiches abrégées. `prompt_builder.py` a un repli plat au-delà.
- Expansion : les enfants reçoivent un « service dict » que la fabrique revalide en `ContextSelection`, d'où des listes vides (mesuré : 2 730 tokens contre 13 000 à 54 000 pour l'ouverture).
- Le coût réel d'une recherche se lit par `capture_llm_calls()` (`services/llm_call_provenance.py`) si possible ; conversion par le taux serveur `_USD_TO_EUR_RATE` (`graph_cost.py`).
- Arrêt : identifiant fourni par le client, registre en mémoire (un seul worker), lu avant chaque tour ; annulation limitée à l'auteur de la recherche.
- axios coupe à 30 s par défaut : la recherche demande 150 s.
- Le keepalive du PUT plafonne à 60 000 octets : la fiche de scène ne garde pas `search_trace`.

**Écran** : textes, états et valeurs exactes dans `docs/design/refonte-scene/Contexte.dc.html`, propriété `etat` (`repos`, `cours`, `resultat`, `raison`, `abrege`, `echec`, `inactif`). Sous une recherche, COMPLET / EXTRAIT devient une étiquette sans bouton, « retirer » reste, OPTIMISER est inactif avec sa raison, les suggestions excluent les fiches choisies, la barre d'état les compte.

**Preuve d'identité** : relevé d'avant le code dans `C:/Users/ecali/AppData/Local/Temp/claude/s/846118687703/scratchpad/avant` (4 vraies scènes, 15 routes, reproductible 60/60). Rejouer puis comparer, `OPENAI_API_KEY=` et `MISTRAL_API_KEY=` vidées, `PYTHONIOENCODING=utf-8`, `DUMMY_LLM_DELAY_SECONDS=0`, `SNAP_OUT=<scratchpad>/apres` : `.venv/Scripts/python.exe -m pytest <scratchpad>/test_prompt_snapshot.py -p tests.conftest -c pytest.ini --rootdir . -s -q > tmp/snap.txt 2>&1`, puis `.venv/Scripts/python.exe <scratchpad>/compare.py <scratchpad>/avant <scratchpad>/apres` ; attendu « 60 / 60 ». Ne jamais réécrire `avant`.

**Contraintes d'exécution** : aucun appel LLM facturé, clés vidées pour tout serveur ; ne jamais lire `.env` ; aucune fenêtre de navigateur (Playwright headless seulement) ; un seul pytest à la fois ; commandes longues au premier plan, sortie dans un fichier de `tmp/` ; n'arrêter que ses propres processus ; ports 3000 et 4243 peut-être pris par l'app de l'auteur, e2e sur 4343 et 3300 ; pas de `git stash`, de commit ni de push ; aucune jonction vers le dépôt principal.

## Verification

**Commands:**
- `npm run test:premerge` -- expected: vert
- `npm --prefix frontend run typecheck` -- expected: zéro erreur
- `npm run test:e2e:scene -- <specs ajoutées ou touchées>` -- expected: vert

**Manual checks (if no CLI):**
- App lancée en `dialogue-generator-dev-sans-llm`, Playwright headless : résultat et raison ouverte, comparés au board.
