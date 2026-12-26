# Production Environment - DialogueGenerator

**Document de référence centralisé pour l'environnement de production**

## 📍 Informations du Serveur

### Serveur de Production

- **Type** : VPS OVH
- **IP** : `137.74.115.203`
- **Utilisateur** : `ubuntu`
- **Répertoire de l'application** : `/opt/DialogueGeneratorV2`
- **Port API** : `4242` (interne, non exposé directement)
- **Port HTTP** : `80` (Nginx reverse proxy)

### Connexion SSH

```bash
ssh ubuntu@137.74.115.203
```

### Déploiement : Git sur le VPS

- `npm run deploy` part d'un dépôt local propre et identique à `origin/<branche>`, sinon il refuse (`-SkipPreflight` pour passer outre). `npm run deploy -- -DryRun` affiche les commandes distantes sans rien lancer.
- Déroulé : build local → envoi dans `frontend/dist.next` → fin des générations en cours → sauvegarde → réglages du serveur gardés en surcharge → **`git reset --hard origin/main`** → **`pip install`** → fin des générations lancées entre-temps → redémarrage → attente de `/health` à la version de `package.json` (90 s) → bascule de `frontend/dist`. Au premier échec le script s'arrête en code 1, et l'ancien frontend reste en ligne tant que la nouvelle API n'a pas répondu.
- Les modifications faites sur le serveur dans des fichiers suivis (ex. `data/GDD_categories`) sont **écrasées** par GitHub — comportement voulu — mais copiées d'abord dans la sauvegarde.
- Les modèles, tarifs et réglages de synchro changés depuis l'application vivent dans `config/llm_config.local.json`, `config/llm_pricing.local.json` et `data/gdd_notion_sync/settings.local.json` : git les ignore, un déploiement ne les touche pas. Les supprimer, c'est revenir aux valeurs livrées (puis redémarrer).
- Ancien mode merge : lancer le script PowerShell avec **`-GitUseAutostash`** si tu dois absolument tenter un `git pull --autostash`.
- **Générations en cours** : le script lit `active_operations` dans `/health` et attend zéro avant de toucher au code, puis de nouveau avant de redémarrer. Au bout de 10 minutes d'attente en tout, il continue en l'annonçant (`-GenerationWaitSeconds 60` pour attendre moins, `0` pour ne pas attendre, par exemple quand l'API en place est bloquée). Une API qui tarde à répondre est attendue ; arrêtée, ou trop ancienne pour donner ce compte, elle ne l'est pas.
- **Version de Python** : `.python-version` est la référence, celle que la CI teste. Si le venv du serveur en a une autre, le script s'arrête avant de rien changer : écrire la version du serveur dans `.python-version` (la CI la testera), ou refaire le venv du serveur. `-SkipPreflight` réduit l'arrêt à un avertissement.
- Branche suivie : **`main`**. Un correctif : `npm run deploy -- -GitRemoteBranch hotfix/1.14.7`, depuis cette branche.

### Sauvegardes et retour arrière

Chaque déploiement crée `/opt/DialogueGeneratorV2-backups/<horodatage>/` (les 10 dernières sont gardées) :

| Fichier | Contenu |
|---|---|
| `commit.txt` | commit en place avant le déploiement |
| `app.db` | copie cohérente de `data/app.db` |
| `fichiers/` | fichiers modifiés sur le serveur, avec leur arborescence (liste : `fichiers.txt`) |
| `supprimes.txt` | fichiers suivis qui manquaient sur le serveur |

```bash
cd /opt/DialogueGeneratorV2
SAUVEGARDE=$(ls -d ../DialogueGeneratorV2-backups/2* | tail -n 1)

# Récupérer un fichier écrasé par le déploiement
cp -a "$SAUVEGARDE/fichiers/data/presets/<fichier>.json" data/presets/

# Revenir au code d'avant
git reset --hard "$(cat "$SAUVEGARDE/commit.txt")"
.venv/bin/pip install -r requirements.lock
sudo systemctl restart dialogue-generator

# Revenir à la base d'avant (perd ce qui a été écrit depuis)
sudo systemctl stop dialogue-generator
rm -f data/app.db-wal data/app.db-shm
cp "$SAUVEGARDE/app.db" data/app.db
sudo systemctl start dialogue-generator
```

Le frontend d'avant se remet en redéployant la version précédente.

## 🌐 URLs d'Accès

### Domaine public (DNS)

- **`demo.auto-diffusion.net`** pointe vers la même machine (**`137.74.115.203`**). C’est l’URL à utiliser pour **`PUBLIC_ORIGIN`** / CORS en HTTPS en prod.
- Les URLs ci‑dessous en **`http://IP`** restent valides pour des tests directs ou l’accès par IP.

### Champs de `context_config` absents du GDD

- Les chemins de `context_config.json` absents du schéma GDD détecté sont des **avertissements** : à l’exécution, l’organizer les **filtre** (comme en dev — panneau contexte / UI inchangés).
- Ils n’arrêtent jamais le démarrage, en production comme en dev. Rapport détaillé : **`STARTUP_REPORT=full`** ou **`npm run diagnose:context-fields`**.

### Frontend (Interface Web)
- **URL principale** : http://137.74.115.203
- **Interface utilisateur** : Application React complète

### API Backend

- **Base URL** : http://137.74.115.203/api
- **API v1** : http://137.74.115.203/api/v1
- **Documentation Swagger** : http://137.74.115.203/api/docs
- **Documentation ReDoc** : http://137.74.115.203/api/redoc

### Health Checks

- **Health check basique** : http://137.74.115.203/health
- **Health check détaillé** : http://137.74.115.203/health/detailed
- **Health check API v1 (alias)** : http://137.74.115.203/api/v1/healthcheck

**Note** : Les endpoints `/health` et `/api/v1/healthcheck` sont équivalents (le second est un alias pour compatibilité avec les outils de monitoring).

## 🔍 Comment Interroger la Production

### Health Check Basique

Vérifie que l'API est accessible et fonctionnelle :

```bash
# Depuis Windows (PowerShell)
Invoke-WebRequest -Uri "http://137.74.115.203/health" | ConvertFrom-Json

# Depuis Linux/Mac
curl http://137.74.115.203/health | jq

# Depuis le serveur lui-même
curl http://localhost:4242/health
# Ou via l'alias pour monitoring
curl http://localhost:4242/api/v1/healthcheck
```

**Réponse attendue** :
```json
{
  "status": "healthy",
  "reasons": [],
  "active_operations": 0,
  "service": "DialogueGenerator API",
  "timestamp": "2026-01-24T18:30:00Z",
  "app_version": "1.14.7"
}
```

`status` autre que `healthy` : `reasons` dit pourquoi en une phrase par problème (« GDD incomplet : fichiers illisibles ou absents », « Démarrage incomplet : voir le journal du serveur »…). Les chemins, noms de fichiers et textes d'erreur sont dans `/health/detailed`. `active_operations` : générations et écritures en cours, que le déploiement laisse finir.

### Health Check Détaillé

Même état, vérification par vérification ; réservé à l'administrateur (jeton requis) :

```bash
npm run api:invoke -- -Method GET -Path /health/detailed
```

`checks` porte `config`, `storage`, `database`, `gdd_files` (fichiers illisibles dans `details.issues`), `startup` (étapes en échec dans `details.failed_steps`) et `llm_connectivity`.

**Statuts possibles** :
- `healthy` : Tout fonctionne correctement
- `degraded` (HTTP 200) : l'application sert, mais il lui manque quelque chose (fiches illisibles, étape du démarrage en échec)
- `unhealthy` (HTTP 503) : base, dossier des scènes ou configuration de sécurité hors service

### Test des Endpoints API

#### Test d'authentification

```bash
# Login
curl -X POST http://137.74.115.203/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"test","password":"test"}'
```

#### Test de génération de dialogue

```bash
# Nécessite un token JWT valide
curl -X POST http://137.74.115.203/api/v1/dialogues/generate \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{...}'
```

### Script de Vérification Automatique

Depuis Windows, utilisez le script de vérification :

```powershell
.\scripts\verify_deployment.ps1 -BaseUrl "http://137.74.115.203"
```

## 🛠️ Commandes Utiles

### Gestion du Service

```bash
# Vérifier le statut du service
sudo systemctl status dialogue-generator

# Démarrer le service
sudo systemctl start dialogue-generator

# Arrêter le service
sudo systemctl stop dialogue-generator

# Redémarrer le service
sudo systemctl restart dialogue-generator

# Recharger la configuration (sans interruption)
sudo systemctl reload dialogue-generator

# Activer le démarrage automatique
sudo systemctl enable dialogue-generator

# Désactiver le démarrage automatique
sudo systemctl disable dialogue-generator
```

### Consultation des Logs

```bash
# Logs du service (dernières 50 lignes)
sudo journalctl -u dialogue-generator -n 50

# Logs en temps réel (suivre)
sudo journalctl -u dialogue-generator -f

# Logs depuis une date spécifique
sudo journalctl -u dialogue-generator --since "2026-01-24 10:00:00"

# Logs Nginx (accès)
sudo tail -f /var/log/nginx/dialogue-generator-access.log

# Logs Nginx (erreurs)
sudo tail -f /var/log/nginx/dialogue-generator-error.log

# Logs de l'application (si configurés)
tail -f /opt/DialogueGeneratorV2/data/logs/*.log
```

### Gestion de Nginx

```bash
# Tester la configuration Nginx
sudo nginx -t

# Recharger Nginx (sans interruption)
sudo systemctl reload nginx

# Redémarrer Nginx
sudo systemctl restart nginx

# Vérifier le statut
sudo systemctl status nginx
```

### Accès au Projet

```bash
# Se connecter au serveur
ssh ubuntu@137.74.115.203

# Aller dans le répertoire du projet
cd /opt/DialogueGeneratorV2

# Activer l'environnement virtuel Python
source .venv/bin/activate

# Vérifier la version Python
python --version

# Vérifier les dépendances installées
pip list
```

### Mise à Jour du Code

```bash
# Se connecter au serveur
ssh ubuntu@137.74.115.203
cd /opt/DialogueGeneratorV2

# Récupérer les dernières modifications
git pull origin main

# Mettre à jour les dépendances Python (si nécessaire)
source .venv/bin/activate
pip install -r requirements.lock

# Rebuild le frontend (si nécessaire)
cd frontend
npm install
npm run build
cd ..

# Redémarrer le service
sudo systemctl restart dialogue-generator

# Vérifier que tout fonctionne
curl http://localhost:4242/health
```

### Gestion des Fichiers GDD

```bash
# Vérifier les fichiers GDD
ls -la /opt/DialogueGeneratorV2/data/GDD_categories/

# Vérifier Vision.json
ls -la /opt/DialogueGeneratorV2/data/Vision.json

# Uploader des fichiers depuis Windows (PowerShell)
scp data/GDD_categories/*.json ubuntu@137.74.115.203:/opt/DialogueGeneratorV2/data/GDD_categories/
scp data/Vision.json ubuntu@137.74.115.203:/opt/DialogueGeneratorV2/data/
```

### Configuration

```bash
# Éditer le fichier .env
nano /opt/DialogueGeneratorV2/.env

# Vérifier les variables d'environnement
cat /opt/DialogueGeneratorV2/.env | grep -v "^#"

# Vérifier la configuration Nginx
cat /etc/nginx/sites-enabled/dialogue-generator

# Vérifier la configuration Gunicorn
cat /opt/DialogueGeneratorV2/gunicorn.conf.py
```

## 📦 Structure des Fichiers sur le Serveur

```
/opt/DialogueGeneratorV2/
├── api/                    # Code API FastAPI
├── core/                   # Modules core (context, prompt, llm)
├── services/               # Services métier
├── frontend/
│   └── dist/              # Frontend build (servi par Nginx)
├── data/
│   ├── GDD_categories/    # Fichiers JSON GDD
│   │   ├── personnages.json
│   │   ├── lieux.json
│   │   └── ...
│   └── Vision.json        # Fichier Vision principal
├── .venv/                 # Environnement virtuel Python
├── .env                   # Variables d'environnement (NE PAS COMMITER)
├── gunicorn.conf.py       # Configuration Gunicorn
└── requirements.lock      # Versions exactes des paquets Python (générées : npm run deps:lock)
```

## 🔧 Configuration

### Variables d'Environnement

Le fichier `.env` doit contenir (minimum) :

```bash
ENVIRONMENT=production
JWT_SECRET_KEY=<clé-secrète-générée>
# Mot de passe du compte admin. Obligatoire au premier démarrage : absent, trop court ou admin123, l'API refuse de démarrer.
ADMIN_PASSWORD=<mot de passe propre à ce serveur, 8 caractères au moins>
OPENAI_API_KEY=<votre-clé-openai>
# Optionnel, requis pour vocabulaire/guides
NOTION_API_KEY=<votre-clé-notion>
CORS_ORIGINS=http://137.74.115.203
API_PORT=4242

# Variables optionnelles (voir env.example pour la liste complète)
# LOG_LEVEL=INFO
# SENTRY_DSN=<votre-dsn-sentry>  # Si Sentry est configuré
# AUTH_RATE_LIMIT_ENABLED=true
```

Un commentaire se met sur sa propre ligne : systemd (`EnvironmentFile`) lit tout ce qui suit `=` comme la valeur.

### Service Systemd

Le service est configuré dans `/etc/systemd/system/dialogue-generator.service`

### Configuration Nginx

La configuration servie est `/etc/nginx/sites-enabled/dialogue-generator` (un fichier, pas un lien : modifier la copie de `sites-available` reste sans effet). Modèle : `docs/deployment/nginx.conf.example` ; en-têtes de sécurité : `docs/deployment/nginx-headers.conf.example`, installé dans `/etc/nginx/snippets/dialogue-generator-headers.conf`.

## 🚀 Déploiement Initial

Pour un déploiement initial complet, utiliser le script automatisé :

### Depuis Windows

```powershell
# Uploader le script
scp scripts/deploy-production.sh ubuntu@137.74.115.203:/tmp/

# Se connecter au serveur
ssh ubuntu@137.74.115.203

# Rendre exécutable et lancer
chmod +x /tmp/deploy-production.sh
bash /tmp/deploy-production.sh
```

Le script effectue automatiquement :
1. ✅ Vérifications préalables
2. ✅ Installation des dépendances système
3. ✅ Configuration de l'environnement Python
4. ✅ Build du frontend
5. ✅ Configuration .env
6. ✅ Création des dossiers GDD
7. ✅ Présence de `gunicorn.conf.py` (fichier versionné, jamais réécrit)
8. ✅ Configuration systemd
9. ✅ Configuration Nginx
10. ✅ Configuration firewall
11. ✅ Démarrage des services
12. ✅ Vérification

**Voir** : `scripts/deploy-production.sh` pour les détails complets.

## 🔄 Mise à Jour (Update)

Le chemin normal est `npm run deploy` (sauvegarde et contrôles compris, voir plus haut). À la main, en dépannage :

```bash
# Sur le serveur
cd /opt/DialogueGeneratorV2
git pull origin main

# Si dépendances Python changées
source .venv/bin/activate
pip install -r requirements.lock

# Si frontend changé
cd frontend
npm install
npm run build
cd ..

# Redémarrer
sudo systemctl restart dialogue-generator

# Vérifier
curl http://localhost:4242/health
```

## 🐛 Troubleshooting

### Le service ne démarre pas

```bash
# Vérifier les logs d'erreur
sudo journalctl -u dialogue-generator -n 100 --no-pager

# Vérifier la configuration
sudo systemctl status dialogue-generator

# Tester manuellement
cd /opt/DialogueGeneratorV2
source .venv/bin/activate
python -m api.main
```

### L'API ne répond pas

```bash
# Vérifier que le service tourne
sudo systemctl status dialogue-generator

# Vérifier le port
sudo netstat -tlnp | grep 4242

# Tester localement
curl http://localhost:4242/health

# Vérifier Nginx
sudo nginx -t
sudo systemctl status nginx
```

### Les fichiers GDD ne sont pas trouvés

```bash
# Vérifier les chemins
curl http://localhost:4242/health/detailed | jq

# Vérifier les permissions
ls -la /opt/DialogueGeneratorV2/data/GDD_categories/
ls -la /opt/DialogueGeneratorV2/data/Vision.json

# Vérifier les variables d'environnement
grep GDD /opt/DialogueGeneratorV2/.env
```

### Le frontend ne charge pas

```bash
# Vérifier que le build existe
ls -la /opt/DialogueGeneratorV2/frontend/dist/

# Vérifier Nginx
sudo nginx -t
sudo tail -f /var/log/nginx/dialogue-generator-error.log

# Vérifier les permissions
ls -la /opt/DialogueGeneratorV2/frontend/dist/index.html
```

## 📊 Monitoring

### Health Checks Réguliers

- **Le serveur est-il vivant ?** Un surveillant extérieur : `SCENE_BACKUP_HEARTBEAT_URL`, appelé après chaque sauvegarde, prévient par son silence (`docs/deployment/SAUVEGARDES.md`, « Être prévenu d'une panne »).
- **Plus vite qu'une fois par jour** : une sonde HTTP externe toutes les 5 minutes sur `https://demo.auto-diffusion.net/health`, qui alerte si le code n'est pas 200 ou si la réponse contient `"degraded"`.

### Métriques à Surveiller

- ✅ Status du service (`systemctl status`)
- ✅ Health checks (`/health` et `/health/detailed`)
- ✅ Logs d'erreur (Nginx et application)
- ✅ Utilisation CPU/RAM
- ✅ Espace disque
- ✅ Coûts API OpenAI (via logs)

## 🔐 Sécurité

### Firewall

Le firewall (UFW) est configuré pour autoriser uniquement :
- Port 22 (SSH)
- Port 80 (HTTP)
- Port 443 (HTTPS, si configuré)

### Recommandations

- ✅ Utiliser HTTPS (certificat Let's Encrypt via Certbot)
  ```bash
  # Installation Certbot
  sudo apt install certbot python3-certbot-nginx
  
  # Obtenir un certificat
  sudo certbot --nginx -d votre-domaine.com
  
  # Renouvellement automatique (configuré par défaut)
  sudo certbot renew --dry-run
  ```
- ✅ Changer le port SSH par défaut (modifier `/etc/ssh/sshd_config`)
- ✅ Désactiver l'authentification par mot de passe SSH (utiliser uniquement les clés)
- ✅ Mettre à jour régulièrement le système (`sudo apt update && sudo apt upgrade`)
- ✅ Surveiller les logs pour détecter les intrusions
- ✅ Ne jamais commiter le fichier `.env`
- ✅ Sauvegardes (scènes et données d’auteur) : automatiques chaque nuit, hors du dossier de l'application ; régler la copie dans un dépôt privé (`docs/deployment/SAUVEGARDES.md`)
- ✅ GDD et Vision.json : Notion en est la source, une synchronisation les refait

## 📚 Documentation Complémentaire

- **Guide de déploiement complet** : `docs/guides/DEPLOYMENT.md`
- **Script de déploiement** : `scripts/deploy-production.sh`
- **Configuration Nginx** : `docs/deployment/nginx.conf.example`
- **Configuration Gunicorn** : `gunicorn.conf.py`, versionné à la racine, le même sur le serveur et dans les tests (**`workers = 1`** : jobs de génération + SSE en mémoire — plusieurs workers sans sticky sessions → 404 sur le stream ; **`max_requests = 0`** : recycler ce worker couperait les générations en cours)
- **Sauvegardes** : `docs/deployment/SAUVEGARDES.md` (archives de la nuit, dépôt privé, récupération, restauration des comptes, perte du serveur)
- **Maintenance des données GDD** : `docs/deployment/DATA_MAINTENANCE.md`

## 📝 Notes Importantes

- ⚠️ Le port 4242 n'est **pas exposé publiquement**, seul Nginx y accède
- ⚠️ Le fichier `.env` contient des secrets, **ne jamais le commiter**
- ⚠️ Les fichiers GDD doivent être uploadés manuellement après le déploiement
- ⚠️ Le service systemd s'appelle `dialogue-generator` (pas `dialogue-generator.service` dans les commandes)
- ⚠️ Après modification de `.env`, redémarrer le service : `sudo systemctl restart dialogue-generator`

---

**Dernière mise à jour** : 2026-12-24  
**Maintenu par** : Équipe DialogueGenerator
