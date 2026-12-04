---
title: 'Story 20.25, lot C — La palette CTRL+K'
type: 'feature'
created: '2026-12-04'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'c37047be772f8453747907d6e7c45174312b5d9c'
context:
  - '{project-root}/docs/design/refonte-scene/Palette.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la scène et l'écran Fiches, CTRL+K ouvre l'ancienne palette de la page Générer (sélection de personnages pour le contexte global, liens vers les anciennes pages) : on n'y trouve ni une réplique, ni une scène, ni le texte du GDD, ni les commandes de la scène avec leur raccourci.

**Approach:** Une nouvelle palette, celle du board `Palette`, montée par l'enveloppe de scène et l'écran Fiches : groupes SCÈNES, RÉPLIQUES DE CETTE SCÈNE, FICHES DU GDD (recherche plein texte, endpoint à créer) et COMMANDES (raccourcis lus dans `generalShortcuts.ts`). Dernier des trois lots de 20.25.

## Boundaries & Constraints

**Always:**
- **Fidélité au board** : 680 px, en-tête 54 px (loupe, champ, « ÉCHAP »), placeholder « Chercher une scène, une réplique, une fiche, ou taper > pour une commande », groupes en mono 10 px avec compte à droite, rangée sélectionnée (fond `selBg`, filet gauche 2 px accent, « ↵ »), surlignage `<mark>` de la correspondance, pied « ↑↓ NAVIGUER · ↵ OUVRIR · ÉCHAP FERMER » et « N RÉSULTATS · M COMMANDES », message vide du board. Correspondance sans accents ni casse. Sous 768 px : pleine largeur moins 16 px de gouttière.
- **Groupes**, dans l'ordre, seulement si la requête (hors `>`) est non vide : SCÈNES (titre ; une scène ouverte apparaît aussi si une de ses répliques correspond ; meta « OUVERTE · N RÉPLIQUES » ou « N RÉPLIQUES ») ; RÉPLIQUES DE CETTE SCÈNE (scène ouverte seulement ; extrait centré sur la correspondance, titre du nœud, meta = 4 derniers caractères de l'id en capitales, `START` tel quel) ; FICHES DU GDD (3 premières par nombre d'occurrences ; compte « N FICHES · 3 PREMIÈRES » au-delà de 3 ; nom puis épithète ou extrait ; meta « CATÉGORIE · n »). COMMANDES toujours, compte « TAPER > POUR LES SEULES COMMANDES » ; requête `>…` : seules les commandes, filtrées, comptées.
- **Ouvrir (↵ ou clic)** : scène → `/scene?scene=<id>` ; réplique → sélection et centrage du nœud dans le graphe (`jumpToNode`) ; fiche → `/fiches?cat=<dossier>&fiche=<id>` ; commande → exécutée. La palette se ferme et rend le focus à l'élément d'avant.
- **Commandes** : celles du board livrées (Aller à une réplique CTRL+J, Vue Graphe ALT+2, Mode focus CTRL+\), celles d'« Actions ▾ » (story 20.5 : mêmes commandes dans la palette), Nouvelle scène ALT+N, Réglages CTRL+, (écrivain), Contexte, Fiches du GDD, Usage et coûts. Une commande indisponible (invité, aucune sélection, autre écran) n'est pas listée. Celles des stories non livrées (Générer la suite, Vue Script, Jouer, Thème Papier) sont absentes. Le raccourci affiché vient de `generalShortcuts.ts` ; un test vérifie que chaque raccourci de commande y figure.
- **CTRL+K** : ouvre la palette, y compris depuis un champ, **sauf** s'il y a une sélection de texte non vide (champ ou page) : rien ne s'ouvre et la sélection reste (20.13 en fera la réécriture). ÉCHAP ferme. Focus piégé dans la palette (TAB ne sort pas).
- **Recherche GDD** : `GET /api/v1/gdd-fiches/search?q=&limit=` (q ≥ 2 caractères), sur les cinq catégories du lot B, dans le nom, l'épithète et tout le texte de la fiche ; renvoie `total` et les fiches triées par occurrences (id, catégorie, nom, extrait, `hits`, `in_name`). Lecture seule, invité autorisé, corpus mis en cache par empreinte des fichiers. Appel différé de 200 ms ; seule la dernière réponse s'affiche ; échec → groupe absent, le reste marche.
- **Champ d'en-tête** (scène et Fiches) : « Rechercher, aller à… CTRL+K » — sans « demander » avant 20.22. L'écran Fiches reçoit ce champ (board `Fiches`).

**Never:** la question au GDD ou à l'aide (20.22) ; la réécriture d'une sélection (20.13) ; toucher la palette des anciennes pages (`MainLayout` : Générer, Éditer, `/unity-dialogues`), qui garde la sélection de fiches du contexte global jusqu'à 20.11 ; un appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu | Erreur |
|---|---|---|---|
| « cicat » dans la scène du forgeron | scène ouverte | SCÈNES (forgeron, OUVERTE), RÉPLIQUES avec extraits, 3 FICHES, COMMANDES | GDD en échec : pas de groupe FICHES |
| `>vue` | — | COMMANDES seules : Vue Graphe | — |
| Aucune correspondance | « zzzq » | message du board, commandes visibles | — |
| CTRL+K sur un texte sélectionné | champ avec sélection | palette fermée, sélection intacte | — |
| ↵ sur une réplique | — | nœud sélectionné et centré, palette fermée | — |
| Invité | guest | pas de Réglages ni de commande d'écriture | — |
| Écran Fiches | pas de scène | pas de RÉPLIQUES, ni de commandes du graphe | — |

</frozen-after-approval>

## Code Map

- `frontend/src/components/shared/CommandPalette.tsx` -- ancienne palette, gardée pour `MainLayout` ; la nouvelle vit à part (`components/scene/palette/`).
- `frontend/src/store/commandPaletteStore.ts` -- `isOpen/open/close` ; ajouter l'enregistrement des commandes publiées par un composant monté (source → liste), retirées au démontage.
- `frontend/src/components/graph/useGraphToolbarMenuItems.tsx:123-335` + `GraphEditorHeader.tsx:251-309` -- items d'« Actions ▾ » (handlers de `useGraphToolbar`) : en tirer une seule liste de descripteurs (id, libellé, raccourci, disponible, action) qui rend le menu **et** se publie dans le store quand `inScene`.
- `frontend/src/components/scene/shell/SceneShell.tsx:162-414` -- `ctrl+k` (ajouter la garde de sélection), monte la palette ; `SceneHeader.tsx:22` -- `SCENE_SEARCH_LABEL` ; `sceneRoute.ts:14` (`AVAILABLE_SCENE_VIEWS` = graphe seul) ; `layout.toggleFocus`, `openSettings`, tiroir Contexte (`toggleContext`), nouvelle scène (ALT+N existant).
- `frontend/src/components/shared/generalShortcuts.ts` -- table unique ; y ajouter `ctrl+j`, `alt+1`–`alt+3` si absents (écouteurs montés).
- `frontend/src/store/slices/uiSlice.ts:190` (`jumpToNode`) ; `graphStore` (nœuds du document : `line`, `title`, id).
- `frontend/src/api/unityDialogues.ts` (`listUnityDialogues` : `title`, `filename`, `node_count`) ; `sceneIdFromFilename`.
- `frontend/src/components/fiches/GddFichesPage.tsx:128-187` -- en-tête : champ CTRL+K + palette.
- `services/gdd_fiches_service.py` (`_load`, `FicheCategory`, `_NameIndexCache` pour le cache par empreinte) ; `api/routers/gdd_fiches.py`, `api/schemas/gdd_fiches.py` -- endpoint `search` (déclaré avant `/{category}/{entry_id}`).

## Tasks & Acceptance

**Execution:**
- [x] `services/gdd_fiches_service.py`, `api/routers/gdd_fiches.py`, `api/schemas/gdd_fiches.py` -- recherche plein texte et cache.
- [x] `tests/api/test_gdd_fiches.py` -- tri par occurrences, accents/casse, `in_name`, extrait, `limit`/`total`, q trop court (422), invité autorisé.
- [x] `frontend/src/api/gddFiches.ts` -- client `searchGddFiches`.
- [x] `frontend/src/utils/paletteSearch.ts` -- repli d'accents, segments surlignés, extrait (pur, testé).
- [x] `frontend/src/components/scene/palette/ScenePalette.tsx` (+ hook de résultats) -- palette du board.
- [x] `commandPaletteStore.ts`, `useGraphToolbarMenuItems.tsx`, `GraphEditorHeader.tsx` -- descripteurs d'actions uniques, publiés.
- [x] `SceneShell.tsx`, `SceneHeader.tsx`, `GddFichesPage.tsx`, `generalShortcuts.ts` -- montage, garde de sélection, libellé, raccourcis.
- [x] Vitest -- matrice : groupes et comptes, `>`, vide, ↑↓/↵/ÉCHAP/clic, sélection bloquante, invité, Fiches, réponse GDD périmée ignorée, raccourcis dans la table.
- [x] `e2e/scene-palette.spec.ts` -- scène seedée : CTRL+K, une réplique trouvée → nœud sélectionné ; `>` ; une fiche → écran Fiches.
- [x] README § 13 (ligne « Export PNG/SVG… » : palette ☑ avec la spec), `deferred-work.md` (retirer le lot C), `sprint-status.yaml` (`done`).

**Acceptance Criteria:**
- Given la palette ouverte, when on navigue au clavier seul, then chaque rangée s'atteint par ↑↓, s'ouvre par ↵, et ÉCHAP rend le focus.
- Given « Actions ▾ », then chacune de ses commandes disponibles est aussi dans la palette, avec le même effet.

## Implementation Notes

- Commandes indisponibles masquées ; « Nouveau nœud » et « Générer nœud » d'« Actions ▾ » suivent `canEditGraph` (grisés aussi dans le menu pour l'invité, qui ne peut pas écrire).
- Méta d'une fiche trouvée par son nom sans « · n », comme le board (où ces fiches portent 0 occurrence).
- Recherche GDD : premier appel après démarrage ou changement du GDD ≈ 2,3 s (corpus), ensuite ≈ 70 ms.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind + edge | Sélection par index : SCÈNES/FICHES arrivés après ↓ décalent la rangée ouverte par ↵ | medium | `selected` est un index (`ScenePalette.tsx:98,151`), les groupes s'insèrent avant COMMANDES | patch |
| 2 | blind | Message vide pendant le chargement des scènes | low | `empty = model.empty && !gdd.pending` ignore `scenesQuery` ; correction directe | patch |
| 3 | blind | Message vide « ni fiche » pour 1 caractère (GDD non cherché) | low | rare, correction = branche de plus | rejet |
| 4 | blind | Une fiche dont le nom correspond peut sortir des 3 premières | medium | tri par occurrences seules, imposé par l'intent gelé | report |
| 5 | blind | Pas de test des fonctions Python miroir (`fold_search_text`, `search_excerpt`) | low | aucun test unitaire ; correction directe (tests) | patch |
| 6 | blind + edge | Empreinte : double `stat`, `FileNotFoundError` → 500 pendant une synchro | low | `_gdd_fingerprint` ; correction directe | patch |
| 7 | blind + edge | Corpus reconstruit en parallèle par des requêtes concurrentes | low | premier appel seulement ; verrou = complexité | rejet |
| 8 | blind | Recherche des répliques sur `line` seul, pas les réponses | false | le board ne cherche que les répliques (`LINES[].line`) | rejet |
| 9 | blind | Rangées de 31 px sous 1024 px, sous les 44 px du README § 11 | medium | hauteurs du board appliquées à toutes les largeurs | patch |
| 10 | blind | sprint-status `done` alors que la spec est `in-progress` | false | la spec passe `done` à l'étape 5 | rejet |
| 11 | blind | Libellé de menu « (Ctrl+J) » écrit en dur | low | texte antérieur au lot ; changerait le menu | rejet |
| 12 | blind + gap | `canEditGraph` change le menu, non testé au vrai point d'appel | medium | aucun test de `GraphEditorHeader` ne lit `graph-actions` | patch |
| 13 | blind | Raccourci absent de la table : affichage vide silencieux | low | tests de liste couvrent les commandes ; garde = complexité | rejet |
| 14 | blind + edge | Méta fiche sans « · n » si le nom correspond | false | conforme au board (`meta` sans hits si `inName`) | rejet |
| 15 | blind + edge | Requête > 200 caractères → 422 à chaque frappe | low | `max_length=200` ; correction directe (tronquer) | patch |
| 16 | blind | Scène ouverte trouvée par une seule réplique non isolée par un test | low | « cicat » touche aussi des titres ; test à ajouter | patch |
| 17 | gap | `trailingCommands` jamais rendu pour de vrai | medium | seul `SceneShell.test` le passe, à un mock | patch |
| 18 | gap | `alt+1`/`alt+3` dans la table pour des vues non livrées | low | contraire à la règle du fichier ; correction directe | patch |
| 19 | edge | ↓ sans rangée → index −1 | low | `Math.min(-1, …)` ; correction directe | patch |
| 20 | edge | `textMatches` ne replie pas les espaces multiples | low | titres à double espace rares ; rejet | rejet |
| 21 | edge | `isOpen` partagé : retour arrière vers une ancienne page rouvre l'ancienne palette | low | palette démontée sans `close()` ; correction directe | patch |
| 22 | edge | e2e : première fiche au nom < 2 caractères | low | données réelles sans tel nom | rejet |
| 23 | edge | L'invité voit Export Unity | false | l'export invité existe (`useUnityExport.ts`, chemin invité) | rejet |

## Design Notes

- Palette à part plutôt qu'étendue : l'ancienne sélectionne des fiches dans `contextStore`, fonction de la page Générer qui doit survivre jusqu'à 20.11 ; la scène, elle, ne lit jamais ce store.
- Sélection bloquante : `window.getSelection()` non vide, ou `selectionStart !== selectionEnd` dans un champ focalisé.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_gdd_fiches.py -q` -- vert
- `cd frontend && npx vitest run src/components/scene src/utils/paletteSearch.test.ts --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; `npx playwright test e2e/scene-palette.spec.ts` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 et 390 px : palette comparée au board `Palette`.
