---
description: >-
  Classification champs GDD — métadonnées vs contexte narratif (Introduction/sections),
  champs essentiels ESSENTIAL_* / MINIMAL_FIELDS. Apply when editing context_field_detector,
  context_organizer, context_construction_service, ContextFieldSelector, contextConfigStore,
  or config API/schemas for GDD field tabs and essential-field UI.
paths:
  - "core/context/**"
  - "services/context_*.py"
  - "frontend/src/components/context/**"
  - "frontend/src/components/generation/ContextField*.tsx"
  - "frontend/src/store/contextConfigStore.ts"
  - "frontend/src/store/utils/contextConfigSettings.ts"
  - "frontend/src/utils/contextFields.ts"
  - "services/{gdd_sections_split,gdd_context_precompile,selected_context_service,scene_search_context}.py"
  - "services/context_serializer/**"
---
# Classification des champs GDD

## Deux critères distincts

### 1. Métadonnées vs Contexte narratif (`is_metadata`)

- **Export classique** : métadonnées = clés **avant "Introduction"** ; contexte = "Introduction" et la suite.
- **Fiches shard Notion** (racine avec `sections`) : métadonnées = clés **avant `sections`** ; `sections` et descendants = contexte.

Détection : `_is_metadata_field()` utilise d’abord `Introduction` si présent, sinon `sections`, sinon l’heuristique historique sans ces clés.

### Nom d'une section

Une section vit sur la fiche sous `sections.<slug>` ; le sélecteur de champs et les réglages enregistrés la nomment `sections._general.<slug>` (`VIRTUAL_SECTION_PREFIX`, `services/gdd_sections_split.py`), résolu par `extract_gdd_field_value`. Le bloc unique `sections._general` d'un ancien export, que le serveur redécoupait à la lecture, n'est plus lu depuis le 2026-12-26 : aucune des 3 870 fiches ne le porte.

### 2. Champs essentiels (`is_essential`)

- **Contexte narratif** : Définis dans `context_organizer.ESSENTIAL_CONTEXT_FIELDS`
- **Métadonnées** : Définis dans `context_organizer.ESSENTIAL_METADATA_FIELDS`

## Usage

- `is_metadata` : Filtrage onglets (Métadonnées vs Contexte)
- `is_essential` : Indicateur "champ essentiel" (★) et boutons de sélection
- Front : `utils/contextFields.ts` dit quels champs sont essentiels et lesquels partent (`sentFieldConfigs`, les choisis plus les essentiels) ; `store/contextConfigStore.ts` porte la sélection, `store/utils/contextConfigSettings.ts` ce que le compte en garde, ses défauts et la reprise d'une copie locale.

## Ce qui n'entre jamais dans le prompt

- **Propriétés de production** (`values.Actes effectifs`, `Date de création`, `Slug`, `Niveau d’IA`, `Référence visuelle`…) : liste `_ADMIN_VALUE_KEYS` de `services/context_serializer/deduplicator.py`. Une nouvelle propriété Notion de suivi s'y ajoute.
- **Balisage Notion** dans les valeurs : `services/context_value_cleaner.py`, appelé par `ContextOrganizer._extract_field_value`. Images, pièces jointes, bases intégrées et URL disparaissent ; mentions et champs relation deviennent des noms via l'index global des relations.
- L'index des relations doit être passé à **tout** `ContextOrganizer`, cache de précompilation compris : sans lui, les UUID sortent bruts. Tout changement du rendu d'une fiche bumpe `SCHEMA_VERSION` de `services/gdd_context_precompile.py`.

## Sections choisies par fiche (`section_filters`)

`build_context_json(section_filters=…)` (type → nom de fiche → `SectionFilters`, comme `element_modes`), résolu par `ContextFieldManager.resolve_fields_for_element` :

- Deux listes vides = pas de filtre. `include` remplace les champs du mode, même hors de `context_config.json` ; `exclude` seul en retire ; `exclude` l'emporte ; `Nom` reste toujours ; les `condition_flag` s'appliquent encore.
- Un champ filtré se vérifie sur la fiche, **pas** par `ContextFieldValidator` : il ne connaît que les cinq types de `context_config.json`.
- Aucun champ d'`include` avec un texte à rendre, avant `exclude` : champs du mode moins `exclude`, avec un avertissement. Un `include` entièrement annulé par `exclude` ne laisse que `Nom`, sans avertissement.
- Le cache précompilé et le rendu direct prennent leurs champs au même endroit, `ContextConstructionService.resolve_render_fields` : le cache qui refaisait son propre choix perdait le résumé d'un extrait (vécu le 2026-12-23). Une fiche filtrée, ou demandée sans type de dialogue, n'y passe pas. L'extrait d'un type sans règles est `Nom` et résumé, sinon la fiche entière.
- Une fiche se désigne par son nom ou par son id de page : par id, deux homonymes sortent tous les deux ; par nom, le premier seul.
- Le cache précompilé range les fiches par nom : `save_variant` jette les variantes d'une autre empreinte (homonyme, fiche modifiée).
- `section_filters.passages` (chemin → passages) : `context_field_manager.chosen_record` ne laisse dans la fiche que ces passages, retrouvés ligne à ligne dans le texte du jour, avant tout rendu.
- Contexte choisi par le modèle : `services/selected_context_service.py` écrit les sections de chaque extrait et ajoute les pages système après `build_context_json`, qui les ignore.
- Fiche mise en COMPLET par l'auteur (`gdd_search.full_ids`) : `services/scene_search_context.py` l'envoie en `full` **sans** filtre, sections du modèle et extrait de la région compris ; les sections restent dans la fiche de scène, jamais effacées côté serveur.
- `_ORGANIZE_JSON_CACHE` (`context_organizer.py`) a pour clé l'id de page, la liste de champs **et** leurs libellés. Une rubrique porte son titre Notion (`section_titles`), pas son slug mis en majuscules ; deux rubriques de même titre se numérotent.
- **Extrait** : `truncate_excerpt` borne chaque champ, une valeur imbriquée ou une liste comprise, et l'emporte sur `truncate`. Jamais sur des sections choisies (`include`), déjà réduites par la recherche.
- En organisation « minimal », une fiche à `include` se rend en « default », sinon ses sections choisies seraient retirées comme non essentielles.

## Budget du contexte

Au-delà de `max_context_tokens`, `services/context_budget_allocator.py` répartit le budget avant la troncature : PNJ qui parle, PJ, lieux et exemples de dialogue d'abord (partage max-min), le reste ensuite. Avant (2026-11-18), la première fiche longue mangeait tout le budget.

Dans une fiche trop longue, les champs sont servis par rang (`_keep_rank`, reconnu au libellé), pas dans l'ordre de la fiche : identité, voix, ce que le personnage sait et ignore, désirs, relations, rencontre initiale, enjeux et toute propriété d'une ligne ; puis le reste ; les notes de production (build, flags, remarques de conception, récompenses) en dernier. Coupé par la fin, Valkazer perdait ce qu'il sait et sa rencontre avec le PJ (2026-12-30). L'affichage garde l'ordre de la fiche. Une rubrique Notion d'un nom nouveau qui doit survivre s'ajoute à `_FIRST_FIELD`. Ce motif se lit depuis le début du libellé : cherché n'importe où, « espèce » servait d'abord « Histoire de l'Espèce », qui prenait la part de Physiologie et d'Anatomie.

Les passages choisis (`section_filters.passages`) sont réservés avant tout partage, entre fiches comme dans leur fiche, quelle que soit leur rubrique : `ContextOrganizer` note leurs libellés dans `ContextItem.metadata[CHOSEN_PASSAGES]`. Ils ne se réduisent que s'ils dépassent à eux seuls le budget du contexte.
