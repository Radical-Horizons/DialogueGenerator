# Structure du prompt

Le prompt existe sous trois formes, construites depuis la même structure (`PromptStructure`,
`models/prompt_structure.py`) :

| Forme | Usage |
|---|---|
| **XML** | ce que le modèle reçoit, et ce que l'interface montre comme prompt brut |
| **JSON** (`structured_prompt`) | affichage repliable de l'interface (`StructuredPromptView`) |
| **Texte à marqueurs** (`--- TITRE ---`) | mesure du budget de tokens, aperçu des champs, et repli `<gdd_context>` ci-dessous |

Construction : `PromptEngine.build_prompt(PromptInput)` (`core/prompt/prompt_engine.py`), qui
délègue à `services/prompt_builder.py`.

## Le XML envoyé

Les sections sortent dans cet ordre ; une section vide est absente.

```xml
<prompt>
  <contract>
    <author_directives>…</author_directives>       <!-- profil d'auteur -->
    <game_rules>…</game_rules>
    <narrative_tone>…</narrative_tone>
    <priority_rules>…</priority_rules>             <!-- toujours -->
    <output_format>…</output_format>               <!-- toujours -->
  </contract>
  <technical>
    <speaker_voice>…</speaker_voice>
    <generation_instructions>…</generation_instructions>  <!-- toujours -->
    <available_attributes>…</available_attributes>
    <available_skills>…</available_skills>
    <available_traits>…</available_traits>
  </technical>
  <context>…</context>
  <narrative_guides>…</narrative_guides>
  <vocabulary>…</vocabulary>
  <scene_instructions>…</scene_instructions>
</prompt>
```

- **`<priority_rules>`** : en cas de conflit, la consigne de la scène l'emporte, puis les
  Réglages de l'auteur (directives, règles du jeu, ton), puis le format, les règles de génération
  et le system prompt, enfin les guides et le vocabulaire.
- **`<speaker_voice>`** : voix et style de l'interlocuteur, tirés de sa fiche et placés hors du
  contexte, pour survivre à une troncature par le budget (4 000 caractères au plus,
  partagés entre pronoms, registre, exemples, expressions et présence).
- **`<narrative_guides>`** et **`<vocabulary>`** viennent de Notion et ne dépendent pas des
  fiches choisies : un prompt sans aucune fiche les contient quand même. Des guides ne partent que les
  parties utiles à l'écriture d'une réplique (`GUIDE_SELECTIONS`, `services/narrative_guides_service.py`). Ils se retirent
  par `include_narrative_guides=false`, le vocabulaire en ne donnant pas de `vocabulary_config`.
- **`<scene_instructions>` ferme le prompt** : tout ce qui précède est commun aux répliques
  d'une scène et relu depuis le cache du fournisseur
  ([OPENAI_API_GPT5.md](../architecture/OPENAI_API_GPT5.md)).

### `<context>` : les fiches du GDD

```xml
<context>
  <characters>
    <character name="Akthar-Neth Amatru, l'Exégète">
      <identity>…</identity>
      <characterization>…</characterization>
      <voice>…</voice>
    </character>
  </characters>
  <locations>…</locations>
</context>
```

- Une balise par catégorie, puis une par fiche. Les catégories et leurs balises sont listées dans
  `ContextSerializer.serialize_to_xml`.
- Le titre d'une section de fiche donne sa balise (`SectionMapper.SECTION_TAG_MAP`) : `identity`,
  `characterization`, `voice`, `background`, `mechanics`, `summary`, `narrative_arcs`,
  `metadata` ; sinon `<section title="…">`.
- Des flags choisis s'ajoutent en tête, dans `<in_game_flags>`.
- Le contexte est d'abord réduit au budget, fiche par fiche (`fit_context_to_budget`) :
  l'essentiel d'une fiche d'abord, ses notes de production en dernier. S'il
  dépasse encore, il part à plat, en texte à marqueurs, dans `<context><gdd_context>`.
- Sans fiche, seul le lieu de la scène reste : `<context><location>`.

### Échappement

ElementTree échappe les textes et les attributs à l'écriture, une seule fois. Ne jamais échapper à
la main : jusqu'au 2026-12-24, le modèle lisait `&amp;gt;` pour un `>`. `clean_xml_text`
(`utils/xml_utils.py`) ne retire que les caractères de contrôle interdits en XML. Relu par
`ET.fromstring`, le prompt rend le texte source exact
(`tests/services/test_prompt_text_round_trip.py`).

## Le texte à marqueurs

`TextSerializer` (`services/context_serializer/text_serializer.py`) :

```
--- CONTEXTE GDD ---

--- CHARACTERS ---
--- Akthar-Neth Amatru, l'Exégète ---
--- IDENTITÉ ---
Nom: Akthar-Neth Amatru, l'Exégète
Espèce: Van'Doei
```

Trois niveaux de marqueurs, chacun sur sa ligne : catégorie, nom de la fiche, section. Le
compteur de tokens et la troncature s'appuient sur ces lignes : en changer la forme oblige à
changer `context_token_reconciler.py` et `context_truncator.py`.

## Les rôles et le lieu

Avant de construire le prompt, le serveur fixe qui parle à qui et où
(`services/scene_dramatis.py`) :

- `resolve_scene_dramatis()` retient les noms du GDD pour le PJ et son interlocuteur. Un PJ
  inconnu devient L'Éthérée ; elle n'est jamais interlocutrice, un autre personnage prend la place.
- `enrich_context_selections_for_scene()` déduit le lieu parent du sous-lieu et de la fiche du PNJ,
  et met l'interlocuteur en tête des fiches.
- Pour une première rencontre (`scene_type: "first_meeting"`), la consigne reçoit la section
  `rencontre_initiale` de la fiche du PNJ (`services/scene_instruction_loader.py`).
