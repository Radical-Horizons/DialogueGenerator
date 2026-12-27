# Guide de développement

Installer, lancer, dépanner. Les tests ont leur guide ([TESTING.md](TESTING.md)), l'organisation
du code aussi ([architecture.md](../architecture/architecture.md)).

## Installer

Il faut Git, Python et Node.js, de préférence aux versions de la CI (`.github/`).

```bash
npm install              # scripts de la racine et Playwright
npm run install:all      # venv Python (.venv/) depuis requirements-dev.lock, puis npm du frontend
npm run verify:venv      # contrôle
cp .env.example .env
```

Sous Linux ou macOS, `npm run setup` et `verify:venv` ne marchent pas (PowerShell). À la main :

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.lock
npm install && npm --prefix frontend install
```

Les scripts npm trouvent seuls le Python du venv : l'activer ne sert que pour lancer `python` à la
main (`.\scripts\activate-venv.ps1`, ou `source .venv/bin/activate`).

### `.env`

`.env.example` explique chaque variable. En développement, deux lignes à décommenter suffisent :

| Variable | Effet |
|---|---|
| `ADMIN_PASSWORD` | crée le compte `admin` au premier démarrage ; sans elle, seule la session invité est possible, et elle ne voit que les scènes qu'un compte a ouvertes |
| `OPENAI_API_KEY` | vraies générations ; tant qu'elle reste commentée, un modèle factice répond |

- Une variable déjà définie dans l'environnement l'emporte sur `.env`, sans avertir.
- Un worktree sans `.env` lit celui du dépôt parent, donc sa vraie clé. Pour ne rien facturer,
  lancer avec `OPENAI_API_KEY=` vide dans l'environnement.

Comptes, rôles et secrets : [SECURITY.md](SECURITY.md).

### Données

Le GDD est versionné dans `data/GDD_categories/` et `data/Vision.json` : rien à installer. Le
mettre à jour : [GDD_NOTION_SYNC.md](GDD_NOTION_SYNC.md). La base `data/app.db` se crée et se
migre au démarrage.

## Lancer

```bash
npm run dev              # API sur 4243, interface sur http://localhost:3000
npm run dev:fast         # démarrage plus court : saute la validation des champs et le nettoyage des journaux
npm run dev:back         # l'API seule
npm run dev:front        # l'interface seule
npm run dev:status       # état des deux services
npm run dev:stop         # tout arrêter
```

`npm run dev` ouvre le navigateur, sauf avec `--no-browser` ou `DEV_NO_BROWSER=1`. L'API se
recharge à chaque fichier Python modifié, l'interface à chaque fichier du frontend.

Un deuxième serveur à côté du premier : `API_PORT`, `VITE_DEV_PORT` et `VITE_API_PROXY_TARGET`
(`http://localhost:<port de l'API>`). Ne pas définir `VITE_API_BASE_URL` en développement : elle
court-circuite le proxy.

## Ajouter

| Quoi | Où, dans l'ordre |
|---|---|
| Une route | schéma dans `api/schemas/`, logique dans `services/`, route dans `api/routers/`, tests dans `tests/api/`, client dans `frontend/src/api/`, [contrat](../api/api-contracts-api.md) |
| Un état enregistré | `.claude/rules/storage.md` |
| Un composant | dossier de son domaine dans `frontend/src/components/`, test à côté |
| Une dépendance Python | `requirements.txt` ou `requirements-dev.txt`, puis `npm run deps:lock` |

Les règles de chaque domaine sont dans `.claude/rules/` ; la table de routage de `CLAUDE.md` dit
laquelle lire.

## Dépanner

### Une modification ne s'affiche pas

1. Onglet Réseau du navigateur, filtre WS : une connexion vers `ws://localhost:3000/` doit être
   ouverte. Sinon le rechargement automatique ne marche pas (pare-feu, proxy).
2. `npm run dev:clean` vide le cache de Vite (`node_modules/.vite`) et redémarre.
   `npm --prefix frontend run dev:force` refait en plus la préparation des dépendances.
3. Vider le cache du navigateur, ou essayer en navigation privée.
4. Si les fichiers ne sont pas surveillés (dossier réseau, chemin Windows trop long), passer
   `usePolling` à `true` dans `frontend/vite.config.ts`.

En développement, l'API interdit déjà toute mise en cache (`DevNoCacheMiddleware`).

### Un port est déjà pris

```bash
npm run dev:check            # processus du projet, ports 3000 et 4243, verrou oublié
npm run dev:check -- --clean # les arrête et nettoie
```

Vite refuse de démarrer si son port est pris, plutôt que d'en choisir un autre. Sous Windows, un
port peut rester au nom d'un processus déjà mort : `scripts/dev-port-guard.js` arrête les enfants
qui en ont hérité. À la main : `Get-NetTCPConnection -LocalPort 4243 | Select-Object OwningProcess`,
puis `taskkill /F /PID <pid>`.

### « Module non trouvé »

- Python : `npm run verify:venv`, puis `npm run setup`. Venv abîmé : supprimer `.venv/` d'abord.
- Frontend : supprimer `frontend/node_modules`, puis `npm --prefix frontend ci`.

### Une erreur de l'API

Le `request_id` de la réponse se retrouve dans `data/logs/`. `npm run dev:debug` détaille la
console, `STARTUP_REPORT=full` donne le rapport complet de démarrage, `DEBUG_VITE_PROXY=true`
trace les appels relayés par Vite.
