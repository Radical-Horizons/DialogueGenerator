---
title: 'Service RLM ContextSelector + outils GDD (fondation)'
type: feature
ticket: '1'
created: '2026-12-23'
status: done
baseline_revision: 'd5ed3dc11ff59c7bb1a42cdc3c920e6caa426dd9'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
  - .claude/rules/llm.md
  - .claude/rules/gdd_paths.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R1

**Problem:** Le contexte GDD d'une génération se choisit à la main, fiche par fiche. Rien ne sait partir de la consigne de l'auteur pour trouver les fiches et sections utiles.

**Approach:** Un service `RLMContextSelector` donne au modèle économique des outils de lecture du GDD (`GDDToolsProvider`), le laisse explorer dans des limites strictes, puis rend une sélection vérifiée, justifiée et tracée. Au moindre échec, il rend les seules fiches imposées par l'auteur (hints).

**Écarts avec le ticket de janvier, tranchés ainsi :**

| Ticket | Code actuel | Décision |
|---|---|---|
| GPT-5-mini | Retiré ; rôles `ModelNames` | `ModelNames.ECONOMY` (`gpt-6-luna`), sans `temperature` ni `top_p` |
| `seed` = même sélection | L'API Responses n'a pas de `seed` | Paramètre gardé et noté dans la trace ; outils et tri déterministes ; aucune promesse de sélection identique |
| Coûts suivis à part | Usage déjà enregistré par étiquette `endpoint` | Étiquette `context/select-context`, aucun nouveau stockage. La dépense compte dans le budget de l'utilisateur ; le plafond propre est 100 000 tokens par sélection |
| `ILLMClient` suffit | Il n'a aucun appel d'outils | Une méthode de tour d'outils ajoutée au client, sans toucher à la génération |
| 343 flags, 11 systèmes dans `Game_Design` | 1 018 flags ; `Game_Design` = 1 page ; 30 systèmes dans `systemes_de_jeu/` | Aucun nombre en dur ; `systemes_de_jeu` exposé en plus des trois pages |
| `ElementRepository` donne tout le GDD | Il ignore les pages système | Lecteur séparé pour elles ; `GDDData` et son cache ne changent pas |
| Sections « Relations.Akthar » | Clés réelles `sections.<slug>`, `values.<champ>` | Chemins de `context_config.json`, vérifiés sur la fiche |
| Suggestions epic 3 | Règles à un saut depuis une fiche choisie | Service distinct (part d'une consigne) ; résolution des relations réutilisée |
| < 5 s (NFR1) | Plusieurs tours de modèle | Appels d'outils groupés par tour, durée dans la trace ; objectif mesuré sur les 3 essais |

## Boundaries & Constraints

**Always:** `MAX_TOOL_CALLS = 50` et `MAX_EXPLORATION_TOKENS = 100000` (entrée + sortie cumulées de tous les tours), contrôlés avant chaque tour et chaque outil. Toute fiche, tout champ rendu existe dans le GDD ; le reste est écarté et tracé. Résultats d'outils bornés en taille, avec le nombre d'éléments omis. Chaque appel LLM enregistré dans l'usage. Outils en lecture seule.

**Never:** `section_filters` dans `ContextFieldManager` (15.2) ; route `/select-context`, `api/dependencies.py`, container (15.3) ; interface (15.4, 15.5) ; verrous et overrides (15.5) ; cache 24 h, `get_relation_chunks` (phase 2). Pas de nouvelle dépendance pour BM25. Aucun appel LLM facturé, sauf les 3 essais ci-dessous. Aucun changement de `generate_variants`.

**Essais réels (accord de l'auteur du 2026-12-23) :** une fois le code et les tests verts, exactement 3 explorations du vrai GDD local, `gpt-6-luna` imposé, 100 000 tokens au plus chacune, coût total attendu sous 0,15 $. Trois consignes réalistes : une avec hints, une sans, une avec un terme système. Clé chargée par `load_dotenv()`, jamais lue ni affichée. Relever sélection, justifications, outils, tokens, coût, durée, repli, et juger la pertinence dans ce plan. Un défaut révélé se corrige ; pas de 4e exploration sans demander.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R1 | Exploration réussie | Consigne, modèle qui cherche puis soumet | Fiches + mode + `section_filters`, justification (raison, preuve), trace (outils, décisions, tokens, durée, `seed`) | — |
| R1 | Hints | `{"characters": ["Uresaïr"]}`, absent de la soumission | Toujours présent, `full` ou mode de `hints_mode`, `reason = "hint_explicit"` | Hint inconnu : écarté, tracé |
| R1 | Limite atteinte | 51e appel, ou tour qui dépasserait 100 000 tokens | Hints seuls, `trace.fallback_reason` | Warning « Budget exploration dépassé, utilisation hints uniquement » |
| R1 | Modèle en échec | Erreur API, client sans outils (sans clé), fin sans soumission | Hints seuls, aucune exception | Warning avec la cause |
| R1 | Appel d'outil invalide | Outil ou argument inconnu, regex fautive ou trop lente | Erreur rendue au modèle, exploration poursuivie | Compte dans les 50 |
| R1 | Soumission fautive | Fiche ou section inventée | Écartée ; les autres gardées | Tracé |
| R1 | Exclusion | Nom dans `exclude` | Jamais rendu par un outil ni sélectionné | Aussi dans `hints` : requête refusée à la validation |
| R1 | Flags | `list_ids(type="Flags", scope="Lieu", value_type="enum")` | Flags filtrés, total réel, liste bornée | Filtre inconnu : valeurs possibles rendues |
| R1 | Homonymes | Même nom dans deux catégories, ou 31 flags en double | Id = `notion_page_id` ; le nom seul rend les candidats | — |

</frozen-after-approval>

## Code Map

- `core/llm/llm_client.py` -- `ILLMClient`, `DummyLLMClient` : méthode non abstraite `run_tool_turn`, qui lève `ToolCallingUnsupportedError` par défaut (Dummy et faux clients inchangés).
- `core/llm/openai/client.py` -- réutiliser `_make_api_call_with_protection`, `OpenAIUsageTracker.extract_usage_metrics`, `track_usage` ; `generate_variants` avale les erreurs, le nouveau tour doit les lever.
- `core/llm/openai/parameter_builder.py` -- `build_reasoning_config`, `_enforce_strict_schema` à réutiliser.
- `core/llm/fallback_client.py` -- déléguer au premier client seul : changer de modèle en cours de boucle casse le rejeu du raisonnement.
- `services/element_repository.py` -- `ElementCategory`, `get_all`, `get_by_name` ; ne pas modifier.
- `services/gdd_loader.py`, `services/gdd_disk_cache.py` -- ne pas modifier ; `load_shard_json_records` lit `systemes_de_jeu/`.
- `services/gdd_relation_resolver.py` -- `parse_relation_tokens`, `build_notion_page_id_index`.
- `services/gdd_fiches_service.py` -- `fold_search_text`, `question_words`, `search_excerpt`, `clean_notion_markup`.
- `models/llm_usage.py` -- `NOT_NODE_GENERATION_ENDPOINTS`. `api/schemas/context.py` -- schémas voisins.
- `scripts/llm_probes/reasoning_replay_probe.py` -- forme exacte du rejeu des items.

## Tasks & Acceptance

**Execution:**
- [x] `core/llm/tool_calling.py`, `core/llm/llm_client.py` -- types du tour (items, appels, texte, usage), méthode par défaut -- contrat commun
- [x] `core/llm/openai/client.py`, `core/llm/fallback_client.py` -- `run_tool_turn` : appels parallèles, rejeu de tous les items `output`, usage enregistré -- seul chemin réel
- [x] `services/gdd_system_pages.py` -- lit `Flags`, `Game_Design`, `Rappel_du_Core_System`, `systemes_de_jeu`, cache par date de fichier ; fichier absent = catégorie vide -- pages hors `GDDData`
- [x] `services/gdd_text_search.py` -- index BM25 maison, sans accents, départage par id -- ordre stable
- [x] `services/gdd_tools_provider.py` -- 13 outils, schémas de fonctions, `execute(name, args)`, exclusion, tailles bornées -- ce que voit le modèle
- [x] `api/schemas/context.py` -- `SelectContextRequest`, `SelectContextResponse`, `ContextSelectionResult` et sous-modèles -- contrat de 15.3
- [x] `models/llm_usage.py` -- étiquette `context/select-context`, hors génération de nœud
- [x] `services/rlm_context_selector.py` -- prompt, boucle, limites, validation, repli
- [x] `tests/core/llm/`, `tests/services/`, `tests/api/` -- chaque ligne de la matrice ; objets réels du SDK pour le client ; mini-GDD sur disque pour l'intégration
- [x] `scripts/llm_probes/context_selector_probe.py` -- les 3 essais, `--dry-run` par défaut, `--run` facturé -- l'implémenteur écrit le script et ne lance que `--dry-run` ; la session principale lance les essais
- [x] `_bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md` -- encart daté des écarts ci-dessus ; notes sur 15.2 et 15.3 par `tickets.py note`

**Acceptance Criteria:**
- R1: WHEN `schema_overview()` is called, the system shall list narrative categories and system pages with counts computed from the data.
- R1: WHEN instructions contain a system term (« flag », « réputation », « test », « cut-scene »), the prompt shall require `schema_overview()` first and snippets rather than whole system pages.
- R1: WHEN the same tool call is run twice on the same GDD, the system shall return the same result in the same order.
- R1: WHEN `get_related` is called, the system shall not go deeper than `expansion_radius` (default 1).
- R1: WHEN a selection exceeds `max_tokens_target` (default 15000), the system shall keep it and record the estimate and the overrun in the trace.
- R1: WHEN a turn is sent, the system shall record usage under `context/select-context` without counting it as node generation.

## Implementation Notes

**Choix faits en codant (2026-12-23)**

- `create_selection_client` (dans `services/rlm_context_selector.py`) impose modèle économique, étiquette d'usage et absence de repli ; 15.3 n'a plus qu'à l'appeler.
- `tool_choice = "required"` et effort `low`, constants sur toute la boucle : le rejeu du raisonnement l'exige. Le budget restant va donc dans les sorties d'outils (`remaining`, `submit_now`).
- Un tour n'est envoyé que si son entrée prévue laisse au moins 1 500 tokens de réponse sous le plafond ; sa réponse est bornée par ce reste (8 000 au plus).
- La soumission valide n'est pas comptée dans les 50 appels ; une soumission hors schéma l'est et revient au modèle.
- Une fiche imposée garde le mode de l'auteur. Le modèle ne précise ses champs que si l'auteur l'a demandée en `excerpt`.
- `SelectedElement` porte aussi `id` ; la clé est l'id pour deux fiches homonymes du même type.
- Une réponse tronquée ou en échec lève `ToolTurnError` avec son usage : elle a été facturée et compte dans la trace.
- Exclusion : la fiche disparaît des outils et des relations. Son nom peut rester dans la prose d'une autre fiche.

**13 outils sur le vrai GDD local, sans LLM (poste chargé)**

- Comptes lus dans les données : 87 personnages, 69 lieux, 43 objets, 101 espèces, 33 communautés, 0 quête, 11 dialogues, 7 structures, 133 chapitres, 21 scènes ; 1 018 flags, 1 page Game Design, 1 Rappel du Core System, 30 systèmes de jeu. Total 1 555.
- Taille maximale relevée : 3 964 caractères pour une borne de 4 000. Définitions des 13 outils : 1 437 tokens ; premier tour complet : environ 2 800.
- Temps : 0 à 80 ms par appel, 200 à 450 ms pour une regex sur tout le GDD, 2,0 s pour un motif explosif (coupé). Index construit une fois par processus et par version du GDD : 4 à 8 s.
- Boucle jouée par un faux modèle sur ce GDD : 7 tours et 21 appels avant l'arrêt au plafond, `submit_now` annoncé un tour avant.

**Reste à faire par la session principale** : les 3 essais réels (`scripts/llm_probes/context_selector_probe.py --run`) et le jugement de pertinence.

### Essais réels du 2026-12-23 (`gpt-6-luna`, vrai GDD, 3 explorations, 0,0095 $ au total)

| Essai | Tours / outils | Tokens | Coût | Durée | Taille estimée (cible 15 000) | Repli |
|---|---|---|---|---|---|---|
| 1. Uresaïr reçoit L'Éthérée (2 hints) | 5 / 12 | 48 042 | 0,0027 $ | 20,9 s + index | 53 387 | non |
| 2. Marchand du Marché des Obeloi (sans hint) | 5 / 14 | 30 934 | 0,0020 $ | 17,4 s | 20 750 | non |
| 3. Voknir, test social, réputation, flag | 8 / 32 | 90 322 | 0,0048 $ | 31,2 s | 19 543 | non |

- **Essai 1, pertinent.** Hints gardés en `full` ; ajoutés en extrait : Nef Centrale (5 sections), Léviathan pétrifié, et l'espèce de chaque personnage (résumé seul). Le dépassement vient des deux fiches imposées entières.
- **Essai 2, pertinent.** Marché des Obeloi, Nécropole et Steppe des Éteignoirs (résumé, histoire, enjeux), Barvasinkul présent au marché, et Murmöl Taroûn, « marchand itinérant de curiosités théologiques », trouvé sans être nommé. Il est pris en `full` : un pari du modèle, discutable si l'auteur voulait un marchand anonyme.
- **Essai 3, pertinent.** `schema_overview` appelé en premier, comme demandé. Voknir (6 champs), Témoins des profondeurs (sa communauté, section Réputation), systèmes Réputation, Paliers de Réputation, Caractéristiques et Compétences, dialogue et scène existants, et deux flags réels, dont `Flag_perso_voknir_cercle_traceurs` (`PIÈGE_ACCEPTÉ` / `REFUSÉ`). Deux ids inventés, refusés par l'outil ; exploration poursuivie.
- **Objectif de 5 s non tenu** : 17 à 31 s, presque tout dans les tours du modèle (outils : moins de 60 ms chacun).
- **Taille** : la cible de 15 000 est dépassée d'environ 5 000 tokens sans hint. Tracé, non coupé, comme prévu.
- **Plafond** : l'essai 3 a consommé 90 % du budget de tokens ; une consigne plus large peut finir en repli.
- **Corrigé pendant les essais** : la durée tracée ne comptait pas l'indexation du GDD (essai 1 mesuré avant ce correctif). Script : `--trial N`, et arrêt de la série au premier repli. `regex`, importé directement, déclaré dans `requirements.txt`.

## Plan Change Log

## Review Triage Log

**Passe 1 (quick, 2026-12-23) : 5 medium, 3 low.**

| Remarque | Verdict | Suite | Preuve |
|---|---|---|---|
| Réponse coupée par le budget restant classée `llm_error` | medium | patch | `_turn` convertit tout `ToolTurnError` en `llm_error` ; plafond possible dès 1 500 tokens |
| `estimated_tokens` compte un extrait sans filtre comme une fiche entière | low | patch (documenté) | `_estimate` ne lit pas `mode` ; les règles statiques arrivent en 15.2, noté sur le ticket |
| Fiche imposée par nom et exclue par id ou alias : écartée sans refus | medium | patch | Le validateur compare des chaînes ; contredit la ligne « Exclusion » |
| `schema_overview` sans borne de taille | medium | patch | Seul outil de liste qui ne passe pas par `_fit` ; 3 282 caractères aujourd'hui |
| Index reconstruit pour chaque lecteur de pages système | medium | patch | Comparaison par identité et lecteur créé par défaut : argument rendu obligatoire, noté sur 15.3 |
| Cache de module `_corpus_cache` | low | rejeté | Même forme que `get_shared_truncator` ; le container est hors périmètre et un nouveau propriétaire ajouterait une surface publique |
| « Flag_perso_… » ne déclenche pas la consigne système | medium | patch | Reproduit : `\b` ne coupe pas avant `_` |
| `<|endoftext|>` fait lever le comptage de tokens | low | patch | Reproduit : `ValueError` de tiktoken, hors du repli |

## Design Notes

- **Soumission** : la boucle finit par un outil de contrôle `submit_selection` (schéma strict), en plus des 13 outils. Chaque retour d'outil indique appels et tokens restants, pour que le modèle soumette avant la limite.
- **Pas de coupe silencieuse** au-delà de `max_tokens_target` : `build_context_json` applique déjà le budget (15.3).
- **Regex** : module `regex`, déjà installé avec `tiktoken`, pour son `timeout` : un motif du modèle ne peut pas bloquer le serveur.
- **Pages système sélectionnées** : clés `game_design`, `flags`, `core_system`, `game_systems`. `build_context_json` ne sait pas encore les rendre : à noter sur 15.3.

Forme d'un élément :

```json
{"characters": {"Uresaïr": {"mode": "excerpt",
  "section_filters": {"include": ["sections.biographie"], "exclude": [], "reason": "…"},
  "justification": {"reason": "mentioned_explicitly", "proof": "…", "search_trace": ["search_bm25"]}}}}
```

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/core/llm tests/services/test_gdd_tools_provider.py tests/services/test_rlm_context_selector.py -q` -- expected: tout vert
- `npm run test:premerge` -- expected: tout vert

**Manual checks (if no CLI):**
- Lancer les 13 outils sur le vrai GDD local, sans LLM : comptes exacts, tailles bornées, temps relevés.
