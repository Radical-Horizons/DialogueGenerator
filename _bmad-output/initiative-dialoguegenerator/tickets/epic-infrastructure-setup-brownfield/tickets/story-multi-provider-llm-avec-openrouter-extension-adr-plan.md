---
title: OpenRouter + modèles admin (Aion 2.0)
type: feature
ticket: 10
created: '2026-07-23'
status: done
baseline_revision: 2f80db7c69de35b08be08ddb42917201034d9743
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-00.md'
- '{project-root}/.cursor/skills/llm-model-update/SKILL.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** DialogueGenerator ne parle qu’à OpenAI et Mistral. Les modèles finetuned / narratifs (ex. Aion 2.0 via OpenRouter) ne sont pas sélectionnables pour la génération de dialogues, et il n’existe aucun panneau admin pour gérer le catalogue de modèles.

**Approach:** Ajouter un provider `openrouter` (SDK OpenAI-compatible, clé `OPENROUTER_API_KEY` déjà présente chez l’utilisateur), seed `aion-labs/aion-2.0` dans le catalogue, débloquer la génération Unity pour ces modèles, et livrer un panneau admin CRUD des entrées `available_models` (+ pricing associé).

## Boundaries & Constraints

**Always:**
- `OPENROUTER_API_KEY` via env (documenter dans `.env.example`) — jamais en dur.
- `OpenRouterClient` implémente `ILLMClient` ; factory `client_type: "openrouter"` ; `base_url=https://openrouter.ai/api/v1`.
- Premier modèle seed : `aion-labs/aion-2.0` (display name clair, ex. « Aion 2.0 (OpenRouter) »).
- Génération de dialogue (Unity / graphe node gen) peut sélectionner et exécuter ce modèle.
- Admin-only : ajouter / modifier / supprimer des modèles OpenRouter (et champs pricing nécessaires).
- Streaming SSE + structured output « au mieux » (chemin Chat Completions / tools, pas Responses API GPT-5).
- Coûts : entrée dans `llm_pricing.json` pour Aion (`0.80` / `1.60` $/1M) et upsert pricing depuis l’admin quand un modèle est créé/édité.

**Ask First:**
- Changer le `default_model` global vers Aion (défaut : **ne pas** changer ; l’utilisateur sélectionne Aion).
- Ajouter d’autres providers OpenRouter en masse (catalogue live OpenRouter) — hors scope V1 sauf si demandé.
- Fallback automatique OpenRouter → OpenAI (V1 : erreur claire, bascule manuelle).

**Never:**
- Remplacer OpenAI/Mistral directs.
- Forcer Aion sur expand-tree (reste Luna).
- Stocker la clé OpenRouter dans `llm_config.json` ou la base.
- Utiliser OpenRouter comme source de vérité pour les capacités des modèles OpenAI natifs (skill `llm-model-update`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Happy path gen | `llm_model_identifier=aion-labs/aion-2.0`, clé OK | Client OpenRouter, Unity JSON / stream OK, usage+cost trackés | N/A |
| Clé absente | modèle openrouter sélectionné, env vide | Pas de Dummy silencieux trompeur pour ce type | Erreur explicite « OPENROUTER_API_KEY manquante » |
| Whitelist Unity | request gen avec Aion | Accepté (plus limité aux seuls GPT-5.6) | Autres modèles hors catalogue restent refusés ou Dummy selon factory |
| Admin CRUD | admin POST modèle openrouter + pricing | Persiste `llm_config` + `llm_pricing` ; visible dans `GET …/llm/models` et sélecteurs | 403 guest/writer ; 400 slug/client_type invalides |
| OpenRouter down | API 5xx / model unavailable | Message clair à l’UI | Pas de fallback auto |
| Guest | tente CRUD admin modèles | Refusé | 403 |

</frozen-after-approval>

## Code Map

- `factories/llm_factory.py` -- branche `openrouter` + env `openrouter_api_key_env_var`
- `core/llm/openrouter_client.py` (nouveau) -- ILLMClient via openai SDK + base_url OpenRouter
- `core/llm/openai/client.py` / `mistral_client.py` -- patterns streaming, usage, structured
- `config/llm_config.json` / `config/llm_pricing.json` -- seed Aion + clé env var name
- `services/configuration_service.py` / `services/llm_pricing_service.py` -- persist catalogue & prix
- `api/routers/config.py` -- étendre ou ajouter CRUD admin modèles (require_admin)
- `api/schemas/dialogue.py` + `frontend/src/utils/generationConfigNormalization.ts` + `constants.py` -- élargir whitelist Unity aux modèles openrouter du catalogue
- `frontend/src/components/generation/ModelSelector.tsx` + `store/llmStore.ts` -- optgroup OpenRouter
- `frontend/src/components/admin/LlmModelsPanel.tsx` (nouveau) + `App.tsx` / `Header.tsx` -- route `/admin/llm-models`
- `tests/test_llm_factory.py`, tests client OpenRouter mockés, tests API admin modèles, Vitest panel/selector

## Tasks & Acceptance

**Execution:**
- [x] `core/llm/openrouter_client.py` + `factories/llm_factory.py` -- provider openrouter (Chat Completions, stream, tools/JSON) -- exécuter Aion
- [x] `config/llm_config.json` + `llm_pricing.json` + `.env.example` -- seed Aion + `OPENROUTER_API_KEY` documenté
- [x] `api/schemas/dialogue.py` + `generationConfigNormalization.ts` + `constants.py` -- autoriser modèles `client_type=openrouter` du catalogue pour gen Unity
- [x] `api/routers/config.py` (+ schemas) -- endpoints admin CRUD modèles/pricing (ou RMW sûr sur `available_models`)
- [x] `frontend/.../LlmModelsPanel.tsx` + routes Header -- UI admin add/edit/delete
- [x] `ModelSelector.tsx` + `llmStore.ts` (+ selects graphe si union provider) -- afficher groupe OpenRouter
- [x] Tests pytest/Vitest ciblés -- matrice I/O (factory, whitelist, CRUD 403, pricing)

**Acceptance Criteria:**
- Given `OPENROUTER_API_KEY` et seed Aion, when l’utilisateur choisit Aion dans le sélecteur de génération, then la requête part vers OpenRouter et un nœud/dialogue est produit.
- Given un admin, when il ajoute un modèle openrouter (slug + display + prix), then le modèle apparaît dans `GET /api/v1/config/llm/models` et dans les sélecteurs sans redéployer le code.
- Given guest/writer, when CRUD modèles, then 403.
- Given clé manquante, when génération openrouter, then erreur explicite (pas de succès Dummy).
- Given expand-tree, when modèle forcé, then toujours Luna (inchangé).

## Design Notes

OpenRouter = drop-in OpenAI Chat Completions (`base_url` + Bearer). Ne pas router Aion via Responses API GPT-5. Structured output : tools / json_schema selon ce que le modèle accepte ; si SO strict échoue, message d’erreur actionnable (pas de silence).

Whitelist Unity aujourd’hui = GPT-5.6 only (`dialogue.py` + FE normalization) — **bloquant** pour tester Aion : autoriser tout `api_identifier` présent dans `available_models` avec `client_type=openrouter` (ou liste dérivée du catalogue), sans ouvrir tous les slugs arbitraires.

Admin : miroir `UserManagementPanel` ; préférer endpoints dédiés `POST/PATCH/DELETE …/config/llm/models` plutôt qu’un `PUT /llm` brut qui risque d’écraser la config.

Pricing Aion OpenRouter (juil. 2026) : $0.80 / $1.60 per 1M in/out.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/test_llm_factory.py tests/core/llm/ -k openrouter -v --tb=short` -- expected: pass
- `node scripts/getPythonPath.js -m pytest tests/api/ -k "llm_model or openrouter or llm_config" -v --tb=short` -- expected: pass
- `cd frontend && npx vitest run src/components/admin src/components/generation/ModelSelector --reporter=dot` -- expected: pass

**Manual checks:**
- Avec clé réelle : sélectionner Aion → générer un nœud → usage/cost non nuls dans les logs.
- Admin `/admin/llm-models` : add → visible dans sélecteur → edit display → delete.

## Suggested Review Order

**Provider OpenRouter**

- Client Chat Completions + tools (pas Responses API GPT-5)
  [`openrouter_client.py:22`](../../../../../core/llm/openrouter_client.py#L22)

- Branche factory `client_type=openrouter` + erreur clé explicite
  [`llm_factory.py:168`](../../../../../factories/llm_factory.py#L168)

- Erreur clé → event SSE utilisable (pas 500 opaque)
  [`unity_dialogue_orchestrator.py:262`](../../../../../services/unity_dialogue_orchestrator.py#L262)

**Whitelist Unity + seed**

- Autorise GPT-5.6 + openrouter du catalogue
  [`dialogue.py:476`](../../../../../api/schemas/dialogue.py#L476)

- Seed Aion 2.0 dans le catalogue
  [`llm_config.json:48`](../../../../../config/llm_config.json#L48)

**Admin CRUD**

- POST/PATCH/DELETE modèles openrouter + pricing
  [`config.py:308`](../../../../../api/routers/config.py#L308)

- Panneau admin add/edit/delete
  [`LlmModelsPanel.tsx:38`](../../../../../frontend/src/components/admin/LlmModelsPanel.tsx#L38)

**Sélecteur génération**

- Optgroup OpenRouter dans le sélecteur
  [`ModelSelector.tsx:62`](../../../../../frontend/src/components/generation/ModelSelector.tsx#L62)

## Critères de l'épic (epics v6, epic-00.md)

As a **utilisateur générant des dialogues**,
I want **accéder à une variété de modèles LLM via OpenRouter (en gardant OpenAI direct et Anthropic comme fallback)**,
So that **j'ai un large choix de modèles (Claude, GPT-4, Llama, Mistral, etc.) avec un seul point d'accès tout en conservant les providers directs pour la fiabilité**.

**Acceptance Criteria:**

**Given** je suis sur l'écran de génération
**When** j'ouvre le sélecteur de modèle
**Then** je vois trois providers : "OpenAI" (direct), "Mistral" (direct), et "OpenRouter" (multi-models)
**And** OpenRouter affiche les modèles disponibles (Claude, GPT-4, Llama, Mistral, etc.) avec leurs noms complets (ex: "openai/gpt-4-turbo", "anthropic/claude-3.5-sonnet")
**And** chaque provider affiche son icône distincte

**Given** je sélectionne un modèle OpenRouter (ex: "openai/gpt-4-turbo" ou "anthropic/claude-3.5-sonnet")
**When** je lance une génération
**Then** le backend utilise `OpenRouterClient` pour accéder au modèle via l'API OpenRouter
**And** la génération fonctionne avec le même format de sortie (Unity JSON)
**And** le streaming SSE fonctionne identiquement (format compatible OpenAI)
**And** les coûts sont trackés correctement (utiliser les prix OpenRouter pour facturation)

**Given** OpenRouter est indisponible ou le modèle sélectionné échoue
**When** la génération échoue avec OpenRouter
**Then** un message d'erreur clair s'affiche ("OpenRouter API unavailable" ou "Model unavailable on OpenRouter")
**And** l'utilisateur peut basculer manuellement vers OpenAI direct ou Mistral direct
**And** les providers directs (OpenAI, Mistral) restent disponibles indépendamment d'OpenRouter

**Given** j'ai configuré `OPENROUTER_API_KEY` dans les variables d'environnement
**When** j'ouvre le sélecteur de modèle
**Then** les modèles OpenRouter sont chargés depuis l'API OpenRouter (`GET /api/v1/models`)
**And** seuls les modèles accessibles avec ma clé API sont affichés (filtrage automatique)
**And** si la clé API est manquante, OpenRouter n'apparaît pas dans le sélecteur (pas d'erreur)

**Given** je sélectionne un modèle OpenRouter avec une clé API valide
**When** je lance une génération
**Then** le backend utilise l'authentification Bearer token (`Authorization: Bearer <OPENROUTER_API_KEY>`)
**And** la requête utilise l'endpoint OpenRouter `/api/v1/chat/completions` (format compatible OpenAI)
**And** le modèle est spécifié dans le champ `model` (ex: "openai/gpt-4-turbo")

**Technical Requirements:**
- Backend : Créer `core/llm/openrouter_client.py` implémentant `ILLMClient`
  - SDK : Utiliser `openai` SDK avec `base_url="https://openrouter.ai/api/v1"` et `api_key=OPENROUTER_API_KEY`
  - Format compatible : OpenRouter est compatible OpenAI API, donc réutiliser patterns `OpenAIClient`
  - Streaming : Support `stream=True` pour SSE (identique format OpenAI)
  - Structured output : Support via tool calling (compatible OpenAI, format identique)
  - Gestion erreurs : Messages clairs ("OpenRouter API unavailable", "Model unavailable on OpenRouter")
  - Méthode `get_max_tokens()` : Récupérer depuis métadonnées modèle OpenRouter (`GET /api/v1/models/:author/:slug/endpoints`)
- Factory : Étendre `factories/llm_factory.py` pour support `client_type="openrouter"`
  - Branche `elif client_type == "openrouter"` dans `create_client()`
  - Récupérer clé API : `config.get("openrouter_api_key_env_var")` ou `OPENROUTER_API_KEY`
  - Créer `OpenRouterClient` avec config compatible (api_key, model, temperature, max_tokens)
  - Gestion erreurs : Si clé API manquante → DummyLLMClient avec warning
- Configuration : Étendre `config/llm_config.json` pour modèles OpenRouter
  - Ajouter champ `openrouter_api_key_env_var: "OPENROUTER_API_KEY"` (niveau config global)
  - Ajouter modèles OpenRouter dans `available_models` (liste d'objets)
  - Modèles exemple : `{"api_identifier": "openai/gpt-4-turbo", "display_name": "GPT-4 Turbo (via OpenRouter)", "client_type": "openrouter", "parameters": {"default_temperature": 0.7, "max_tokens": 128000}}`
  - Note : Les modèles OpenRouter utilisent le format `provider/model-slug` (ex: "anthropic/claude-3.5-sonnet")
- Frontend : Étendre `ModelSelector.tsx` pour afficher modèles OpenRouter
  - Ajouter groupe "OpenRouter" dans le dropdown (après "OpenAI" et "Mistral")
  - Charger modèles depuis API backend : `ConfigurationService.get_available_llm_models()` retourne modèles OpenRouter
  - Affichage : Afficher `display_name` avec indication "(via OpenRouter)" pour clarté
  - Icône : Logo OpenRouter ou icône générique pour multi-provider
- API Backend : Endpoint pour charger modèles OpenRouter (optionnel, pour rafraîchissement dynamique)
  - Endpoint `/api/v1/llm/models/openrouter` (GET) appelle `GET /api/v1/models` OpenRouter
  - Cache : Mettre en cache les modèles OpenRouter (1 heure) pour éviter appels répétés
  - Filtrage : Retourner uniquement les modèles accessibles avec clé API (gérer erreurs 401/403)
- Tests : Unit (OpenRouterClient génère variantes), Integration (génération OpenRouter fonctionne), E2E (sélection modèle OpenRouter)
- Documentation : Mettre à jour `README.md` avec instructions configuration `OPENROUTER_API_KEY`

**Dev Notes:**

**Architecture Patterns (Extension Story 0.3):**
- **Interface commune** : `ILLMClient` (EXISTANT) - `OpenRouterClient` implémente même interface que `OpenAIClient` et `MistralClient`
- **Format compatible OpenAI** : OpenRouter utilise exactement le même format que OpenAI API, donc `OpenRouterClient` peut hériter de la logique `OpenAIClient` avec `base_url` différent
- **Factory Pattern** : Extension `factories/llm_factory.py` avec branche `elif client_type == "openrouter"`
- **Configuration** : Extension `config/llm_config.json` avec modèles OpenRouter (format `provider/model-slug`)

**OpenRouter API Specifics:**
- **Authentification** : Bearer token `Authorization: Bearer <OPENROUTER_API_KEY>` (identique OpenAI)
- **Base URL** : `https://openrouter.ai/api/v1` (pas `https://api.openai.com/v1`)
- **Endpoint chat** : `/api/v1/chat/completions` (format identique OpenAI, messages + parameters)
- **Streaming** : `stream=True` retourne SSE identique OpenAI (`data: {"choices": [{"delta": {"content": "..."}}]}`)
- **Liste modèles** : `GET /api/v1/models` retourne liste modèles accessibles avec clé API
- **Modèle identifier** : Format `provider/model-slug` (ex: "openai/gpt-4-turbo", "anthropic/claude-3.5-sonnet")
- **Structured output** : Support via tool calling (identique OpenAI, fonctionne avec OpenRouter)

**Fallback Strategy:**
- **Pas de fallback automatique** : Si OpenRouter échoue, l'utilisateur doit basculer manuellement vers OpenAI/Mistral direct
- **Raison** : Éviter la complexité de la détection d'erreur et du fallback automatique (peut masquer des problèmes)
- **V1.0** : Focus sur support OpenRouter + providers directs (OpenAI, Mistral) comme alternatives manuelles

**Réutilisation Code:**
- **Pattern OpenAIClient** : OpenRouter étant compatible OpenAI, `OpenRouterClient` peut réutiliser la logique `OpenAIClient` avec `base_url` et `api_key` différents
- **Alternative** : Créer `OpenRouterClient` indépendant mais suivant même structure que `OpenAIClient` (pour clarté)

**References:** ADR-004 (Architecture Document - Multi-Provider LLM), Story 0.3 (Mistral implementation), OpenRouter API Documentation (https://openrouter.ai/docs)

---
