# Touchpoints modèles LLM (DialogueGenerator)

Inventaire pour `/llm-model-update`. Mettre à jour cette liste si un nouveau point d'ancrage apparaît.

## Sources de vérité catalogue

| Chemin | Rôle |
|--------|------|
| `config/llm_config.json` | Liste UI/API, défaut, fallback |
| `config/llm_pricing.json` | USD / 1M tokens |
| `constants.py` → `ModelNames`, `Defaults.MODEL_ID` | Slugs + listes de capacités |
| `frontend/src/constants.ts` | Miroir frontend |

## Construction requête OpenAI

| Chemin | Rôle |
|--------|------|
| `core/llm/openai/parameter_builder.py` | temperature / reasoning |
| `core/llm/openai/client.py` | `default_model`, forme de la requête Responses |
| `core/llm/chat_tools_client.py` | Base commune Mistral / OpenRouter : boucle, usage, erreurs ; un fournisseur « chat à outils » de plus n'écrit que son appel et la lecture de son texte |
| `core/llm/llm_client.py` → `ILLMClient` | Réglages d'appel déclarés (`max_tokens`, `reasoning_effort`, `reasoning_summary`…) ; en ajouter un ici, puis dans `_apply_settings` de `fallback_client.py` |
| `factories/llm_factory.py` | Résolution client + legacy map |

## Contrats API

| Chemin | Rôle |
|--------|------|
| `api/schemas/dialogue.py` | Whitelist Unity structured output + effort Literal |
| `api/schemas/graph.py` | Expand-tree : slug cheap imposé |

## UI / defaults

| Chemin | Rôle |
|--------|------|
| `frontend/src/components/scene/shell/SceneContextDrawer.tsx` | Sélecteur effort |
| `frontend/src/store/llmStore.ts` | Fallback localStorage |
| `frontend/src/components/scene/shell/SceneModelPopover.tsx` | Modèle de la scène |

## Scripts / E2E / presets

| Chemin | Rôle |
|--------|------|
| `scripts/generate_dialogue_tree.py` | CLI expand-tree |
| `e2e/multi-provider-llm.spec.ts` | `selectOption` modèle |
| `data/presets/*.json` | `llmModel` persisté |
| `docs/troubleshooting/e2e-llm.md` | Preflight E2E LLM |

## Harnais

| Chemin | Rôle |
|--------|------|
| `.claude/rules/llm.md` | Invariants courts |
| `.claude/skills/llm-model-update/SKILL.md` | Procédure |
| `docs/architecture/OPENAI_API_GPT5.md` | Doc Responses API |
