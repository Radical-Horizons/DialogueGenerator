# DialogueGenerator

Outil d'écriture de dialogues pour jeu de rôle, assisté par des modèles de langage. L'auteur ouvre
une scène, choisit les fiches du Game Design Document (GDD) qui comptent, écrit, fait proposer des
répliques, puis exporte la scène en JSON pour Unity.

- **Une scène, trois vues** : le script, le graphe des répliques, et une partie jouée choix par choix.
- **Le GDD comme contexte** : fiches synchronisées depuis Notion, choisies à la main ou proposées.
- **Les règles du jeu dans le dialogue** : flags, conditions de visibilité, tests de compétence,
  effort, réputation.
- **Tout s'enregistre seul**, avec des versions et une sauvegarde chaque nuit.

Une interface React, un serveur FastAPI ; pas de service extérieur à installer.

## Démarrer

```bash
npm install
npm run install:all      # venv Python et dépendances de l'interface (Windows)
cp .env.example .env     # mettre ADMIN_PASSWORD pour avoir un compte admin
npm run dev              # http://localhost:3000
```

Tant que `OPENAI_API_KEY` reste commentée dans `.env`, un modèle factice répond : tout se teste sans
rien payer. Linux, macOS, options et pannes : [guide de développement](docs/guides/DEVELOPMENT.md).

## Où est quoi

| Dossier | Contenu |
|---|---|
| `frontend/` | l'interface ([README](frontend/README.md)) |
| `api/` | routes, schémas et droits ([README_API.md](README_API.md)) |
| `services/` | la logique : scènes, génération, GDD, export |
| `core/` | contexte, prompts, clients des modèles |
| `config/`, `data/`, `Assets/` | réglages livrés ; GDD et données de l'application ; scènes |
| `tests/`, `e2e/` | tests Python, tests de bout en bout |
| `docs/` | la documentation ([index](docs/index.md)) |
| `_bmad-output/` | décisions et plans : le pourquoi, pas une référence sur ce qui tourne |

Comment les pièces tiennent ensemble : [architecture](docs/architecture/architecture.md). Règles pour
qui modifie le code, humain ou agent : [CLAUDE.md](CLAUDE.md).

## Production

L'instance de référence tourne sur un VPS OVH : [PRODUCTION.md](docs/deployment/PRODUCTION.md). Un
autre serveur : [DEPLOYMENT.md](docs/guides/DEPLOYMENT.md).

## Git dit « bad object refs/heads/desktop.ini » (Windows)

Windows a posé un `desktop.ini` dans `.git/refs/`, que Git prend pour une branche. Le script les met de
côté dans `.git/_desktop_ini_quarantine/` :

```powershell
powershell -ExecutionPolicy Bypass -File scripts/cleanup_desktop_ini.ps1
```
