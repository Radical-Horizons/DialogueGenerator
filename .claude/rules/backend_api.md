---
description: Backend API REST FastAPI — architecture, SOLID, RESTful, sécurité
paths:
  - "api/**/*.py"
---
- **Architecture**: API REST FastAPI dans `api/`. La logique métier reste dans `services/` (réutilisable pour l'API web + tests). ⚠️ L'UI desktop PySide6 est dépréciée, utiliser l'interface web React.
- **Structure**: `api/routers/` (routes HTTP), `api/schemas/` (DTOs Pydantic), `api/services/` (adaptateurs), `api/dependencies.py` (injection).
- **SOLID**: Routers = routes uniquement, Services API = adaptation, Services métier = logique pure, Repositories = données.
- **RESTful**: Versioning `/api/v1/`, méthodes HTTP appropriées, codes de statut corrects, format de réponse standardisé.
- **Authentification**: JWT (python-jose), access token (15 min) + refresh token (7 jours), middleware d'auth.
- **Validation**: Pydantic pour schemas API, double validation (API + métier), messages d'erreur clairs.
- **Gestion d'erreurs**: Exceptions hiérarchisées (`api/exceptions.py`), handler global, logging structuré avec request_id. `HTTPException(detail={"code", "message", …})` donne ce code et ce message, le reste dans `details`. En production, le texte d'un `INTERNAL_ERROR` ou d'un 500 reste au journal (message générique au client) ; hors handlers (flux SSE, champ `error` d'un job ou d'une réponse 200), passer par `public_error_message`. Voir `.claude/rules/logging.md` pour le système de logs complet (archivage, API de consultation).
- **Sécurité**: HTTPS en production, CORS configuré, validation inputs, pas de secrets dans logs/réponses. Les endpoints de debug/diagnostic doivent être gardés via une dépendance partagée et rester désactivés par défaut hors développement, sauf override explicite de configuration. `ENVIRONMENT` ne se lit que par `constants.current_environment()` / `is_production_environment()` (casse ignorée ; garde : `tests/test_environment_detection.py`). `/health` est public et ne rend ni `checks` ni chemin : le détail est à l'administrateur (`/health/detailed`).
- **Cache HTTP**: aucun cache côté serveur. En production, toute réponse sous `/api/` ou liée à une identité part en `private, no-store` (`api/middleware/http_cache.py`) ; en développement, `DevNoCacheMiddleware` fait de même pour tout. Seule exception : une route qui pose elle-même `private, …, immutable` sur une URL versionnée (images GDD, `declares_immutable_cache`).
- **Listes du GDD** (`/context/characters|locations|items|species|communities`): `?fields=index` ne rend que `Nom`, `notion_page_id` et `values.Alias` (47 Ko pour les cinq, contre 12,9 Mo) ; c'est ce que charge la scène, qui demande la fiche entière à l'ouverture d'un aperçu. Une clé que la scène se met à lire dans `data` s'ajoute à `api/utils/gdd_list_index.py`, sinon la fiche n'est plus reconnue, sans erreur. Ces routes de lecture restent en `def` simple : elles ne doivent pas occuper la boucle d'événements.
- **Documentation**: OpenAPI/Swagger en dev (`/api/docs`, `/api/openapi.json`). Contrats détaillés : `docs/api/api-contracts-api.md`. **Invocation agents** : `.claude/skills/api-runbook/SKILL.md` + `scripts/Invoke-DialogueApi.ps1` (pas `README_API.md` seul — quickstart partiel).
- **Tests**: `tests/api/` avec pytest, tests unitaires routers + intégration API, mocks pour services externes.
- **Commande dev**: `npm run dev` (depuis racine, lance tout) ou `python -m api.main` (API seul).
- **Références**: `docs/api/api-contracts-api.md` (contrats), `.claude/skills/api-runbook/SKILL.md` (appels agents), `README_API.md` (quickstart humain).
