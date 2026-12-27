# Interface de DialogueGenerator

React et TypeScript, construits par Vite. À lancer avec l'API, depuis la racine du dépôt :

```bash
npm run dev          # interface sur http://localhost:3000, API sur 4243
```

Aucune configuration n'est nécessaire : Vite relaie `/api` vers le port 4243. Installer, changer de
port, dépanner : [guide de développement](../docs/guides/DEVELOPMENT.md).

| Commande (`npm --prefix frontend run …`) | Effet |
|---|---|
| `typecheck` | vérifie les types ; ni Vite ni Vitest ne le font |
| `lint` | ESLint |
| `test:quick` | tests des fichiers modifiés |
| `build` | version de production dans `dist/` |

| Dossier (`src/`) | Contenu |
|---|---|
| `api/` | appels à l'API |
| `components/` | écrans et composants, par domaine |
| `hooks/` | logique partagée entre composants |
| `store/` | état (Zustand) |
| `theme/` | couleurs, tailles et durées ; jamais en dur ailleurs |
| `types/`, `utils/` | types, fonctions pures |

Organisation d'ensemble : [architecture](../docs/architecture/architecture.md).
