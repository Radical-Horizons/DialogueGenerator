# Appels OpenAI (Responses API)

Forme des requêtes que DialogueGenerator envoie à OpenAI et lecture des réponses. Le choix des
modèles, leurs limites et leurs pièges sont dans `.claude/rules/llm.md` ; en ajouter ou en
remplacer un : skill `llm-model-update`. Les modèles proposés et leurs prix sont dans
`config/llm_config.json` et `config/llm_pricing.json`, leurs rôles (`STANDARD`, `PREMIUM`,
`ECONOMY`) dans `ModelNames` (`constants.py`).

Le nom du fichier date de GPT-5 : le contenu vaut pour toutes les familles OpenAI du catalogue.

## Code

| Fichier (`core/llm/openai/`) | Rôle |
|---|---|
| `client.py` | `OpenAIClient` : appel, flux, tour d'outils, inscription de l'usage |
| `parameter_builder.py` | paramètres de la requête, schéma strict |
| `prompt_cache.py` | coupure du prompt pour le cache |
| `response_parser.py`, `stream_parser.py` | lecture d'une réponse entière, d'un flux |
| `reasoning_extractor.py`, `usage_tracker.py` | résumé du raisonnement, tokens |

Mistral et OpenRouter passent par leurs propres clients (`core/llm/`).

## Requête

Tout passe par `client.responses.create(...)`, jamais par Chat Completions.
`OpenAIParameterBuilder.build_responses_params` compose :

| Paramètre | Valeur |
|---|---|
| `model` | l'identifiant demandé, jamais un ancien slug (`ModelNames.normalize_model_id`) |
| `instructions` | le system prompt, séparé de `input` |
| `input` | un message `user` : le prompt XML ([PROMPT_STRUCTURE.md](../prompts/PROMPT_STRUCTURE.md)) |
| `tools`, `tool_choice` | la fonction `generate_interaction`, imposée, quand une sortie structurée est attendue |
| `max_output_tokens` | plafond de sortie, raisonnement compris |
| `reasoning` | `effort` si l'auteur l'a choisi, et `summary: "auto"` |
| `stream` | `true` pour un brouillon affiché au fil de l'eau |

```json
{
  "model": "<identifiant>",
  "instructions": "<system prompt>",
  "input": [{ "role": "user", "content": [
    { "type": "input_text", "text": "<prompt jusqu'à la consigne>", "prompt_cache_breakpoint": { "mode": "explicit" } },
    { "type": "input_text", "text": "<scene_instructions>…" }
  ] }],
  "tools": [{ "type": "function", "name": "generate_interaction", "strict": true, "parameters": { } }],
  "tool_choice": { "type": "allowed_tools", "mode": "required", "tools": [{ "type": "function", "name": "generate_interaction" }] },
  "max_output_tokens": 5000,
  "reasoning": { "effort": "medium", "summary": "auto" },
  "stream": true
}
```

### Raisonnement

- Effort omis et effort `none` sont deux choses : omis, l'API applique le sien (`medium`).
- `minimal` (anciens modèles) devient `low` ; `none` aussi, sur un modèle qui le refuse
  (`MODELS_WITHOUT_REASONING_NONE`).
- Seul le résumé `auto` est demandé : `detailed` exige une organisation vérifiée, et sinon rien
  ne revient, sans erreur.

### Température

`temperature` ne part jamais vers les familles à raisonnement (et l'application n'a pas de réglage `top_p`)
(`ModelNames.is_reasoning_family`) : l'API répond
`400 Unsupported parameter: 'temperature' is not supported with this model` (constaté le
2026-07-17). L'interface règle l'effort de raisonnement à la place.

### Sortie structurée

Le schéma vient du modèle Pydantic attendu (`models/dialogue_structure/`), passé en mode strict :
`additionalProperties: false` et tous les champs `required` sur chaque objet, aucune clé à côté
d'un `$ref`. Ce que le schéma ne garantit pas :
[STRUCTURED_OUTPUT_EXPLANATION.md](../prompts/STRUCTURED_OUTPUT_EXPLANATION.md).

### Cache de prompt

Le prompt est coupé avant `<scene_instructions>` : tout ce qui précède est relu d'une réplique à
l'autre au dixième du prix d'entrée. Rien de propre à la réplique (heure, tirage, consigne) ne
doit donc se glisser avant cette balise. Mesures : en-tête de `prompt_cache.py`.

## Réponse

`response.output` est une liste d'éléments :

| `type` | Contenu |
|---|---|
| `reasoning` | résumé du raisonnement (`summary`), souvent vide |
| `function_call` | arguments JSON de `generate_interaction`, validés par Pydantic |
| `message` | texte libre, en parts `output_text` (jamais `text`) |

- `status: "incomplete"` : la réponse a été coupée, le plus souvent par `max_output_tokens`. Son
  texte n'est pas utilisé, l'appel est facturé et inscrit.
- En flux, le brouillon vient de `response.function_call_arguments.delta`, la trace de
  `response.reasoning_summary_text.delta` ; elle s'affiche sous « TRACE ▸ » dans l'emplacement à
  écrire.
- Usage : `input_tokens` et `output_tokens`, plus `cached_tokens` et `cache_write_tokens` dans
  `input_tokens_details`. Le total se calcule.

## Références

- Paramètres et modèles : https://developers.openai.com/api/docs
- Tests : `tests/core/llm/openai/`
