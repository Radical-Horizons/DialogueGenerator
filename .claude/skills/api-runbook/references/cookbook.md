# Cookbook API — tâches agent fréquentes

Prérequis commun : API sur `:4243`, health OK, auth selon skill principal.

## GDD / Notion sync

### Sync fiches personnages (Uresaïr, Valkazer, etc.)

**Sync ciblée (1 fiche, fuzzy)** — préférer à la sync base entière :

```powershell
npm run api:invoke -- -Method POST -Path /api/v1/gdd-notion-sync/sync-entity -BodyJson '{"name":"Uresaïr","category_file":"Personnages.json"}'
npm run api:invoke -- -Method POST -Path /api/v1/gdd-notion-sync/sync-entity -BodyJson '{"name":"Valkazer Reitar","category_file":"Personnages.json"}'
```

Les deux appels peuvent être lancés en parallèle. La réponse contient `success`, `resolved_name`, `gdd_relative_path` — pas de `GET …/status` nécessaire.

**Sync incrémentale base entière** (82+ fiches si manifeste stale — éviter pour 1–2 noms) :

```powershell
npm run api:invoke -- -Method GET -Path /health
npm run api:invoke -- -Method POST -Path /api/v1/gdd-notion-sync/sync -QueryString category_file=Personnages.json
npm run api:invoke -- -Method GET -Path /api/v1/gdd-notion-sync/status
```

### Retirer du GDD les fiches supprimées dans Notion

La sync d'une base (ci-dessus) n'ajoute et ne remplace que des fiches. Seule une sync complète en retire ; limitée à une base, elle ne touche pas aux autres.

```powershell
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method POST -Path /api/v1/gdd-notion-sync/sync -QueryString "full=true&category_file=Flags.json"
```

### Sync complète GDD (lourd)

```powershell
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method POST -Path /api/v1/gdd-notion-sync/sync -QueryString full=true
```

### Test connexion Notion

```powershell
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method POST -Path /api/v1/gdd-notion-sync/test-connection
```

### Export NotebookLM (ZIP)

```powershell
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method GET -Path /api/v1/gdd-notion-sync/notebooklm-export
```

## Contexte GDD

### Estimer la première réplique d'une scène

Prompt entier, système compris : `prompt_tokens`, `completion_tokens` et `estimated_cost_eur`. Au moins un personnage.

```powershell
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method POST -Path /api/v1/unity-dialogues/graph/opening/estimate-cost -BodyJson '{"context_selections":{"characters_full":["Uresaïr"]},"user_instructions":"Une rencontre."}'
```

Adapter le corps selon [`services/opening_request.py`](../../../services/opening_request.py) / contrats API.

### Lister / détail personnage

```powershell
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method GET -Path /api/v1/context/characters
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method GET -Path '/api/v1/context/characters/Uresaïr'
```

## Documents & graphe

| Tâche | Méthode + chemin |
|-------|------------------|
| Lire document | `GET /api/v1/documents/{id}` |
| Valider graphe | `POST /api/v1/unity-dialogues/graph/validate` |
| Rendu Unity d'un dialogue et verdict du schéma | `GET /api/v1/dialogues/{id}/preview-export` |
| Fichier Unity d'un dialogue (422 s'il est refusé) | `GET /api/v1/dialogues/{id}/download` |
| Batch export bibliothèque | `POST /api/v1/dialogues/batch-export` |
| Logs export | `GET /api/v1/exports/logs` |
| Coût génération nœud | `POST /api/v1/unity-dialogues/graph/estimate-cost` |
| Coût première réplique | `POST /api/v1/unity-dialogues/graph/opening/estimate-cost` |
| **Expansion dialogue complet (BFS)** | `POST /api/v1/unity-dialogues/graph/expand-tree` |

Préfixe graphe : `/api/v1/unity-dialogues/graph/*` — voir [`references/router-map.md`](router-map.md).

### Expansion dialogue autonome (arbre complet)

Un personnage et un lieu sont requis, le modèle économique (**gpt-6-luna**) est imposé. Commencer par `"dry_run":true`, qui rend le nombre d'appels et le coût estimé sans rien facturer (~121 appels à profondeur 4 et 3 choix) :

```powershell
npm run api:invoke -- -Method POST -Path /api/v1/unity-dialogues/graph/expand-tree -BodyJson '{"title":"Rencontre test","user_instructions":"Scène courte","player_character_id":"Uresaïr","npc_speaker_id":"Voknir Esh\u0027Maradel","context_selections":{"characters_full":["Uresaïr","Voknir Esh\u0027Maradel"],"scene_location":{"lieu":"Plis d\u0027ossements"}},"max_depth":2,"max_choices":3,"persist":false,"dry_run":true}'
```

Pour générer : `"dry_run":false` ; `"persist":true` enregistre la scène, le document est aussi dans la réponse.

## Dialogues & LLM

| Tâche | Chemin |
|-------|--------|
| Usage LLM | `GET /api/v1/llm-usage/...` |
| Budget coûts | `GET /api/v1/costs/budget` |

## Logs & config

```powershell
npm run api:invoke -- -Method GET -Path /api/v1/logs -QueryString limit=20
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method GET -Path /api/v1/config/llm
```

## Auth (si JWT requis)

```powershell
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method POST -Path /api/v1/auth/login -BodyJson '{"username":"admin","password":"admin123"}'
```
