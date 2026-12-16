---
title: Story 6.8 — Liste unique de templates avec pastille et filtre
type: refactor
ticket: 8
created: '2026-08-21'
status: done
baseline_revision: b124dfadb
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/epic-6-context.md'
- '{project-root}/.claude/rules/ui_redesign_2026.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem :** le sélecteur empile deux sections — « Templates pré-built » puis « Mes
templates » — héritées du modèle de partage nominatif retiré au lot 2. La visibilité
étant un statut, pas une catégorie, ce découpage n'a plus d'objet et rejoue l'erreur que
l'epic 6 devait supprimer. Pire : `templates.filter(t => t.relation !== 'team')` exclut
les templates partagés par un collègue sans qu'aucune section ne les affiche — ils sont
**invisibles**, alors que « partagé » est le défaut.

**Approach :** une liste unique réunissant le catalogue fourni, mes templates et ceux de
l'équipe. Chaque ligne porte une pastille disant sa provenance et son statut ; un filtre
au-dessus restreint la liste. Les actions disponibles dépendent de la ligne, pas de sa
section.

## Boundaries & Constraints

**Always :**
- Une **seule** liste. Aucune section empilée, aucun titre de groupe.
- Un template d'équipe est **visible** et applicable, jamais modifiable ni supprimable.
- Un pré-built reste en lecture seule ; il se copie pour devenir modifiable.
- Le filtre est réversible sans rechargement et n'altère aucune donnée.
- Les libellés de pastille sont en français et lisibles sans jargon (`team` → « équipe »).

**Ask First :**
- Retirer une action existante d'une ligne (charger, éditer, supprimer, copier, A/B).
- Changer l'ordre de tri par défaut de la liste.

**Never :**
- Ne pas réintroduire une notion de section, même repliée.
- Ne pas filtrer un item hors de la liste sans qu'un filtre explicite de l'utilisateur le demande.
- Ne pas toucher au contrat d'API ni aux schémas : la donnée nécessaire est déjà servie.

## I/O & Edge-Case Matrix

| Scénario | Entrée / État | Comportement attendu | Gestion d'erreur |
|---|---|---|---|
| Liste au repos | Catalogue + mes templates + ceux de l'équipe | Une liste unique, tous présents, chacun avec sa pastille | N/A |
| Template partagé d'un collègue | `relation: 'team'` | **Visible**, applicable ; ni bouton éditer ni bouton supprimer | N/A |
| Mon brouillon | `relation: 'owned'`, `visibility: 'private'` | Pastille « privé », édition et suppression disponibles | N/A |
| Pré-built | Fiche du catalogue | Pastille « fourni », bouton copier ; pas d'édition | N/A |
| Template sans propriétaire | `relation: 'legacy'` | Visible comme un item d'équipe, non modifiable | N/A |
| Filtre « mes brouillons » | Sélection utilisateur | Seuls mes `private` restent ; retour à « tous » restaure la liste | N/A |
| Filtre sans résultat | Aucun item ne correspond | Message disant ce qui s'afficherait, filtre toujours modifiable | N/A |
| Catalogue en erreur | `prebuiltError` | Les templates custom restent affichés ; l'erreur est signalée sans vider la liste | Message d'erreur inline |

</frozen-after-approval>

## Code Map

- `frontend/src/utils/templateCatalog.ts` (nouveau) -- fusionne pré-built et custom en items
  normalisés (`provenance`, `visibility`, libellé de pastille) ; logique pure, testable seule.
- `frontend/src/components/generation/PresetSelector.tsx` -- retire les deux `<h3>` de section
  et les deux boucles de rendu ; une seule liste ; ajoute le filtre de provenance.
  `ownedTemplates` disparaît — c'est lui qui masquait les templates d'équipe.
- `frontend/src/components/generation/TemplateCatalogRow.tsx` (nouveau) -- une ligne de la
  liste : pastille, métadonnées, actions selon la provenance.
- `frontend/src/utils/templateGroups.ts` -- `filterTemplates` s'applique désormais aux items
  unifiés ; retirer les helpers marketplace orphelins au passage.
- `frontend/src/types/template.ts` -- type de l'item unifié.
- `frontend/src/__tests__/PresetSelector.test.tsx` -- les tests qui s'appuyaient sur les
  sections doivent viser la liste unique.

## Tasks & Acceptance

**Execution :**
- [x] `frontend/src/utils/templateCatalog.ts` -- `buildTemplateCatalog(prebuilts, templates)`
  renvoyant les items unifiés + `filterCatalog(items, criteres)` ; provenance dérivée de
  `relation` (`owned` → mien, `team`/`legacy` → équipe, pré-built → fourni).
- [x] `frontend/src/utils/templateCatalog.test.ts` -- couvrir la matrice I/O ligne à ligne,
  **dont** le cas « template d'équipe présent dans le résultat » (celui qui manquait).
- [x] `frontend/src/components/generation/TemplateCatalogRow.tsx` -- ligne avec pastille et
  actions conditionnées par la provenance.
- [x] `PresetSelector.tsx` -- une liste, un filtre de provenance ajouté aux filtres existants ;
  suppression des sections et de `ownedTemplates`.
- [x] `frontend/src/utils/templateGroups.ts` -- adapter le filtrage, retirer les helpers
  marketplace sans appelant.
- [x] Tests -- adapter `PresetSelector.test.tsx` ; ajouter un test « un template `team`
  s'affiche dans la liste » qui échoue sur le code actuel.
- [x] `_bmad-output/initiative-dialoguegenerator/deferred-work.md` -- retirer l'entrée traitée.

**Acceptance Criteria :**
- Étant donné un template partagé par un collègue, quand j'ouvre l'onglet Templates, alors je
  le vois dans la liste et je peux l'appliquer.
- Étant donné la liste affichée, quand je la parcours, alors aucun titre de section ne la
  découpe et chaque ligne porte une pastille.
- Étant donné le filtre, quand je choisis une provenance puis reviens à « tous », alors la
  liste complète revient sans rechargement.
- Étant donné un pré-built, quand je le regarde, alors il n'offre ni édition ni suppression.

## Design Notes

Un item unifié porte ce qu'il faut pour l'affichage et les actions, sans perdre sa source :

```ts
interface CatalogueItem {
  key: string                       // 'prebuilt:salutation' | uuid
  provenance: 'fourni' | 'mien' | 'equipe'
  visibility: 'shared' | 'private' | null   // null pour un fourni
  badge: string                     // « fourni » | « partagé » | « privé » | « équipe »
  source: { kind: 'prebuilt'; value: PrebuiltTemplate } | { kind: 'custom'; value: Template }
}
```

`legacy` est rendu comme « équipe » : du point de vue de l'utilisateur, c'est un template
qu'il voit sans en être propriétaire. La nuance (seul un admin peut l'écrire) est déjà
portée par l'absence de bouton d'édition, elle n'a pas à devenir une pastille de plus.

La pastille dit **provenance et statut d'un coup** parce que les deux ne se combinent que de
quatre façons utiles. Deux pastilles séparées rendraient chaque ligne bavarde pour une
information que l'utilisateur lit d'un coup d'œil.

## Verification

**Commands :**
- `cd frontend && npx vitest run src/utils/templateCatalog.test.ts --reporter=dot` -- vert
- `cd frontend && npx vitest run src/__tests__/PresetSelector.test.tsx --reporter=dot` -- vert
- `cd frontend && npx tsc --noEmit && npm run lint` -- 0 / 0
- `cd frontend && npx vitest run --reporter=dot` -- suite complète verte

**Manual checks :**
- Deux comptes : A crée un template (partagé par défaut), B ouvre l'onglet Templates et **le
  voit**, avec la pastille « équipe » et sans bouton supprimer. A le passe en privé, B recharge :
  il disparaît.

## Critères de l'épic (epics v6, epic-06.md)

As a **utilisateur travaillant en équipe**,
I want **que mes templates soient visibles de l'équipe par défaut, et pouvoir en garder certains privés**,
So that **l'équipe standardise ses configurations sans démarche de partage, et que mes brouillons ne polluent pas la bibliothèque commune**.

**Acceptance Criteria:**

**Given** je crée un template
**When** je ne fais rien de plus
**Then** il est `partagé` — visible de toute l'équipe
**And** aucune action de partage n'est requise ni proposée

**Given** un template dont je suis propriétaire
**When** je bascule son statut sur `privé`
**Then** il n'est plus visible que de moi et d'un administrateur
**And** il disparaît de la liste de mes collègues au prochain chargement

**Given** un template dont je ne suis pas propriétaire
**When** je tente d'en changer le statut
**Then** l'action est refusée et un message explicite le dit

**Given** j'ouvre l'onglet Templates
**When** la liste s'affiche
**Then** je vois **une seule liste** réunissant le catalogue fourni, mes templates et ceux de l'équipe
**And** chaque ligne porte une **pastille** indiquant son statut et sa provenance
**And** un **filtre** me permet de restreindre à une provenance ou à un statut
**And** la liste n'est **pas** scindée en sections empilées

**Given** je filtre sur « mes templates privés »
**When** le filtre s'applique
**Then** seuls mes brouillons restent affichés
**And** le filtre est réversible sans rechargement

**Given** un template partagé par un collègue
**When** je le consulte dans la liste
**Then** je vois qui en est le propriétaire
**And** je peux l'appliquer exactement comme les miens
**And** je ne peux ni le modifier ni le supprimer

**Given** un template sans propriétaire connu (antérieur au modèle)
**When** il est affiché
**Then** il est lisible par tous
**And** seul un administrateur peut le modifier

**Technical Requirements:**
- Champ `visibility` (`shared` | `private`) **persisté** sur l'objet, `shared` par défaut.
- Champ `relation` **calculé pour le lecteur** (`owned` | `team` | `legacy`) — jamais persisté.
  Ne pas confondre les deux : `visibility` décrit l'objet, `relation` décrit son rapport
  à celui qui le lit. Le même template vaut `owned` pour son auteur et `team` pour un collègue.
- Une **seule** implémentation d'ACL, partagée avec les profils d'auteur.
- Frontend : une liste, une pastille par ligne, un filtre. Pas de composant « section ».
- Tests : le cas « template partagé d'un collègue **visible dans la liste** » doit être
  couvert — c'est le scénario nominal depuis que `partagé` est le défaut, et son absence
  a laissé passer une régression qui le rendait invisible.

**References:** FR62 (révisée), Story 6.1, Story 6.3, Révision 2026-08-21

---


## Prior builds

### spec-6-8-partager-templates-avec-membres-équipe-fr62.md (archive-v6/implementation-artifacts/spec-6-8-partager-templates-avec-membres-équipe-fr62.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Les templates custom sont un pool disque global : on ne peut pas donner un template à un writer précis, ni le retirer, ni distinguer « à moi » / « partagé par X ».

**Approach:** ACL live comme les dialogues 7.6 : `owner_id` sur le JSON, table SQLite `template_shares`, modal username, section « Templates partagés », copie locale pour garder un snapshot après révocation.

## Boundaries & Constraints

**Always:**
- Live : GET = JSON owner ; PUT/DELETE = owner/admin. Destinataire : appliquer (6.3) + copier. Révoquer retire l’accès, pas une copie déjà faite.
- Liste/GET : sans `owner_id` → legacy public ; sinon owner ou `template_shares`. Create : `owner_id` = `current_user.id` (`"guest"` inclus).
- Shares : owner/admin. Legacy et pré-built non partageables (pré-built → 400). Cible = writer actif `users` (username 7.6). Pas d’auto-partage. Guest **peut** share ses templates (pas de `require_non_guest`) mais **pas** être cible.
- Routes avant `/{id}` : `GET/POST /{id}/shares`, `DELETE /{id}/shares/{user_id}`, `POST /{id}/copy`. POST `{username}` → 201/204. UI : **Partager** sur carte owned ; gabarit `DialogueSharingModal` (username, pas `GET /users`) ; section **Templates partagés** + « Partagé par [username] » ; toast au prochain list si `modified` a changé (mémoire session). Narrow. Client API sans `use`.
- Migration **009** `template_shares` : PK `(template_id, user_id)`, FK user → `users` CASCADE, pas de FK fichier. `delete_template` cascade shares. Tests sans LLM.

**Ask First:**
- Permissions lecture vs édition distinctes sur un partagé. Partager un template dont je ne suis pas owner. Destinataire guest / admin. Scoping marketplace 6.6 par user. WebSocket / inbox.

**Never:**
- 6.9, WebSocket, inbox notifications, `GET /users` writers, `TemplateSelector.tsx`, casser 6.1–6.7 / presets / overlay 6.5 / marketplace. Copie silencieuse au share (3B). ACL stricte qui rattache le legacy à admin (1B). `require_non_guest` sur share (2A).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Partager | Owner + username writer | 201 ; destinataire : section Partagés + badge | 404 user ; 400 self ; 409 ; 403 non-owner |
| Guest owner | Guest → writer | 201, pas 403 | 404 si cible guest |
| Appliquer / copy | Destinataire GET ou POST copy | 6.3 ; copy = nouveau `owner_id` + ` (copie)` | 404 hors visibilité / révoqué |
| Màj / révoquer | Owner PUT ou DELETE share | live + toast list ; révocation retire (copie intacte) | 404 share |
| Legacy / pré-built | sans owner / slug | public, pas Partager ; pré-built 400 | N/A |

</frozen-after-approval>

## Code Map

- `services/template_sharing_service.py` + `009_template_shares.sql` -- ACL live, username 7.6
- `services/template_service.py` + `api/schemas/template.py` + `api/routers/templates.py` -- owner_id, shares/copy avant `/{id}`
- `api/container.py` / `api/dependencies.py` -- injection
- `frontend/src/api/templates.ts` + `TemplateSharingModal.tsx` + `PresetSelector.tsx` -- client/UI (gabarit `DialogueSharingModal`)
- Tests : `tests/api/test_templates_share.py`, Vitest, `e2e/templates-share.spec.ts`

## Tasks & Acceptance

**Execution:**
- [x] `009_template_shares.sql` + `template_sharing_service.py` -- table + ACL live
- [x] `template_service.py` + schemas + router -- owner_id, list filtrée, shares, copy
- [x] `templates.ts` + types + `TemplateSharingModal.tsx` + `PresetSelector.tsx` -- UI
- [x] pytest / Vitest / E2E matrice I/O ; lint + typecheck

**Acceptance Criteria:**
- Given owner share un writer : section Partagés, badge, apply 6.3.
- Given PUT owner : destinataire voit le live + toast au reload liste.
- Given révocation : disparu sauf copie ; guest owner → 201 pas 403, guest jamais cible.

## Design Notes

Tous les guests partagent `id="guest"` : leurs customs owned sont un pool guest. Destinataires = FK `users` uniquement. Toast : comparer `metadata.modified` des items `visibility=shared` à une map en mémoire (pas localStorage).

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_templates_share.py tests/api/test_templates_crud.py --tb short` -- expected: passed
- `npx vitest run src/components/generation/TemplateSharingModal.test.tsx src/__tests__/PresetSelector.test.tsx --reporter=dot` -- expected: passed
- `npx playwright test e2e/templates-share.spec.ts --grep "@smoke"` -- expected: passed
- `npm --prefix frontend run lint` + `npm --prefix frontend run typecheck` -- expected: 0 erreur

## Suggested Review Order

**ACL live (owner JSON + shares SQLite)**

- Point d’entrée : visibilité owned / shared / legacy, grant par username writer.
  [`template_sharing_service.py:59`](../../services/template_sharing_service.py#L59)

- Liste filtrée (pas de dump admin) ; invite owner/admin uniquement.
  [`template_sharing_service.py:172`](../../services/template_sharing_service.py#L172)

- Table `template_shares` : PK composite, FK user CASCADE, pas de FK fichier.
  [`009_template_shares.sql:1`](../../../../../services/repositories/sqlite/migrations/009_template_shares.sql#L1)

**Persistance JSON et HTTP**

- `ownerId` stampé à la création ; champs calculés exclus du disque.
  [`template_service.py:69`](../../../../../services/template_service.py#L69)

- Routes `shares` / `copy` avant `/{id}` ; liste/GET/PUT/DELETE ACL.
  [`templates.py:101`](../../../../../api/routers/templates.py#L101)

- Invite username → 201 ; copy snapshot ` (copie)` owned par l’acteur.
  [`templates.py:664`](../../../../../api/routers/templates.py#L664)

- Publier marketplace : writable only ; `use` reprend `owner_id` de l’acteur.
  [`templates.py:277`](../../../../../api/routers/templates.py#L277)

**UI PresetSelector**

- Bouton Partager si `visibility=owned` (guest inclus) ; section partagés + copie.
  [`PresetSelector.tsx:75`](../../../../../frontend/src/components/generation/PresetSelector.tsx#L75)

- Toast session si `metadata.modified` d’un partagé a changé au reload liste.
  [`PresetSelector.tsx:206`](../../../../../frontend/src/components/generation/PresetSelector.tsx#L206)

- Modal username (gabarit 7.6), pas de `GET /users`.
  [`TemplateSharingModal.tsx:22`](../../frontend/src/components/generation/TemplateSharingModal.tsx#L22)

- GET liste : le serveur gagne ; un partagé révoqué disparaît (create in-flight conservé).
  [`templateStore.ts:59`](../../../../../frontend/src/store/templateStore.ts#L59)

**Tests**

- Matrice I/O API : grant, guest, copy, live PUT, révocation, legacy/pré-built.
  [`test_templates_share.py:120`](../../tests/api/test_templates_share.py#L120)
