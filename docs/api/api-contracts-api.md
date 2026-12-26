# API Contracts - Backend API

## Base URL
- Development: `http://localhost:4243/api/v1`
- Production: `http://localhost:4242/api/v1` (or configured via `VITE_API_BASE_URL`)

## Authentication
All endpoints (except `/auth/login` and `/auth/guest`) require JWT authentication via `Authorization: Bearer <token>` header.

**Session invité** : toute requête non `GET` répond `403`, sauf la liste `GUEST_ALLOWED_WRITES` de `api/authz.py` (connexion, journaux du front, validations et aperçus sans écriture ni coût) ; les lectures de `GUEST_DENIED_READS` (journaux, prompts, configuration Notion et LLM) aussi. `PUT /config/llm` est réservé à l'administrateur.

**Routes payantes** : `expand-tree` (500 appels au modèle au plus : `422` si l'estimation les dépasse, arrêt en `partial` si les réponses à test, à quatre issues chacune, y mènent en cours de route), `evaluate-dialogue-quality` et l'essai A/B de templates vérifient le budget mensuel avant tout appel (`429` `QUOTA_EXCEEDED`).

---

## Authentication Endpoints (`/api/v1/auth`)

### POST `/auth/login`
Login and obtain access token.

**Request Body:**
```json
{
  "email": "string",
  "password": "string"
}
```

**Response:** `TokenResponse`
```json
{
  "access_token": "string",
  "token_type": "bearer"
}
```

### POST `/auth/guest`
Ouvre une session **invité** lecture seule (démo hors projet). Aucun compte SQLite ; JWT `role=guest`, TTL 8 h, **sans** cookie refresh.

**Response:** `TokenResponse`

### POST `/auth/refresh`
Refresh access token using refresh token from httpOnly cookie.

**Response:** `TokenResponse`

### GET `/auth/me`
Get current authenticated user information. `role` ∈ `admin` | `writer` | `guest`.

**Response:** `UserResponse` including `role` (`admin | writer | guest`) and `is_active`.

### POST `/auth/me/password`
Changes the password of the signed-in account (`admin` or `writer`; guests receive `403`).
Every token issued before the change is revoked. The caller gets new ones: the access token
in the body, the refresh token in the cookie.

**Request Body:** `{ "current_password": "string", "new_password": "string" }`

**Response:** `TokenResponse`. A wrong current password returns `401`.

### POST `/auth/logout`
Clears the refresh cookie of this device. Other devices stay signed in.

**Response:** `204 No Content`

### POST `/auth/logout-everywhere`
Revokes every access and refresh token of the account, on all its devices, including the
caller's. Guests receive `403`.

**Response:** `204 No Content`

---

## User Settings Endpoints (`/api/v1/users/me/settings`)

These endpoints require an authenticated `admin` or `writer`; guests receive
`403`. Values are isolated by the persisted SQLite user ID. Allowed namespaces
are `context` and `generation`; an unknown namespace or key returns `422`.

### GET `/users/me/settings`
Returns all stored values grouped by namespace. A new account receives `{}`.

### GET `/users/me/settings/{namespace}`
Returns the namespace as a JSON map. Allowed keys are `config` for `context`,
and `author_profile`, `draft`, `slop_detection` for `generation`.

### PUT `/users/me/settings/{namespace}`
Upserts only the supplied keys. Omitted keys are preserved; an empty map is a
valid no-op. Values may be any JSON value.

```json
{
  "author_profile": "Style concis",
  "draft": { "userInstructions": "Rencontre initiale" }
}
```

With `DISABLE_AUTH=true`, the synthetic principal is resolved to the persisted
SQLite user named `admin` before writes, preserving the foreign key.

---

## Administration Endpoints

All endpoints in this section require an authenticated, active `admin`.
Unauthenticated, inactive, and `writer` callers receive `403`.

### POST `/users`
Create a `writer` account. Returns `201 UserResponse`. User responses never
include `hashed_password`. A duplicate username returns `409`; invalid fields
return `422`.

### GET `/users`
List all accounts as `UserResponse[]`, ordered by username.

### PATCH `/users/{id}`
Update `role` (`admin | writer`) and/or `is_active`. Username and email are not
modifiable. An empty patch or unknown role returns `422`, an unknown account
returns `404`, and a mutation that would leave no active admin is atomically
rejected with `409`.

```json
{
  "role": "admin",
  "is_active": true
}
```

### GET `/audit-logs` (Story 7.8 / FR71)
Paginated append-only audit trail. Admin only (`403` for writer/guest).
Query: `page`, `page_size` (1–200), optional `user_id`, `username`, `action`,
`start_date`, `end_date` (`YYYY-MM-DD`). Sorted `created_at` DESC.
Invalid range (`start_date` > `end_date`) → `422`.

```json
{
  "items": [
    {
      "id": "uuid",
      "created_at": "2026-07-19T20:00:00+00:00",
      "actor_user_id": "admin-a",
      "actor_username": "admin-a",
      "action": "user.created",
      "target_type": "user",
      "target_id": "writer-b",
      "metadata": { "new_role": "writer" }
    }
  ],
  "total": 1,
  "page": 1,
  "page_size": 50
}
```

MVP actions: `user.created`, `user.role_status.updated`, `dialogue.saved`,
`dialogue.deleted`, `dialogue.share.granted`, `dialogue.share.revoked`.

### GET `/audit-logs/export` (Story 7.8 / FR71)
Same filters as list. Query `format=json|csv` (default `json`). Returns a
downloadable attachment. Admin only. Exports are capped at 10 000 rows; response
headers `X-Audit-Export-Total`, `X-Audit-Export-Returned`, and
`X-Audit-Export-Truncated` indicate whether older matches were omitted.

---

## Context Endpoints (`/api/v1/context`)

### GET `/context/characters`
List all available characters with optional pagination.

**Query Parameters:**
- `page` (optional): Page number (1-indexed)
- `page_size` (optional): Page size (default: 50)
- `fields=index` (optional): each record reduced to `{name, data: {Nom, notion_page_id, values: {Alias}}}`; also accepted by the `locations`, `items`, `species` and `communities` lists. Default: whole records.

**Response:** `CharacterListResponse`

### GET `/context/characters/{name}`
Get a specific character by name.

**Response:** `CharacterResponse`

### GET `/context/locations`
List all available locations with optional pagination.

**Response:** `LocationListResponse`

### GET `/context/locations/{name}`
Get a specific location by name.

**Response:** `LocationResponse`

### GET `/context/items`
List all available items.

**Response:** `ItemListResponse`

### GET `/context/items/{name}`
Get a specific item by name.

**Response:** `ItemResponse`

### GET `/context/species`
List all available species.

**Response:** `SpeciesListResponse`

### GET `/context/species/{name}`
Get a specific species by name.

**Response:** `SpeciesResponse`

### GET `/context/communities`
List all available communities.

**Response:** `CommunityListResponse`

### GET `/context/communities/{name}`
Get a specific community by name.

**Response:** `CommunityResponse`

### GET `/context/locations/regions`
List all available regions.

**Response:** `RegionListResponse`

### GET `/context/locations/scene/sub-locations/{name}`
List the sub-locations of a scene region.

**Response:** `SubLocationListResponse`

### POST `/context/select-context`
Choisit les fiches du GDD utiles à une consigne (présélection de passages sans modèle, puis un seul appel au modèle économique), puis construit le contexte avec elles. Rien n'est enregistré. Refusé à l'invité. Hors pré-filtre du middleware de coût : le budget est contrôlé dans la route, au prix du modèle économique sur le plafond d'un appel (20 000 tokens d'entrée, 4 000 de sortie).

**Request Body:** `SelectContextRequest` — `user_instructions` (requis), `hints` (type → noms ou ids imposés), `hints_mode` (nom → `full` ou `excerpt` ; défaut `excerpt`, complété par les passages que le modèle juge utiles ; `full` : rien n'y est proposé au modèle), `exclude`, `expansion_radius` (défaut 1), `max_tokens_target` (défaut 15 000), `seed` (noté dans la trace), `search_id` (1 à 64 caractères, nom donné par le client pour pouvoir arrêter la recherche), `dialogue_id` (scène de la recherche : `403` `dialogue_access_denied` si l'appelant ne peut pas l'éditer).

**Response:** `SelectContextResponse`
- `selected_elements` : type → fiche → `id`, `name` (un homonyme est rangé sous son id), `mode`, `section_filters` (`include`, `exclude`, `reason`, et `passages` : chemin de section → passages envoyés, section absente = entière), `justification`, et pour l'affichage `sections` (`path`, `title`, `added` = hors de l'extrait habituel ; vide si toute la fiche part) et `sections_chosen`. Suffit à refaire le même contexte sans modèle (`render_selected_elements`).
- `context` : `PromptStructure`, pages système comprises (`flags`, `game_design`, `core_system`, `game_systems`).
- `trace` : passages proposés (`candidates`) et choisis (`passages`), décisions, `context_tokens` (total de `context`), `over_target_tokens` (dépassement tracé, jamais coupé), `fallback_reason`.
- `cost_eur` : coût réel de la recherche, appels en échec compris.

Un échec du modèle reste un `200` : contexte des seules fiches imposées (vide sans elles) et `trace.fallback_reason` (`llm_error`, `token_limit`, `time_limit` après 60 s, `no_submission`, `tools_unsupported` sans clé, `cancelled` si le client l'a arrêtée…).

**Errors:** `401` sans session ; `403` invité ; `422` consigne absente ou vide, ou fiche à la fois imposée et exclue ; `429 QUOTA_EXCEEDED` ; `500` générique si le rendu échoue.

### GET `/context/select-context/estimate`
Coût au plus d'une recherche, en euros : `{ "max_cost_eur": 0.0074 }`. Aucun appel au modèle ; prépare en tâche de fond l'index du GDD pour la recherche qui suit. `403` invité.

### POST `/context/select-context/{search_id}/cancel`
Arrête la recherche de l'appelant qui porte ce nom : l'appel en vol se termine, son résultat est abandonné et son coût est compté. `204`, même si la recherche est finie, inconnue, ou pas encore commencée (elle s'arrête alors avant son appel). `403` invité. Registre en mémoire (un seul worker).

### POST `/context/select-context/status`
Dit quelles fiches choisies ou gardées ont changé dans le GDD chargé. Aucun appel au modèle ; ouvert au lecteur et à l'invité. Même lecture que la génération : une fiche dite absente est une fiche qu'elle omet.

**Request Body:** la sélection `gdd_search` telle qu'elle part avec une génération (ci-dessous).

**Response:** `ChosenFichesStatusResponse`, type de fiche → ids :
- `missing` : fiches absentes du GDD, retrouvées par id (une fiche renommée n'est pas une perte) ;
- `sections_gone` : fiches dont aucune section choisie, ou aucun passage choisi, n'existe plus ; l'extrait habituel part à leur place, sauf en `full_ids`.

Une fiche imposée (`hint_explicit`) n'y figure jamais. Les deux listes sont vides si le GDD chargé n'a aucune fiche narrative ; un seul type vide, lui, a perdu ses fiches. `500` si le GDD n'est pas chargé.

### Recherche jointe à une génération : `context_selections.gdd_search`
Toute route qui reçoit `context_selections` pour construire un prompt accepte la clé facultative `gdd_search` :
- `selected_elements` : fiches de la recherche et fiches gardées par l'auteur, au format de la réponse de `select-context` (`sections` et `sections_chosen` inutiles ; une recherche d'avant le 2026-12-24, sans `passages`, envoie ses sections entières) ;
- `full_ids` (défaut vide) : ids de page des fiches envoyées en entier ; ils l'emportent sur `mode` et `section_filters` ;
- `searched` (défaut `true`) : `false` s'il n'y a que des fiches gardées, sans recherche.

Le serveur la fusionne avec les fiches de la scène en un seul endroit, `services/scene_search_context.py` :
- fiche imposée au lancement (`justification.reason = hint_explicit`) et toujours dans la scène : extrait habituel et passages ajoutés par le modèle ; retirée de la scène : elle ne part plus ;
- fiche choisie par le modèle : envoyée avec ses passages, dans leur texte du jour ; si l'auteur l'ajoute lui-même ensuite (même id de page), sa règle l'emporte ;
- fiche choisie dont toutes les sections ou tous les passages ont disparu du GDD : extrait habituel, pages système comprises ; fiche absente du GDD : omise, sans erreur ;
- fiche de `full_ids` : entière, sans filtre ; sous une recherche, cela vaut aussi pour les PNJ, le PJ, le lieu, sa région et les fiches liées ;
- fiches gardées seules (`searched: false`) : elles s'ajoutent au contexte d'une scène sans recherche ; `full_ids` ne vaut alors que pour elles ;
- flags et règles du jeu : après les fiches.

Clé absente ou `null` : contexte identique à celui d'avant, à l'octet près. `POST …/graph/prompt-preview` rend alors aussi, et seulement avec cette clé, `items[].chosen` (fiches choisies ou gardées) et `items[].fiche_id` (toutes les fiches qui ont une page). `abridged_fiches` et `removed_fiches` (fiches coupées par le budget, nommées) sont toujours rendus, vides si rien n'est coupé.

---

## Dialogue Generation Endpoints (`/api/v1/dialogues`)

### Dialogue Shares (Story 7.6 / FR69)

Owner or admin only. Guests receive `403`. Target must be an active `writer`
account invited by `username`. Co-editors get `can_edit` without `can_delete`.

#### GET `/dialogues/{document_id}/shares`
List active co-editors as `DialogueShareResponse[]`.

#### POST `/dialogues/{document_id}/shares`
Invite a writer. Body: `{ "username": "writer-b" }`. Returns `201`.
Unknown/inactive/non-writer → `404`. Duplicate → `409`. Self/owner share → `400`.
Non-owner non-admin → `403`.

#### DELETE `/dialogues/{document_id}/shares/{user_id}`
Revoke a share. Returns `204`, or `404` if absent.

```json
{
  "document_id": "shared-doc",
  "user_id": "writer-b",
  "username": "writer-b",
  "permission": "writer",
  "created_at": "2026-07-17T10:00:00"
}
```

### Dialogue Permissions (Story 7.7 / FR70)

#### GET `/dialogues/{document_id}/permissions`
Retourne le propriétaire, les co-éditeurs et `can_manage` à tout utilisateur
authentifié non-guest disposant de `can_read`. `can_manage` vaut `true` pour le
propriétaire ou un administrateur. Guest ou utilisateur sans lecture → `403` ;
dialogue absent → `404`.

```json
{
  "owner": {
    "user_id": "writer-a",
    "username": "writer-a"
  },
  "co_editors": [
    {
      "document_id": "shared-doc",
      "user_id": "writer-b",
      "username": "writer-b",
      "permission": "writer",
      "created_at": "2026-07-17T10:00:00"
    }
  ],
  "can_manage": true
}
```

### POST `/dialogues/estimate-tokens`
Estimate token count for a prompt without generating dialogue.

**Request Body:** `EstimateTokensRequest` — les champs communs de `BasePromptRequest` (`user_instructions` et `context_selections` requis ; `npc_speaker_id`, `player_character_id`, `max_context_tokens`, `system_prompt_override`, `author_profile`, `game_rules`, `max_choices`, `narrative_tags`, `vocabulary_config`, `llm_model_identifier`…), plus `field_configs`.

`context_selections` (`ContextSelection`) porte les fiches par type et par mode (`characters_full`, `characters_excerpt`, et de même pour `locations`, `items`, `species`, `communities`), `scene_protagonists`, `scene_location`, `generation_settings` et `gdd_search`.

**Response:** `EstimateTokensResponse` — `context_tokens`, `selection_tokens`, `context_token_breakdown`, `token_count`, `total_estimated_tokens`, `completion_tokens`, `estimated_cost_eur`, `raw_prompt`, `prompt_hash`, `structured_prompt`.

### POST `/dialogues/preview-prompt`
Preview the full prompt that would be sent to LLM.

**Request Body:** `PreviewPromptRequest`

**Response:** `PreviewPromptResponse`

### POST `/dialogues/generate/unity-dialogue`
Generate Unity dialogue nodes using LLM.

Le job d'ouverture d'une scène (`POST /dialogues/generate/jobs`) prend le même corps ; `variant: true` y inscrit
l'appel en « Variante » au suivi d'usage, au lieu de « Première réplique ».

**Request Body:** `GenerateUnityDialogueRequest` — les champs communs de `BasePromptRequest`, plus `reasoning_effort`, `reasoning_summary`, `top_p`, `dialogue_id` et `variant`.

**Response:** `GenerateUnityDialogueResponse` — `json_content`, `title`, `raw_prompt`, `prompt_hash`, `estimated_tokens`, `warning`, `structured_prompt`, `reasoning_trace`.

### POST `/dialogues/batch-export`
Validate persisted documents before download (FR50). Writes nothing: the dialogue files keep everything the author created.

**Request Body:** `BatchExportRequest` — `document_ids[]`, `skip_validation`.

**Response:** `BatchExportResponse` — `exported[]`, `failed[]`, `cancelled`, `success`.

### GET `/dialogues/{document_id}/preview-export`
Preview export for a persisted document without download (FR53).

**Response:** `ExportPreviewResponse` — `json_content`, `size_bytes`, `node_count`, `filename`, `schema_valid`, `errors[]`.

### POST `/dialogues/batch-preview-export`
Batch preview for library selection (FR53).

**Request Body:** `BatchExportPreviewRequest` — `document_ids[]`.

**Response:** `BatchExportPreviewResponse`.

### GET `/dialogues/{document_id}/download`
Download the Unity export copy of a dialogue, normalized on the fly (FR52). `Content-Disposition: attachment`.

### POST `/dialogues/batch-download`
Download multiple export copies as ZIP.

**Request Body:** `BatchDownloadRequest` — `filenames[]`, `compression`, `filename_strategy` (`preserve` | `slug`, entry names).

---

## Export logs (`/api/v1/exports`)

### GET `/exports/logs`
List Unity export logs (FR54). JWT required.

**Query:** `start_date`, `end_date` (default last 30 days), `status` (`success` \| `failure`).

**Response:** `ExportLogsResponse` — `entries[]`, `total_count`, `success_count`, `failure_count`.

Storage: `data/logs/exports/YYYY-MM-DD.json` via `ExportLogService`.

---

## Graph Editor Endpoints (`/api/v1/unity-dialogues/graph`)

Tous les routes ci-dessous exigent un **JWT** (`Authorization: Bearer …`), comme les autres routes graphe (`Depends(get_current_user)` dans `api/main.py`). Les schémas détaillés sont dans `api/schemas/graph.py`.

### Persistance et I/O

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `POST` | `/unity-dialogues/graph/load` | Charger un graphe depuis le stockage |
| `POST` | `/unity-dialogues/graph/save-and-write` | Sauvegarde + écriture disque (flux principal client) |
| `POST` | `/unity-dialogues/graph/preview-export` | Preview export graphe sans écriture (FR53) |

### Validation et flux

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `POST` | `/unity-dialogues/graph/validate` | Structure (orphelins, références, cycles) |
| `POST` | `/unity-dialogues/graph/validate-schema` | Conformité schéma JSON Unity (FR48) |
| `POST` | `/unity-dialogues/graph/validate-lore-explicit` | Contradictions lore explicites (texte vs GDD) |
| `POST` | `/unity-dialogues/graph/simulate-flow` | Simulation de parcours / couverture |
| `POST` | `/unity-dialogues/graph/calculate-layout` | Recalcul de layout côté serveur |

### Qualité graphe (heuristiques + LLM)

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `POST` | `/unity-dialogues/graph/detect-ai-slop` | Détection motifs « AI slop » (FR43) |
| `POST` | `/unity-dialogues/graph/detect-context-dropping` | Détection context dropping vs contexte GDD (FR44) ; fusionne options requête + règles persistées (`ContextDroppingRulesService`) |
| `POST` | `/unity-dialogues/graph/evaluate-dialogue-quality` | Juge qualité narrative via LLM (FR42) |

### Coût et génération

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `POST` | `/unity-dialogues/graph/estimate-cost` | Estimation coût/tokens |
| `POST` | `/unity-dialogues/graph/generate-node` | Génération de nœud |

**Notes d'intention (story 20.23)** : `GenerateNodeRequest.intent_notes` (booléen facultatif ; absent = défaut
serveur `intent_notes_default` de `config/llm_config.json`, `false`, décision de l'auteur du 2026-12-19) demande au modèle une intention par nœud. Champ de `GraphGenerationSettings` ; le front l'envoie toujours, depuis la case « Notes d'intention » de Réglages › Modèles et budget.
Elle ne vit jamais dans un nœud : `GenerateNodeResponse.intentions` = `{node_id: texte}` des nœuds rendus, `null`
sans intention. Même champ sur le job diffusé
(`generate-node/jobs`, `result` de `complete`) et les résultats de lot de scène (`scene-lots`, `response`).

### Historique nœud / prompts

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/unity-dialogues/graph/prompt` | Récupération prompt associé au nœud (paramètres query selon schéma) |
| `POST` | `/unity-dialogues/graph/nodes/{node_id}/accept` | Accepter proposition générée |
| `POST` | `/unity-dialogues/graph/nodes/{node_id}/reject` | Rejeter |

**Schémas** : corps et réponses typés dans `api/schemas/graph.py` (ex. `DetectContextDroppingRequest` / `DetectContextDroppingResponse` avec `kind` : `context_dropping` \| `too_subtle` \| `mandatory_missing`).

---

## Conversations IA (`/api/v1/ai-conversations`)

Discuter avec l'IA qui a produit un nœud (« pourquoi ce choix ? »). Back-end générique à
**sujets enfichables** ; premier sujet : `dialogue_node`. Étude et architecture :
`docs/architecture/conversations-ia.md` ; logique : `services/ai_conversation_service.py` ;
schémas : `api/schemas/ai_conversations.py`. JWT requis.

**Règles** : une conversation est **privée** à son auteur (celle d'un autre ⇒ `404`).
L'accès au dialogue (`DocumentPersistenceService.require_access`) est revérifié à la
création, à chaque lecture et à chaque message. Invité ⇒ `403` sur toute écriture.
À la création, la génération est **copiée** (instantané) : une régénération du nœud ou la
rotation des journaux d'usage ne change pas une conversation existante. Le modèle reçoit
les instructions d'origine (sans la consigne d'appel de fonction), les messages d'origine,
sa sortie exacte (message assistant), une note de l'application — avec, s'il est lisible
dans le dialogue, le nœud tel qu'il est aujourd'hui (l'auteur a pu le retoucher) — puis
l'historique ; la question est le prompt du tour. Plafond : **40 messages** par conversation.
Les tours d'une même conversation sont joués l'un après l'autre (deux questions simultanées :
la seconde attend la première et la voit dans son contexte).

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `POST` | `/ai-conversations` | Crée une conversation → `201` + `AIConversationResponse` |
| `GET` | `/ai-conversations` | Liste les conversations de l'utilisateur (filtres `subject_kind`, `dialogue_id`, `node_id` ; `node_id` exige `dialogue_id`) → `AIConversationSummaryResponse[]` |
| `GET` | `/ai-conversations/{id}` | Détail : instantané de génération + messages |
| `POST` | `/ai-conversations/{id}/messages` | Pose une question → `201` + `{user_message, assistant_message}` |
| `POST` | `/ai-conversations/preview` | Trace de génération et estimation du premier tour, **sans** créer de conversation ni appeler le LLM → `AIConversationPreviewResponse` (story 20.21) |
| `POST` | `/ai-conversations/{id}/estimate` | Estimation du prochain tour (historique + question en cours), aucun appel → `AIConversationTurnEstimate` (story 20.21) |

**Corps `POST /ai-conversations`** :

```json
{
  "subject": {"kind": "dialogue_node", "dialogue_id": "mon_dialogue", "node_id": "node-…"},
  "llm_model_identifier": null
}
```

`subject` est une union discriminée sur `kind` : `dialogue_node`, `gdd_query`
(`{"kind": "gdd_query", "question": "…"}`, 4 000 caractères au plus) et `ui_help`
(`{"kind": "ui_help", "question": "…", "screen": "scene.script", "shortcuts": ["…"]}`, `screen`
parmi `scene.script`, `scene.graphe`, `scene.jouer`, `accueil`, `fiches`, `reglages`, `profils`,
80 raccourcis de 160 caractères au plus ; story 20.22). Pour ces deux sujets, `generation.sources[]`
liste les extraits envoyés (`key` = numéro, `kind` `fiche`\|`guide`, `name`, `category`,
`category_label`, `entry_id`, `guide_id`, `section_id`), `generation.screen` / `screen_label`
l'écran d'une question sur l'outil, et chaque message assistant porte `sources[]` = extraits cités
par sa ligne finale `SOURCES : n, m`, retirée de `content`. Le filtre `dialogue_id` de la liste
n'en rend aucune. `dialogue_id` accepte la forme avec ou sans
`.json` ; la trace est cherchée sous les deux, la plus récente gagne. Un record antérieur au
suivi par appel (`call_id` absent) dont la requête a produit d'autres appels n'est pas rejoué
(lien nœud → génération non fiable) ⇒ `404 generation_trace_not_found`.

Modèle : celui demandé (normalisé ; refusé s'il n'est pas configuré ⇒ `422 unknown_model`),
sinon celui de la génération (normalisé) s'il est encore configuré, sinon `default_model`. Si
le modèle de la conversation est retiré de la configuration, chaque tour utilise
`default_model` (le `model_name` du message assistant indique le modèle réellement utilisé).
La chaîne de repli (`fallback_chain`) s'applique comme pour la génération du graphe.

**Réponse (`AIConversationResponse`)** : `id`, `subject`, `title`, `model_name`,
`generation` (`output_text` = arguments de l'appel de fonction ou texte produit,
`reasoning_summary` = résumé lisible du raisonnement s'il a été fourni, `model_name` d'origine,
`generated_at`, `request_id`, `call_id`, `output_line` = réplique écrite par la génération,
lue dans `output_text` — `node.line` ou `line` — sinon `null`, `intention` = intention déclarée à la génération
(champ `intention` de `output_text`, story 20.23) sinon `null`, `option_rank` / `option_count`
= option gardée par l'auteur s'il l'a notée, sinon `null`), `messages[]` (`id`, `position`, `role`
`user`\|`assistant`, `content`, `reasoning_summary`, `llm_call_id`, `model_name`, `cost_usd`,
`created_at`), `created_at`, `updated_at`, `max_messages` (plafond, 40).

**Corps `POST /ai-conversations/preview`** : `{"subject": {...}, "content": "", "llm_model_identifier": null}`
(`content` = question en cours, comptée dans l'estimation),
mêmes règles que la création (accès, trace, modèle ; invité ⇒ `403`). Réponse :
`{generation, estimate, max_messages}`, `estimate` = `{model_name, prompt_tokens,
completion_tokens, estimated_cost_usd, estimated_cost_eur}` (tokens ≈ caractères / 4,
1 000 de complétion, euros convertis par le serveur). Hors pré-filtre du middleware de coût.

**Corps `POST /ai-conversations/{id}/estimate`** : `{"content": ""}` (question en cours, 0–4000
caractères). Réponse : `AIConversationTurnEstimate`. Conversation d'un autre ⇒ `404`, accès au
dialogue perdu ⇒ `403`, invité ⇒ `403`.

**Corps `POST /ai-conversations/{id}/messages`** : `{"content": "Pourquoi ce ton ?"}` (1–4000
caractères, non blanc). La paire question/réponse n'est persistée que si le modèle répond.

**Erreurs** (enveloppe standard `{"error": {"code", "message", "details", "request_id"}}`) :

| Statut | `error.code` | Cas |
|--------|--------------|-----|
| `403` | `dialogue_access_denied` | Pas (ou plus) d'accès en lecture au dialogue |
| `403` | `AUTHORIZATION_ERROR` | Session invitée sur une écriture |
| `404` | `generation_trace_not_found` | Nœud sans génération exploitable (écrit à la main, record absent, en échec ou sortie vide) ; rien n'est créé |
| `404` | `NOT_FOUND` | Conversation absente ou d'un autre utilisateur |
| `409` | `conversation_full` | 40 messages atteints ; aucun appel LLM |
| `422` | `unknown_model` | `llm_model_identifier` absent de la configuration ; rien n'est créé |
| `422` | `VALIDATION_ERROR` | Sujet inconnu ou invalide, contenu vide ou trop long |
| `429` | `QUOTA_EXCEEDED` | Budget LLM dépassé (`details.percentage`, `details.estimated_cost`) ; aucun appel LLM |
| `502` | `llm_error` | Client LLM impossible à créer, réponse en erreur (`Erreur…`, indisponibilité Mistral / OpenRouter), vide, ou appel non enregistré par un client qui trace son usage ; aucun message persisté |
| `503` | `ALL_LLM_PROVIDERS_UNAVAILABLE` | Chaîne de repli épuisée |

**Traçabilité nœud → appel LLM** : chaque appel LLM a un `call_id` unique dans
`data/llm_usage/` ; generate-node, jobs batch (parent par parent, au fil du lot)
et expand-tree annotent chaque nœud renvoyé sur **son** appel
(`GET /llm-usage/dialogue/{dialogue_id}/generation-logs`). L'annotation n'a lieu que si
l'utilisateur peut **éditer** le dialogue visé (`require_edit`) : sinon la génération est
servie normalement mais rien n'est rattaché au dialogue (le record annoté est ce qu'une
conversation rejoue, instructions comprises). Les modèles GPT-5.6 / GPT-6.x reçoivent
`reasoning.summary: "auto"` par défaut.

---

## Guides d'auteur (`/api/v1/help`)

Story 20.22. Lecture ouverte à tout utilisateur, invité compris (JWT ou session invité). Seuls
les fichiers de `docs/guides/auteur/*.md` sont servis (id `^[a-z0-9][a-z0-9-]{0,63}$`, présent dans
le dossier) ; tout autre id ⇒ `404`. Router : `api/routers/help.py` ; logique :
`services/help_guides.py`.

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/help/guides` | `{guides: [{id, title, sections: [{id, title}]}]}` |
| `GET` | `/help/guides/{id}` | `{id, title, sections: [{id, title, text}]}` ; `text` = markdown simple (paragraphes, listes) ; texte avant le premier `##` = section `en-bref` |

---

## Validation rules — context dropping (`/api/v1/validation/rules`)

Persistance des **règles** utilisées par défaut lors d’un `POST .../detect-context-dropping` (priorité : champs fournis dans la requête > fichier persisté > défauts). Implémentation : `services/context_dropping_rules_service.py` → fichier `data/validation-rules/context-dropping.json` (UTF-8, créé au besoin).

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/validation/rules/context-dropping` | Lire les règles (défauts si fichier absent). JSON corrompu → `422` avec message explicite |
| `PUT` | `/validation/rules/context-dropping` | Remplacer les règles (`ContextDroppingRulesSchema` dans `api/schemas/validation_rules.py`) |

**Corps `PUT` (champs principaux)** : `rules_profile` (`strict` \| `light`), `tolerance` optionnelle `[0,1]`, `mandatory_info` (liste de labels obligatoires dans le graphe), `dialogue_type_overrides`, `schema_version`.

**Auth** : JWT requis (`api/main.py`, router `validation_rules`).

---

## Vocabulaire et guides narratifs (`/api/vocabulary`, `/api/narrative-guides`)

Préfixe `/api`, sans `v1`. Le contenu (termes, texte des guides) ne sort pas par l'API : le serveur l'ajoute lui-même aux prompts.

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/api/vocabulary/stats` | `VocabularyStatsResponse` : `total` et nombre de termes par popularité (`by_popularité`) |
| `POST` | `/api/vocabulary/sync` | Relit le vocabulaire dans Notion. `VocabularySyncResponse` : `success`, `terms_count`, `last_sync`, `error` |
| `POST` | `/api/narrative-guides/sync` | Relit les guides dans Notion. `NarrativeGuidesSyncResponse` : `success`, longueur de chaque guide, `last_sync`, `error` |

---

## Mechanics Flags (`/api/v1/mechanics/flags`)

### GET `/mechanics/flags`
Catalogue des flags, lu dans `data/UnityData/*.csv`. L'API ne l'écrit pas.

**Query Parameters (optionnels) :** `q`, `category`, `favorites_only`, `semantic_type`, `scope`.

**Response:** `FlagsCatalogResponse` (`flags[]`, `total`).

---

## Mechanics Systems Integration (`/api/v1/mechanics/systems`)

### GET `/mechanics/systems/integration`
Catalogue des familles de systèmes de jeu utilisables dans les dialogues (FR94).

**Response:** `GameSystemsIntegrationCatalogResponse`

```json
{
  "families": [
    {
      "id": "attributes_skills",
      "label": "Caractéristiques & Compétences",
      "description": "Tests tentables : caractéristique + compétence + modificateurs vs DD."
    },
    {
      "id": "effort",
      "label": "Gestion de l'Effort",
      "description": "Pool preview par défaut 10 PE, coûts d'Effort et choix grisés si insuffisant."
    },
    {
      "id": "reputation",
      "label": "Réputation",
      "description": "Admiration, Prestige et Crainte avec cible sociale et paliers calculés."
    }
  ],
  "runtime_source": {
    "status": "disconnected",
    "label": "Source runtime externe (Unity/API/fichier config)",
    "editing_blocked": false,
    "message": "Source runtime externe non connectée : édition locale disponible via preview simulée."
  }
}
```

**Comportement actuel :** en local, `runtime_source.status` reste `disconnected` ; `editing_blocked` est `false`. Voir `services/game_systems_integration_service.py`.

**Reste à faire :** connexion runtime live (Unity/API) non implémentée.

### GET `/mechanics/systems/skill-check-catalog`

Catalogue caractéristiques + compétences pour l'éditeur de tests Unity (`Attribut+Compétence:DD`) et l'autocomplétion frontend.

**Response:** `SkillCheckCatalogResponse`

```json
{
  "attributes": [
    { "id": "Sociabilité", "label": "Sociabilité" },
    { "id": "Puissance", "label": "Puissance" }
  ],
  "skills": [
    { "id": "Tromperie", "label": "Tromperie" },
    { "id": "Diplomatie", "label": "Diplomatie" }
  ]
}
```

- **Attributs** : 8 caractéristiques canoniques (`services/skill_check_catalog.py` — `CORE_ATTRIBUTE_ENTRIES`).
- **Compétences** : lues depuis `data/UnityData/SkillCatalog.csv` via `SkillCatalogService`.

**Client TS :** `frontend/src/api/skillCheckCatalog.ts`. Guide : [`docs/guides/game-systems-integration.md`](../guides/game-systems-integration.md).

### GET `/mechanics/systems/trait-catalog`

Catalogue des traits (story 20.19) pour l'autocomplétion et le refus à la saisie des traits requis : chaque libellé de `data/UnityData/TraitCatalog.csv`, ses alias de genre (dérivés côté serveur par `services/trait_gender_aliases.py`, écrits sous le libellé : « Loyal » ⇒ `Loyale`), son axe, sa sphère et son pôle.

**Response:** `TraitCatalogResponse`

```json
{
  "traits": [
    { "label": "Loyale", "aliases": ["Loyal"], "axis": "Loyale_Traîtresse", "sphere": "Caractère", "pole": "positive" },
    { "label": "Empathique", "aliases": [], "axis": "Empathique_Insensible", "sphere": "Caractère", "pole": "positive" }
  ]
}
```

- `pole` : `positive` ou `negative` (colonne du CSV) ; épicène ⇒ `aliases: []`.
- Catalogue introuvable : `{ "traits": [] }` (le front passe en saisie libre).

**Client TS :** `frontend/src/api/traitCatalog.ts` (`useTraitCatalog`, cache de module).

---

## Mechanics Rename (`/api/v1/mechanics/rename`)

Renommer un trait, une compétence ou un flag (story 20.19 lot B, R21) dans la scène ouverte ou
dans toutes les scènes. Aucun appel LLM. Invité : **403**. Occurrences définies par
`services/mechanics_rename.py` (miroir front `frontend/src/utils/mechanicsOccurrences.ts`, attendus
partagés `tests/fixtures/mechanics_occurrences.json`) :

| `kind` | Champs lus et réécrits |
|---|---|
| `trait` | `choices[].traitRequirements[].trait` |
| `skill` | compétence de `test` (`Caractéristique+Compétence:DD`), réponse et nœud ; caractéristique et DD inchangés |
| `flag` | `flagId` des atomes de `visibilityConditions` (nœud, réponse), `choices[].choiceEffects[].flagId`, `consequences.flag`, `dialogueFlags[].flagId` (déclaration ; si la cible est déjà déclarée, la déclaration renommée disparaît) |

Comparaison : casse, accents et espaces ignorés ; une valeur déjà égale à la cible n'est pas une
occurrence. La cible est canonisée par le catalogue du type (`TraitCatalog.csv` libellé ou alias de
genre ⇒ libellé, `SkillCatalog.csv` id ou libellé ⇒ id, `FlagCatalog.csv` ⇒ id).

**Le document ouvert (`exclude_document_id`) n'est jamais lu ni écrit par le serveur** : le front le
renomme dans son store, en une étape d'undo, frappes non enregistrées comprises.

### POST `/mechanics/rename/preview`

```json
{ "kind": "trait", "from": "Empatique", "to": "empathique", "scope": "all",
  "document_id": "la-dette", "exclude_document_id": "la-dette" }
```

`scope` : `document` (seul `document_id`) ou `all` (tous les dialogues que l'utilisateur peut lister,
`DocumentPersistenceService.can_list`). Rien n'est écrit.

**Response:** `MechanicRenamePreviewResponse` — `kind`, `source`, `target` (canonique), `total`,
`documents[]` : `{document_id, title, count, revision, writable, occurrences[]}` ; occurrence =
`{node_id, excerpt, choice_index, choice_key, field, path, value}` (`field` : `trait`, `test`,
`condition`, `effect`, `pose`, `declaration` ; `choice_key` = `choiceId`, sinon `__idx_<i>`).
Seuls les documents qui portent la mécanique sont listés. `writable: false` = lecture seule, jamais écrit.

### POST `/mechanics/rename`

Même corps, plus `revisions: {document_id: revision}` lues par l'aperçu : seuls ces documents sont
écrits, chacun à sa révision (`write_document`, `must_exist`). **Response:**
`MechanicRenameApplyResponse` — `results[]` : `{document_id, title, status, count, revision}` avec
`status` ∈ `renamed` (nouvelle `revision`), `conflict` (révision changée depuis l'aperçu, non écrit),
`forbidden` (lecture seule), `unchanged` (plus rien à renommer), `missing` (introuvable) ;
`renamed_count`, `renamed_documents`.

**Erreurs (422)** : `MECHANIC_TARGET_NOT_IN_CATALOG` (`details.to`, `details.suggestion`),
`MECHANIC_RENAME_SOURCE_INVALID` (`from` vide ou déjà égal à la cible).

**Client TS :** `frontend/src/api/mechanicsRename.ts` ; fenêtre `components/scene/mechanics/RenameMechanicWindow.tsx`.

---

## Documents Endpoints (`/api/v1/documents`)

Persistance des dialogues canoniques (blob JSON source de vérité + révision
`.meta`, layout sidecar et index propriétaire SQLite). Toutes les lectures et
mutations exigent le propriétaire ou un administrateur. Un fichier historique
non indexé reste administrable mais n'est jamais attribué implicitement.
`DISABLE_AUTH=true` conserve le bypass administrateur local.

### GET `/documents/check-migration`
Vérifie les documents nécessitant une migration de schéma.

**Response:** `CheckMigrationResponse` (liste de documents à migrer).

### GET `/documents/{document_id}`
Charge le document JSON persisté et sa révision.

**Response:** `DocumentGetResponse` — `document`, `revision`, `saveId` (nom donné par le client à
l'enregistrement qui a écrit cette révision, `null` sinon), `capabilities`
(`can_read`, `can_edit`, `can_delete`, `is_owner`).

### PUT `/documents/{document_id}`
Met à jour le document avec contrôle de révision optimiste (409 si conflit).

**Request Body:** `PutDocumentRequest` — `revision`, `document`, `createOnly?`, `versionOrigin?`,
`saveId?`, `afterSaveId?`. `saveId` nomme l'enregistrement : au `409`, le client reconnaît un de ses
envois dont la réponse s'est perdue. `afterSaveId` accompagne une révision devinée (page quittée pendant
un envoi) : `409` si la révision en place n'a pas été écrite par l'enregistrement de ce nom.

**Response:** `PutDocumentResponse` — inclut `validationReport` (schéma Unity, flags, effets, **diagnostics sociaux FR94**).

Une création (`revision: 1`, fichier absent) attribue le dialogue à l'utilisateur
courant. `createOnly: true` réserve atomiquement le nom et retourne `409` avec
l'état canonique si le fichier existe, y compris à révision 1. Codes d'erreur :
`403` hors propriétaire/admin, `409` en conflit de
révision, `400/422` en validation ; aucun de ces statuts ne déclenche de voie
d'écriture legacy.

Codes diagnostic sociaux possibles dans `validationReport` :

| Code | Condition |
|------|-----------|
| `social_system_confusion` | `Influence` ou `Respect` utilisés comme axe de Réputation |
| `reputation_palier_runtime_only` | `RepPalier*` stocké dans `dialogueFlags` |

### DELETE `/documents/{document_id}`
Supprime le document et ses fichiers associés (`.meta`, layout, journal d'édition, versions de la scène).

**Response:** `204 No Content`

### GET `/documents/{document_id}/layout`
Charge le layout graphe (sidecar, révision `.layout.meta`).

**Response:** `LayoutGetResponse`

### PUT `/documents/{document_id}/layout`
Persiste le layout avec contrôle de révision.

**Request Body:** `PutLayoutRequest` — `revision`, `layout`.

**Response:** `PutLayoutResponse`

### GET `/documents/{document_id}/journal`
Charge le journal d'édition du dialogue (story 20.17, architecture A12) : versions, options,
provenance et notes écartées par réplique. Jamais lu par l'export Unity.

**Response:** `EditJournalGetResponse` — `{ journal: { entries }, revision }` ; journal absent →
`{ journal: { entries: {} }, revision: 1 }`. Lecture ouverte à qui peut lire le document
(invité compris). `404` si le document n'existe pas.

### PUT `/documents/{document_id}/journal`
Enregistre le journal avec son **propre** compteur de révision : ni la révision ni la date de
modification du document ne bougent.

**Request Body:** `PutEditJournalRequest` — `{ journal, revision }`.

**Response:** `PutEditJournalResponse` — `{ revision }`. `409` avec `{ journal, revision }` du
serveur si la révision est périmée (le front fusionne par id de version et relance une fois),
`403` sans droit d'édition, `404` document absent, `413` (`edit_journal_too_large`) au-delà de 2 Mio.

### GET `/documents/{document_id}/versions`
Versions de la scène entière (story 10.5), de la plus récente à la plus ancienne. Le serveur les garde
lui-même pendant `PUT /documents/{document_id}` : aucune route n'en crée, n'en supprime ni n'en restaure.
Le PUT accepte `versionOrigin` (`lot`, `rename`, `restore`, `merge`, `conflict`, facultatif) : l'état qu'il
remplace est alors gardé sous cette origine. `conflict` (même champ écrit des deux côtés) se garde à chaque
fois, à la place d'un conflit récent du même auteur dont il porte tout le texte, 50 sans nom au plus ;
`merge` (versions réunies sans collision) garde la première puis une par 10 minutes. Jamais lu par
l'export Unity.

**Response:** `SceneVersionListResponse` — `{ current: { at, by } | null, versions: [{ id, at, by, origin,
name, replyCount }] }`, `origin` ∈ `writing|deletion|lot|rename|restore|merge|conflict|backup`
(`backup` : ajoutée depuis une archive). Lecture ouverte à qui peut lire
le document. `404` si le document n'existe pas.

### GET `/documents/{document_id}/versions/{version_id}`
**Response:** `SceneVersionResponse` — `{ version, document, scene, layout }`. `404` version inconnue,
`422` (`SCENE_VERSION_UNREADABLE`) si son fichier est absent ou abîmé.

### PATCH `/documents/{document_id}/versions/{version_id}`
Nomme une version (120 caractères au plus) ; `null` ou vide retire le nom. Une version nommée n'est jamais élaguée.

**Request Body:** `PatchSceneVersionRequest` — `{ name }`. **Response:** `SceneVersionItem`. `403` sans droit d'édition.

### Sauvegardes des scènes : `/scene-backups`
Archives de toutes les scènes (story 10.3). Invité : `403` sur chaque route. Aucune route ne remplace le
contenu d'une scène présente.

- **GET `/scene-backups`** → `SceneBackupsResponse` — `{ archives: [{ id, created_at, size_bytes, readable,
  scene_count, unreadable_scene_count, kept_as }], late, late_days, failure, running, remote: { status, at,
  reason } }`, de la plus récente à la plus ancienne ; `kept_as` ∈ `daily|monthly|null`, `remote.status` ∈
  `off|pending|sending|sent|failed`.
- **POST `/scene-backups`** → `201`, l'archive créée ; une sauvegarde déjà en cours rend son résultat aux deux
  demandes. `507` disque plein, `500` autre échec (`SCENE_BACKUP_FAILED`), sans archive partielle.
- **GET `/scene-backups/{archive_id}/scenes`** → `{ scenes: [{ document_id, title, reply_count, version_count,
  readable, updated_at, on_server }] }`.
- **GET `/scene-backups/{archive_id}/download`** → le fichier zip.
- **POST `/scene-backups/{archive_id}/scenes/{document_id}/recover`** → `{ outcome, version_name, owner_kept,
  can_open }`, `outcome` ∈ `recreated|version_added`, décidé au moment de l'écriture. `owner_kept: false` :
  propriétaire inconnu du serveur, la scène va au compte qui récupère.

`404` archive ou scène inconnue ; `422` archive abîmée (`SCENE_BACKUP_UNREADABLE`) ou état illisible d'une scène
présente (`SCENE_CONTENT_UNREADABLE`), sans rien modifier.

### POST `/documents/{document_id}/preview`
Preview scénario avec état simulé (flags, réputation legacy, stats FR94).

**Request Body:** `DialoguePreviewRequest`

```json
{
  "revision": 3,
  "flag_states": {},
  "reputation_states": {},
  "game_systems_state": {
    "attributes": { "sociabilite": 4 },
    "skills": { "tromperie": 3 },
    "effort_pool": 10,
    "reputation_values": {
      "fr94::HEROINE_A::community::garde::Admiration::community_calculated": 35
    },
    "faction_titles": { "garde": "garde_capitaine" }
  }
}
```

**Response:** `DialoguePreviewResponse` — agrégats de masquage (`nodes_masked`, `choices_masked`, listes d'IDs), écho `game_systems_state`, `simulation_limits`, `visibility_warnings`.

Exemple `simulation_limits` (agrégat communautaire) :

```json
[
  "Agrégat communautaire simulé localement : témoins, propagation et poids PNJ restent responsabilité runtime."
]
```

**Guide utilisateur :** [`docs/guides/game-systems-integration.md`](../guides/game-systems-integration.md)

---

## Configuration Endpoints (`/api/v1/config`)

Schémas : `api/schemas/config.py` et `api/schemas/dialogue.py`. Les écritures de modèles et de configuration LLM sont réservées à l'administrateur.

### Modèles LLM

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/config/llm` | Configuration LLM (`LLMConfigResponse`) |
| `PUT` | `/config/llm` | Remplace les clés envoyées |
| `GET` | `/config/llm/models` | Catalogue des modèles (`LLMModelsListResponse`) |
| `POST` | `/config/llm/models` | Ajoute ou remplace un modèle OpenRouter ; `201` |
| `PATCH` | `/config/llm/models/{api_identifier}` | Modifie un modèle OpenRouter |
| `DELETE` | `/config/llm/models/{api_identifier}` | Retire un modèle OpenRouter ; `204` |

### Champs de contexte

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/config/context-fields/default` | Champs essentiels et champs par défaut (`DefaultFieldConfigResponse`) |
| `GET` | `/config/context-fields/{element_type}` | Champs détectés dans les fiches d'un type (`ContextFieldsResponse`) |
| `POST` | `/config/context-fields/suggestions` | Champs suggérés pour un contexte de génération |
| `POST` | `/config/context-fields/preview` | Aperçu du contexte des fiches données (`ContextPreviewResponse`) |
| `POST` | `/config/context-fields/invalidate-cache` | Oublie les champs détectés ; `element_type` facultatif |

### Prompts et chemins

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/config/default-system-prompt` | Prompt système par défaut |
| `GET` | `/config/template-file-paths` | Dossiers des prompts et profils sur le serveur |
| `GET` | `/config/unity-dialogues-path` | Dossier des dialogues Unity |
| `PUT` | `/config/unity-dialogues-path` | Change ce dossier |

---

## GDD Notion Sync Endpoints

All routes require JWT (`Authorization: Bearer <token>`). Schémas : `api/schemas/gdd_notion_sync.py`.

### GET `/gdd-notion-sync/config`

**Response:** `GddNotionSyncConfigResponse` — `config` (sources, `included_categories`, `sync_interval_minutes`, `auto_sync_enabled`, `archive_retention_count`, `token_configured`, etc.) ; **aucun secret** dans le corps.

### PUT `/gdd-notion-sync/config`

**Request Body:** `GddNotionSyncConfigUpdate` — champs optionnels ; `notion_token` si fourni remplace le fichier token (jamais renvoyé).

**Response:** même forme que GET.

### POST `/gdd-notion-sync/test-connection`

**Response:** `GddNotionConnectionTestResponse` (`ok`, `message`, métadonnées bot optionnelles).

### POST `/gdd-notion-sync/preview-database-row`

**Request Body:** `GddNotionPreviewDatabaseRequest` — `{ "category_file": "..." }` (doit correspondre à une source `database`).

**Response:** `GddNotionPreviewDatabaseResponse` — première ligne mappée comme en sync (debug / UI).

### POST `/gdd-notion-sync/sync`

**Query Parameters:**

- `full` (bool, default `false`) — sync complète (archive, staging, miroir).
- `mirror_rebuild` (bool) — **déprécié, sans effet**.
- `resume` (bool) — reprendre une sync complète (`full=true` obligatoire ; mutuellement exclusif avec `fresh`).
- `fresh` (bool) — abandon checkpoint + nouveau run complet (`full=true` obligatoire).
- `category_file` (string[], répétable) — limite le run à une ou plusieurs bases (incompatible avec `resume=true`).
- `included_filter` (`persisted` | `ui`, default `persisted`) — `persisted` : filtre `included_categories` sauvegardé ; `ui` : filtre éphémère via `included_category`.
- `included_category` (string[], répétable) — avec `included_filter=ui` : bases cochées pour ce run uniquement. Absent ou liste vide = toutes les bases et fiches page éligibles.

**Response:** `GddNotionSyncRunResponse` (`success`, `message`, `updated_entities`, `partial_errors`).

### GET `/gdd-notion-sync/full-sync-checkpoint`

**Response:** `GddFullSyncCheckpointResponse` — reprise possible, staging orphelin, fichiers terminés, etc.

### DELETE `/gdd-notion-sync/full-sync-checkpoint`

**Response:** `GddFullSyncCheckpointAbandonResponse` — supprime checkpoint et `.staging/` associé.

### POST `/gdd-notion-sync/full-sync/pause` | `/unpause` | `/cancel`

**Response:** `GddFullSyncPauseResponse` (`ok`, `message`).

### GET `/gdd-notion-sync/status`

**Response:** `GddNotionSyncStatusResponse` — dernier run persisté.

### GET `/gdd-notion-sync/sync-progress`

**Response:** `GddNotionSyncProgressResponse` — polling progression (phase, pages, source courante, `paused`).

### GET `/gdd-notion-sync/notebooklm-export`

**Query Parameters:** `max_files` (int, 1–128, default 64) — nombre max de fichiers Markdown dans le ZIP (README + thèmes et suites `-partNN`).

**Response:** `application/zip` ; en-tête `Content-Disposition: attachment; filename="gdd-notebooklm-export.zip"`. Erreurs : `400` si validation métier (`ValueError`), `500` si lecture disque (`OSError`).

### GET `/gdd-notion-sync/archives`

**Query Parameters:** `limit` (1–100, default 20).

**Response:** `GddArchivesListResponse` — liste de `GddArchiveEntrySchema`.

### POST `/gdd-notion-sync/archives/{archive_id}/restore`

**Request Body (optional):** `GddArchiveRestoreRequest` — `{ "backup_current": true }` par défaut si corps absent.

**Response:** `GddArchiveRestoreResponse` (`ok`, `message`, `new_backup_id` optionnel).

**Guide détaillé (chemins disque, comportement full/resume, NotebookLM) :** [GDD Notion Sync](../guides/GDD_NOTION_SYNC.md).

---

## Document Endpoints (`/api/v1/documents`)

Canonical Unity dialogue documents with optimistic locking (`revision` in sidecar `.meta` files). Layout sidecars live under `Assets/Layouts/` (separate from dialogue JSON in `Assets/Dialogue/`). An SQLite index records ownership without replacing the Unity JSON source of truth. Reads and mutations require the owner or an administrator; historical unindexed files remain admin-only and are never claimed implicitly. `DISABLE_AUTH=true` keeps the local administrator bypass. Implementation: `api/routers/documents.py`, `services/document_persistence_service.py`, client `frontend/src/api/documents.ts`.

### GET `/documents/check-migration`

Lists v1.1.0 documents missing `choiceId` on at least one choice (CI / pre-commit gate).

**Response:** `CheckMigrationResponse` — `{ "needsMigration": [{ "documentId", "path" }] }`

### GET `/documents/{document_id}`

Load persisted document with `schemaVersion` and `revision`.

**Response:** `DocumentGetResponse` — `{ document, schemaVersion, revision, saveId, capabilities }`, where `capabilities` contains `can_read`, `can_edit`, `can_delete`, and `is_owner`.

**Errors:** `403` if the caller is neither owner nor administrator; `404` if missing; `400` (`missing_choice_id`) if v1.1.0 document has choices without `choiceId` (except legacy list format normalized on read).

### PUT `/documents/{document_id}`

Validate and persist document. Optimistic locking via `revision` in body.

**Request Body:** `PutDocumentRequest` — `{ document, revision, validationMode?, createOnly?, versionOrigin?, saveId?, afterSaveId? }` where `validationMode` is `draft` (default, non-blocking validation) or `export` (blocking). `createOnly: true` atomically rejects an existing ID, including an owner-owned revision-1 document.

**Headers (optional):** `X-Validation-Mode` overrides body `validationMode`.

**Response:** `PutDocumentResponse` — `{ revision, validationReport, flagThresholdWarnings? }`

**Errors:** `403` if the caller cannot edit; `409` with current `DocumentGetResponse` if revision stale; `400` (`GRAPH_PAYLOAD_NOT_ACCEPTED`) or `422` on validation failure. Client errors are terminal: clients must not retry through a legacy persistence route.

### DELETE `/documents/{document_id}`

Delete document, layout, edit journal, scene versions, revision/sequence sidecars, and ownership index entry atomically from the caller's perspective.

**Response:** `204 No Content`

**Errors:** `403` if the caller cannot delete; `404` if missing.

### GET `/documents/{document_id}/layout`

Load graph layout sidecar (positions, viewport).

**Response:** `LayoutGetResponse` — `{ layout, revision }`

**Errors:** `403` if the caller cannot read; `404` if document or layout missing.

### PUT `/documents/{document_id}/layout`

Persist layout with optimistic locking.

**Request Body:** `PutLayoutRequest` — `{ layout, revision }`

**Response:** `PutLayoutResponse` — `{ revision }`

**Errors:** `403` if the caller cannot edit; `409` with current `LayoutGetResponse` if revision stale.

### GET `/documents/{document_id}/journal`

Load the per-dialogue edit journal (story 20.17): versions, reply options, provenance, dismissed review notes. Never read by the Unity export.

**Response:** `EditJournalGetResponse` — `{ journal: { entries }, revision }`; a missing journal returns `{ journal: { entries: {} }, revision: 1 }`.

**Errors:** `403` if the caller cannot read; `404` if the document is missing.

### PUT `/documents/{document_id}/journal`

Persist the journal with its own revision counter; the document revision and modification date never change.

**Request Body:** `PutEditJournalRequest` — `{ journal, revision }`

**Response:** `PutEditJournalResponse` — `{ revision }`

**Errors:** `403` if the caller cannot edit; `404` if the document is missing; `409` with the server `{ journal, revision }` if revision stale; `413` (`edit_journal_too_large`) above 2 MiB.

### GET `/documents/{document_id}/versions`

List whole-scene versions (story 10.5), newest first. The server keeps them itself during `PUT /documents/{document_id}`; no route creates, deletes or restores one. That PUT accepts an optional `versionOrigin` (`lot`, `rename`, `restore`, `merge`, `conflict`).

**Response:** `SceneVersionListResponse` — `{ current: { at, by } | null, versions: [{ id, at, by, origin, name, replyCount }] }`

**Errors:** `403` if the caller cannot read; `404` if the document is missing.

### GET `/documents/{document_id}/versions/{version_id}`

**Response:** `SceneVersionResponse` — `{ version, document, scene, layout }`

**Errors:** `403` if the caller cannot read; `404` if the version is unknown; `422` (`SCENE_VERSION_UNREADABLE`) if its file is missing or damaged.

### PATCH `/documents/{document_id}/versions/{version_id}`

Name a version (120 characters at most; `null` or empty clears it). A named version is never pruned.

**Request Body:** `PatchSceneVersionRequest` — `{ name }`

**Response:** `SceneVersionItem`

**Errors:** `403` if the caller cannot edit; `404` if the version is unknown.

### Scene backups: `/scene-backups`

Nightly archives of every scene (story 10.3). Guests get `403` on every route. No route replaces the content of an existing scene.

- **GET `/scene-backups`** → `SceneBackupsResponse` — `{ archives, late, late_days, failure, running, remote }`, newest first.
- **POST `/scene-backups`** → `201` with the new archive; concurrent calls share one result. `507` disk full, `500` otherwise (`SCENE_BACKUP_FAILED`).
- **GET `/scene-backups/{archive_id}/scenes`** → `{ scenes: [{ document_id, title, reply_count, version_count, readable, updated_at, on_server }] }`
- **GET `/scene-backups/{archive_id}/download`** → the zip file.
- **POST `/scene-backups/{archive_id}/scenes/{document_id}/recover`** → `{ outcome: "recreated" | "version_added", version_name, owner_kept, can_open }`; `owner_kept` is `false` when the server does not know the owner, and the scene goes to the caller.

**Errors:** `404` unknown archive or scene; `422` damaged archive (`SCENE_BACKUP_UNREADABLE`) or unreadable state of an existing scene (`SCENE_CONTENT_UNREADABLE`); nothing is modified.

### POST `/documents/{document_id}/preview`

Evaluate node/choice visibility for a simulated game state (Epic 9 — stories 9.4 / 9.6, FR92 / FR94). Reads the **persisted** document from disk (not an inline body).

**Request Body:** `DialoguePreviewRequest`

```json
{
  "revision": 3,
  "flag_states": { "quest_started": true },
  "reputation_states": { "faction_a": 0.5 },
  "game_systems_state": {
    "attributes": {},
    "skills": {},
    "effort_pool": 10,
    "reputation_values": {},
    "faction_titles": {}
  }
}
```

| Field | Role |
|-------|------|
| `revision` | Optional optimistic check; must match stored revision or `409 revision_stale` |
| `flag_states` | Simulated dialogue flags (max **512** keys) |
| `reputation_states` | Simulated reputation values (max **256** keys) |
| `game_systems_state` | FR94 stats overlay — attributes (64), skills (128), reputation_values (256), faction_titles (64) |

Oversized maps return `422` validation error at parse time (`services/dialogue_preview_limits.py`).

**Response:** `DialoguePreviewResponse`

```json
{
  "revision": 3,
  "nodes_total": 12,
  "nodes_masked": 2,
  "choices_total": 8,
  "choices_masked": 1,
  "masked_node_ids": ["node_3"],
  "masked_choice_refs": [{ "node_id": "node_1", "choice_id": "c2" }],
  "game_systems_state": { "...": "echo of request" },
  "simulation_limits": ["Agrégat communautaire simulé localement : ..."],
  "visibility_warnings": ["nodes[n1].visibilityConditions: ..."]
}
```

| Field | Role |
|-------|------|
| `masked_*` | Nodes/choices hidden by unsatisfied visibility conditions |
| `simulation_limits` | Non-blocking FR94 caveats (e.g. community aggregate keys) |
| `visibility_warnings` | Invalid visibility DSL treated as always visible in preview |

**Errors:** `404` document missing; `409` if `revision` in body ≠ stored revision.

---

## Game Systems Integration (`/api/v1/mechanics/systems`)

### GET `/mechanics/systems/integration`

Catalog of game-system families (attributes/skills, effort, reputation) and runtime connection status for the FR94 integration panel.

**Response:** `GameSystemsIntegrationCatalogResponse` — `{ families[], runtime_source }`

Implementation: `api/routers/mechanics_systems.py`, `services/game_systems_integration_service.py`.

### GET `/mechanics/systems/skill-check-catalog`

Attribute and skill catalog for Unity test editor autocomplete (`Attribute+Skill:DC` format).

**Response:** `SkillCheckCatalogResponse` — `{ attributes: [{ id, label }], skills: [{ id, label }] }`

Sources: `CORE_ATTRIBUTE_ENTRIES` (8 attributes) + `data/UnityData/SkillCatalog.csv` via `SkillCatalogService`.

### GET `/mechanics/systems/trait-catalog`

Trait catalog for trait-requirement autocomplete and at-input refusal (story 20.19).

**Response:** `TraitCatalogResponse` — `{ traits: [{ label, aliases, axis, sphere, pole: "positive" | "negative" }] }`

Source: `data/UnityData/TraitCatalog.csv` via `TraitCatalogService`; gender aliases from `services/trait_gender_aliases.py`. Missing CSV ⇒ `{ traits: [] }`.

---

## Unity Dialogues Endpoints (`/api/v1/unity-dialogues`)

### GET `/unity-dialogues`
Liste uniquement les dialogues lisibles par l'utilisateur courant. Chaque item
expose les capacités serveur et `share_count` (entier ≥ 0, nombre de
co-éditeurs) ; les chemins historiques sont visibles aux admins. Le comptage est
agrégé en une requête batch.

**Response:** Dialogue file list

### GET `/unity-dialogues/{filename}`
Façade de lecture compatible, protégée par la même autorité owner/admin.

**Response:** Dialogue file content

Les anciennes écritures sans révision (`graph/save-and-write`, export et
expansion persistée) peuvent créer un nouveau document indexé mais répondent
`409 canonical_revision_required` si le fichier existe déjà. Toute mise à jour
passe par `PUT /documents/{document_id}`. Un `seq` déjà reconnu retourne
`409 SEQUENCE_CONFLICT` avec `ack_seq` et `last_seq` dans `error.details`; aucun
payload rejeté n'est annoncé comme sauvegardé.

---

## Validation rules — context dropping (`/api/v1/validation/rules`)

JWT required (same as other protected routes). Rules are persisted on disk as UTF-8 JSON at `data/validation-rules/context-dropping.json` (see `ContextDroppingRulesService`, `constants.FilePaths.CONTEXT_DROPPING_RULES_FILE`).

### GET `/validation/rules/context-dropping`

**Response:** `ContextDroppingRulesSchema` — `rules_profile` (`strict` \| `light`), optional `tolerance` \[0, 1\], `mandatory_info` (labels), `dialogue_type_overrides`, `schema_version`.

**Errors:** `422` if the on-disk file exists but is not valid JSON or fails schema validation (explicit `detail` message).

### PUT `/validation/rules/context-dropping`

**Request Body:** `ContextDroppingRulesSchema` (replaces the entire persisted document).

**Response:** Saved rules (echo).

**Errors:** `422` on validation failure or write error (`ValueError` / `OSError`).

**Usage:** `POST .../unity-dialogues/graph/detect-context-dropping` merges **request `options`** with these persisted values when a field is omitted — priority: non-null request field **>** persisted **>** defaults (`rules_profile` default `strict`, etc.). Implementation: `api/routers/graph_quality.py` (`_context_dropping_options_to_data`).

---

## Graph editor API (`/api/v1/unity-dialogues/graph`)

All routes below require **JWT** (`Depends(get_current_user)` in `api/main.py`). They're split across `api/routers/graph_io.py`, `graph_generation.py`, `graph_cost.py`, `graph_validation.py`, `graph_quality.py`, `graph_flow.py`, `graph_node_history.py`.

**Typical client:** `frontend/src/api/graph.ts` (timeouts vary per call).

### I/O

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/load` | Load graph into editor session |
| POST | `/save-and-write` | Save and write Unity file |
| POST | `/preview-export` | Preview graph export without disk write (FR53) |

### Generation & cost

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/generate-node` | Generate a new node (LLM) |
| POST | `/estimate-cost` | Cost estimate for generation |

### Structural & schema validation

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/validate` | Orphans, broken refs, cycles (`GraphValidationService.validate_graph`) |
| POST | `/validate-schema` | Unity JSON schema conformance (`validate_unity_json_structured` on serialized graph). **Empty `nodes` list → `is_valid: true`** (no-op). |
| POST | `/validate-lore-explicit` | Explicit lore vs GDD facts (`ContextBuilder` + `validate_explicit_lore_contradictions`) |

### Flow & layout

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/simulate-flow` | Dead ends, cul-de-sacs, **coverage** stats (`GraphValidationService.simulate_flow` + `compute_coverage_stats`) |
| POST | `/calculate-layout` | Auto-layout (`GraphConversionService.calculate_layout`) |

### Quality (static + LLM)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/detect-ai-slop` | GPT-isms, repetitions, generic phrases (`AISlopDetector`) |
| POST | `/detect-context-dropping` | GDD context usage vs selections (`ContextDroppingDetector`; rules from request + persisted GET `/validation/rules/context-dropping`) |
| POST | `/evaluate-dialogue-quality` | LLM judge (`LLMQualityJudgeService`; requires working LLM provider) |

### Node lifecycle (generated nodes)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/prompt` | Prompt payload for node generation context |
| POST | `/nodes/{node_id}/accept` | Accept pending generated node |
| POST | `/nodes/{node_id}/reject` | Reject / remove |

**OpenAPI:** `/api/docs` and `/api/redoc` list full request/response models (`api/schemas/graph.py`, `api/schemas/dialogue_quality.py`).

---

## LLM Usage Endpoints (`/api/v1/llm-usage`)

Toutes ces routes, comme `/api/v1/costs/*`, répondent `403` à un invité.

### GET `/llm-usage/statistics`
Chiffres et durées des appels, tous comptes confondus.

**Query Parameters:**
- `start_date`, `end_date` (optional): jours inclus, dans le fuseau demandé ; par défaut 30 jours, aujourd'hui compris
- `timezone` (optional, défaut `UTC`): fuseau IANA de l'auteur ; chaque jour y va de minuit à minuit, heure d'été comprise. Inconnu : `422`
- `model` (optional): modèle
- `account` (optional): compte, une valeur de `accounts[].value`

**Response:** totaux, `error_count` (échecs, hors arrêts de l'auteur), `interrupted_count`,
`median_duration_ms` et `p95_duration_ms` des appels réussis (`p95` : `null` sous 20 réussis),
`by_action` et `by_model` (mêmes durées par groupe), `models` et `accounts` de la période.
Les tours d'une même recherche de fiches comptent pour un appel, le jour de leur départ.
- `days` : jours qui ont un appel seulement, du plus ancien au plus récent (`date`, `calls_count`, `success_count`,
  `error_count`, `interrupted_count`, `median_duration_ms`, `total_cost`, `cost_by_model[]` : `model`, `cost`). Leur
  somme est le total.
- `previous` : les mêmes chiffres, plus `p95_duration_ms`, `start_date` et `end_date`, pour le même nombre de jours
  juste avant et les mêmes filtres ; `null` si la période est vide ou si aucun calendrier ne la précède.

### GET `/llm-usage/history`
Les mêmes appels, un par ligne.

**Query Parameters:** ceux de `/statistics`, plus
- `sort` (optional): `date_desc` (défaut), `date_asc`, `duration_desc`, `duration_asc` ; porte sur toute la période
- `page`, `page_size` (200 au plus)

**Response:** `records`, `total`, `total_pages`. Chaque ligne porte `action`, `action_label`, `account_label`,
`outcome` (`success`, `failure`, `interrupted`) et `reply` : `null` si l'appel n'a écrit aucune réplique, sinon
`state` `present` (avec identifiants et titres), `missing` ou `forbidden` (scène non partagée : titre de la scène et de la
réplique, sans identifiant ni extrait du texte).
Une option pas encore gardée mène à sa réplique, d'après le journal d'édition de la scène ; dès qu'une option plus
récente de la même réplique est gardée, l'appel est `missing`, quels que soient la période et les filtres.
Un appel coupé par l'arrêt du serveur est un `failure` avec sa raison dans `error_message`.

### GET `/llm-usage/export`
Les mêmes appels en fichier CSV, du plus récent au plus ancien, sans pagination.

**Query Parameters:** ceux de `/statistics`.

**Response:** `text/csv`, UTF-8 avec BOM, séparateur `;`, virgule décimale. Colonnes : Date, Action, Modèle, Compte,
Scène, Réplique, Tokens envoyés, Tokens reçus, Tokens, Coût ($), Durée (s), Statut. Le fichier est le même pour tous
les comptes : titres de la scène et de la réplique (cellule vide sans titre), jamais un identifiant, un extrait de
texte, un prompt ni un message d'erreur. Un texte qui commence par `=`, `+`, `-` ou `@` est précédé d'une apostrophe.

---

## Logs Endpoints (`/api/v1/logs`)

**Lecture réservée à l'administrateur** (`403` pour writer et invité) ; seul `POST /logs/frontend` est ouvert.

### GET `/logs`
Search application logs.

**Query Parameters:**
- Search and filter parameters

**Response:** `LogSearchResponse`

### GET `/logs/stats`
Get log statistics.

**Response:** `LogStatisticsResponse`

### GET `/logs/files`
List available log files.

**Response:** List of `LogFileInfo`

### POST `/logs/frontend`
Receive frontend log entries.

**Request Body:** Frontend log data (`level`, `message`, `logger`, `error`, `context`). Une entrée trop longue est tronquée, un niveau inconnu vaut `INFO`.

**Response:** `200` `{"status": "ok", ...}` ; `429` au-delà de 120 entrées par minute et par adresse

---

## Autres routes

Routes non détaillées ci-dessus. Corps et réponses : `/api/docs`, généré depuis le code, qui fait foi.

### Contexte et règles (`/api/v1/context`)

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/context/locations/scene/regions` | Noms du sélecteur de région d'une scène |
| `GET` | `/context/narrative-contexts` | Structures narratives, chapitres et scènes du GDD |
| `POST` | `/context/estimate-tokens` | Tokens d'une sélection de fiches |
| `POST` | `/context/optimize` | Sélection réduite qui tient dans le budget de tokens |
| `POST` | `/context/precomputed-entity-tokens` | Tokens précompilés par fiche |
| `POST` | `/context/suggestions` | Fiches liées à une fiche, filtrées par les règles |
| `POST` | `/context/gdd-content-fingerprint` | Empreinte des fiches d'une sélection |
| `GET` | `/context/gdd-entity-history` | Modifications d'une fiche vues par la synchro Notion |
| `POST` | `/context/rules` | Crée une règle de sélection |
| `PUT` | `/context/rules/{rule_id}` | Modifie une règle |
| `DELETE` | `/context/rules/{rule_id}` | Supprime une règle |
| `GET` | `/context/rules/by-dialogue-type/{dialogue_type}` | Règles d'un type de dialogue, sinon les règles globales |

### Dialogues et bibliothèque

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/dialogues/{document_id}/metadata` | Métadonnées d'un dialogue lisible |
| `POST` | `/dialogues/{document_id}/validate-schema` | Valide un document enregistré contre le schéma Unity |
| `POST` | `/dialogues/batch-validate` | Valide un petit lot (moins de 20), dans la requête |
| `POST` | `/dialogues/batch-validate/jobs` | Valide un lot de 20 ou plus, en tâche |
| `GET` | `/dialogues/batch-validate/jobs/{job_id}` | État et rapport de la tâche |
| `POST` | `/dialogues/batch-validate/jobs/{job_id}/cancel` | Annule la tâche |
| `GET` | `/dialogues/generate/jobs/{job_id}/stream` | Flux SSE du job d'ouverture d'une scène |
| `POST` | `/dialogues/generate/jobs/{job_id}/cancel` | Annule ce job |
| `GET` | `/unity-dialogues/search` | Recherche plein texte dans les dialogues visibles |
| `GET` | `/unity-dialogues/schema` | Métadonnées du schéma Unity de référence |
| `GET` | `/collections` | Collections de l'appelant |
| `POST` | `/collections` | Crée une collection |
| `PUT` | `/collections/{collection_id}` | Modifie une collection |
| `DELETE` | `/collections/{collection_id}` | Supprime une collection, pas ses dialogues |
| `POST` | `/collections/{collection_id}/dialogues` | Ajoute des dialogues à une collection |

### Génération dans le graphe (`/api/v1/unity-dialogues/graph`)

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `POST` | `/unity-dialogues/graph/prompt-preview` | Prompt de la prochaine suite, par section, sans appel au modèle |
| `POST` | `/unity-dialogues/graph/generate-node/jobs` | Lance la génération diffusée d'un nœud (un seul appel) |
| `GET` | `/unity-dialogues/graph/generate-node/jobs/{job_id}/stream` | Flux SSE : brouillon, trace, coût engagé, résultat |
| `POST` | `/unity-dialogues/graph/generate-node/jobs/{job_id}/cancel` | Interrompt la génération |
| `POST` | `/unity-dialogues/graph/scene-lots/preview` | Portées, emplacements et coût d'un lot, sans appel au modèle |
| `POST` | `/unity-dialogues/graph/scene-lots` | Lance un lot, ou le reprend par `resume_job_id` |
| `GET` | `/unity-dialogues/graph/scene-lots` | Lot de l'appelant sur un dialogue |
| `GET` | `/unity-dialogues/graph/scene-lots/{job_id}` | État du lot et résultats |
| `POST` | `/unity-dialogues/graph/scene-lots/{job_id}/cancel` | Interrompt le lot, qui peut reprendre |
| `POST` | `/unity-dialogues/graph/scene-lots/{job_id}/abandon` | Abandonne le lot |
| `POST` | `/unity-dialogues/graph/scene-lots/{job_id}/applied` | Note les résultats déjà traités par le front |
| `POST` | `/unity-dialogues/graph/batch-generate-from-nodes/jobs` | Génère depuis plusieurs nœuds choisis |
| `GET` | `/unity-dialogues/graph/batch-generate-from-nodes/jobs/{job_id}` | État et rapport de cette tâche |
| `POST` | `/unity-dialogues/graph/batch-generate-from-nodes/jobs/{job_id}/cancel` | Annule cette tâche |
| `POST` | `/unity-dialogues/graph/expand-tree` | Génère un dialogue complet par expansion |
| `POST` | `/unity-dialogues/graph/rewrite-span` | Trois remplacements d'un passage |
| `POST` | `/unity-dialogues/graph/rewrite-span/estimate` | Coût d'une réécriture, sans appel au modèle |
| `POST` | `/unity-dialogues/graph/scene-review` | Relecture d'une scène |
| `POST` | `/unity-dialogues/graph/scene-review/estimate` | Coût d'une relecture, sans appel au modèle |

### Templates et profils d'auteur

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/templates` | Templates visibles |
| `POST` | `/templates` | Crée un template |
| `GET` | `/templates/{template_id}` | Lit un template |
| `PUT` | `/templates/{template_id}` | Modifie un template |
| `DELETE` | `/templates/{template_id}` | Supprime un template |
| `GET` | `/templates/{template_id}/validate` | Vérifie ses références au GDD |
| `GET` | `/templates/{template_id}/versions` | Versions gardées |
| `POST` | `/templates/{template_id}/versions/{version_id}/restore` | Restaure une version |
| `GET` | `/templates/prebuilt` | Templates fournis avec le projet |
| `GET` | `/templates/prebuilt/{slug}` | Lit un template fourni |
| `POST` | `/templates/suggestions` | Classe les templates lisibles selon la scène, sans modèle |
| `GET` | `/templates/ab-test` | Essais A/B |
| `POST` | `/templates/ab-test` | Lance un essai A/B (payant) |
| `GET` | `/templates/ab-test/{test_id}` | État et résultats |
| `PATCH` | `/templates/ab-test/{test_id}/feedback` | Avis sur une génération |
| `POST` | `/templates/ab-test/{test_id}/rerun` | Relance un essai |
| `GET` | `/author-profiles` | Profils visibles |
| `POST` | `/author-profiles` | Crée un profil |
| `GET` | `/author-profiles/prebuilt` | Voix fournies avec le projet |
| `GET` | `/author-profiles/{profile_id}` | Lit un profil |
| `PUT` | `/author-profiles/{profile_id}` | Modifie un profil |
| `DELETE` | `/author-profiles/{profile_id}` | Supprime un profil |

### Fiches et images du GDD

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/gdd-fiches` | Catégories, fiches et scènes qui les utilisent |
| `GET` | `/gdd-fiches/search` | Recherche plein texte |
| `GET` | `/gdd-fiches/{category}/{entry_id}` | Une fiche en lecture |
| `GET` | `/gdd-fiches/trait-axes/{entry_id}` | Axes de caractère d'un personnage |
| `GET` | `/gdd-images` | Fiches qui ont une image, avec leur version |
| `GET` | `/gdd-images/{entry_id}/{variant}` | Image WebP |
| `PUT` | `/gdd-images/{entry_id}` | Dépose une image |
| `DELETE` | `/gdd-images/{entry_id}` | Retire une image |
| `POST` | `/gdd-notion-sync/sync-entity` | Synchronise une seule fiche depuis Notion |
| `POST` | `/gdd-notion-sync/full-sync/unpause` | Reprend une synchronisation en pause |
| `POST` | `/gdd-notion-sync/full-sync/cancel` | Annule la synchronisation en cours |

### Coûts et suivi

| Méthode | Chemin | Rôle |
|--------|--------|------|
| `GET` | `/costs/budget` | Quota et dépense du mois |
| `PUT` | `/costs/budget` | Change le quota |
| `GET` | `/llm-usage/dialogues/costs` | Coût de chaque dialogue |
| `GET` | `/llm-usage/dialogue/{dialogue_id}/costs` | Coûts d'un dialogue, par nœud |
| `GET` | `/llm-usage/dialogue/{dialogue_id}/context-relevance-history` | Pertinence du contexte, dans le temps |
| `GET` | `/llm-usage/dialogue/{dialogue_id}/nodes/{node_id}/context-relevance` | Pertinence du contexte d'un nœud |
| `GET` | `/llm-usage/dialogue/{dialogue_id}/nodes/{node_id}/context-usage` | Sections du GDD utilisées par un nœud |
| `POST` | `/llm-usage/nodes/{node_id}/mark-deleted` | Marque un nœud supprimé dans l'historique des coûts |
| `POST` | `/llm-usage/calls/{call_id}/option-kept` | Note l'option gardée d'une réplique |
| `POST` | `/admin/reindex` | Refait l'index de recherche (administrateur) |
| `GET` | `/admin/search-stats` | État de cet index (administrateur) |
| `GET` | `/healthcheck` | Santé ; aussi `GET /health`, hors `/api/v1` |
| `GET` | `/health/detailed` | Santé des dépendances, hors `/api/v1` |
| `GET` | `/metrics` | Métriques Prometheus, hors `/api/v1` |

---

## Error Responses

All endpoints may return standard error responses:

**400 Bad Request:**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": {}
  }
}
```

**401 Unauthorized:**
```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Authentication required"
  }
}
```

**404 Not Found:**
```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource not found",
    "details": {}
  }
}
```

**500 Internal Server Error:**
```json
{
  "error": {
    "code": "INTERNAL_ERROR",
    "message": "Une erreur interne s'est produite",
    "details": {},
    "request_id": "string"
  }
}
```

En production, ce message remplace toujours celui de l'exception ; le texte réel est au journal, sous le même `request_id`.
