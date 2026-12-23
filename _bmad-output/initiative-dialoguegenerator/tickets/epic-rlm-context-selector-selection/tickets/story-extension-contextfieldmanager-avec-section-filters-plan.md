---
title: 'Extension ContextFieldManager avec section_filters'
type: feature
ticket: '2'
created: '2026-12-23'
status: done
baseline_revision: 'f9739638ec5113288c872ed4df1e8804c89a513f'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
  - .claude/rules/field_classification.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R1

**Problem:** Le sélecteur de la 15.1 choisit des sections précises d'une fiche (`section_filters`), mais `build_context_json` ne sait pas les lire : une fiche sort entière ou en extrait standard.

**Approach:** `ContextFieldManager` combine les règles de `context_config.json` et les filtres d'une fiche ; `build_context_json` reçoit ces filtres fiche par fiche, comme il reçoit déjà les modes. Sans filtre, rien ne change.

**Écarts avec le ticket de janvier, tranchés ainsi :**

| Ticket ou note | Constat (code et vrai GDD, 2026-12-23) | Décision |
|---|---|---|
| « None ou vide = règles statiques » contre « include vide = tous sauf exclude » | Les deux se concilient par le mode | Rien dans `include` ni `exclude` = comme `None`. `exclude` seul = champs du mode moins `exclude` : toute la fiche en `full`, l'extrait standard en `excerpt`. Retirer un champ ne fait donc jamais grossir un extrait (Uresaïr : 1 900 tokens en extrait, 33 200 entier) |
| Règles statiques d'abord, puis filtre | Elles ne couvrent que 700 des 6 245 sections des cinq types configurés ; croiser les deux viderait presque tout choix du modèle | **Une section incluse hors des règles statiques est gardée** : `include` remplace la liste de champs du mode |
| « Règles statiques préservées » | — | Restent actives sur chaque champ : `Nom` toujours présent, `condition_flag`, libellés, propriétés de production écartées |
| `Relations.Akthar` | N'existe pas | Chemins réels `sections.<slug>`, `values.<champ>` |
| `filter_fields_by_section_filters` suffit | Le validateur ne connaît que 5 types : tout champ d'un chapitre, d'une scène, d'un dialogue ou d'une structure est refusé, et la fiche disparaît sans message | Un champ filtré se vérifie sur la fiche elle-même, pas sur son type |
| — | Ces mêmes 172 fiches, choisies en `excerpt` sans filtre, disparaissent aussi (aucune règle statique) | `Nom` + résumé (132 fiches en ont un), sinon la fiche entière. L'API actuelle n'offre l'extrait que pour les 5 autres types : aucune génération ne change |
| — | Le cache précompilé ne tient pas compte des filtres : il rendrait la fiche non filtrée | Ni lu ni écrit pour une fiche filtrée |

**Dépassement des 15 000 tokens :** cette story ne le règle pas seule. Une fiche imposée est en `full` par défaut (décision de 15.1), sans filtre : Uresaïr et L'Éthérée font toujours 45 600 tokens au rendu, contre 3 500 en extrait. Ce qui change : une fiche imposée en `excerpt`, ou choisie par le modèle, ne sort plus qu'avec ses sections retenues. Le mode par défaut des fiches imposées se décide en 15.3 ; noté sur son ticket avec ces chiffres.

**`trace.estimated_tokens` :** reste une borne haute ici. En 15.3, le contexte est construit juste après la sélection ; son compte exact remplacera l'estimation, plutôt qu'un second calcul approché dans le sélecteur.

## Boundaries & Constraints

**Always:** Sans `section_filters`, `build_context_json` rend le même résultat qu'avant pour les cinq types, dans les deux modes et les trois organisations. Une fiche sélectionnée qui a du contenu ne disparaît jamais à cause d'un filtre. Aucun appel LLM.

**Never:** Endpoint, `api/dependencies.py`, container, rendu des flags et systèmes de jeu, mode par défaut des fiches imposées (15.3) ; `field_filters` par relation (phase 2) ; interface (15.4, 15.5). Pas de changement de `context_config.json`, ni du contenu ou du format du cache précompilé.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R1 | Aucun filtre | `None`, ou `include` et `exclude` vides | Identique à aujourd'hui | — |
| R1 | Include en extrait | `["sections.histoire"]`, hors règles statiques | `Nom` + cette section, entière | — |
| R1 | Include en full | Même filtre | `Nom` + cette section | — |
| R1 | Exclude seul, extrait | `["sections.re_sume__de_la_fiche"]` | Extrait standard sans le résumé | — |
| R1 | Exclude seul, full | Même filtre | Toute la fiche sans le résumé | — |
| R1 | Champ dans les deux listes | — | `exclude` l'emporte | — |
| R1 | `Nom` exclu | — | `Nom` gardé | — |
| R1 | Type sans règles | Chapitre, `include` d'une de ses sections | `Nom` + la section | — |
| R1 | Type sans règles, `excerpt` sans filtre | Chapitre avec ou sans résumé | `Nom` + résumé ; sinon fiche entière | — |
| R1 | Filtre périmé | Aucun champ d'`include` n'a de contenu | Champs du mode moins `exclude` | Warning |
| R1 | Champ conditionnel | `include` d'un champ `include_dialogue_type`, option coupée | Champ absent | — |

</frozen-after-approval>

## Code Map

- `services/context_field_manager.py` -- `resolve_fields_for_element` (extrait, replis `_EXCERPT_FALLBACK_PATHS`, `_discover_summary_section_paths`) ; `filter_fields_by_condition_flags` mêle validation par type et `condition_flag` : isoler la seconde partie pour les champs vérifiés sur la fiche.
- `services/context_construction_service.py` -- `build_context_core` : mode par fiche cherché par nom demandé puis canonique, à imiter ; branche `full` sans champs = `None` ; appels du cache (`try_load_cached_context_item`, `persist_context_item_variant`) ; `extract_all_fields` imbriquée dans `_build_context_item`, à sortir pour la réutiliser.
- `core/context/context_builder.py:940` -- façade `build_context_json`, sous verrou : passer le paramètre.
- `services/context_field_validator.py`, `services/context_field_detector.py` -- `ELEMENT_TYPE_TO_ATTR` : 5 types ; ne pas modifier.
- `services/context_organizer.py` -- écarte déjà les propriétés de production (déduplicateur) ; ne pas modifier.
- `services/gdd_context_precompile.py` -- la variante `excerpt` d'un chapitre contient la fiche entière : ne pas la lire ; ne pas modifier.
- `services/rlm_context_selector.py`, `api/schemas/context.py` -- `SectionFilters`, `_SubmittedElement` et le prompt disent « vide = tous » : à aligner. `_filters` rend déjà `None` sans chemin.
- `services/gdd_tools_provider.py` -- `SYSTEM_TYPES` : types que `build_context_json` ne rend pas encore.
- `api/schemas/dialogue.py:78-115` -- seule source actuelle des modes `excerpt` : 5 types.

## Tasks & Acceptance

**Execution:**
- [x] `tests/fixtures/`, `tests/services/test_context_section_filters.py` -- **avant tout changement de code** : mini-GDD des cinq types et rendu de référence produit par le code de départ -- preuve de non-régression
- [x] `services/context_field_manager.py` -- `filter_fields_by_section_filters(element_type, fields_to_include, section_filters)`, puis `resolve_fields_for_element(..., section_filters=None)` ; types sans règles -- règles de la matrice
- [x] `services/context_construction_service.py` -- paramètre `section_filters` (type → nom → filtres), recherche par nom demandé puis canonique, cache contourné -- intégration
- [x] `core/context/context_builder.py` -- même paramètre
- [x] `services/rlm_context_selector.py` -- fonction qui tire d'une sélection les fiches, modes et filtres attendus par `build_context_json`, pages système laissées de côté ; textes « vide = champs habituels du mode » -- pont que 15.3 appellera
- [x] `api/schemas/context.py` -- documentation de `SectionFilters`
- [x] `tests/services/` -- chaque ligne de la matrice ; cache ni lu ni écrit ; intégration sélection → contexte
- [x] `adr-005-rlm-context-selector.md`, `.claude/rules/field_classification.md` -- sémantique des filtres ; notes sur 15.3 par `tickets.py note`

**Acceptance Criteria:**
- R1: WHEN `build_context_json` is called without `section_filters`, the system shall return the reference output recorded from the baseline code.
- R1: WHEN a `ContextSelectionResult` is converted and passed to `build_context_json`, the system shall render each narrative element with its own mode and filters.
- R1: WHEN two elements of the same type carry different filters, the system shall apply each filter to its own element only.
- R1: WHEN an element is filtered, the system shall neither read nor write its precompiled variant.

## Implementation Notes

- Contenu d'un champ filtré = ce que l'organizer rendra : une propriété de production, une section réduite à une image ou une relation inconnue ne comptent pas. Un `include` qui n'a que cela est donc périmé ; un `include` entièrement annulé par `exclude` ne l'est pas et ne laisse que `Nom`.
- Un chemin de groupe (`sections`) vaut pour ses champs ; `sections._general.<slug>` (sélecteur de champs) vaut `sections.<slug>`.
- Organisation « minimal » : toute fiche à `include` se rend en « default », filtre périmé compris, sinon l'organizer retirerait les sections choisies. `exclude` seul garde le tri de « minimal ».
- Un filtre `full` sans effet rend la fiche entière (`None`) : `_ORGANIZE_JSON_CACHE` n'a pas les libellés dans sa clé, la même liste de champs avec d'autres libellés ressortirait ensuite pour la fiche non filtrée.
- Seul changement sans filtre : l'`excerpt` d'un type sans règles (`Nom` et résumé, sinon fiche entière), qui ne passe plus par le cache précompilé, où sa variante est la fiche entière.
- Un chemin soumis dans les deux listes reste dans `exclude` (`_filters`), qui l'emporte au rendu.
- Conversion d'une sélection : `context_build_selection` (`services/rlm_context_selector.py`).
- `extract_all_fields` est sorti de `_build_context_item` : `list_field_paths` (`services/context_field_manager.py`), même comportement.

## Plan Change Log

## Review Triage Log

**Passe 1 (quick, 2026-12-23) : 3 medium, 5 low.**

| Remarque | Verdict | Suite | Preuve |
|---|---|---|---|
| « minimal » : un `include` écrit `sections._general.<slug>` perd ses sections | low | patch | `keeps_only_included` compare les chemins réels aux chemins bruts ; le sélecteur n'émet que `sections.<slug>` |
| « minimal » + `full` : un `include` qui couvre toute la fiche perd ses sections | medium | patch | La résolution rend `None`, donc `keeps_only_included([])` est faux ; même correction : tout `include` se rend en « default » |
| `_filters` donne la priorité à `include` sur `exclude` | medium | patch | Contredit la matrice (« `exclude` l'emporte ») pour toute vraie sélection |
| `include` entièrement annulé par `exclude` : fiche entière et avertissement « périmé » | medium | patch | L'exclusion passe avant le test de contenu. Seule lecture de la matrice : `Nom` seul |
| `exclude` seul en `full`, option de dialogue coupée : champs de voix retirés | low | rejeté | C'est la règle figée (« `condition_flag` actif sur chaque champ ») et le sens de l'option ; elle est active par défaut |
| `field_configs` sans champ rempli + `exclude` : fiche entière | low | patch | `or None` confond « aucun champ choisi » et « aucun champ rempli » |
| `estimated_tokens` n'est plus une borne haute pour un `include` sans texte à rendre | low | patch (documenté) | `_estimate` ne compte que `include` ; remplacé par le compte exact en 15.3 |
| Homonymes du même type perdus par `context_build_selection` | low | rejeté | Aucun homonyme dans les dix catégories du vrai GDD (mesuré, chapitres et scènes compris) ; résolution par id déjà notée sur 15.3 |

## Design Notes

- **Risque relevé de `low` à `medium`** : `build_context_json` sert toutes les générations ; une erreur ici se verrait partout.
- `section_filters` reprend la forme d'`element_modes`, sans nouvelle structure :

```python
build_context_json(
    selected_elements={"characters": ["Uresaïr"]},
    element_modes={"characters": {"Uresaïr": "excerpt"}},
    section_filters={"characters": {"Uresaïr": SectionFilters(include=["sections.histoire"])}},
    ...)
```

- **Pas de coupe des sections incluses** : le rendu JSON ne tronque déjà aucun extrait (les longueurs de `context_config.json` ne servent qu'au rendu texte) ; le budget global reste à l'allocateur existant.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_context_section_filters.py tests/services/test_context_field_manager.py tests/services/test_rlm_context_selector.py tests/test_context_builder.py -q` -- expected: tout vert
- `npm run test:premerge` -- expected: tout vert

**Manual checks (if no CLI):**
- Vrai GDD, sans LLM : empreinte du rendu d'un échantillon des cinq types (2 modes × 3 organisations), prise avant et après ; égalité attendue. Tailles d'Uresaïr et de L'Éthérée filtrés sur quelques sections, relevées ci-dessous.

**Relevé (2026-12-23, vrai GDD, sans LLM)**
- Rendu sans filtre : 2 586 empreintes (toutes les fiches des cinq types hors cache, 2 modes × 3 organisations ; un douzième avec cache vide, cache plein et option de dialogue coupée ; personnages avec champs choisis), identiques avant et après.
- Chaque champ rempli de chaque fiche (neuf types) demandé seul en `include`, dans les deux modes : 36 324 rendus, aucune fiche perdue. Seuls absents : trois champs dont le texte est déjà celui du `Nom`.
- Contre-mesure de la session principale : 64 rendus du vrai GDD (8 fiches par type, 2 modes × 3 organisations, option de dialogue active puis coupée, plus les quatre types sans règles en `full`), enregistrés avant tout changement de code et rejoués après : identiques. Le rendu de référence du mini-GDD, rejoué sur le code extrait de `f9739638e`, est identique aussi. Les 64 rendus ont été rejoués une fois de plus après les correctifs de la revue : identiques. Après ces correctifs aussi : les 2 586 empreintes sont identiques, le balayage des champs a été rejoué sur une fiche sur huit (4 496 rendus, aucune fiche perdue) et les tailles ci-dessous sont inchangées.
- Tailles en tokens (`metadata.totalTokens`, hors cache, organisation narrative) ; « filtrée » = `include` du résumé, de la voix, du registre de langage, des relations et de l'arc au début du jeu :

| Fiche | `full` | `excerpt` | filtrée |
|---|---|---|---|
| Uresaïr | 33 224 | 1 871 | 4 688 |
| L'Éthérée | 12 398 | 1 618 | 1 740 |
| Les deux | 45 600 | 3 467 | 6 406 |
