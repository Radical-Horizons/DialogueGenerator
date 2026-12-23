---
description: "LLM/OpenAI — invariants modèles, Responses API, sampling. Procédure : skill llm-model-update."
paths:
  - "core/llm/**"
  - "factories/**"
  - "constants.py"
  - "config/llm_config.json"
  - "scripts/llm_probes/**"
---
# LLM / OpenAI — invariants

**Ajout ou migration de modèles** → skill **`/llm-model-update`** (`.claude/skills/llm-model-update/SKILL.md`). Ne pas improviser hors de ce workflow.

## Contraintes persistantes

- **Tests en lot = `gpt-6-luna`** (décision de l'auteur, 2026-12-19) : toute expérience, sonde, comparaison A/B ou e2e réel qui enchaîne des générations tourne sur Luna, génération **et** juge, sauf demande contraire. Environ 20 fois moins cher que Sol (0,10 $ / 0,50 $ par million contre 2 $ / 10 $) ; l'expérience 20.23 faite en Sol a coûté 1,98 $. Les scripts de `scripts/llm_probes/` prennent Luna par défaut. Luna n'est pas un « petit modèle » : ne pas le présenter comme un modèle moins capable. Le défaut des générations de l'auteur est `gpt-6.1-terra`.
- Sources : **uniquement** doc API fournisseur (`developers.openai.com/api/docs/models/…`, `latest-model`, `reasoning`). Pas blogs / agrégateurs.
- Ne **jamais** extrapoler les paramètres d'une génération précédente (ex. temperature GPT-5.2 ≠ GPT-5.6).
- **`None` ≠ `none`** : effort omis ⇒ défaut API **`medium`** (GPT-5.6, GPT-6 Luna). **GPT-6.2 Sol refuse `none`** : ramené à `low` (`MODELS_WITHOUT_REASONING_NONE`), et l'UI ne le propose pas.
- **GPT-5.6 et GPT-6.x** : ne jamais envoyer `temperature` ni `top_p` (400 sur 5.6 ; « omit » dans le guide de migration 6.2). Gate : `OpenAIParameterBuilder` + `ModelNames.is_reasoning_family` / `MODELS_WITHOUT_CUSTOM_TEMPERATURE`.
- **Famille courante (2026-11-19)** : `gpt-6.1-terra` (STANDARD, défaut depuis le 2026-12-23, décision de l'auteur), `gpt-6.2-sol` (PREMIUM, le plus capable proposé), `gpt-6-luna` (ECONOMY, volume / expand-tree) ; chaîne de repli `gpt-6.1-terra` → `gpt-6-luna` (Mistral inutilisable avec l'abonnement actuel : 403/429, 2026-11-19). Le code vise les **rôles** de `ModelNames`, jamais un slug en dur ; les anciens slugs migrent par rôle via `LEGACY_MODEL_ID_MAP`. **`gpt-6.2-astra` retiré du catalogue (2026-11-19, décision utilisateur)** : plus de rôle `FLAGSHIP` ; Astra et les anciens slugs « haut de gamme » (`gpt-5.6-sol`, `gpt-5.4`, `gpt-5.2-pro`…) migrent vers `PREMIUM`. Ne pas le réintroduire sans demande explicite. Garde : `tests/core/llm/test_model_catalog_consistency.py` (rôles configurés, prix, repli sans modèle retiré).
- Secrets via env (`OPENAI_API_KEY`) ; tests sans réseau (`DummyLLMClient`).
- **Cache de prompt (GPT-5.6, GPT-6.x)** : le point de cache implicite tombe en fin du dernier message ; un prompt unique qui change à chaque appel est **écrit** (1,25 × le prix d'entrée) sans jamais être relu. `core/llm/openai/prompt_cache.py` coupe donc le message avant `<scene_instructions>` avec `prompt_cache_breakpoint` : tout ce qui précède doit rester identique d'un nœud à l'autre (pas d'horodatage, pas de tirage aléatoire non seedé, pas de consigne propre au nœud dans le contrat ou le contexte). Usage : `cached_tokens` / `cache_write_tokens` ; tarif : `cached_input_rate` / `cache_write_rate` dans `config/llm_pricing.json`.
- **Raisonnement d'une génération passée** (mesuré le 2026-11-19, `gpt-6.2-sol`, `scripts/llm_probes/reasoning_replay_probe.py`) : rejouer ses items `reasoning` (`encrypted_content`) ou chaîner par `previous_response_id` ne le réinjecte **que** si instructions, outils et `tool_choice` sont identiques — donc jamais dans une relance qui attend du texte. Un `function_call` rejoué sans son item `reasoning` ⇒ 400. Ce qu'on peut rendre au modèle : contexte, sortie et résumé lisible (`reasoning.summary: "auto"`, envoyé par défaut aux familles 5.6/6.x, revenu 1 fois sur 5). Détail : `docs/architecture/conversations-ia.md`.
- **Texte libre (Responses API)** : il arrive en items `message` dont les parts sont `output_text` — jamais `type == "text"`. Tester un parseur avec de vrais objets du SDK, pas un `MagicMock` qui invente la forme.
- **Boucle d'outils** : `ILLMClient.run_tool_turn` (`core/llm/tool_calling.py`), un tour par appel ; il **lève** ses erreurs, contrairement à `generate_variants`. Rejouer tous les `output_items`, garder `instructions`, `tools` et `tool_choice` identiques d'un tour à l'autre (le budget restant va donc dans les sorties d'outils). Seul usage : `services/rlm_context_selector.py`, derrière `POST /context/select-context` : modèle `ECONOMY` sans repli (`create_selection_client`), 50 appels d'outils, 150 000 tokens et 120 s au plus, puis repli sur les fiches imposées. Effort `low` et Fast mode (`service_tier="fast"`, prix double : `fast_rate` de `config/llm_pricing.json`, appliqué au palier réellement servi) ; effort `none` écarté, plus lent et sujet au repli (mesuré le 2026-12-23). Un tour interrompu en vol (limite de durée, requête abandonnée) est inscrit à l'usage `success=False` avec son entrée estimée, comptée au budget ; sa sortie reste inconnue. Comparer des réglages : `scripts/llm_probes/context_selector_probe.py` (`--dry-run` par défaut).
- Doc détaillée : `docs/architecture/OPENAI_API_GPT5.md`.
