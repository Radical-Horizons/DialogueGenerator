# Documentation Sécurité - DialogueGenerator API

Ce document décrit les mesures de sécurité implémentées dans l'API DialogueGenerator et les bonnes pratiques pour le déploiement en production.

## Gestion des Secrets

### Variables d'environnement

L'application utilise des variables d'environnement pour gérer les secrets. **Ne jamais committer les secrets dans le code source.**

### Configuration via .env

1. Copier `.env.example` vers `.env` :
   ```bash
   cp .env.example .env
   ```

2. Modifier `.env` et définir des valeurs sécurisées pour toutes les variables, notamment :
   - `JWT_SECRET_KEY` : Clé secrète pour signer les tokens JWT
   - `OPENAI_API_KEY` : Clé API OpenAI

### Génération d'une clé secrète JWT sécurisée

Pour générer une clé secrète JWT forte :

```bash
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

**Important** : En production, `JWT_SECRET_KEY` **doit** être changée et ne peut pas être la valeur par défaut. L'application refusera de démarrer si la valeur par défaut est utilisée en production. En dessous de 32 caractères, elle démarre mais journalise une alerte `CRITICAL` : un secret court se devine hors ligne à partir d'un jeton invité.

### Variables d'environnement principales

| Variable | Description | Requis en prod | Par défaut |
|----------|-------------|----------------|------------|
| `JWT_SECRET_KEY` | Clé secrète pour signer les tokens JWT | ✅ Oui | `your-secret-key-change-in-production` |
| `OPENAI_API_KEY` | Clé API OpenAI | ✅ Oui | - |
| `ENVIRONMENT` | Environnement (development/production) | Non | `development` |
| `AUTH_RATE_LIMIT_ENABLED` | Activer le rate limiting | Non | `true` |
| `AUTH_RATE_LIMIT_REQUESTS` | Nombre de requêtes par fenêtre | Non | `20` |
| `AUTH_RATE_LIMIT_WINDOW` | Fenêtre en secondes | Non | `60` |
| `CORS_ORIGINS` | Origines CORS autorisées (CSV) ; prioritaire sur `PUBLIC_ORIGIN` | L'une des deux | `*` (dev) |
| `PUBLIC_ORIGIN` | Adresse publique de l'interface | L'une des deux | — |
| `DISABLE_AUTH` | Bypass JWT (mock admin) — **interdit** si `ENVIRONMENT=production` | Non | `false` |
| `ADMIN_PASSWORD` | Mot de passe du compte seed `admin` au premier démarrage (bcrypt en SQLite) ; `admin123` refusé en production | Oui, au premier démarrage (prod) | — |
| `APP_DATABASE` | Chemin SQLite applicatif (override tests) | Non | `data/app.db` |

## Rate Limiting

### Endpoints protégés

Les endpoints d'authentification suivants sont protégés par rate limiting :

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`

### Configuration

Le rate limiting est configuré via les variables d'environnement :

- **Par défaut** : 20 requêtes par minute (60 secondes) par adresse IP
- **Désactivable** : `AUTH_RATE_LIMIT_ENABLED=false` (utile pour les tests)

### Réponse en cas de dépassement

Si la limite est dépassée, l'API retourne :

- **Status Code** : `429 Too Many Requests`
- **Body** : Message d'erreur avec détails
- **Headers** :
  - `X-RateLimit-Limit` : Limite configurée
  - `X-RateLimit-Window` : Fenêtre en secondes
  - `Retry-After` : Secondes à attendre avant de réessayer

### Exemple de réponse

```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Trop de requêtes. Limite: 20 requêtes par 60 secondes.",
    "details": {
      "limit": 20,
      "window_seconds": 60,
      "retry_after": 60
    },
    "request_id": "uuid"
  }
}
```

## Authentification JWT

### Tokens

L'API utilise JWT (JSON Web Tokens) pour l'authentification :

- **Access Token** : Court terme (15 minutes par défaut), inclus dans le header `Authorization: Bearer <token>`
- **Refresh Token** : Long terme (7 jours par défaut), stocké dans un cookie httpOnly

### Sécurité des tokens

- **HttpOnly cookies** : Les refresh tokens sont stockés dans des cookies httpOnly (non accessibles via JavaScript)
- **Secure cookies** : En production, les cookies sont marqués comme Secure (HTTPS uniquement)
- **SameSite** : `Lax`, contre les requêtes venues d'un autre site

### Rotation des tokens

Les refresh tokens peuvent être utilisés pour obtenir de nouveaux access tokens via `POST /api/v1/auth/refresh`. Le cookie `refresh_token` est limité au path `/api/v1/auth`, httpOnly, Secure en production.

`POST /api/v1/auth/logout` efface toujours le cookie refresh (même si l'access token est expiré). Elle ne concerne que cet appareil, et l'access token déjà émis reste valide jusqu'à expiration (~15 min).

### Révocation des tokens

Chaque compte porte une version (`users.token_version`), recopiée dans ses access et refresh tokens. Un jeton dont la version n'est plus celle du compte est refusé (401). La version augmente, donc tous les jetons du compte tombent, quand :

- le mot de passe change (la session qui le change reçoit de nouveaux jetons dans la réponse) ;
- un administrateur désactive le compte (le réactiver ne rend pas les anciens jetons) ;
- le compte appelle `POST /api/v1/auth/logout-everywhere`.

Un jeton sans version (émis avant la migration `014`) vaut 0. Changer un rôle ne révoque rien : le rôle est relu en base à chaque requête. L'invité n'a pas de compte, donc pas de version.

### Rôles et session invité (Epic 7)

| Rôle | Compte SQLite | Refresh cookie | Capacités |
|------|---------------|----------------|-----------|
| `admin` | Oui | Oui | Gestion utilisateurs, audit, paramètres app, CRUD dialogues (tous) |
| `writer` | Oui | Oui | Lecture et écriture de toutes les scènes, suppression des siennes, préférences serveur |
| `guest` | Non | Non | Lit les scènes qu'on lui a ouvertes, rien d'autre |

**Entrée UI (défaut `DISABLE_AUTH=false`)** : sans JWT valide, le frontend appelle `POST /api/v1/auth/guest` et obtient un access token `role=guest` (TTL 8 h). Connexion explicite via `/login` pour `admin` / `writer`.

**Ce que lit un invité, donc tout visiteur du site** : une scène est fermée tant que son propriétaire ou l'administrateur ne l'a pas ouverte (fenêtre « Partager », « Visible par les invités », ou `PUT /api/v1/dialogues/{document_id}/guest-visibility`). Fermée, elle répond comme une scène qui n'existe pas : ni l'accueil, ni la recherche, ni les décomptes ne la trahissent. Ouverte, elle se lit sans le brief, les fiches du GDD choisies pour l'IA, les consignes de génération, ni les noms des comptes. Les images et les axes de caractère servis sont ceux de ses personnages et de son lieu. Toute autre route répond `403` : `api/authz.py` ne laisse passer que deux listes blanches, une de lectures, une d'écritures. Ouvrir et fermer une scène s'inscrit au journal d'audit.

**`DISABLE_AUTH=true`** (pytest, Playwright E2E) : mock admin sans JWT — réservé au développement ; refusé au démarrage si `ENVIRONMENT=production`.

### Comptes et base SQLite

Les utilisateurs persistés vivent dans `data/app.db` (override `APP_DATABASE`). Les migrations se jouent au démarrage ; ce que contient la base est décrit dans `.claude/rules/storage.md`.

- **Seed admin** : au premier boot, si `ADMIN_PASSWORD` est défini et qu'aucun `admin` n'existe, le compte `admin` est créé (mot de passe hashé bcrypt). Sans `ADMIN_PASSWORD` : warning au démarrage, pas de seed automatique. **En production**, ce premier démarrage est refusé si `ADMIN_PASSWORD` est absent ou vaut `admin123` ; si le compte `admin` existe déjà avec `admin123`, le serveur démarre et journalise une alerte `CRITICAL`.
- **Provisioning** : `POST /api/v1/users` (admin only) crée des comptes `writer`.
- **Changement de mot de passe** : `POST /api/v1/auth/me/password` (admin/writer ; `403` pour guest) ; révoque les autres sessions du compte.

Contrats détaillés : [`docs/api/api-contracts-api.md`](../api/api-contracts-api.md) (sections Authentication, Administration, Ouverture aux invités).

### Journal d'audit (FR71)

Les mutations sensibles (création/utilisateur, sauvegarde/suppression dialogue, ouverture aux invités) sont journalisées en append-only dans SQLite : des déclencheurs y refusent `UPDATE` et `DELETE`. L'enregistrement automatique d'une scène y laisse une ligne par auteur et par tranche de dix minutes. Consultation admin :

- `GET /api/v1/audit-logs` — pagination, filtres `user_id`, `action`, dates
- `GET /api/v1/audit-logs/export` — export JSON/CSV (plafond 10 000 lignes)

## Configuration Production

### Checklist de déploiement

Avant de déployer en production, vérifier :

- [ ] `.env` est créé et configuré avec des valeurs sécurisées
- [ ] `JWT_SECRET_KEY` est changée (pas la valeur par défaut) et fait au moins 32 caractères
- [ ] `ADMIN_PASSWORD` est défini et propre à ce serveur (premier démarrage)
- [ ] `ENVIRONMENT=production` est défini
- [ ] `OPENAI_API_KEY` est configurée
- [ ] `PUBLIC_ORIGIN` ou `CORS_ORIGINS` est configuré
- [ ] HTTPS est activé (requis pour les cookies Secure)
- [ ] Rate limiting est activé (recommandé)
- [ ] Les logs ne contiennent pas de secrets

### Validation automatique

L'application valide automatiquement la configuration au démarrage :

- **En développement** : Warnings si valeurs par défaut utilisées
- **En production** : arrêt si `JWT_SECRET_KEY` est la valeur par défaut, si `DISABLE_AUTH` est actif ou si aucune origine publique n'est définie ; alerte `CRITICAL` sans arrêt si le secret fait moins de 32 caractères

### Message d'erreur en cas de configuration invalide

```
ValueError: JWT_SECRET_KEY ne peut pas être la valeur par défaut en production. 
Veuillez définir une clé secrète sécurisée dans .env ou les variables d'environnement.
```

## Bonnes Pratiques

### Secrets

1. **Ne jamais committer `.env`** : Vérifier que `.env` est dans `.gitignore`
2. **Utiliser des secrets forts** : Générer des clés aléatoires pour JWT_SECRET_KEY
3. **Rotation régulière** : Changer périodiquement les secrets (notamment en cas de compromission)
4. **Séparation des environnements** : Utiliser des secrets différents pour dev/staging/prod

### Déploiement

1. **HTTPS obligatoire** : Utiliser HTTPS en production pour protéger les tokens
2. **CORS restreint** : Configurer `CORS_ORIGINS` avec uniquement les domaines autorisés
3. **Rate limiting** : Maintenir le rate limiting activé pour limiter les attaques par force brute
4. **Monitoring** : Surveiller les logs pour détecter les tentatives d'attaque

### Authentification

1. **Mots de passe** : politique validée côté API (`api/utils/password_policy.py`) à la création et au changement
2. **Expiration des tokens** : access ~15 min ; refresh cookie 7 jours ; guest 8 h sans refresh
3. **Déconnexion** : efface le cookie refresh ; l'access token court reste utilisable jusqu'à expiration
4. **Production** : `DISABLE_AUTH=false` obligatoire ; définir `ADMIN_PASSWORD` avant le premier déploiement

## Limitations actuelles

- **Pas de blacklist JWT par jeton** : après un simple logout, l'access token reste valide jusqu'à expiration ; la révocation se fait par compte entier
- **Pas de suivi de sessions actives** : impossible de lister les appareils connectés ou d'en couper un seul
- **Invité** : pas de compte ni de refresh ; reconnexion guest requise après expiration du token

## Export Unity — path traversal

Les routes d'export Unity (aperçu, `batch-export`, téléchargement) valident les identifiants et noms de fichier **avant** toute lecture disque, par la même fonction ; aucune n'écrit :

| Fonction | Module | Rôle |
|----------|--------|------|
| `validate_document_id` | `services/document_id_validation.py` | Seule règle d'identifiant des documents, des exports et des lots, au contrôle du droit comme à la lecture, à l'écriture et au nom livré : refuse séparateurs, lettres de lecteur et noms réservés de Windows, ôte `.json`. Rejouée, elle rend le même nom |

Comportement en cas d'abus : `ValidationException` (422) ou `ValueError` côté service — pas d'écriture hors du dossier Unity. Tests : `tests/services/test_unity_dialogue_download_service.py`, `tests/api/test_dialogue_download_story_5_4.py`, `tests/api/test_dialogue_preview_export_story_5_5.py`.

## Réponses d'erreur en production

Quand `ENVIRONMENT=production` :

- Les handlers globaux (`api/main.py`) **n'exposent pas** les détails internes des exceptions non gérées (`INTERNAL_ERROR`, type/message Python).
- Les `APIException` avec code `INTERNAL_ERROR` ont leur champ `details` vidé.

En développement, les détails restent visibles pour le diagnostic. Voir aussi [API Contracts — Error Handling](../api/api-contracts-api.md).

## Évolutions futures

- Rotation des refresh tokens à chaque usage
- Claims `aud` et `iss` dans les jetons, si un deuxième service doit un jour les lire
- Access token hors du `localStorage` du navigateur, où un script injecté le lirait
- CSP sur les scripts : aujourd'hui `docs/deployment/nginx-headers.conf.example` ne les restreint pas, à cause du script en ligne d'`index.html` qui pose le thème
- Authentification multi-facteurs (2FA)
- Gestion des sessions avec suivi des connexions actives
