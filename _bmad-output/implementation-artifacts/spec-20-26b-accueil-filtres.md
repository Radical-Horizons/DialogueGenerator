---
title: 'Story 20.26 lot B — Accueil : barre de filtres'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '655bea834cd4d9ce8fc6076aeaac71f409e60c9e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Bibliotheque.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'Accueil du lot A liste toutes les scènes sans moyen de les chercher, filtrer ni trier ; la liste actuelle (`UnityDialogueList`) sait le faire (recherche, collection, date, auteur, tri).

**Approach:** Barre « Filtrer et trier » du board `Bibliotheque` entre l'en-tête et la liste, filtrage et tri dans le front sur le listing déjà chargé (plus la recherche plein texte du serveur), état vide « Aucune scène ne correspond. », compte « n SUR N AFFICHÉES » dans la barre d'état.

## Boundaries & Constraints

**Always:**
- Recherche (accents et casse ignorés) : titre, extrait, distribution, locuteurs, `search_text` ; plus les ids rendus par `GET /unity-dialogues/search` (même anti-rebond de 300 ms que `useDialogueListData`). Une scène passe si l'un des deux la trouve.
- Collection : `GET /api/v1/collections`, « toutes » par défaut ; sans collection, le menu le dit. Personnage : union des noms de la distribution et des locuteurs, dédoublonnés par `speakerKey`, « tous » par défaut.
- Puces ÉTAT : « À VALIDER » (`pending_count > 0`) et « SUITES À ÉCRIRE » (`open_slot_count > 0`), compte = scènes concernées sur toute la liste, `aria-pressed`. Tous les filtres se cumulent (ET).
- Date (`created_at`, sinon `modified_time`, presets de `dialogueListFilters.ts`) et auteur (`owner_id`) : mêmes règles que la liste actuelle. **Décision (2026-12-11)** : ils vivent derrière un bouton « Plus ▾ » en fin de groupe de filtres, qui ouvre un petit panneau (Date, Auteur) et dit « Plus · n » quand n d'entre eux sont actifs ; la barre garde une ligne, comme au board.
- Tri : récentes d'abord (défaut), anciennes d'abord, titre A → Z, titre Z → A, plus longues, plus courtes — mêmes comparaisons que la liste actuelle (fonction partagée), gardé sur ce poste (`localStorage` gardé, clé propre à l'Accueil).
- Filtres gardés le temps de la session (aller-retour dans une scène), jamais dans le document.
- Totaux de l'en-tête et « REPRENDRE » inchangés (toute la liste). Pied : « TOUTES LES SCÈNES AFFICHÉES » ou « n SUR N AFFICHÉES ».
- Valeurs du board (hauteurs 48 / 30 / 26 px, largeur de recherche 210 px, tokens), chiffres en mono ; au téléphone la barre passe à la ligne, cibles ≥ 44 px. Invité : barre utilisable (lecture).

**Never:**
- « AVEC PROBLÈMES » et le compte d'erreurs (20.14) ; créer, modifier ou supprimer une collection, sélection multiple, lots, redirection `/unity-dialogues` (lot C).
- Aucun nouvel endpoint ni calcul serveur.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Recherche accentuée | « eth » | trouve « L'Éthérée » (distribution) | N/A |
| Réplique lointaine | mot au-delà des 2 000 car. de `search_text` | trouvée après l'anti-rebond (FTS) | FTS en échec : filtre client seul |
| Aucun résultat | filtres sans scène | « Aucune scène ne correspond. », texte du board, « Retirer les filtres » remet recherche et filtres à zéro | N/A |
| Puces cumulées | À VALIDER + SUITES À ÉCRIRE | scènes ayant les deux | N/A |
| Collection disparue | collection active supprimée ailleurs | filtre levé | listage en échec : « toutes » seul |
| Tri stocké invalide | valeur inconnue en `localStorage` | récentes d'abord | stockage refusé : défaut, rien ne casse |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/shell/SceneHome.tsx` -- monte la barre sous l'en-tête (au-dessus du filet de la liste), liste filtrée et triée, état vide, rapporte le compte affiché.
- `frontend/src/components/scene/shell/sceneHomeModel.ts` -- y ajouter (ou fichier voisin `sceneHomeFilters.ts`) le filtrage pur : normalisation, options Personnage, comptes des puces, pied.
- `frontend/src/hooks/useDialogueListData.ts:240-290` -- comparateur de tri à extraire dans `utils/dialogueListSort.ts` et réutiliser (ne pas changer son comportement ; tests `useDialogueListData.test.ts`).
- `frontend/src/utils/dialogueListSort.ts` -- `isDialogueListSortType`, load/save : paramétrer la clé de stockage.
- `frontend/src/utils/dialogueListFilters.ts` -- `matchesDialogueDatePeriod`, `DIALOGUE_DATE_PERIOD_LABELS`.
- `frontend/src/api/collections.ts`, `frontend/src/api/dialogueSearch.ts` -- `listCollections`, `searchUnityDialogues` (react-query, comme `SCENE_BINDER_QUERY_KEY` dans `SceneShell.tsx:172`).
- `frontend/src/utils/formatDialogueTitle.ts` -- `normalizeDialogueFilenameKey` pour comparer ids de collection / FTS et `filename`.
- `frontend/src/utils/sceneSheet.ts` -- `speakerKey`.
- `frontend/src/components/scene/shell/SceneShell.tsx:613` -- passe le compte affiché de `SceneHome` à `SceneStatusBar`.
- `frontend/src/components/scene/shell/SceneStatusBar.tsx` -- sans scène : compte affiché avant « ? RACCOURCIS ».
- `frontend/src/store/` -- petit store Zustand de session pour filtres et tri de l'Accueil.
- `e2e/scene-home.spec.ts` -- parcours à étendre.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/utils/dialogueListSort.ts` + `useDialogueListData.ts` -- extraire `compareDialogueListEntries(sortType)`, clé de stockage en paramètre -- un seul tri pour les deux listes.
- [x] `frontend/src/components/scene/shell/sceneHomeFilters.ts` (+ test) -- types, `filterScenes`, options Personnage, comptes des puces, libellé du pied -- logique pure, couvre la matrice.
- [x] `frontend/src/store/sceneHomeStore.ts` -- filtres (session) et tri (persisté, gardé) -- survit à l'aller-retour dans une scène.
- [x] `frontend/src/components/scene/shell/SceneHomeFilterBar.tsx` (+ test) -- recherche, menus Collection / Personnage / Tri, bouton « Plus ▾ » (Date, Auteur), puces ; sélecteurs natifs sous un habillage de bouton (clavier et tactile natifs).
- [x] `SceneHome.tsx`, `SceneShell.tsx`, `SceneStatusBar.tsx` (+ tests) -- branchement, état vide, pied.
- [x] `e2e/scene-home.spec.ts` -- chercher un titre, aucun résultat, « Retirer les filtres ».
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- retirer l'entrée du lot B, garder le lot C.

**Acceptance Criteria:**
- Given l'Accueil avec des scènes, when il s'affiche, then la barre porte la recherche « Titre, personnage, réplique… », Collection, Personnage, ÉTAT avec ses deux puces comptées, Tri « récentes d'abord », Date et Auteur, et le pied dit « TOUTES LES SCÈNES AFFICHÉES ».
- Given une recherche ou un filtre actif, when la liste se réduit, then le pied dit « n SUR N AFFICHÉES » et les totaux de l'en-tête ne changent pas.
- Given une scène ouverte puis l'Accueil rouvert, then recherche, filtres et tri sont ceux laissés.
- Given ↵ dans le champ de recherche, then « REPRENDRE » ne se déclenche pas.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/scene/shell/ src/hooks/useDialogueListData.test.ts src/utils/ --reporter=dot` -- vert.
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur.
- `npx playwright test e2e/scene-home.spec.ts` -- vert.

**Manual checks (if no CLI):**
- Captures Playwright headless de l'Accueil (1440 et 375 px), filtre actif et état vide, comparées au board `Bibliotheque`.

## Implementation Notes

- Story laissée `in-progress` dans `sprint-status.yaml` : le lot C reste (`deferred-work.md`).
- Écarts au board : cadre du champ de recherche en `control.inputBorder` (contraste 3:1 de la charte) ; « × » natif d'effacement visible (impossible à masquer en style inline) ; barre `role="group"` au lieu de `toolbar` (pas de flèches) ; barre d'état de l'Accueil réduite au compte affiché.
- Comparateur partagé `compareDialogueListEntries` : dates illisibles ou égales départagées par titre affiché (même ordre que `sortScenesForBinder`), titres comparés sur `getDialogueDisplayTitle` (vaut aussi pour la liste des dialogues), taille par accesseur (`reply_count ?? node_count` sur l'Accueil, `node_count` ailleurs).
- Recherche serveur en attente et liste locale vide : « Recherche… » à la place de « Aucune scène ne correspond. », pied inchangé.
- Menu de date nommé « Créée » : il filtre sur la création, comme la liste actuelle.

## Spec Change Log

## Review Triage Log

| # | Couche | Constat | Verdict | Preuve / route |
|---|---|---|---|---|
| 1 | blind + edge + gap | Ordre « récentes d'abord » différent du classeur et de la palette : pas de départage, date illisible → `NaN` | medium | `sortScenesForBinder` (`sceneRoute.ts:50`) départage par titre affiché et garde `Number.isFinite` ; patch (comparateur partagé) |
| 2 | blind + edge + gap | Tri par titre sur `title \|\| filename`, pas sur le titre affiché | low | les deux listes affichent `getDialogueDisplayTitle` ; correction directe ; patch |
| 3 | blind | « plus longues » trie sur `node_count`, l'Accueil montre `reply_count` | low | ordre contraire aux « n RÉPLIQUES » visibles ; patch (clé de taille de l'Accueil) |
| 4 | blind | Filtre Date sur la création, date de ligne = modification | low | règle de la liste actuelle (spec) ; libellé ambigu ; patch (menu nommé « Créée ») |
| 5 | blind | « Aucune scène ne correspond. » et « 0 SUR N » le temps de la recherche serveur | medium | vu dans le test « réplique lointaine » ; patch (recherche en cours : ni état vide ni pied faux) |
| 6 | gap | Garde contre les ids d'une requête précédente non testée | low | aucun test n'observe la liste entre deux requêtes ; patch (test) |
| 7 | blind + edge | Filtre collection ignoré pendant le listage des collections | low | cache react-query à l'aller-retour ; filtres perdus au rechargement ; rare ; rejeté |
| 8 | blind | Texte cherchable recalculé à chaque frappe | low | corpus de quelques dizaines de scènes ; mémo à ajouter = complexité ; rejeté |
| 9 | blind | Plage de diacritiques en caractères invisibles ; doublon des normaliseurs | low | correction directe (`\u0300-\u036f`) ; patch ; doublon rejeté (règles d'apostrophes et d'espaces propres) |
| 10 | edge | Ligatures œ / æ non ramenées (« coeur » ≠ « cœur ») | low | correction directe ; patch |
| 11 | blind | Store qui importe un module de `components/` | false | aucun mal nommé ; d'autres stores importent des modèles de domaine ; rejeté |
| 12 | blind | `hasActiveSceneHomeFilters` exporté, jamais utilisé | low | suppression directe ; patch |
| 13 | blind | Noms accessibles des puces et de « Plus » sans séparateur (« À VALIDER2 ») | low | NVDA lit les nombres collés ; patch (`aria-label`) |
| 14 | blind | `role="toolbar"` sans flèches | low | motif ARIA non tenu ; correction directe ; patch (`group`) |
| 15 | blind + edge | Panneau « Plus » de 240 px qui déborde au téléphone | medium | ancré `left: 0` sous un bouton passé à droite ; patch |
| 16 | blind | Graphie du personnage qui peut changer d'un chargement à l'autre | low | ordre du listing stable (tri serveur) ; variantes rares ; rejeté |
| 17 | blind | Clé de cache des collections privée | low | aucun mal avant le lot C, qui ajoutera les mutations ; rejeté |
| 18 | blind | Tests liés au balisage ; e2e mince (puces, « Plus », tri après rechargement) | low | logique couverte en Vitest ; rejeté |
| 19 | blind | Spec absente du diff | false | transmise à part, comme le veut la revue ; rejeté |
| 20 | edge | Collection au nom vide : « toutes » affiché | low | nom requis à la création (`CollectionWritePayload.name`) ; rejeté |
