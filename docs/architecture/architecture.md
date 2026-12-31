# Architecture

Vue d'ensemble de DialogueGenerator : qui fait quoi, où vit quoi, et par où passe une
génération. Les inventaires (fichiers, routes, composants, versions) n'y sont pas recopiés :
ils vieillissent, le code les donne.

| Pour connaître… | Lire |
|---|---|
| les versions des dépendances | `requirements.txt` et `requirements.lock`, `frontend/package.json`, `package.json` |
| les routes de l'API | `/api/docs` (hors production), [contrats de l'API](../api/api-contracts-api.md) |
| les formes des données | `api/schemas/` et `models/` (Pydantic), `frontend/src/types/` |
| les règles d'un domaine | `.claude/rules/`, table de routage de [`CLAUDE.md`](../../CLAUDE.md) |

## Les deux moitiés

```
navigateur : React + TypeScript (Vite)            serveur : FastAPI (Python)
  composants ─ stores Zustand ─ client axios  ──►  middlewares ─ routers ─ services ─ core
                                    ▲                                         │        │
                                    └────────── flux SSE (brouillons) ────────┘        ├─ fournisseurs LLM
                                                                                       ├─ SQLite, fichiers
                                                                                       └─ Notion (sync du GDD)
```

- En développement, Vite (port 3000) relaie `/api` vers l'API (port 4243) ;
  `VITE_DEV_PORT` et `VITE_API_PROXY_TARGET` déplacent l'un et l'autre.
- En production, Nginx sert `frontend/dist/` et relaie `/api` vers Gunicorn
  (`127.0.0.1:4242`) : [PRODUCTION.md](../deployment/PRODUCTION.md).
- Un seul processus d'API. Les générations en cours et leurs flux vivent dans sa mémoire : un
  deuxième worker répondrait « job introuvable » à la moitié des flux (`gunicorn.conf.py`).

## Serveur

| Dossier | Rôle |
|---|---|
| `api/main.py` | création de l'application, middlewares, gestion des erreurs, tâches de fond du `lifespan` (sync Notion, sauvegardes de scènes, index de recherche) |
| `api/routers/`, `api/schemas/` | routes HTTP et leurs contrats Pydantic ; aucune logique métier |
| `api/container.py`, `api/dependencies.py` | `ServiceContainer` créé une fois au démarrage (`app.state.container`), injecté par `Depends` |
| `api/services/` | ce qui tient à HTTP : authentification, jobs de génération et de lots |
| `services/` | logique métier, réutilisable sans HTTP |
| `services/repositories/` | accès à SQLite et aux fichiers d'usage |
| `core/` | contexte du GDD (`context/`), prompt (`prompt/`), clients LLM (`llm/`) |
| `factories/llm_factory.py` | client du modèle demandé : OpenAI, Mistral, OpenRouter, ou `DummyLLMClient` sans clé ; repli vers un autre modèle si configuré |

`services/`, `core/`, `models/` et `utils/` n'importent rien d'`api/` (`tests/test_layering.py`) :
les modèles partagés sont dans `models/`, et un refus lisible par l'auteur est une
`AuthorFacingError` (`core/errors.py`), que l'API rend avec son statut et son code.

**Erreurs** : toute erreur sort sous la forme
`{ "error": { "code", "message", "details", "request_id" } }`, avec le même `request_id` que
les journaux.

## Interface

| Dossier (`frontend/src/`) | Rôle |
|---|---|
| `components/` | un dossier par domaine ; `scene/` est l'écran principal, `graph/` son canvas, `shared/` les briques communes |
| `store/` | état Zustand, un store par sujet ; `graphStore` porte la scène ouverte, découpé en `slices/` |
| `api/` | un module par domaine au-dessus de `client.ts` (jeton, renouvellement sur 401, délais) |
| `hooks/`, `utils/`, `types/`, `theme/` | logique partagée, modèles purs, types, tokens de couleur et de durée |

`store/`, `hooks/`, `utils/`, `api/`, `types/` et `theme/` n'importent jamais `components/`
(ESLint le refuse). React Query met en cache des lectures du serveur (liste des
scènes, usage, réglages, versions) ; la scène ouverte, elle, vit dans les stores.

| Adresse | Écran |
|---|---|
| `/scene` | accueil des scènes ; avec `?scene=…&vue=…`, vue Script, Graphe ou Jouer |
| `/fiches`, `/profils`, `/reglages`, `/usage`, `/aide`, `/admin` | fiches du GDD, profils d'auteur et templates, réglages, usage des modèles, aide, administration |
| `/login` | connexion |
| `/`, `/unity-dialogues`, `/graph-editor/…` | redirections vers `/scene` |

Mobile, tiroirs et PWA : [responsive-ui.md](responsive-ui.md).

## La scène : une seule source de vérité

- Le **document** d'une scène est le JSON Unity. Le serveur en est propriétaire :
  `GET`/`PUT /api/v1/documents/{id}` avec une `revision` ; une révision périmée répond `409`
  avec l'état actuel. Les positions des cartes sont un fichier à part, avec sa propre révision.
- Dans l'interface, `graphStore` tient le document ; nœuds et liens du canvas en sont une
  projection. React Flow est en mode contrôlé : aucun état du graphe ne vit dans le canvas, sauf
  le cadrage de la vue (ADR-007).
- Tout ce que l'auteur écrit s'enregistre seul. Un journal local (IndexedDB, par compte) garde les
  modifications que le serveur n'a pas encore acquittées (ADR-006).
- L'export vers Unity part toujours du fichier enregistré, normalisé et validé par le serveur.

Détail : [conversion JSON Unity ↔ graphe](graph-conversion-architecture.md),
[pipeline du document canonique](pipeline-unity-backend-front-architecture.md),
[éditeur de graphe](GRAPH_EDITOR.md) ; décisions : `_bmad-output/initiative-dialoguegenerator/architecture/v10-architectural-decisions-adrs.md`.

## Une génération, de bout en bout

1. L'auteur écrit une consigne dans un emplacement de la scène (Script ou Graphe).
2. L'interface crée un job (`POST …/graph/generate-node/jobs`) avec la fiche de scène, les
   fiches du GDD retenues et les réglages de l'auteur.
3. Le serveur vérifie les droits et le budget mensuel, construit le contexte dans la limite du
   budget de tokens, assemble le prompt, appelle le modèle.
4. Le brouillon arrive par un flux SSE (`…/jobs/{id}/stream`), puis un événement `complete`
   avec les nœuds validés. L'appel est inscrit au journal d'usage, réussi ou non.
5. L'interface relie elle-même le nœud reçu à la réponse visée, et la scène s'enregistre.

Un appel LLM n'est jamais lancé pour ce que l'interface sait déjà calculer : liaisons,
diagnostics de mécaniques, conditions et tests de la vue Jouer sont évalués dans le navigateur.

Détail : [structure du prompt](../prompts/PROMPT_STRUCTURE.md),
[conversations avec l'IA](conversations-ia.md),
[systèmes de jeu](../guides/game-systems-integration.md).

## Données

| Support | Contenu |
|---|---|
| `Assets/` | scènes (JSON Unity) et leurs compagnons : positions, fiche de scène, versions, journal d'édition |
| `data/app.db` (SQLite) | comptes, collections, réglages par compte, conversations, audit, index de recherche |
| `data/GDD_categories/`, `data/Vision.json` | GDD extrait de Notion ([sync](../guides/GDD_NOTION_SYNC.md)) |
| `data/UnityData/*.csv` | catalogues de flags, compétences et traits |
| autres dossiers de `data/` | templates, profils d'auteur, usage et budget, lots, images, journaux |
| `config/`, `context_config.json` | modèles, tarifs, prompts, champs du GDD envoyés au modèle |

Le GDD est chargé en mémoire au démarrage. Où ranger un nouvel état : `.claude/rules/storage.md`.
Le texte d'une scène n'est pas gardé dans `localStorage`, sauf un texte généré, donc payé, qui
n'a pas encore été posé ; on y trouve sinon le jeton d'accès, une copie des réglages du compte et
des préférences d'affichage.

## Sécurité

L'application s'ouvre en session **invité**, qui lit les scènes qu'on lui a ouvertes et rien
d'autre : toute route hors des listes blanches d'`api/authz.py` lui est refusée. Jeton d'accès court
dans `localStorage`, jeton de renouvellement dans un cookie `httpOnly`. Tout compte lit et
modifie toutes les scènes ; les supprimer et les ouvrir aux invités revient au propriétaire et à l'administrateur. Détail : [SECURITY.md](../guides/SECURITY.md).

## Observabilité

Journaux JSON dans `data/logs/` (consultables par l'API), erreurs de l'interface envoyées à
`/api/v1/logs/frontend`, `/health` public et `/health/detailed` réservé à l'administrateur.
Sentry et Prometheus sont optionnels (`.env.example`).
