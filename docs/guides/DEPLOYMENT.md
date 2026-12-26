# Installer l'application sur un autre serveur

La production de ce projet est un VPS OVH : adresses, déploiement, sauvegardes et retour arrière
sont dans **[PRODUCTION.md](../deployment/PRODUCTION.md)**. Ce guide sert seulement à monter une
autre instance, sur un serveur Linux. Sur un Ubuntu neuf, une
fois le dépôt cloné, `scripts/deploy-production.sh` enchaîne ces étapes ; changer d'abord les valeurs
en tête du script.

Il faut Python à la version de la CI (`.github/`), pour laquelle les dépendances sont verrouillées,
Nginx, un nom de domaine et un certificat : hors HTTPS, le cookie de session n'est pas renvoyé.

## 1. Le code et ses dépendances

```bash
git clone <dépôt> /opt/DialogueGenerator && cd /opt/DialogueGenerator
python3 -m venv .venv
.venv/bin/pip install -r requirements.lock
```

L'interface se construit sur le serveur ou se copie depuis un autre poste (`frontend/dist/`) :

```bash
npm run build
```

`npm run deploy:build` et `npm run deploy:check` font la même chose sous Windows, avec des
contrôles. Si l'API vit sur un autre domaine que l'interface, définir `VITE_API_BASE_URL` avant de
construire ; sinon la laisser vide.

Le GDD arrive avec le dépôt (`data/GDD_categories/`, `data/Vision.json`). Pour le lire ailleurs :
`GDD_CATEGORIES_PATH` (le dossier) et `GDD_IMPORT_PATH` (`Vision.json`, ou le dossier qui le
contient).

## 2. `.env`

Partir de `.env.example`. À remplir en production :

| Variable | Valeur |
|---|---|
| `ENVIRONMENT` | `production` |
| `JWT_SECRET_KEY` | `python -c "import secrets; print(secrets.token_urlsafe(32))"` ; la valeur par défaut empêche le démarrage |
| `ADMIN_PASSWORD` | mot de passe du compte `admin`, obligatoire au premier démarrage ; `admin123` est refusé |
| `PUBLIC_ORIGIN` | adresse publique de l'interface (`https://…`) ; `CORS_ORIGINS`, une liste, la remplace |
| `OPENAI_API_KEY` | clé du fournisseur de modèles |

Un commentaire se met sur sa propre ligne : systemd lit comme valeur tout ce qui suit `=`.
Sécurité : [SECURITY.md](SECURITY.md).

## 3. L'API : Gunicorn et systemd

`gunicorn.conf.py`, à la racine du dépôt, sert tel quel ; gunicorn et uvicorn-worker sont dans
`requirements.lock`. Une autre adresse d'écoute se donne en ligne de commande (`--bind`). **Garder un
seul worker** : les générations en cours et leurs flux vivent dans la mémoire du processus, un deuxième
worker répondrait « job introuvable ».

`/etc/systemd/system/dialogue-generator.service` :

```ini
[Unit]
Description=DialogueGenerator API
After=network.target

[Service]
User=<utilisateur>
WorkingDirectory=/opt/DialogueGenerator
EnvironmentFile=/opt/DialogueGenerator/.env
ExecStart=/opt/DialogueGenerator/.venv/bin/gunicorn -c gunicorn.conf.py api.main:app
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now dialogue-generator
```

L'utilisateur du service doit pouvoir écrire dans `data/`, `Assets/` et `config/`.

## 4. Nginx

[`nginx.conf.example`](../deployment/nginx.conf.example) pour le site,
[`nginx-headers.conf.example`](../deployment/nginx-headers.conf.example) pour les en-têtes de
sécurité, à copier dans `/etc/nginx/snippets/dialogue-generator-headers.conf`. Deux réglages à ne
pas perdre : `proxy_buffering off` sur `/api`, sans quoi les brouillons arrivent d'un bloc, et un
`proxy_read_timeout` de 300 s pour les générations longues.

## 5. Vérifier

```bash
curl https://<domaine>/health
```

`status` vaut `healthy` ; sinon `reasons` dit pourquoi en une phrase, et `/health/detailed` donne les
fichiers en cause (compte administrateur : `docs/deployment/PRODUCTION.md`, « Health Check Détaillé »). La documentation interactive de l'API est coupée en production.

## Pannes courantes

| Symptôme | Cause |
|---|---|
| L'API ne démarre pas | `journalctl -u dialogue-generator` : secret JWT par défaut, `ADMIN_PASSWORD` ou origine publique manquants |
| Erreurs CORS | `PUBLIC_ORIGIN` ne correspond pas à l'adresse du navigateur |
| 504 pendant une génération | `proxy_read_timeout` de Nginx trop court |
| La session se perd à chaque rechargement | pas de HTTPS |
| Listes de fiches vides | GDD absent, ou `GDD_CATEGORIES_PATH` faux |

Une nouvelle instance n'a aucune sauvegarde des scènes hors du serveur tant que
`SCENE_BACKUP_GIT_URL` n'est pas réglé : [SAUVEGARDES.md](../deployment/SAUVEGARDES.md).
