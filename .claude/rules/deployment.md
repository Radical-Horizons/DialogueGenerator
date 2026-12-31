---
description: >-
  Déploiement production VPS (demo.auto-diffusion.net) — npm run deploy / deploy-production.ps1,
  nginx, gunicorn, systemd, .env prod (ENVIRONMENT, JWT, CORS), 403 frontend/dist
  permissions, SSE proxy_buffering. Apply when deploying, configuring prod, or debugging
  production, nginx, or health checks — même sans ouvrir les scripts deploy.
paths:
  - "scripts/deploy*"
  - "scripts/send_notion_data.py"
  - "docs/deployment/**"
  - "gunicorn.conf.py"
  - "api/{startup,app_version}.py"
---
- **Référence longue** : `docs/deployment/PRODUCTION.md` (serveur, systemd, nginx, logs, `.env` prod). URL publique de référence : `demo.auto-diffusion.net`.
- **Release prod (semver + canvas)** : **`.claude/rules/app_versioning.md`** · skill `/prod-release` · deploy `npm run deploy`.

- **Commandes racine** : `npm run deploy:check` (prérequis / `.env` local) ; `npm run deploy:build` (frontend seul) ; `npm run deploy` → `scripts/deploy-production.ps1`. Variantes : `deploy:skip-build`, `deploy:skip-restart`. Une autre branche : `npm run deploy -- -GitRemoteBranch hotfix/1.14.7`. Voir avant d'agir : `npm run deploy -- -DryRun` (affiche les commandes distantes, ne contacte rien).

- **`deploy-production.ps1` (paramètres utiles)** : `-SkipBuild`, `-SkipRestart`, `-SkipNginx`, `-SkipGitPull`, `-SkipPipInstall`, `-SkipPreflight`, `-DryRun`, `-GitUseAutostash` (remplace le défaut git), `-GitRemoteBranch` (défaut `main`), `-HealthTimeoutSeconds` (défaut 90), `-GenerationWaitSeconds` (défaut 600), `-ServerHost` / `-ServerUser` / `-ServerPath`, `-HealthCheckHost` (défaut `demo.auto-diffusion.net` pour le health HTTP avec en-tête `Host`), `-SkipDistPermissions`.

- **Ordre et arrêts** : préalables (arbre propre hors `data/` GDD, HEAD local = `origin/<branche>`, versions alignées) → build → `frontend/dist.next` → nginx → fin des générations en cours → sauvegarde → réglages du serveur → git → pip → générations lancées entre-temps → redémarrage → `/health` → bascule de `dist` → contrôle à travers nginx → données de Notion. **Tout échec sort en code 1**, sauf à cette dernière étape ; un pip raté ne redémarre rien ; tant que `/health` ne rend pas l'`app_version` de `package.json` (et que `ActiveEnterTimestamp` n'a pas changé), l'ancien frontend reste en ligne.

- **Sauvegarde avant `reset --hard`** : `/opt/DialogueGeneratorV2-backups/<horodatage>/` (10 gardées) — `app.db` copiée à chaud par SQLite, `fichiers/` (suivis modifiés, et non suivis que la cible écraserait), `supprimes.txt`, `commit.txt` (commit d'avant, pour revenir en arrière). Jamais `.env`.

- **Réglages faits sur le serveur** : **avant** le `reset`, `scripts/keep_server_config.py` (joué depuis la cible, l'ancienne version peut ne pas l'avoir) compare les fichiers de `LAYERED_FILES` (modèles, tarifs, synchro) au commit en place et garde les différences dans leur surcharge locale, que git ignore ; une surcharge déjà là l'emporte. Après le `reset`, une liaison coupée entre les deux les perdrait : tout ce que le `reset` détruit se met à l'abri avant lui. Sans effet dès que le serveur n'écrit plus dans les fichiers versionnés.

- **Données de Notion** (`scripts/send_notion_data.py`, dernière étape) : images des fiches, vocabulaire et guides sont hors de git et le serveur n'a pas de jeton Notion ; seuls ces fichiers partent (`CACHE_ITEMS`, `IMAGE_FILES`), depuis le `data/` du dossier d'où l'on déploie. Un élément part s'il manque sur le serveur ou s'il y est plus ancien : `synced_at` / `updated_at` du contenu, sinon la date du fichier. Une image déposée à la main sur le serveur ne cède jamais à une copie de Notion. Empreintes relues sur le disque du serveur après l'écriture. Un échec avertit sans faire échouer le déploiement et affiche la commande qui rejoue l'étape seule. Une donnée de plus à envoyer s'ajoute à ces listes, jamais par un `scp` à la main.

- **Générations en cours** : le script attend que `active_operations` (`/health` public) tombe à zéro avant le `reset` (l'ancien processus importe encore des modules, il ne doit pas en trouver de nouveaux), puis de nouveau juste avant de redémarrer ; `-GenerationWaitSeconds` borne les deux attentes ensemble, et la coupure est annoncée. Seules une connexion refusée et une réponse sans le compte dispensent d'attendre : un délai dépassé, c'est une API occupée. Le compte = requêtes autres que GET (`ActiveRequestsMiddleware`) + tâches des gestionnaires de `api/startup.py` : une génération lancée hors requête passe par l'un d'eux, sinon elle est coupée.

- **Version de Python** : `.python-version` (référence, testée par la CI), plancher 3.11 dans les verrous, ruff et les scripts de venv ; `tests/test_python_version.py` les tient d'accord. Un venv serveur différent arrête le déploiement au contrôle du serveur, avant tout changement.

- **Bascule de `dist`** : copie par-dessus, sans vider — un onglet ouvert demande encore les anciens assets hachés. `index.html` puis `sw.js` en dernier : un service worker neuf met `index.html` en cache dès son installation.

- **Gunicorn** : `gunicorn.conf.py` versionné fait foi, aucun script ne le réécrit. `workers = 1` (jobs et SSE en mémoire) impose `max_requests = 0` : un recyclage couperait les générations en cours. `tests/test_gunicorn_config.py` le lance en mode production avec ce fichier et interroge `/health` ; une autre adresse se donne par `--bind`.

- **Git sur le VPS** : par défaut `git fetch origin` puis `reset --hard origin/<branche>` — le dépôt serveur doit refléter GitHub ; évite les blocages sur `data/` suivie. `-GitUseAutostash` réactive un scénario proche de `pull --autostash` (fragile si conflits).

- **Frontend upload + nginx** : après SCP depuis Windows, les fichiers peuvent être illisibles pour `www-data` → **403 sur `/assets/*`**, page blanche. Le script applique `chown` / `chmod` sur `dist.next` et `dist` avant la bascule, sauf `-SkipDistPermissions`.

- **PowerShell 5.1** : éviter dans les chaînes doubles les motifs du type `(--Switch)` ou `&&` mélangés à des guillemets ambigus ; toute commande distante passe par `Invoke-Remote`, qui l'envoie en base64 (rien à échapper) et ne juge que le code retour. Le fichier est en UTF-8 **sans BOM**, lu en Windows-1252 par 5.1 : ni guillemet typographique, ni tiret long, ni flèche (octets 0x91-0x94 = délimiteurs de chaîne). Après modification : `pytest tests/test_deploy_script.py`, qui joue le déploiement contre un faux serveur local.

- **Config prod app** : `ENVIRONMENT=production`, `DISABLE_AUTH=false` si auth requise, `JWT_SECRET_KEY` (32 caractères au moins, sinon alerte `CRITICAL`), `ADMIN_PASSWORD` au premier démarrage (absent ou `admin123` : refus de démarrer), `OPENAI_API_KEY` si besoin ; CORS : `PUBLIC_ORIGIN` (ou `CORS_ORIGINS`). Écarts `context_config` vs GDD : avertissements au démarrage — voir `PRODUCTION.md`, `npm run diagnose:context-fields`.

- **Nginx** : exemple `docs/deployment/nginx.conf.example` ; SSE `/api` : `proxy_buffering off` (le déploiement s'arrête s'il manque). Fichier servi : `sites-enabled/dialogue-generator`, distinct de celui de `sites-available`. Un `add_header` dans une `location` annule ceux du dessus : les en-têtes de sécurité s'incluent dans chaque `location` de l'app.
