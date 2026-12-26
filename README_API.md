# L'API

API REST FastAPI, appelée par l'interface web. Toutes les routes, leurs corps et leurs réponses :
[contrats de l'API](docs/api/api-contracts-api.md). Pour l'installer :
[guide de développement](docs/guides/DEVELOPMENT.md).

> **Agents** : passer par `.claude/skills/api-runbook/SKILL.md` et `npm run api:invoke`.

## La lancer seule

```bash
npm run dev:back     # port 4243, celui qu'attend l'interface en développement
```

`npm start` (`python -m api.main`) écoute sur le port 4242, sauf si `API_PORT` en dit un autre.

- Documentation interactive : <http://localhost:4243/api/docs>, absente en production
- État : `GET /health`

## S'authentifier

1. **Invité** : `POST /api/v1/auth/guest` rend un jeton en lecture seule, valable 8 h. L'interface le
   demande d'elle-même.
2. **Compte** : `POST /api/v1/auth/login` avec `username` et `password` rend un `access_token` de 15
   minutes ; le jeton de renouvellement part dans un cookie que JavaScript ne lit pas.
3. Chaque requête porte `Authorization: Bearer <access_token>`.
4. `POST /api/v1/auth/refresh` en rend un neuf, par le cookie.

Le compte `admin` naît au premier démarrage si `ADMIN_PASSWORD` est défini. Rôles, révocation,
`DISABLE_AUTH` : [SECURITY.md](docs/guides/SECURITY.md).

## Exporter vers Unity

| Action | Route | Écrit sur le disque | Contrôle du schéma |
|---|---|---|---|
| Voir l'export d'une scène | `POST /api/v1/unity-dialogues/graph/preview-export` | non | oui |
| Exporter une scène | `POST /api/v1/unity-dialogues/graph/save-and-write` | oui, dans le dossier Unity configuré | oui, avant d'écrire |
| Voir l'export d'un dialogue de la bibliothèque | `GET /api/v1/dialogues/{document_id}/preview-export` | non | oui |
| Télécharger | `GET /api/v1/dialogues/{document_id}/download`, `POST /api/v1/dialogues/batch-download` | non | non |
| Contrôler un lot | `POST /api/v1/dialogues/batch-preview-export`, `POST /api/v1/dialogues/batch-export` | non : le dialogue n'est jamais réécrit | oui, par fichier |
| Journal des exports | `GET /api/v1/exports/logs` | | |

Le dossier se lit et se change par `GET` et `PUT /api/v1/config/unity-dialogues-path`. Avant le
contrôle, `services/unity_export_normalizer.py` retire les réponses vides et les champs nuls.

## Système de logs

Un fichier JSON par jour dans `data/logs/` (`logs_AAAA-MM-JJ.json`), avec le `request_id` rendu dans
chaque réponse. L'interface y ajoute ses erreurs par `POST /api/v1/logs/frontend`.

| Variable | Défaut | Effet |
|---|---|---|
| `LOG_DIR` | `data/logs` | dossier, pour l'écriture et pour la consultation |
| `LOG_FILE_ENABLED` | `true` | écrire des fichiers |
| `LOG_RETENTION_DAYS` | `30` | âge au-delà duquel un fichier est supprimé |
| `LOG_MAX_FILE_SIZE_MB` | `100` | taille qui ouvre un nouveau fichier dans la journée |
| `LOG_MAX_TOTAL_SIZE_MB` | `1000` | taille du dossier au-delà de laquelle les plus vieux partent |
| `LOG_CONSOLE_LEVEL`, `LOG_FILE_LEVEL` | voir `.claude/rules/logging.md` | niveaux séparés ; `LOG_LEVEL` règle les deux |
| `LOG_FORMAT` | `text`, `json` en production | format de la console |

Un administrateur les consulte par l'API :

```bash
GET /api/v1/logs?level=ERROR&start_date=2026-12-08&end_date=2026-12-15
GET /api/v1/logs?request_id=abc123
GET /api/v1/logs?limit=50&offset=0
GET /api/v1/logs/stats
GET /api/v1/logs/files
```

Le ménage se fait au démarrage et à chaque changement de fichier ; à la main :
`python -m api.utils.log_cleanup [jours]`.
