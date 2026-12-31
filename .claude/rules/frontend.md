---
description: Frontend React TypeScript — API client, state management, composants
paths:
  - "frontend/**/*.{ts,tsx,css}"
---
Composants, fenêtres, menus : `ui_charter.md`. Écrans, tiroirs, coque de la scène : `frontend_shell.md`.

- **Architecture**: React + TypeScript + Vite dans `frontend/`. **Interface principale** du projet. Consomme l'API REST (`/api/v1/*`), n'implémente pas la logique métier.
- **Déterminisme**: Ne pas s'appuyer sur le backend ou l'IA pour des comportements déterministes. Ex. : si l'utilisateur a sélectionné un choix (ex. "Choix #3") et demande à l'IA de générer un nœud, la liaison parent→nouveau nœud via ce choix doit être faite côté front (état connu : `target_choice_index`), pas déléguée à une "suggestion" API. 
- **Client API**: `frontend/src/api/client.ts` (axios avec intercepteurs), modules par domaine (`auth.ts`, `dialogues.ts`, `graph.ts`).
- **Types de l'API** : un type qui décrit une requête ou une réponse porte le nom de son schéma Pydantic et s'exporte. `npm run api:contract` écrit `src/api/generated/` depuis l'OpenAPI, et `tsc` y compare chaque type homonyme : un `null` oublié, un champ que l'API ignore ou n'envoie pas fait échouer le typecheck. Un champ propre à l'écran va dans un type à part (`SaveOutcome`, `ChosenElement`), jamais dans le type de l'API.
- **State Management**: Zustand (`frontend/src/store/`) pour auth et état global. Éviter prop drilling excessif.
- **Composants**: Structure modulaire (`components/layout/`, `components/auth/`, `components/generation/`), réutilisables et testables.
- **Routing**: React Router (`react-router-dom`) pour navigation, routes protégées avec `ProtectedRoute`. `/` n'a pas d'écran : `RootRedirect` (`components/scene/shell/`) mène à la scène chargée, sinon à l'Accueil, et les anciens favoris `/?section=edition|graph&dialogue=X` au Script ou au Graphe de X. Dans une scène, l'adresse porte la scène et la vue (`/scene?scene=…&vue=…`) : F5 revient au même endroit.
- **Authentification**: JWT stocké en localStorage (access_token), refresh automatique via intercepteur axios, déconnexion propre.
- **Réglage gardé au compte** : une entrée dans `utils/userSettingsRegistry.ts` (espace, clé, clé locale, lecture, écriture), rien d'autre ; `utils/userSettingsSync.ts` parcourt la table (copie du serveur, envoi d'une valeur locale absente, effacement au changement de compte).
- **Sens des dépendances** : `store/`, `hooks/`, `utils/`, `api/`, `types/` et `theme/` n'importent jamais `components/` (ESLint) ; une logique partagée descend dans l'un d'eux. Aucun fichier de simple réexport. Un modèle pur va dans `utils/`, un toast part de `store/toastStore.ts` (`toastManager`) ou `hooks/useToast.ts`.
- **Taille d'un store** : 400 lignes de code par fichier de `src/store/` (ESLint `max-lines`, commentaires, lignes vides et tests hors compte). Au-delà : un dossier voisin, un module par sujet, qui reçoit le store et ce dont il dépend (modèles : `store/writeSlot/`, `store/persistence/`, `store/editJournal/`) ; une règle qui ne lit aucun store va dans `utils/`, avec son test. Aucune dérogation depuis le 2026-12-26 : ne pas en rouvrir.
- **Stockage lu au chargement d'un module ou à l'ouverture** : `safeStorage` (`utils/safeStorage.ts`), jamais `localStorage` nu — un navigateur qui le refuse empêcherait l'app de s'ouvrir. Jeton d'accès : `ACCESS_TOKEN_KEY` (`utils/accessToken.ts`).
- **Lectures React Query** : un seul client, `createQueryClient` (`utils/queryClient.ts`) : aucune relance sur un 4xx, une seule sinon, `networkMode: 'always'` (une coupure du Wi-Fi ne fige pas l'app servie en local). `staleTime` se pose requête par requête, jamais là : des écrans comptent sur la relecture au montage. `retry: false` reste pour une lecture dont l'échec se replie sans message.
- **UX**: États loading/error/empty gérés, messages d'erreur utilisateur-friendly, pas de secrets exposés.
- **Tests**: Tests unitaires composants (React Testing Library), tests hooks, mocks pour API client.
- **Build**: Vite pour dev/build, proxy API en dev (`vite.config.ts`), build production dans `dist/`. Le serveur de dev écoute sur le réseau local : `server.fs.allow` ne sert que `frontend/` et le vrai chemin de `node_modules`. Ne jamais y remettre la racine du dépôt ni `strict: false` : sous Windows, la liste `deny` de Vite se contourne (`.env%5C`), et `.env` serait lisible depuis le réseau.
- **Commande dev**: `npm run dev` (depuis racine, lance tout) ou `cd frontend && npm run dev` (frontend seul).
- **Rafraîchissement**: HMR configuré explicitement, cache désactivé en dev, headers anti-cache automatiques. Si changements non visibles : `npm run dev:clean` (nettoie cache Vite). Voir `docs/guides/DEVELOPMENT.md` pour diagnostic.
- **Positions graphe**: Source de vérité unique = backend layout (`GET/PUT layout`, API documents). Ne pas persister ni lire les positions depuis localStorage.
- **Responsive (obligatoire)** : skill `.claude/skills/dialogue-frontend/SKILL.md` + règle `.claude/rules/responsive_frontend.md` (Epic 17, tokens, tests, preuve UI).
- **Références**: Voir `README_API.md` pour contrats API.
- **Message d'une erreur d'API** : `getErrorMessage(err, 'Ce qui a échoué')` (`types/errors.ts`), jamais `err.message` : axios y met « Request failed with status code 502 ».
- **Stale closure React** : dans un `useCallback`, ne jamais capturer des valeurs de store qui changent entre les renders. Utiliser `useRef(value)` (mis à jour à chaque render) pour lire la valeur **courante** à l'appel sans recréer le callback.
