---
description: >-
  Auth guest-first — initialize hors ProtectedRoute, isLoading, /login ; droits d'un compte et de l'invité
  sur les scènes. Apply when editing authStore, LoginForm, App routes, auth E2E, DISABLE_AUTH UX or scene rights.
paths:
  - "frontend/src/store/authStore.ts"
  - "frontend/src/components/auth/**"
  - "frontend/src/App.tsx"
  - "e2e/auth*.ts"
  - "api/authz.py"
  - "services/{dialogue_access,dialogue_sharing_service,guest_scene}.py"
  - "api/routers/dialogue_sharing.py"
  - "tests/api/test_{guest_*,team_rights}.py"
  - "frontend/src/api/{auth,client}.ts"
  - "frontend/src/store/{authSelectors,sessionExpiredStore}.ts"
  - "frontend/src/components/layout/{AppPageShell,AppNavFooter,AccountMenu}.tsx"
  - "frontend/src/components/auth/*"
  - "api/routers/graph_router_helpers.py"
---
# Auth guest-first (frontend)

- **Boot** : `isLoading` démarre à `true` jusqu’au premier `initialize()`. Toute route hors `ProtectedRoute` (surtout `/login`) **doit** appeler `initialize()` (App et/ou `LoginForm`) — sinon le bouton reste sur « Connexion... ».
- **Guest-first** : sans JWT valide, `initialize` → refresh cookie puis `loginAsGuest`. Pas de mock admin Vite / bypass DEV UI.
- **Panne ≠ session refusée** : seul un 401 ou 403 de `/refresh` efface la session (`isSessionRefused`, `api/client.ts`). Serveur injoignable, 429 ou 5xx : jeton gardé, l'appel échoue avec l'erreur du serveur (l'autosave réessaie) et `authStore` revalide toutes les 5 s. Ne jamais traiter « erreur » comme « déconnecté » : l'auteur passait en lecture seule après une courte coupure.
- **Session d'un compte refusée en plein travail** : `sessionExpiredStore` (posé par `api/client.ts`) montre « Se reconnecter » (`SessionExpiredBanner`, monté dans `App.tsx`). Le compte et sa saisie restent en mémoire ; `/login` ne renvoie donc pas à la scène tant que `expired` est vrai, et la saisie part au retour.
- **`/login`** : accessible en guest (ne pas rediriger les `role === 'guest'` vers `/`). Writer/admin déjà authentifiés → redirect `/`.
- **Connexion sur une scène ouverte** : `/login` ne vide pas le store ; la scène lue par l'invité ou un autre compte se relit au retour (`loadedByUserId`, `scene_saving.md`).
- **Logs** : ne pas POSTer `/api/v1/logs/frontend` sans `access_token` (endpoint JWT → 401 bruit prod).
- **E2E vs prod** : Playwright force souvent `DISABLE_AUTH=true` pour les seeds ; le backend **honore quand même** un Bearer JWT valide (guest / login) pour que cold `/login` reste testable. Sans token → le compte `admin` de la base (collections, conversations et réglages le référencent), ou un admin factice d'id `1` s'il n'est pas semé (`ADMIN_PASSWORD` absent). Seul `npm run test:e2e:auth` (`scripts/e2e-strict-auth.cjs`, ports 4344/3301) tourne avec `DISABLE_AUTH=false` : un parcours qui prouve un droit va dans `e2e/auth.spec.ts`.
- **Preuve** : Vitest `LoginForm.boot.test.tsx` + `App.auth-boot.test.tsx` ; E2E `npm run test:e2e:auth` (cold `/login`, invité, écriture sous un compte, vrais jetons). Changement auth → cette commande avant merge.

## Jetons d'un compte : une version, révocable

`users.token_version` est portée par les access et refresh tokens d'un compte et comparée par
`AuthService.get_user_from_payload`. Tout code qui identifie un **compte** depuis un jeton passe par
cette méthode, jamais par `get_user_by_username` seul, et tout jeton de compte se fabrique depuis
`account_claims(user)`. Changer le mot de passe, désactiver un compte ou `logout-everywhere`
incrémente la version ; `changePassword` (`frontend/src/api/auth.ts`) range le nouvel access token
rendu par la réponse. Détail : `docs/guides/SECURITY.md`.

## Compte : toutes les scènes de l'équipe (règle produit, 2026-12-31)

Tout compte **lit et modifie toutes les scènes**, celles sans propriétaire connu comprises. **Supprimer** et
**ouvrir aux invités** restent au propriétaire et à l'administrateur (`capabilities.can_delete`) ; le bouton
fermé le dit avant le clic (`OWNER_ONLY_REASON`). Enregistrer ne change pas le propriétaire : seul le dernier
auteur change. Une scène d'avant l'index y entre sans propriétaire à la première écriture, ouverture ou mise en
collection (`DocumentPersistenceService.register`).

Pas de partage par personne : la table `dialogue_shares` reste, sans code ni effet. Lots, discussions et
collections sont, eux, au compte qui les a créés. Preuve : `tests/api/test_team_rights.py`.

## Invité : les scènes qu'on lui a ouvertes et la scène d'exemple, rien d'autre (règle produit, 2026-12-26)

« L'invité doit surtout pouvoir voir quelques dialogues, c'est tout. » Le site ouvre une session
invitée à **tout visiteur** : ce qu'un invité lit est public.

**Une scène est fermée par défaut.** Son propriétaire ou l'administrateur l'ouvre (fenêtre « Partager »,
`PUT /dialogues/{id}/guest-visibility`, inscrit à l'audit) : `dialogues_index.guest_visible`. Recréée
ou revenue d'une sauvegarde, elle repart fermée. Aucune scène ouverte ⇒ l'exemple seul.

**Une seule autorité** : `DialogueAccess.capabilities` (`services/dialogue_access.py`). Tout ce qui
rend à un invité une scène, une ligne, un titre ou un décompte passe par elle. `require_access` lève
pour lui `DialogueNotFoundError` : une scène fermée répond **mot pour mot** comme une scène absente.

**Deux listes blanches** (`api/authz.py`) : `deny_guest_by_default`, dépendance de toute
l'application, répond 403 à un jeton invité hors de `GUEST_ALLOWED_READS` et `GUEST_ALLOWED_WRITES`.
Une route ajoutée est fermée d'office. En ouvrir une = l'ajouter avec la raison, et vérifier qu'elle ne
rend que ce que montrent les scènes ouvertes et l'exemple ; jamais retirer la garde.

**Ce que porte une scène ouverte** : les trois vues, pas l'atelier.

- `services/guest_scene.py` retire les champs d'éditeur des nœuds (`EDITOR_ONLY_NODE_FIELDS` : consigne
  de génération, anciens textes, sélection du GDD) et ne garde de la fiche que distribution et lieu.
  Un champ nouveau de la fiche reste privé tant qu'il n'est pas dans `GUEST_SHEET_FIELDS`.
- `DialogueListingService` retire les comptes, les coûts, le chemin du serveur et les restes à faire.
- `GuestShownEntries` borne images et axes de caractère aux personnages et au lieu des scènes ouvertes.

**À l'écran, aucun appel refusé** : `selectIsGuest` (`store/authSelectors.ts`, vrai aussi sans session) ne
rend pas ce qui est fermé — entrées du classeur et de la palette, tiroirs, Actions ▾, menus d'une carte, liens
vers une fiche — et les chargements de catalogues, notes, coûts ou journal ne partent pas. Un `403` depuis
un écran d'invité est un défaut : `refusedCalls` (`e2e/auth.spec.ts`) le cherche. Une consigne d'auteur non plus ne
s'affiche pas : sans lieu, la couverture de l'Accueil dit « LIEU ET PORTRAIT À RENSEIGNER » à un compte, rien
à l'invité (`sceneCoverModel.ts`).

- **Écran réservé aux comptes** : route sous `AccountRoute` (`App.tsx`), qui rend `AccountRequiredPage`
  (« Cet écran demande un compte. ») sans monter ni télécharger l'écran. Une route nouvelle y entre, sauf si
  un visiteur en a besoin pour lire une scène ouverte.
- **« Connexion »** passe par `LoginLink`, qui retient l'adresse (`loginReturn.ts`) : on y revient connecté.
- **Changement de compte** : `forgetReaderOnAccountChange` (`App.tsx`) vide le cache des requêtes, l'index des
  images (`gddImageStore`) et les filtres de l'Accueil. Un store qui garde une réponse réduite pour l'invité s'y
  ajoute : le site s'ouvre en invité, l'auteur qui se connecte n'avait que les portraits des scènes ouvertes
  jusqu'au rechargement.
- **`/login` porte la coque des pages** (`AppPageShell`) : un invité la voit, donc aucune entrée vers un écran fermé
  (`AppNavFooter`, CTRL+, et « ? RACCOURCIS » absents, palette réduite à « Toutes les scènes »).
- **Graphe** : verrouillé comme au téléphone (`canvasReadOnly`), ni glisser, ni Suppr, ni menu.

**Seconde barrière** : `require_non_guest(current_user)` reste en première instruction des handlers
qui écrivent ou facturent ; c'est ce que voient les tests qui surchargent `get_current_user`.
**Routes payantes** : ce refus **et** `raise_if_over_budget` (`graph_router_helpers.py`) avant de créer
le client LLM, toujours sur un coût estimé pour la demande entière.

⚠️ **Le refus se décide sur le rôle, jamais sur le corps de la requête** : un invité qui posait
`"visibility": "shared"` publiait un template à toute l'équipe.

⚠️ **La validation Pydantic passe avant le handler** : un test qui vérifie `require_non_guest` envoie
un corps **valide**, sinon il constate un 422 et croit avoir testé la garde.

**Preuve** : `tests/api/test_guest_deny_by_default.py` parcourt toutes les routes, lectures comprises,
avec un **vrai** jeton invité (une surcharge de `get_current_user` ne passe pas par la garde) ;
`tests/api/test_guest_scene_visibility.py` compare une scène fermée à une scène absente et cherche ce
qui fuit d'une scène ouverte ; `tests/api/test_guest_read_only.py` couvre la seconde barrière,
`tests/api/test_paid_routes_budget.py` le budget.
