---
title: 'Endpoint API /select-context'
type: feature
ticket: '3'
created: '2026-12-23'
status: done
baseline_revision: '059ae7d2de4e8caa02398a89df6c7f6bae4cdf8d'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
  - .claude/rules/backend_api.md
  - .claude/rules/llm.md
  - .claude/rules/field_classification.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R1

**Problem:** Le sélecteur (15.1) et le rendu par sections (15.2) existent, mais aucune route ne les enchaîne : rien ne permet d'obtenir, à partir d'une consigne, un contexte choisi et construit.

**Approach:** `POST /api/v1/context/select-context` contrôle droit et budget, lance la sélection, construit le contexte avec elle et rend sélection, contexte et trace. Un échec du modèle rend le contexte des seules fiches imposées, en HTTP 200.

**Écarts avec le ticket de janvier, tranchés ainsi :**

| Ticket ou note | Code actuel | Décision |
|---|---|---|
| Étendre `api/routers/context.py` | Découpé en `context_*.py` | Nouveau module `context_select.py`, monté avec les autres |
| `get_context_builder` « à créer » | Existe | Réutilisé ; seul `get_rlm_context_selector` s'ajoute |
| Aucun contrôle de dépense | Toute route qui appelle un modèle refuse l'invité (403) et vérifie le budget (429 `QUOTA_EXCEEDED`) | Même règle, avant tout appel. Pas de droit par dialogue : la requête ne vise aucun dialogue et n'y écrit rien |
| Pré-filtre de budget du middleware | Forfait au prix du modèle par défaut (Terra) | Route laissée hors du pré-filtre, comme les lots de scène. Contrôle dans la route, au prix de Luna, sur le plafond de l'exploration : 90 % d'entrée, 10 % de sortie |
| `build_context_json` rend tout | Il ignore flags, `game_design`, `core_system`, `game_systems` | Rendus par le nouveau service, en catégories ajoutées après `build_context_json`, qui n'apprend rien de nouveau. Un flag sort entier. Une page sort avec ses sections choisies, sinon `Nom` et résumé (à défaut, première section) ; entière seulement si l'auteur l'impose en `full` |
| Fiches cherchées par nom | Un homonyme a son id pour clé | Un id de page est cherché par id ; un nom, comme avant |
| `trace.estimated_tokens` | Estimation | Remplacé par `context_tokens`, compté sur le contexte rendu ; `over_target_tokens` en découle |
| — | `ContextBuilder` est partagé et garde le « dialogue précédent » d'une autre génération | Retiré du contexte rendu : il viendrait d'une autre scène |
| — | Aucune limite de durée ; nginx et gunicorn coupent à 300 s | 120 s au plus d'exploration, puis repli `time_limit` |

**Une recherche par scène.** `selected_elements` suffit à tout reconstruire : id, mode et sections définitives de chaque fiche, imposées comprises. Le service sépare donc la sélection (payante) du rendu (gratuit, sans modèle) : une story suivante pourra ranger la sélection avec la fiche de scène et refaire le contexte à chaque réplique. Rien n'est stocké ici ; noté sur 15.4.

**Décisions de l'utilisateur (2026-12-23) :**
- **Fiches imposées sans mode précisé : extrait complété.** Les champs habituels de l'extrait, toujours présents, plus les sections que le modèle juge utiles à la scène. Uresaïr + L'Éthérée : 3 467 tokens en extrait seul, environ 7 600 avec relations et arc, 45 600 entières. `hints_mode: full` reste honoré ; une très longue section choisie par le modèle peut encore faire dépasser la cible, c'est tracé.
- **Plafond d'une exploration : 150 000 tokens** au lieu de 100 000. L'essai Voknir de 15.1 a fini à 90 322, un tour de plus coûte environ 18 000, et un repli jette une recherche déjà payée. Coût maximal : 0,021 $ au lieu de 0,014 $.
- **Mesures facturées : 24 explorations sur `gpt-6-luna`, arrêt dur à 0,40 $**, selon le « Protocole de mesure ». Un essai de plus se redemande. Une erreur de mémoire du poste invalide l'essai sans compter contre le réglage. Relevés bruts par essai dans ce plan.

## Boundaries & Constraints

**Always:** Sans sélection automatique, `build_context_json` rend exactement le même contexte qu'avant. Sélecteur construit par `create_selection_client` (Luna, sans repli de modèle). Un seul `GddSystemPagesReader`, dans le container. Travail bloquant hors de la boucle asyncio. Un dépassement de la cible est tracé, jamais coupé.

**Never:** Interface, appel de la route par le front, stockage de la sélection (15.4 et suivantes) ; aucune génération actuelle ne passe par le sélecteur. Aucun appel LLM facturé hors du protocole de mesure approuvé.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R1 | Réussite | Consigne, écrivain | 200 : `selected_elements`, `context`, `trace` | — |
| R1 | Repli | Pas de clé, erreur du modèle, limite d'appels, de tokens ou de durée | 200 : fiches imposées seules, contexte construit avec elles, `trace.fallback_reason` | Sans fiche imposée : contexte vide |
| R1 | Budget atteint | Quota dépassé par l'estimation | Aucun appel | 429 `QUOTA_EXCEEDED` |
| R1 | Invité ou sans session | — | Aucun appel | 403 ; 401 |
| R1 | Requête invalide | Consigne absente ou vide | Aucun appel | 422, champ nommé |
| R1 | Fiche imposée et exclue | Par nom, alias ou id | Aucun appel | 422, fiches nommées |
| R1 | Pages système | Flag et système choisis | Présents dans `context`, comptés | — |
| R1 | Homonymes | Deux fiches du même type et du même nom | Les deux rendues, chacune avec ses sections | — |
| R1 | Échec du rendu | Exception hors du modèle | — | 500 générique, détail dans les logs |

</frozen-after-approval>

## Code Map

- `services/rlm_context_selector.py` -- `_Exploration._hints` (défaut `full` à changer), `_merge` (précise déjà un hint `excerpt`), `_estimate` (à retirer), `_REASONING_EFFORT`, `MAX_EXPLORATION_TOKENS`, `context_build_selection` (écarte les pages système), prompt.
- `services/gdd_tools_provider.py` -- `resolve(id)`, `text(entry, path)`, `SYSTEM_TYPES`, `TYPE_LABELS` ; corpus en cache par identité des listes : à réutiliser pour rendre les pages système.
- `core/context/context_builder.py` -- `build_context_json` ne change pas ; `_element_repository` est remplacé à chaque rechargement du GDD, à lire à chaque requête. `_context_field_manager.resolve_fields_for_element(..., "excerpt")` donne les champs de l'extrait.
- `services/context_construction_service.py` -- dédoublonnage par nom canonique (≈ l. 400) ; section « Dialogue précédent ».
- `services/element_resolver.py:171` -- `resolve_element_data`, par nom seulement.
- `services/context_token_reconciler.py` -- recompte exact après ajout ou retrait de sections.
- `services/context_serializer/context_serializer.py:182` -- tags XML par catégorie ; inconnue ⇒ `<category>` anonyme.
- `api/routers/graph_scene_review.py` -- modèle de route payante (invité, 429) ; `api/dependencies.py:245` `require_non_guest`. `ValidationException` = 422.
- `api/main.py:826`, `tests/api/test_context_router_inventory.py` -- montage et inventaire des routes.
- `tests/services/test_rlm_context_selector.py` -- `ScriptedClient` et mini-GDD, à partager avec les tests d'API. `tests/services/test_context_section_filters.py` + `context_reference.json` -- preuve de non-régression.

## Tasks & Acceptance

**Execution:**
- [x] `services/element_resolver.py`, `services/context_construction_service.py` -- un id de page cherché par id ; dédoublonnage par id de page, à défaut par nom -- homonymes, sans effet sur les noms
- [x] `services/rlm_context_selector.py`, `api/schemas/context.py` -- extrait complété par défaut, plafond de 150 000 tokens, limite de durée, `context_tokens`, `_estimate` retiré
- [x] `services/selected_context_service.py` -- sélection puis rendu, en deux fonctions séparées ; champs de l'extrait ajoutés aux sections des fiches imposées ; pages système ; dialogue précédent retiré ; compte exact
- [x] `services/context_serializer/context_serializer.py` -- tags des quatre catégories système
- [x] `api/container.py`, `api/dependencies.py` -- lecteur unique ; `get_rlm_context_selector`, client fermé en fin de requête
- [x] `api/routers/context_select.py`, `api/main.py` -- la route
- [x] `tests/services/`, `tests/api/` -- chaque ligne de la matrice ; sélecteur réel sur mini-GDD, modèle joué
- [x] `scripts/llm_probes/context_selector_probe.py` -- réglages comparés, ordre entrelacé, plafond dur, taille rendue, sortie anonyme pour juger ; `--dry-run` par défaut. `service_tier` posé par la sonde seule
- [x] Mesures par la session principale, puis réglage retenu dans `services/rlm_context_selector.py`
- [x] `adr-005-rlm-context-selector.md`, `docs/api/api-contracts-api.md`, `.claude/rules/llm.md` ; notes sur 15.4 et 15.6 par `tickets.py note`

**Acceptance Criteria:**
- R1: WHEN `build_context_json` is called with names, the system shall return the reference output recorded before this story, on the mini-GDD and on a sample of the real GDD.
- R1: WHEN `selected_elements` of a response is parsed back from JSON and rendered, the system shall return the same context without any LLM call.
- R1: WHEN two requests follow each other on an unchanged GDD, the system shall build the GDD index once.
- R1: WHEN the response is returned, `trace.context_tokens` shall equal the token total of `context`.
- R1: WHEN the request is refused (401, 403, 422, 429), the system shall send no LLM turn.

## Implementation Notes

- Tout extrait reçoit ses sections écrites, imposé ou choisi par le modèle. Sans elles, le rendu passait par le cache précompilé, qui relit un extrait sans le résumé que le premier rendu contient (vrai GDD, défaut antérieur, visible aussi sur `059ae7d2d`) : le contexte refait différait du premier.
- Cache précompilé : `save_variant` gardait les variantes d'un homonyme, ou d'une version antérieure de la fiche, sous la nouvelle empreinte ; il les jette désormais.
- La limite de durée interrompt le tour en cours ; ce tour est inscrit à l'usage, `success=False`, avec son entrée estimée (sortie inconnue), et compte dans le budget et dans la trace.
- Vrai GDD, sans modèle : 12 sélections tirées au sort, relues de leur JSON, rendent le même contexte ; aucune page système sans contenu.

**Preuve sur le vrai GDD (AC1, 2026-12-23).** 1 452 empreintes de `build_context_json` par nom (8 catégories, `full` et `excerpt`, 3 organisations, avec et sans type de dialogue ; JSON, texte et XML), dans deux copies isolées du code d'avant (`059ae7d2d`) et d'après : 0 différence cache vide, 0 différence cache plein. Sur le code d'avant seul, cache vide et cache plein diffèrent déjà dans 193 cas : c'est le défaut antérieur ci-dessus.

**Mesures (2026-12-23, soir, `gpt-6-luna`, 24 essais, 0,122 $ sur 0,40 $ permis).** Aucune erreur de mémoire du poste, aucun essai invalidé ni relancé. Palier servi : `fast` sur les 8 essais Fast, `default` sur les 16 autres. « Contexte » est compté avant le correctif du rendu des flags (relations nommées, `ID` retiré).

| Consigne | Passage | Réglage | Durée (s) | Tours | Tokens | Coût ($) | Contexte (tokens) | Fiches | Attendus | Hors sujet | Repli | Liste |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| avec fiches imposées | 1 | low | 17,6 | 4 | 34 606 | 0,0023 | 17 561 | 4 | 1/2 (manque Léviathan pétrifié) | 0 | — | L04 |
| avec fiches imposées | 1 | low+fast | 7,9 | 3 | 17 941 | 0,0038 | 17 760 | 4 | 2/2 | 0 | — | L12 |
| avec fiches imposées | 1 | none | 19,7 | 6 | 62 952 | 0,0036 | 19 679 | 6 | 2/2 | 0 | — | L18 |
| avec fiches imposées | 2 | low | 20,5 | 5 | 51 807 | 0,0029 | 14 351 | 4 | 1/2 (manque Léviathan pétrifié) | 0 | — | L11 |
| avec fiches imposées | 2 | low+fast | 10,3 | 4 | 30 524 | 0,0037 | 10 578 | 4 | 2/2 | 0 | — | L20 |
| avec fiches imposées | 2 | none | 17,7 | 7 | 53 933 | 0,0022 | 8 457 | 4 | 2/2 | 0 | — | L15 |
| sans fiche imposée | 1 | low | 23,8 | 7 | 67 929 | 0,0039 | 26 517 | 7 | 2/2 | 1 | — | L06 |
| sans fiche imposée | 1 | low+fast | 19,5 | 7 | 60 603 | 0,0063 | 22 189 | 6 | 2/2 | 0 | — | L21 |
| sans fiche imposée | 1 | none | 19,9 | 6 | 53 437 | 0,0035 | 22 709 | 5 | 2/2 | 0 | — | L13 |
| sans fiche imposée | 2 | low | 30,7 | 9 | 94 214 | 0,0041 | 22 711 | 7 | 2/2 | 2 | — | L05 |
| sans fiche imposée | 2 | low+fast | 16,1 | 6 | 48 050 | 0,0057 | 18 067 | 5 | 2/2 | 0 | — | L08 |
| sans fiche imposée | 2 | none | 24,9 | 6 | 55 019 | 0,0034 | 26 227 | 8 | 2/2 | 0 | — | L17 |
| termes système | 1 | low | 20,8 | 7 | 65 822 | 0,0035 | 12 104 | 6 | 5/5 | 0 | — | L24 |
| termes système | 1 | low+fast | 15,0 | 6 | 47 319 | 0,0059 | 9 782 | 5 | 4/5 (manque Réputation) | 0 | — | L23 |
| termes système | 1 | none | 28,0 | 7 | 91 029 | 0,0055 | 16 185 | 8 | 5/5 | 0 | — | L19 |
| termes système | 2 | low | 21,9 | 6 | 46 567 | 0,0028 | 10 462 | 5 | 4/5 (manque Caractéristiques et Compétences) | 0 | — | L03 |
| termes système | 2 | low+fast | 17,1 | 6 | 51 433 | 0,0063 | 8 699 | 6 | 4/5 (manque Réputation) | 0 | — | L09 |
| termes système | 2 | none | 25,4 | 9 | 124 495 | 0,0050 | 0 | 0 | 0/5 | 0 | token_limit | L10 |
| large | 1 | low | 33,4 | 8 | 116 993 | 0,0063 | 40 806 | 16 | 7/8 (manque Réputation) | 0 | — | L22 |
| large | 1 | low+fast | 24,5 | 7 | 90 345 | 0,0102 | 36 411 | 13 | 8/8 | 0 | — | L16 |
| large | 1 | none | 36,5 | 7 | 118 678 | 0,0072 | 26 653 | 18 | 8/8 | 0 | — | L07 |
| large | 2 | low | 41,9 | 8 | 130 196 | 0,0069 | 28 777 | 16 | 8/8 | 0 | — | L01 |
| large | 2 | low+fast | 28,3 | 7 | 95 308 | 0,0116 | 35 628 | 15 | 8/8 | 0 | — | L02 |
| large | 2 | none | 27,5 | 8 | 117 996 | 0,0055 | 0 | 0 | 0/8 | 0 | token_limit | L14 |

| Réglage | Durée médiane | La plus longue | Coût moyen | Attendus | Hors sujet | Replis | Verdict |
|---|---|---|---|---|---|---|---|
| `low` | 22,9 s | 41,9 s | 0,0041 $ | 30/34 | 3 | 0 | référence |
| `none` | 25,1 s | 36,5 s | 0,0045 $ | 21/34 | 0 | 2 | écarté : plus lent, deux replis |
| `low` + Fast | 16,6 s | 28,3 s | 0,0067 $ | 32/34 | 0 | 0 | **retenu** : −27 %, aucune condition manquée |

- Hors sujet, jugé sur les listes anonymes avant d'ouvrir la clé : Urnes rituelles de Kheridhen et Cen’Doei (L05), Cendres parlantes (L06), sans lien avec la consigne dans leur texte. Les autres fiches douteuses citent ses personnages, lieux ou règles.
- Limites : 8 essais par réglage, et le seuil de 25 % est passé de peu. Fast a aussi fait moins de tours, ce que le palier n'explique pas : une part du gain est du hasard. Fast est plus rapide que `low` dans les 8 paires. L'écart de pertinence ne dit rien : c'est le même modèle au même effort.
- Plafond : la consigne large a pris 130 196 tokens en `low` ; à 100 000, les trois essais aboutis sans Fast auraient fini en repli.
- Objectif de 5 s de l'ADR : hors d'atteinte avec ces réglages.
- Application : `RLMContextSelector.SERVICE_TIER`, `fast_rate` dans `config/llm_pricing.json`, palier servi inscrit à l'usage (`service_tier`) et prix double seulement s'il est `fast`. Contrôle de budget au prix Fast (0,042 $).

**API locale, clé vidée (2026-12-23).** 401 sans session, 403 invité, 200 en repli `tools_unsupported` : deux fiches imposées 3 625 tokens, `full` 33 224, système et flag imposés 438, sans fiche 0 ; 422 consigne vide, 422 imposée et exclue. Serveur arrêté.

## Plan Change Log

## Review Triage Log

| Constat (relecture `quick`, 2026-12-23) | Verdict | Suite | Preuve |
|---|---|---|---|
| Flags rendus avec « (n page(s) hors catalogue) » et `ID` | medium | patch | `GDDToolsProvider.text` écrit ce texte pour le modèle ; 809 flags réels ont un `Actes liés` hors corpus. Relations nommées par l'index global, inconnues retirées, propriétés de production exclues. |
| Tour coupé à 120 s inscrit à 0 token | medium | patch | `CancelledError` échappait au `except Exception` de `run_tool_turn` ; contraire à la décision de l'auteur sur les générations interrompues. Entrée estimée inscrite et comptée. |
| La sonde perd un essai payé si le rendu échoue ensuite | medium | patch | Le relevé n'était écrit qu'après le rendu. Il l'est toujours, avec la dépense engagée. |
| Page retirée du GDD pendant la recherche : 500 | low | patch | `resolve` sans garde dans `_settle_excerpts`, alors que le rendu omet une fiche absente. |
| Homonymes en UUID dans les listes anonymes | low | patch | 30 noms de flags en double ; aucun dans les 24 essais jugés. |
| Pas de preuve sur le vrai GDD pour AC1 | false | — | Comparaison faite par la session principale : 1 452 empreintes, voir Implementation Notes. |

## Design Notes

**Pas de découpage** : une seule livraison utile, la route. Les mesures ne changent qu'une constante.

**Protocole de mesure (3 réglages × 4 consignes × 2 passages = 24)**
- Réglages : `low` (actuel) ; `none` ; `low` + Fast mode (`service_tier: "fast"`). Documentation OpenAI lue le 2026-12-23 : Fast coûte le double (0,20 $ / 1,00 $ par million), aucun gain ni engagement de latence publié pour Luna, rétrogradation possible en `default` ; `none` accepté par Luna, sans mention de son effet sur les appels d'outils.
- Consignes : les trois de 15.1, plus une large, pour le plafond : « Dans les Plis d'ossements, Yul Esh'Maradel confronte Voknir devant Thyra Neth'Kelem au sujet de son bannissement ; Valkazer Reitar arbitre au nom des Témoins des profondeurs. Prévois un test social par camp, l'effet sur la réputation et les flags à poser selon l'issue. »
- Les trois réglages se suivent sur chaque consigne, dans un ordre qui tourne : l'heure et la charge du service pèsent autant sur chacun. Le temps est passé chez OpenAI, le poste n'a pas à être au repos.
- Pertinence, grille fixée avant les essais. Attendus : (1) Nef Centrale, Léviathan pétrifié ; (2) Le Marché des Obeloi, un lieu des Éteignoirs ; (3) Voknir, Témoins des profondeurs, système Réputation, Caractéristiques et Compétences ou Core System, un `Flag_perso_voknir_*` ; (4) Yul, Voknir, Thyra, Valkazer, Plis d'ossements, Témoins des profondeurs, Réputation, un flag de l'intrigue. Puis fiches hors sujet, jugées sur des listes sans le nom du réglage.
- **Adoption** : durée médiane réduite d'au moins 25 % face à `low`, aucun repli de plus, pas un attendu de moins au total, pas plus d'une fiche hors sujet de plus par essai en moyenne. Si `none` et Fast passent tous deux : `none`, gratuit. Un réglage dont deux essais finissent en repli s'arrête. Adopter Fast demande aussi de compter son prix double dans l'usage.
- Relevés : durée, tours, tokens, coût, taille rendue, repli, palier réellement servi.

## Verification

**Conditions :** `OPENAI_API_KEY` vidée pour tout test, script ou serveur (sinon la clé du dépôt principal est héritée et facturée). L'implémenteur écrit la sonde et ne lance que `--dry-run` ; les 24 essais, les empreintes du vrai GDD et l'API locale reviennent à la session principale. Une suite de tests à la fois, au premier plan. Une erreur de mémoire du poste (`MemoryError`, `fork: File too large`) se relance, elle ne vient pas du code.

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services tests/api/test_select_context.py tests/api/test_context_router_inventory.py -q` -- expected: tout vert
- `npm run test:premerge` -- expected: tout vert

**Manual checks (if no CLI):**
- API locale avec `OPENAI_API_KEY` vidée : 200 en repli avec et sans fiche imposée, 403 invité, 422, puis arrêt du serveur.
- Vrai GDD, sans modèle : empreintes de `build_context_json` avant et après, identiques.
