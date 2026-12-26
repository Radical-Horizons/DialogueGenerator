---
description: >-
  Auth guest-first frontend — initialize hors ProtectedRoute, isLoading, /login.
  Apply when editing authStore, LoginForm, App routes, auth E2E, or DISABLE_AUTH UX.
paths:
  - "frontend/src/store/authStore.ts"
  - "frontend/src/components/auth/**"
  - "frontend/src/App.tsx"
  - "e2e/auth*.ts"
---
# Auth guest-first (frontend)

- **Boot** : `isLoading` démarre à `true` jusqu’au premier `initialize()`. Toute route hors `ProtectedRoute` (surtout `/login`) **doit** appeler `initialize()` (App et/ou `LoginForm`) — sinon le bouton reste sur « Connexion... ».
- **Guest-first** : sans JWT valide, `initialize` → refresh cookie puis `loginAsGuest`. Pas de mock admin Vite / bypass DEV UI.
- **Panne ≠ session refusée** : seul un 401 ou 403 de `/refresh` efface la session (`isSessionRefused`, `api/client.ts`). Serveur injoignable, 429 ou 5xx : jeton gardé, l'appel échoue avec l'erreur du serveur (l'autosave réessaie) et `authStore` revalide toutes les 5 s. Ne jamais traiter « erreur » comme « déconnecté » : l'auteur passait en lecture seule après une courte coupure.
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

## Invité = lecture seule (règle produit)

Le mode invité existe pour **montrer** l'application à quelqu'un sans lui créer de
compte. Un invité **ne doit rien écrire sur le serveur** : ni créer, ni modifier, ni
supprimer, ni déclencher une génération. Toute la lecture lui reste ouverte.

**Garde d'application** (`api/authz.py`, v1.14.7) : `deny_guest_by_default` est une dépendance
de **toute** l'application. Une requête non GET portée par un jeton invité répond 403, sauf si
`(méthode, chemin déclaré)` figure dans `GUEST_ALLOWED_WRITES` (connexion, journaux du front,
validations et aperçus qui n'écrivent rien et ne coûtent rien). Une route ajoutée est donc
fermée d'office. Les lectures sensibles (journaux, prompts et réponses, chemins du serveur,
configuration Notion) sont dans `GUEST_DENIED_READS`.

- Ouvrir une route à l'invité = l'ajouter à la liste, avec la raison ; jamais retirer la garde.
- `require_non_guest(current_user)` reste en **première instruction** des handlers sensibles
  (écriture durable, appel facturé) : c'est ce que voient les tests qui surchargent
  `get_current_user`, et la seconde barrière si la liste se trompe.
- Avant cette garde, la protection se posait route par route : synchro Notion, restauration
  d'archive, configuration LLM et expansion d'arbre acceptaient tout visiteur du site public.

**Routes payantes** : refus invité **et** `raise_if_over_budget` (`graph_router_helpers.py`)
avant de créer le client LLM, toujours sur un coût estimé pour la demande entière.

⚠️ **Ne pas conditionner la garde au contenu de la requête.** La première version
n'appliquait le statut privé que si le client omettait `visibility` — un invité qui
posait `"visibility": "shared"` explicitement publiait donc à toute l'équipe. Une garde
qui dépend de ce que déclare un acteur anonyme ne garde rien. Le refus se décide sur le
**rôle**, jamais sur le corps.

⚠️ **La validation Pydantic passe avant le handler.** Un corps malformé répond 422 sans
jamais atteindre `require_non_guest`. Ce n'est pas une faille (rien n'est écrit), mais un
test qui vérifie le refus doit envoyer un corps **valide**, sinon il constate un 422 et
croit avoir testé la garde.

**Preuve** : `tests/api/test_guest_deny_by_default.py` parcourt toutes les routes avec un **vrai**
jeton invité (`AuthService.create_guest_access_token()` ; une surcharge de `get_current_user` ne
passe pas par la garde d'application) et vérifie que chaque entrée des listes désigne une route
réelle. `tests/api/test_guest_read_only.py` couvre les handlers, `tests/api/test_paid_routes_budget.py`
le budget.
