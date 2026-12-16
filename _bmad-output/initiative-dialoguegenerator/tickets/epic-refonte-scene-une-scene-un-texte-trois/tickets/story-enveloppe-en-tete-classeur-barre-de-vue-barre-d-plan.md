---
title: Story 20.5, lot D — Classeur en rail et en tiroir, CTRL+\, drapeau du panneau de droite
type: feature
ticket: 5
created: '2026-12-03'
status: done
baseline_revision: a0b1e8690ee66f38501295357d939f980e13d1e7
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/docs/design/refonte-scene/README.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'enveloppe `/scene` (lots A–C) n'existe qu'en largeur de bureau : classeur fixe à 252 px, aucun repli, rien sous 1280 px (README § 12) ; CTRL+\ n'y fait rien ; le panneau de droite (inspecteur, `NodeEditorPanel`) n'est derrière aucun drapeau, donc son retrait (20.15) ne pourra pas se mesurer (A14).

**Approach:** Dernier lot de 20.5 : classeur repliable à la main en rail, rail par défaut entre 1024 et 1280 px, tiroir sous 1024 px ; enveloppe sans débordement à 768 et 375 px ; CTRL+\ replie classeur et fiche ; drapeau `uiLayoutStore.legacyInspector` (vrai par défaut) qui garde l'inspecteur monté dans la scène, avec un compteur local d'ouvertures de l'édition de nœud.

## Boundaries & Constraints

**Always:**
- Seuils du README § 12, sur la largeur de la fenêtre : ≥ 1280 classeur ouvert (252 px) ; 1024–1280 rail ; < 1024 tiroir. Charte et tokens `var(--dg-…)` des lots A–C.
- Rail (48 px) : bouton « Ouvrir le classeur » et « + » Nouvelle scène (écrivain seul). Bouton « Replier le classeur » en tête du classeur ouvert. Cibles ≥ 24 px, ≥ 44 px sous 1024 px.
- Repli à la main mémorisé (`localStorage`, lu en try/catch) au-dessus de 1280 px ; sous 1280, ouvrir le rail vaut pour la session et se perd au changement de palier.
- Tiroir (< 1024) : bouton « Classeur » en tête de l'en-tête ; panneau par-dessus la scène avec voile ; ÉCHAP, clic sur le voile ou choix d'une scène le ferment ; focus dans le tiroir à l'ouverture, rendu au bouton à la fermeture, piégé tant qu'il est ouvert.
- < 768 px : aucun défilement horizontal de la page. Recherche de l'en-tête réduite à une icône (nom accessible inchangé) ; barre d'état réduite à ENREGISTRÉ, PROBLÈMES, MODÈLE et « ? » ; barre de vue qui défile seule si elle déborde.
- CTRL+\ (`event.code === 'Backslash'`, aussi depuis un champ) : classeur en rail (en tiroir : fermé) et fiche masquée (décidé : un clic sur le rail ramène le classeur) ; second appui = état d'avant. Jusqu'à 20.16, qui en fait le mode Focus.
- `legacyInspector` : vrai par défaut, forçable à faux par `localStorage` `ui.legacyInspector = '0'` (sans bouton, comme `textCardsPrototype`). Faux ⇒ `GraphInspector` non monté en `mode="scene"`. Chaque passage de l'inspecteur en édition (`openNodeEditor`, toutes routes) incrémente `ui.legacyInspectorOpens` : `{ count, lastOpenedAt }` (ISO).
- Lien « OUVRIR DANS LA SCÈNE » aussi dans la barre étroite du graphe (masqué jusqu'ici, spec 5a B8).
- `npm run test:e2e:pwa` vert ; Vitest sur la matrice ; `deferred-work.md` purgé de l'entrée du lot D ; story `done`.

**Never:**
- Lecture seule de `NodeEditorPanel` / `UnityDialogueEditor` et tests A, B, C de 18.3 (décidé) : rien à coder ici ; la règle n'a d'objet qu'avec un champ in-situ en service, qui arrive en 18.5b, dont les critères (`epic-18.md`, 18.5b, 18.6, 18.7) la portent avec ses tests. L'entrée de `deferred-work.md` en sort avec un renvoi à 18.5b.
- Script, Jouer, graphe tactile (20.6, 20.24, 20.18), mode Focus complet et thème (20.16), drapeau à faux (20.9).
- Toucher `/`, `/graph-editor`, `Dashboard` (son CTRL+\ reste celui du mode écriture), l'export, un appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Bureau | 1440 px | classeur 252 px ; « Replier » → rail ; rechargement → rail |
| Portable | 1100 px | rail ; « Ouvrir » → classeur ; passage à 1300 px → préférence mémorisée |
| Tablette | 900 px | ni classeur ni rail ; « Classeur » → tiroir ; ÉCHAP → fermé, focus sur « Classeur » |
| Téléphone | 375 px | `scrollWidth ≤ innerWidth`, en-tête et barre d'état sur une ligne |
| CTRL+\ | 1440 px, fiche visible | rail + fiche masquée ; de nouveau → classeur et fiche |
| Drapeau faux | `ui.legacyInspector='0'` | scène sans inspecteur ; `/graph-editor` inchangé |
| Compteur | « éditer » d'un nœud | `count + 1`, `lastOpenedAt` posé ; stockage indisponible → aucune erreur |

</frozen-after-approval>

## Code Map

- `frontend/src/store/uiLayoutStore.ts` -- ajouter `legacyInspector` (+ `readStoredFlag` inversé : défaut vrai) et `recordLegacyInspectorOpen()` ; ne pas toucher `writingMode`.
- `frontend/src/components/scene/shell/SceneShell.tsx` -- état de repli (`binderMode`: `open` | `rail` | `drawer`), CTRL+\ par `useKeyboardShortcuts` ou écouteur `keydown`, fiche masquée ; `useMediaQuery('(min-width: 1280px)')`, `'(min-width: 1024px)'`, `'(min-width: 768px)'` (`hooks/useMediaQuery.ts`).
- `components/scene/shell/SceneBinder.tsx` (aside 252 px, l. 76-235) -- bouton Replier ; variante rail (`SceneBinderRail`, nouveau) ; contenu réutilisé dans le tiroir.
- `components/scene/shell/SceneHeader.tsx` -- bouton « Classeur » sous 1024 ; recherche en icône sous 768.
- `components/scene/shell/SceneStatusBar.tsx` (l. 50-117) -- prop `compact` (< 768).
- `components/scene/shell/SceneViewBar.tsx` -- `overflowX: 'auto'` sur la rangée.
- `components/graph/GraphEditor.tsx` (l. 162 `openNodeEditor`, l. 634 `GraphInspector`) -- compteur ; montage conditionné en `isScene`.
- `components/graph/GraphEditorHeader.tsx` (l. 357-364, branche étroite) -- `OpenInSceneLink` / `ScenesHomeLink`.
- Réutiliser : piège à focus existant s'il y en a un (`grep useFocusTrap`), sinon celui de `StatusBarPopover.tsx`.

## Tasks & Acceptance

**Execution:**
- [x] `store/uiLayoutStore.ts` + test -- drapeau, compteur, stockage indisponible.
- [x] `components/scene/shell/` -- rail, tiroir, en-tête, barre d'état compacte, CTRL+\ ; `SceneShell.test.tsx` / `SceneStatusBar.test.tsx` par ligne de la matrice (media queries simulées).
- [x] `components/graph/GraphEditor.tsx`, `GraphEditorHeader.tsx` -- drapeau, compteur, lien étroit ; tests.
- [x] `deferred-work.md` -- retirer l'entrée du lot D ; `sprint-status.yaml` -- story `done`.

**Acceptance Criteria:**
- Given une scène ouverte à 1440, 1024, 768 et 375 px, then aucun défilement horizontal de la page et le graphe garde toute la largeur restante.
- Given le tiroir ouvert, when on tabule, then le focus reste dans le tiroir.

## Implementation Notes

- Disposition : `scene/shell/useSceneBinderLayout.ts` (paliers, repli mémorisé `ui.sceneBinderCollapsed`, ouverture de session perdue au changement de palier, CTRL+\ en état séparé qui ne touche pas la préférence). Rail : `SceneBinderRail.tsx` ; tiroir : `SceneBinderDrawer.tsx` (piège à focus écrit ici : aucun `useFocusTrap` dans le dépôt, et `StatusBarPopover` ne piège pas).
- CTRL+\ : `event.code === 'Backslash'`, ou le caractère `\` quand l'événement n'a pas de code (le navigateur intégré en envoie un sans code).
- Sous 1024 px, le bouton « Classeur » remplace la marque et le fil se raccourcit en « SCÈNES » (nom accessible inchangé) : à 768 px la marque chevauchait la recherche.
- Barre de vue qui défile (< 768) : `overflow-x: auto` coupait le menu « Actions ▾ » (position absolue) ; dans la scène il passe en position fixe sous son bouton (`GraphActionsDropdown`, prop `fixedMenu`).
- Compteur : un passage en édition compte une fois par nœud — la sélection et la demande d'édition appellent toutes deux `openNodeEditor` pour un même geste.

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification.

- B5/E5/V-autre (compteur incrémenté sans inspecteur monté : drapeau faux ou graphe étroit) · medium · patch — fausserait la mesure de 20.15.
- B1/E7 (popovers PROBLÈMES 394 px et MODÈLE 300 px, alignés à gauche, débordent à 375 px) · medium · patch.
- E1/E2/B9 (tiroir resté ouvert sous Réglages, « + » ou la palette : son piège TAB et son ÉCHAP volent la main à la fenêtre du dessus) · medium · patch.
- E6/B9 (CTRL+\ tenu : `event.repeat` non ignoré, la disposition clignote) · low · patch — correction directe.
- B3 (CTRL+\ absent de « ? RACCOURCIS », aide générée depuis la table) · medium · patch.
- B4 (après CTRL+\ puis « Ouvrir le classeur », la fiche reste masquée sans retour visible) · medium · patch — le rail sort du repli complet.
- B6/E4/V-autre (menu Actions fixe figé quand la barre de vue défile ou la fenêtre change) · low · patch — fermeture au défilement et au redimensionnement.
- V2 (placement du menu fixe non testé : `getBoundingClientRect` nul dans jsdom) · low · patch — test avec rectangle simulé.
- B11/B14 (deux repères « Classeur » dans le tiroir ; `aria-keyshortcuts="Escape"` sur le bouton au lieu du dialogue) · low · patch — corrections directes.
- B13 (test du compteur qui laisse `nodeEditRequest` posé) · low · patch.
- B7 (borne du menu sur 220 px fixes alors que c'est un `minWidth`) · low · rejeté — les entrées tiennent dans 220 px ; mesurer ajouterait une branche pour un cas non observé.
- B8 (menu fixe aussi au-dessus de 768 px) · false · rejeté — même position sous le bouton, sans effet visible.
- B10 (fond du tiroir non `inert`, curseur virtuel d'un lecteur d'écran) · medium · defer — piège TAB livré ; `inert` sur l'enveloppe se traitera avec les tiroirs de 380 px (20.25) qui partagent le besoin.
- B12 (spec : statut, journaux vides, « Never » `/graph-editor` contre le lien étroit exigé) · false · rejeté — tenue du workflow ; le lien étroit est une exigence explicite de « Always ».
- B15 (compteur qui garde un `count` négatif ou fractionnaire saisi à la main) · low · rejeté — seule une édition manuelle du stockage le produit.
- E3 (tiroir fermé par élargissement de la fenêtre : le bouton « Classeur » disparaît, focus sur `body`) · low · rejeté — redimensionner tiroir ouvert est rare ; un repli de focus ajoute une branche.
- E8 (768–1023 px : barres non réduites, éléments rognés) · maybe-false · rejeté — à vérifier par la preuve au navigateur à 768 et 1024 px (`scrollWidth`, éléments visibles).
- V1 (aucun test automatisé de `scrollWidth ≤ innerWidth`) · medium · rejeté — la CI ne lance aucun e2e fonctionnel (epic 20, même tri que le lot A, B3) ; mesuré au navigateur intégré aux quatre largeurs.

## Verification

**Commands:**
- `npm run test:premerge`, `npm --prefix frontend run typecheck`, `npm run test:e2e:pwa` -- verts

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm` : captures à 1440, 1024, 768, 375 px ; rail, tiroir, CTRL+\ ; `npm run dev:stop`.

**Résultats (après correctifs de revue) :** `test:premerge` vert (pytest 2 924 passés, ESLint 0, Vitest 382 fichiers / 2 593 tests), typecheck zéro, `test:e2e:pwa` 1 passé. Navigateur intégré, invité : `scrollWidth = innerWidth` à 1440, 1024, 768 et 375 px ; classeur ouvert, rail, tiroir (focus entré puis rendu à « CLASSEUR » à ÉCHAP), CTRL+\ aller-retour. Vue écrivain couverte en Vitest seulement.

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** un seul écran par scène, **afin de** ne plus passer de Générer à Éditer à
Graphe. (FR137, A14, README § 4, § 7, § 8, § 12, boards `Main`, `Bibliotheque`)

- **Given** une scène ouverte, **Then** en-tête, classeur (252 px, rail sous 1280 px), barre de vue
  SCRIPT / GRAPHE / JOUER et barre d'état sont visibles ; ALT+1/2/3 changent de vue sans déplacer le classeur ni la
  fiche.
- **Given** l'URL `?scene=…&vue=…`, **When** on recharge, **Then** la même scène s'ouvre dans la même vue.
- **Given** la barre d'état, **Then** elle porte, dans l'ordre du README § 4 : ENREGISTRÉ · PROBLÈMES · CONTEXTE ·
  TOKENS / RÉPLIQUE · MODÈLE ··· MOTS · LECTURE · ? RACCOURCIS, plus LOT pendant un lot (20.12).
- **Given** la barre d'état, **Then** seuls PROBLÈMES, CONTEXTE, MODÈLE, LOT et « ? RACCOURCIS » se cliquent (popover
  ou tiroir ancré ; ÉCHAP le ferme et rend le focus) ; ENREGISTRÉ, TOKENS / RÉPLIQUE et MOTS · LECTURE sont des
  textes, comme sur le board `Main`. Cette story branche la santé de `GraphToolbarStatusRow` (PROBLÈMES, jusqu'à
  20.14), le modèle (réglage de session) et l'aide ; le tiroir Contexte vient de 20.25, LOT de 20.12.
- **Given** la barre de vue, **Then** les trois vues portent « Actions ▾ » (export Unity, coût du dialogue
  `DialogueCostModal`, export PNG/SVG, fenêtres ponctuelles) et ↶ ↷ ; les mêmes commandes sont dans la palette.
- **Given** la pastille de compte, **When** on la clique, **Then** un menu porte mot de passe, Administration et
  Déconnexion ; en invité elle est remplacée par « CONNEXION ».
- **Given** que Script et Jouer ne sont pas livrés, **Then** la scène s'ouvre en GRAPHE, SCRIPT et JOUER sont grisés
  jusqu'à leur story, et Générer et Éditer restent atteignables par un lien mono provisoire dans la barre de vue.
- **Given** une largeur de 375 ou 768 px, **Then** rien ne régresse (`e2e:pwa` vert) ; CTRL+\ replie classeur et fiche
  jusqu'à 20.16 ; le classeur se replie aussi à la main.
- **Given** la table des raccourcis (`generalShortcuts.ts`), **Then** `ctrl+n`, `ctrl+1` à `ctrl+4` et `ctrl+/` sont
  retirés ou remplacés (README § 8) ; Alt+S reste jusqu'au retrait de la page Générer.
- **Given** aucune scène ouverte, **Then** l'Accueil s'affiche (nom retenu : « Accueil », comme README § 5 et 20.20) :
  ici sous une forme provisoire (scènes et « Nouvelle scène »), l'écran du board `Bibliotheque` venant de 20.26. La
  liste actuelle (`/unity-dialogues`) et la modale Options restent ouvertes jusqu'à 20.26 et 20.27.
- **Given** ALT+N, **Then** une scène est créée **et enregistrée** (document créé côté serveur, `create_only`) avant
  toute génération : la première réplique générée pourra être rattachée à son appel (A1, prérequis de « Pourquoi ? »
  sur l'ouverture, 20.21). Son identifiant est neutre et stable, son titre libre.
- **Given** les routes actuelles (`/`, `/unity-dialogues`, `/graph-editor(/:id)` ; Générer et Éditer sont des onglets
  de `/` sans URL propre), **Then** chacune reste ouverte, avec un lien vers la même scène, jusqu'à la story qui la
  remplace, puis redirige : `/graph-editor` → vue Graphe en 20.7, onglet Générer → Script en 20.11, onglet Éditer →
  Script en 20.15, `/unity-dialogues` → Accueil en 20.26 ; aucune URL ne mène à une page blanche. La table est posée ici, chaque story l'active.
- **Given** le drapeau `uiLayoutStore.legacyInspector`, **When** il est vrai, **Then** l'ancien panneau de droite reste
  montable et chaque ouverture incrémente un compteur local (A14). Sa valeur par défaut reste **vraie** tant que la
  carte et le bloc ne portent pas l'écriture du texte (18.5b, 18.6, 18.7) et la technique (popovers de 20.9) ; elle
  passe à **faux** avec 20.9. Sans cela, un auteur n'aurait plus aucune surface d'écriture entre 20.5 et 18.5b.
- **Given** `NodeEditorPanel` monté (drapeau `legacyInspector` ou état actuel) **et** un champ in-situ en service
  (18.5b livrée), **Then** chaque champ passe en lecture seule quand son champ in-situ existe — `line` (18.5b),
  `choices[].text` (18.6), `speaker` et `title` (18.7) — et son flush ne l'écrit plus ; test de régression des
  scénarios A, B, C de 18.3.
- **Given** l'onglet Éditer (`UnityDialogueEditor`) pendant la tranche 2, **Then** la même règle s'applique dès 18.5b :
  ses champs passent en lecture seule au même rythme, avec un lien « écrire dans la scène » vers le Script ; il est
  retiré en 20.15.


## Prior builds

### spec-20-5a-enveloppe-scene.md (archive-v6/implementation-artifacts/spec-20-5a-enveloppe-scene.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Une scène s'ouvre aujourd'hui dans trois écrans sans lien (Générer, Éditer, Graphe), chacun avec son en-tête, sa liste de dialogues et son état d'enregistrement ; rien ne tient la scène au centre.

**Approach:** Une route `/scene?scene=<id>&vue=graphe` qui monte l'enveloppe des boards `Main` et `Graphe` — en-tête 48 px, classeur 252 px, fiche, barre de vue SCRIPT · GRAPHE · JOUER, barre d'état 28 px — autour du graphe existant. Premier des quatre lots de la story 20.5.

## Boundaries & Constraints

**Always:**
- Valeurs, libellés et ordre repris des boards `Main`/`Graphe` (tokens `var(--dg-…)`, polices Instrument Sans/Serif, IBM Plex Mono).
- En-tête : marque, fil d'Ariane « TOUTES LES SCÈNES / <titre> », bouton de recherche « Rechercher, aller à, demander… CTRL+K » qui ouvre la palette existante, pastille de compte = menu de compte actuel (mot de passe, Administration, Déconnexion ; mêmes noms accessibles), « CONNEXION » en invité.
- Classeur : « CLASSEUR — N SCÈNES », une ligne par dialogue (titre, « N RÉPLIQUES » en mono, la plus récente en haut, scène ouverte marquée), clic = ouvrir cette scène dans la même vue ; liens « Usage et coûts » (`/usage`) et « Réglages CTRL+, » (fenêtre Options). Fiches du GDD et Profils d'auteur arrivent avec leur écran (20.25, 20.27).
- Fiche : le `SceneSheetBar` existant, monté au-dessus de la barre de vue, et non plus dans le graphe.
- Barre de vue : SCRIPT et JOUER grisés et non actionnables (`aria-disabled`, raison au survol), GRAPHE actif ; ↶ ↷ et « Actions ▾ » du graphe y passent (mêmes commandes, nom accessible commençant par « Actions ») ; liens mono provisoires « GÉNÉRER » et « ÉDITER » vers `/` sur ce dialogue. ALT+2 → Graphe ; ALT+1 et ALT+3 sans effet tant que leur vue n'existe pas ; aucune touche ne tire depuis un champ de saisie.
- Barre d'état (ce lot) : « ENREGISTRÉ · HH:MM » (même dérivation que l'indicateur actuel du graphe, `deriveGraphSaveStatus`) à gauche, « N MOTS · ≈ N MIN » à droite (mots `/[\p{L}\p{N}_]+/gu` dans répliques et réponses, 200 mots/min). Texte, pas bouton.
- URL : rechargement = même scène, même vue ; changer de scène met l'adresse à jour sans recharger la page ; scène inexistante ou supprimée → message et classeur, jamais de page blanche.
- Le graphe, son inspecteur, ses fenêtres ponctuelles, sa sauvegarde et ses raccourcis gardent leur comportement ; `/`, `/graph-editor(/:id)` et `/unity-dialogues` restent inchangés, avec un lien « OUVRIR DANS LA SCÈNE » depuis l'en-tête du graphe (sections intégrée et autonome).
- Invité : enveloppe en lecture, comme le graphe aujourd'hui.
- Route (décidé) : neuve, `/scene` ; `/` garde Générer/Éditer/Graphe intacts jusqu'à 20.11 et 20.15.
- Outils du graphe absents du board (Nœud, Disposer, Jouer, Qualités ▾, Rech., ?) (décidé) : une rangée sous la barre de vue, dans la vue Graphe, jusqu'à 20.7, 20.9 et 20.25.
- Découpage (décidé) : lots A (celui-ci), B, C, D ; la story reste `in-progress` après ce lot.

**Never:**
- Accueil, ALT+N et « + », table de redirection, retrait de raccourcis (lot C) ; PROBLÈMES, CONTEXTE, TOKENS / RÉPLIQUE, MODÈLE, ? RACCOURCIS (lot B) ; rail, repli, responsive, CTRL+\, drapeau `legacyInspector` (lot D).
- Toucher l'export, le golden, le format des nœuds ; appel LLM facturé ; recréer une fonction existante.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Ouverture | `/scene?scene=X&vue=graphe` | enveloppe, graphe de X, X marqué dans le classeur |
| Sans `vue` ou vue inconnue | `?scene=X` | vue Graphe, adresse corrigée |
| Sans scène | `/scene` | classeur + « Choisissez une scène dans le classeur. » |
| Scène introuvable | id absent | message, classeur, rien d'enregistré |
| Changer de scène | saisie en attente | même protocole qu'aujourd'hui (`saveBeforeLeaving`), puis l'autre scène |
| ALT+2 dans un champ | focus dans un `<textarea>` | rien |
| Invité | session guest | « CONNEXION », graphe en lecture |

</frozen-after-approval>

## Code Map

- `frontend/src/App.tsx` (126-199) -- routes ; ajouter `/scene` (protégée, sans `MainLayout`). `NavigationShortcuts` (77-124) inchangé ici.
- `frontend/src/components/layout/Header.tsx` -- menu de compte (492-667) à extraire en composant partagé (noms `menu utilisateur …`, « connecté en tant que » : `e2e/auth.spec.ts:38-42`) ; ouverture Options (129, 674).
- `frontend/src/pages/GraphEditorPage.tsx` -- modèle de page autonome ; `GraphEditor mode="standalone"` (`components/graph/GraphEditor.tsx:77-92`).
- `GraphEditor.tsx` -- colonne bibliothèque (444-452, 480), `GraphEditorHeader` (463), `SceneSheetBar` (491), inspecteur (611) : nouveau mode `scene` qui retire bibliothèque, titre, retour, fiche et indicateur d'enregistrement, et rend ↶ ↷ + Actions dans la barre de vue (portail vers un emplacement fourni par l'enveloppe).
- `GraphToolbarToolsRow.tsx` (44-116, 181, 236), `GraphToolbarStatusRow.tsx` (162-181) -- éléments déplacés ; `utils/graphSaveStatus.ts` -- `deriveGraphSaveStatus`.
- `components/scene/SceneSheetBar.tsx` (100) -- monté par l'enveloppe.
- `hooks/useDialogueLoader.ts`, `persistenceSlice.saveBeforeLeaving` -- changement de dialogue ; `routeDialogueId` comme `GraphEditorPage`.
- `api/unityDialogues` (liste) + `api/routers/unity_dialogues.py` (`_nodes_of`) -- ajouter `reply_count` au listing (le fichier est déjà lu pour le titre) ; `types/api.ts:553`.
- `components/shared/CommandPalette.tsx`, `store/commandPaletteStore.ts` -- palette ouverte par la recherche.
- `theme/tokenValues.ts`, `redesignTokens.ts` -- tokens ; `useKeyboardShortcuts` -- ALT+1/2/3.
- Ne pas changer : `/graph-editor`, `Dashboard`, e2e helpers (`openGraphSection`, bibliothèque du graphe).

## Tasks & Acceptance

**Execution:**
- [x] `api/routers/unity_dialogues.py` + schéma -- `reply_count` dans la liste ; pytest.
- [x] `components/layout/AccountMenu.tsx` (extrait de `Header.tsx`) -- partagé ; tests Header verts.
- [x] `components/scene/shell/` -- `SceneShell` (route, URL, ALT+1/2/3), `SceneHeader`, `SceneBinder` (classeur), `SceneViewBar`, `SceneStatusBar` (enregistré, mots) ; utilitaire pur de comptage des mots ; Vitest par matrice.
- [x] `GraphEditor.tsx` + toolbar -- mode `scene`, portail ↶ ↷ / Actions, lien « OUVRIR DANS LA SCÈNE » ; tests GraphEditorHeader verts.
- [x] `App.tsx` -- route `/scene` ; test de routage.
- [x] `deferred-work.md` -- lots B, C, D notés au découpage ; README § 13 inchangé (aucune ligne cochée par ce lot).

**Acceptance Criteria:**
- Given une scène ouverte dans l'enveloppe, when on édite, génère ou exporte depuis le graphe, then le comportement est celui de `/graph-editor/:id`.
- Given 1440 px, then le graphe a toute la largeur restante à droite du classeur (inspecteur compris).

## Implementation Notes

- Enveloppe : `components/scene/shell/` (`SceneShell`, `SceneHeader`, `SceneBinder`, `SceneViewBar`, `SceneStatusBar`, `sceneRoute`) ; graphe en `mode="scene"` (`GraphEditor`), ↶ ↷ et Actions ▾ rendus dans la barre de vue par portail ; `AccountMenu` extrait de `Header`.
- Classeur : `reply_count` (nœuds dont `line` n'est pas vide) ajouté au listing ; relu à chaque `documentSaved`, renommage, génération et suppression.
- ALT+chiffre lu sur `event.code` (AZERTY : ALT change le caractère tapé) ; ALT+1 et ALT+3 ne sont pas captés tant que leur vue n'existe pas.
- Mots comptés sur `document.nodes` (sans positions) : aucun recalcul pendant un glisser.
- Lien « OUVRIR DANS LA SCÈNE » seulement dans la barre large du graphe : l'enveloppe n'est pas encore responsive (lot D).
- Vérification : `test:premerge` vert (Vitest 373 fichiers, 2 499 tests ; pytest et lint verts), typecheck zéro ; navigateur intégré, `dialogue-generator-dev-sans-llm`, invité, 1440 px : scène ouverte, changement de scène par le classeur (adresse, fil d'Ariane, mots), vue corrigée, scène introuvable, lien depuis `/graph-editor`. Utilisateur connecté vérifié en Vitest seulement.

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification.

- V1/B2 (`GraphEditor` en mode `scene` jamais rendu en test : bibliothèque, fiche, relais `refresh` → classeur) · medium · patch — `SceneShell.test.tsx` remplace `GraphEditor` par un bouchon.
- V2 (barre d'état, fiche et fil d'Ariane jamais observés scène chargée) · medium · patch — `resetGraph()` en `beforeEach`, `storeHoldsScene` toujours faux.
- V3 (retour d'adresse après enregistrement refusé non testé dans l'enveloppe) · medium · patch.
- V4 (GÉNÉRER non testé) · low · patch — test direct.
- B1 (test ALT+2 depuis un champ ne peut pas échouer : on est déjà en Graphe) · medium · patch.
- B3 (aucun e2e Playwright pour `/scene`) · false · rejeté — la CI ne lance aucun e2e fonctionnel (epic 20) ; la preuve UI est faite au navigateur intégré.
- B4/E5 (classeur figé pendant l'écriture : `reply_count` et ordre non relus à l'autosave) · medium · patch — relire le classeur sur `graphViewStore.documentSaved`.
- B5 (le graphe attend tout le listing avant de monter) · low · rejeté — quelques dizaines de dialogues ; monter à l'aveugle demande une autre gestion du 404.
- B6 (clic sur la scène déjà ouverte : entrée d'historique en double) · low · patch — retour anticipé.
- B7 (« TOUTES LES SCÈNES » n'est pas un lien) · low · patch — lien vers `/scene`.
- B8 (`/scene` non responsive alors que le lien apparaît dans la barre étroite du graphe) · medium · patch — lien masqué en étroit jusqu'au lot D ; le reste relève du lot D.
- B9 (`AccountMenu` : rôles de menu, ÉCHAP, focus, `type="button"`, double écouteur) · medium · defer — copié tel quel de `Header`, préexistant.
- B10 (câblage d'Actions ▾ dupliqué entre la barre de vue et la rangée d'outils) · low · rejeté — mêmes props, une extraction serait un refactor hors besoin.
- B11 (compte de mots recalculé à chaque image de glisser) · medium · patch — compter depuis `document.nodes`, qui ne porte pas les positions.
- B12 (CTRL+, d'un invité non testé) · low · patch — test direct.
- E1 (tri non transitif si une date est illisible) · low · rejeté — dates ISO du serveur.
- E2 (id d'adresse dans une autre casse que le fichier : chargement du mauvais nom sur disque sensible à la casse) · medium · patch — charger l'id tiré du fichier du classeur.
- E3 (invité détecté par `role === 'guest'` seulement, pas comme `AccountMenu`) · low · patch — même prédicat.
- E4 (ALT+1 / ALT+3 avalés alors que la vue n'existe pas) · low · patch — raccourci actif seulement si la vue existe.
- E6 (adresse vers une scène absente pendant une saisie en attente : `GraphEditor` démonté) · low · rejeté — il faut taper l'adresse d'une scène inexistante en pleine saisie ; le store garde la saisie.
- E7 (suppression de la scène ouverte : l'adresse garde l'id supprimé et affiche « introuvable ») · low · patch — revenir à `/scene` sans scène, comme `/graph-editor`.

## Verification

**Commands:**
- `npm run test:premerge`, `npm --prefix frontend run typecheck` -- verts

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm` : ouvrir une scène, recharger, changer de scène, Actions ▾, ↶ ↷, invité ; captures comparées à `Graphe.dc.html` ; `npm run dev:stop`.

### spec-20-5b-barre-detat.md (archive-v6/implementation-artifacts/spec-20-5b-barre-detat.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La barre d'état de `/scene` (lot A) ne porte que ENREGISTRÉ et MOTS · LECTURE ; santé, contexte, coût par réplique, modèle et aide restent dans l'ancien en-tête du graphe ou nulle part.

**Approach:** Compléter `SceneStatusBar` dans l'ordre du board `Main` (l. 233-245) : ENREGISTRÉ · PROBLÈMES · CONTEXTE · TOKENS / RÉPLIQUE · MODÈLE ··· MOTS · LECTURE · ? RACCOURCIS, avec trois popovers ancrés au-dessus de la barre, et l'état invité du board `Etats`. Deuxième des quatre lots de 20.5.

## Boundaries & Constraints

**Always:**
- Valeurs, libellés et styles des boards (boutons de barre : `border:none`, fond transparent, `font:inherit` ; popover : fond carte, filet `hair2`, rayon 10, ombre du board `Problemes`). Chiffres en mono, groupés en fr-FR.
- PROBLÈMES (bouton) : « N ERREURS » (pastille et texte erreur) s'il y a des erreurs, sinon « N AVERTISSEMENTS » (en attente), sinon « AUCUN PROBLÈME » (pastille validé) ; mêmes comptes que `GraphHealthBadge` (`summarizeGraphValidationWarnings`, cycles intentionnels exclus). Ouvre le popover « Santé de la scène » (394 px, board `Problemes`) : groupes ERREURS · N et AVERTISSEMENTS · N — CALCULÉS EN CONTINU, une ligne par problème (message, réplique concernée, lien « aller à » qui sélectionne et centre le nœud) ; vide : « Aucune erreur ni avertissement. ».
- CONTEXTE · N FICHE(S) : texte (le tiroir vient en 20.25) ; N = fiches distinctes que la génération d'une réplique enverrait (`buildSceneGeneration`).
- ≈ N TOKENS / RÉPLIQUE : texte ; `estimate-cost` (prompt + réponse) pour une suite de la réplique d'ouverture, avec la fiche de scène et le modèle de session ; relancé (debounce 400 ms) au changement de scène, de fiche ou de modèle, jamais à la frappe ni au glisser ; absent tant qu'inconnu ou en erreur.
- MODÈLE (bouton) : nom affiché du modèle de session (`llmStore`) en capitales + ▴ ; popover = liste des modèles (`menuitemradio`, coche), choisir = `setModel` + `setProvider`.
- ? RACCOURCIS (bouton, à droite) : feuille « RACCOURCIS » (board `Gestes` 05) listant les raccourcis enregistrés à l'ouverture (`getAllShortcuts`), touche en mono accent, description en 12 px.
- Un seul popover ouvert à la fois ; ÉCHAP (sans propager) ou clic dehors ou second clic le ferme et rend le focus au bouton ; `aria-expanded`, `aria-controls`, `role="dialog"` nommé.
- Invité : « LECTURE SEULE » (pastille en anneau) à la place d'ENREGISTRÉ, puis CONTEXTE en texte, puis MOTS · LECTURE ; ni PROBLÈMES, ni TOKENS, ni MODÈLE, ni ? RACCOURCIS ; aucun appel `estimate-cost`.
- Modèle de session (décidé, voir Design Notes) : les générations du graphe partent du modèle de `llmStore` au lieu de `DEFAULT_MODEL` ; les listes locales de `AIGenerationPanel` et `NodeEditorPanel` restent, initialisées par lui.
- Lot B seulement ; la story reste `in-progress`.

**Never:**
- Tiroir Contexte (20.25), relecture et « Relire la scène », « Vérifier l'export Unity », aide cherchable et touche « ? » (20.14), LOT (20.12), mode Focus (20.16), bandeau invité du haut (20.10) ; lots C et D.
- Raisonnement dans le popover MODÈLE : aucune génération du graphe ne l'envoie.
- Toucher l'export, le golden, le format des nœuds ; appel LLM facturé ; retirer la santé de la barre du graphe.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| 3 erreurs, 2 avertissements | validation du graphe | « 3 ERREURS », popover à deux groupes |
| Avertissements seuls | — | « 2 AVERTISSEMENTS » |
| Graphe sain | — | « AUCUN PROBLÈME », popover avec phrase vide |
| « aller à » | ligne de nœud | nœud sélectionné et centré, popover fermé |
| Popover ouvert, ÉCHAP | focus dans le popover | fermé, focus sur son bouton, rien d'autre ne réagit |
| Estimation en erreur | 4xx/5xx | pas de segment TOKENS, rien d'affiché à tort |
| Changer de modèle | popover MODÈLE | libellé changé, estimation relancée |
| Invité | session guest | LECTURE SEULE · CONTEXTE ··· MOTS, aucun appel d'estimation |

</frozen-after-approval>

## Code Map

- `components/scene/shell/SceneStatusBar.tsx` -- barre à compléter ; lit déjà le store pour ENREGISTRÉ et MOTS.
- `components/graph/GraphToolbarStatusRow.tsx` (48-154) -- `GraphHealthBadge` : comptes et libellés à reprendre, non modifié ; `utils/graphValidationSummary.ts` -- `summarizeGraphValidationWarnings`.
- `graphStore` : `nodes`, `edges`, `graphValidationErrors`, `intentionalCycles`, `setSelectedNode*` ; `graphViewStore.focusNode` -- « aller à ».
- `hooks/useSceneSheet.ts` -- `useSceneGeneration(parentNodeId)` (fiche → `SceneGeneration`) ; `utils/sceneSheet.ts` -- `buildSceneGeneration`, `composeSceneInstructions`.
- `components/graph/AIGenerationPanel.tsx` (214-237) -- forme de la requête `estimate-cost` à reproduire ; `api/graph.ts:92` `estimateCost` ; `serializeDialogueNodesForApi`.
- `components/generation/ModelEffortPicker.tsx` -- menu des modèles (groupes, `menuitemradio`, ancrage, ÉCHAP) : modèle du popover MODÈLE, sans le niveau d'effort.
- `store/llmStore.ts` -- modèle de session ; `AIGenerationPanel.tsx:55`, `NodeEditorPanel.tsx:170`, `GraphCanvas.tsx:396,416` -- `DEFAULT_MODEL` à remplacer par le modèle de session.
- `hooks/useKeyboardShortcuts.ts` -- `getAllShortcuts`, `formatShortcut` ; ne pas utiliser `GENERAL_SHORTCUTS` (raccourcis morts, lot C).
- `store/authStore.ts` -- prédicat invité identique à `SceneShell.tsx:145`.

## Tasks & Acceptance

**Execution:**
- [x] `components/scene/shell/StatusBarPopover.tsx` -- bouton de barre + popover ancré (ouverture exclusive, ÉCHAP, clic dehors, focus rendu).
- [x] `components/scene/shell/SceneHealthPopover.tsx` -- libellé de santé + popover ; fonction pure de résumé testée.
- [x] `components/scene/shell/SceneModelPopover.tsx`, `SceneShortcutsPopover.tsx` -- MODÈLE et ? RACCOURCIS.
- [x] `hooks/useSceneReplyEstimate.ts` -- requête d'estimation de la réplique d'ouverture + comptage des fiches ; debounce, aucun appel pour un invité.
- [x] `SceneStatusBar.tsx` -- ordre du board, état invité.
- [x] `AIGenerationPanel.tsx`, `NodeEditorPanel.tsx`, `GraphCanvas.tsx` -- modèle de session ; tests existants verts.
- [x] Vitest : matrice ci-dessus (`SceneStatusBar.test.tsx`), estimation (hook), popovers (ÉCHAP, focus, exclusivité).
- [x] `deferred-work.md` -- retirer l'entrée du lot B ; `sprint-status.yaml` : `in-progress`, commentaire mis à jour.

**Acceptance Criteria:**
- Given une scène ouverte en écrivain, then la barre porte les segments dans l'ordre du board `Main` et seuls PROBLÈMES, MODÈLE et ? RACCOURCIS se cliquent.
- Given un modèle choisi dans la barre, when on génère depuis le graphe, then la requête porte ce modèle.

## Implementation Notes

- Barre : `components/scene/shell/` (`StatusBarPopover`, `SceneHealthPopover` + `sceneHealth`, `SceneModelPopover`, `SceneShortcutsPopover`, `statusBarStyles`) ; estimation et fiches : `hooks/useSceneReplyEstimate.ts`.
- Estimation : clé = scène, ouverture, modèle et champs de la fiche ; le texte et les positions des répliques n'y entrent pas. Tokens = prompt + réponse, arrondis à la centaine au-delà de 1 000.
- « aller à » : `graphStore.jumpToNode` (sélection et centrage).
- Modèle de session : `AIGenerationPanel` et `NodeEditorPanel` gardent leur liste locale, initialisée par `llmStore` et qui le suit ; `GraphCanvas` et les lots lisent `llmStore` à l'appel.
- La feuille des raccourcis montre tout le registre, y compris les CTRL+1–4 de `App.tsx` (retrait au lot C).
- Vérification : navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px, invité et écrivain simulé (connexion `admin` refusée dans ce poste : `ADMIN_PASSWORD` du `.env`).

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification.

- B1/E1/E2/V3 (libellé PROBLÈMES ≠ `GraphHealthBadge` : « N BRANCHES DÉCONNECTÉES » absent ; compte du bouton ≠ en-tête du groupe sans test) · medium · patch — reprendre `formatGraphWarningBadgeLabel`, test orphelin + inaccessibles couverts.
- V2/E17 (les lots du graphe n'envoient pas le modèle de session : `useBatchGenerateFromNodes.ts:292,410`) · medium · patch — la règle Always couvre toutes les générations du graphe.
- B3/V1 (`NodeEditorPanel` et `GraphCanvas` sans test du modèle de session) · medium · patch — test `NodeEditorPanel` (GraphCanvas lit le store à l'appel, couvert par revue).
- B2 (choix local du panneau non reporté dans la barre) · false — décision gelée : listes locales gardées, initialisées par la session ; le panneau affiche son propre choix.
- B4/V4 (estimation : ni relance à la fiche ni hook testés directement) · medium · patch — test « changer la fiche relance ».
- B5 (attentes réelles de 500 ms contre un debounce de 400 ms) · medium · patch — minuteurs simulés.
- B6 (consigne par défaut recopiée) · low · patch — une constante.
- B7 (`countContextFiches` oublie exemples de dialogue, structures, chapitres, scènes) · medium · patch.
- B8/E15 (`role="menu"` sans flèches) · low · patch — rôles retirés, `aria-pressed`.
- B9/E5 (Tab hors du popover le laisse ouvert) · low · rejeté — rare, ajoute un gardien de focus.
- B10/E3 (clic dans React Flow ne ferme pas : propagation arrêtée par d3 ; clic dehors donne le focus au bouton) · medium · patch — `pointerdown` en capture, pas de retour de focus au clic dehors.
- B11/E6/E7 (barre et popovers non responsive) · low · rejeté — lot D (responsive de l'enveloppe).
- B12 (« aller à » au même nom accessible) · low · patch.
- B13 (cycles sans « aller à ») · low · patch — repli sur `cycle_nodes[0]`.
- B14/E14 (« Aucun modèle » pendant le chargement, pas de nouvel essai) · low · rejeté — catalogue local servi au démarrage, échec rare.
- B15 (doublons et raccourcis morts dans la feuille) · low · patch pour la clé React ; raccourcis morts : lot C.
- B16 (prédicat invité recopié) · low · rejeté — deux sites, même expression, lot A.
- B17 (signature d'ids reconstruite à chaque image de glisser) · low · rejeté — O(n) sur des chaînes, sans effet mesuré à 500 répliques.
- E4 (ÉCHAP pris par une `SceneWindow` ouverte) · low · rejeté — une fenêtre modale recouvre la barre.
- E8 (popover rouvert après retour en écrivain) · low · rejeté — improbable.
- E9 (PNJ lu dans le dialogue : renommer un locuteur relance l'estimation) · false — le prompt change réellement ; la règle vise la frappe dans la réplique.
- E10 (profil d'auteur résolu après coup : second appel) · low · rejeté — dans la fenêtre de 400 ms en général, serveur en cache.
- E11 (ouverture supprimée pendant le debounce) · false — l'id d'ouverture change, donc la clé, donc un nouvel appel.
- E12/E13/V-autre (un modèle choisi sur Générer s'applique au graphe, Mistral compris) · false — c'est la décision « modèle de session », visible dans la barre.
- E16 (espion `focusNode` non restauré) · low · patch.

## Design Notes

Modèle de session : la barre montrerait sinon un modèle que le graphe n'utilise pas (`DEFAULT_MODEL` en dur dans trois composants). `llmStore` vaut `gpt-6.2-sol` par défaut, comme `DEFAULT_MODEL` : rien ne change pour qui n'y touche pas.

Estimation sur l'ouverture : le prompt d'une suite dépend surtout du contexte de la fiche, pas du parent ; suivre la sélection relancerait un `estimate-cost` (contexte GDD complet côté serveur) à chaque clic.

## Verification

**Commands:**
- `npm run test:premerge`, `npm --prefix frontend run typecheck` -- verts

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px : chaque popover (ouvrir, ÉCHAP, focus), « aller à », choix du modèle, invité ; captures comparées aux boards ; `npm run dev:stop`.

### spec-20-5c-accueil-nouvelle-scene-routes.md (archive-v6/implementation-artifacts/spec-20-5c-accueil-nouvelle-scene-routes.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `/scene` sans scène n'affiche qu'une phrase ; on ne peut pas y créer de scène ; les anciennes routes ne mènent pas à la scène ; `ctrl+n`, `ctrl+1`–`ctrl+4` et `ctrl+/` sont des raccourcis que le navigateur prend ou que l'enveloppe ne tient pas (README § 8).

**Approach:** Troisième des quatre lots de 20.5 : un Accueil provisoire sur `/scene` sans scène (boards `Etats` 06 et `Bibliotheque`, réduits à la liste et « Nouvelle scène »), ALT+N et « + » du classeur qui créent et enregistrent une scène, une table des anciennes routes avec un lien « OUVRIR DANS LA SCÈNE » depuis chacune, et le retrait des raccourcis morts.

## Boundaries & Constraints

**Always:**
- Accueil (`/scene` sans `scene`) : à la place de « Choisissez une scène… », titre « Scènes » (Instrument Serif), sous-titre mono « N SCÈNES · N RÉPLIQUES », bouton plein bleu « Nouvelle scène ALT+N » en haut à droite (seul bouton plein), puis une ligne par scène (titre, « N RÉPLIQUES · MODIFIÉE … » en mono, plus récente en haut), clic = ouvrir en vue Graphe. Liste vide : « Aucune scène pour l'instant. » + phrase du board `Etats` 06. Filtres, couvertures, « REPRENDRE », compteurs À VALIDER / SUITES / ERREURS : 20.26.
- Classeur : bouton « + » (28 px, filet, `aria-label="Nouvelle scène"`) à droite de « CLASSEUR — N SCÈNES » ; vide : « Les scènes s'afficheront ici, la plus récente en haut. » (board `Etats`).
- Nouvelle scène (ALT+N, « + », bouton de l'Accueil) : `PUT /documents/{id}` avec `createOnly`, document `{schemaVersion:'1.2.0', title:'Nouvelle scène', nodes:[]}`, révision 1, brouillon ; id neutre `scene_<8 hex aléatoires>`, jamais dérivé du titre ni réécrit au renommage ; 409 → un nouvel id, une seule relance ; puis ouverture en vue Graphe, fiche dépliée sur le titre (comportement existant de `SceneSheetBar` pour une scène sans réplique). Un geste en cours de création ne crée pas de deuxième scène. Échec : message dans l'Accueil ou le classeur, rien d'ouvert.
- ALT+N : actif sur toutes les pages protégées pour un écrivain (lu sur `event.code === 'KeyN'`, AZERTY) ; depuis une autre page, crée puis ouvre `/scene?scene=…`. Saisie en attente dans le graphe : `saveBeforeLeaving` d'abord, comme un changement de scène. Invité : ni « + », ni bouton, ni ALT+N ; l'Accueil dit « Lecture seule : la création de scènes demande un compte. ».
- Table des anciennes routes : un module unique (route, cible dans la scène, story qui active la redirection : `/graph-editor(/:id)` → Graphe 20.7, onglet Générer → Script 20.11, onglet Éditer → Script 20.15, `/unity-dialogues` → Accueil 20.26), aucune redirection active dans ce lot. Lien mono « OUVRIR DANS LA SCÈNE » vers la même scène : onglet Éditer (dialogue sélectionné), `/unity-dialogues` (dialogue sélectionné), barre du graphe (existant) ; onglet Générer et pages sans dialogue : lien « SCÈNES » vers l'Accueil.
- Raccourcis : `NavigationShortcuts` (`ctrl+1`–`ctrl+4`) retiré d'`App.tsx` ; `ctrl+n` retiré de `GenerationPanel` (le bouton de réinitialisation reste) ; `ctrl+1`–`ctrl+4`, `ctrl+n` et `ctrl+/` retirés de `GENERAL_SHORTCUTS`, ALT+N ajouté ; `ctrl+/` reste enregistré par `Dashboard` (seule ouverture de son aide jusqu'à « ? » en 20.14) et ne figure donc que là ; `KeyboardShortcutsHelp.test.tsx` migré, jamais supprimé.
- Page d'arrivée après connexion (décidé) : `/` inchangé jusqu'à 20.26 ; aucune spec e2e de connexion ne bouge.
- Lot C seulement ; la story reste `in-progress` (lot D).

**Never:**
- Écran `Bibliotheque` complet (20.26), Fiche dépliée du board `Fiche` avec `@` et premier emplacement (20.11, 20.25), activer une redirection, rail, responsive, `legacyInspector`, CTRL+\ (lot D).
- Toucher l'export, le golden, le format des nœuds ; appel LLM ; supprimer `/unity-dialogues`, Générer ou Éditer.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Accueil | `/scene`, 4 scènes | « Scènes », « 4 SCÈNES · N RÉPLIQUES », 4 lignes |
| Accueil vide | aucun dialogue | « Aucune scène pour l'instant. », bouton « Nouvelle scène » |
| ALT+N | écrivain, `/scene` | PUT `createOnly`, id `scene_xxxxxxxx`, ouverture, classeur relu |
| Collision d'id | 1er PUT → 409 | second id, une relance ; second 409 → message |
| Double geste | ALT+N pendant la création | un seul PUT |
| ALT+N depuis `/` | onglet Générer | scène créée, adresse `/scene?scene=…&vue=graphe` |
| Invité | session guest | ni « + » ni bouton ; ALT+N sans effet, aucun PUT |
| Éditer, dialogue X | `/?section=edition&dialogue=X.json` | lien vers `/scene?scene=X&vue=graphe` |
| CTRL+1 | n'importe où | plus intercepté (onglet du navigateur) |

</frozen-after-approval>

## Code Map

- `frontend/src/App.tsx` (78-130) -- `NavigationShortcuts` à retirer ; y monter le raccourci ALT+N global (écrivain).
- `components/scene/shell/SceneShell.tsx` (269-295) -- état sans scène → Accueil ; `openScene` (113-122), `refreshBinder` (96-104), prédicat invité (145).
- `components/scene/shell/SceneBinder.tsx` (67-104) -- « + » et texte vide ; `sceneRoute.ts` -- `buildSceneHref`, `sortScenesForBinder`, `SCENE_PATH`.
- `components/unityDialogues/UnityDialogueList.tsx` (342-381) -- modèle d'appel `documentsAPI.putDocument(…, createOnly:true)` ; ne pas réutiliser `titleToDocumentId` (id dérivé du titre).
- `api/routers/documents.py` (576-779) -- 409 sur `createOnly` (corps = document existant) ; id validé par `services/document_id_validation.py` (`scene_` + hex conforme). Aucun changement backend.
- `store/slices/persistenceSlice.ts` -- `saveBeforeLeaving` avant de quitter une scène.
- `components/graph/OpenInSceneLink.tsx`, `GraphEditorHeader.tsx:372` -- lien existant à réutiliser ; `components/unityDialogues/DialogueEditionTabContent.tsx`, `pages/UnityDialoguesPage.tsx`, onglet Générer (`components/generation/GenerationPanel.tsx`) -- points d'ancrage des liens.
- `components/shared/generalShortcuts.ts`, `KeyboardShortcutsHelp.test.tsx`, `GenerationPanel.tsx:326` (`ctrl+n`), `Dashboard.tsx:499` (`ctrl+/`, inchangé).
- `hooks/useKeyboardShortcuts.ts` (77-91) -- ALT+lettre lu sur `event.key` : ajouter la lecture `event.code` `Key<L>` pour ALT+lettre.
- Tests à garder verts : `SceneShell.test.tsx:147-153` (état sans scène, à migrer), `App.scene-route.test.tsx`, `UnityDialogueList.test.tsx`.

## Tasks & Acceptance

**Execution:**
- [x] `components/scene/shell/createScene.ts` -- id neutre, PUT `createOnly`, relance unique sur 409 ; Vitest (succès, collision, double échec).
- [x] `hooks/useNewScene.ts` -- verrou anti-double geste, `saveBeforeLeaving`, navigation, relecture du classeur ; raccourci ALT+N (écrivain) monté dans `App.tsx`.
- [x] `components/scene/shell/SceneHome.tsx` + `SceneShell.tsx` -- Accueil provisoire, états vide et invité ; `SceneBinder.tsx` -- « + », texte vide.
- [x] `components/scene/shell/legacyRoutes.ts` -- table des anciennes routes ; liens dans Éditer, `/unity-dialogues`, Générer.
- [x] `App.tsx`, `GenerationPanel.tsx`, `generalShortcuts.ts`, `useKeyboardShortcuts.ts` -- retraits, ALT+lettre par `event.code` ; `KeyboardShortcutsHelp.test.tsx` migré.
- [x] Vitest : matrice ci-dessus (`SceneHome.test.tsx`, `SceneShell.test.tsx`, `createScene.test.ts`, App).
- [x] `deferred-work.md` -- retirer l'entrée du lot C ; `sprint-status.yaml` : `in-progress`, commentaire mis à jour.

**Acceptance Criteria:**
- Given une scène créée par ALT+N, when on renomme son titre dans la fiche, then son id et son adresse ne changent pas.
- Given la feuille ? RACCOURCIS de `/scene`, then ni `ctrl+1`–`ctrl+4` ni `ctrl+n` n'y figurent, et ALT+N y figure.

## Implementation Notes

- Création : `components/scene/shell/createScene.ts` (id `scene_` + 8 hex par `crypto.getRandomValues`), `hooks/useNewScene.ts` (store `useNewSceneStore` = verrou partagé par ALT+N, « + » et l'Accueil ; 403 → « Création refusée … »), `components/scene/shell/NewSceneShortcut.tsx` monté par `ProtectedRoute` (`App.tsx`). Le classeur est relu avec `refetchType: 'all'` avant la navigation : depuis une autre page, `/scene` ne s'ouvre pas sur une liste périmée (« introuvable »).
- `saveBeforeLeaving` extrait dans `store/utils/saveGraphBeforeLeaving.ts`, partagé par `useDialogueLoader` et la création. Piège évité : `onSaved?.(await save())` n'évalue pas `save()` quand `onSaved` est absent (appel optionnel court-circuité).
- Accueil : `SceneHome.tsx` ; la scène introuvable s'y affiche en avis (`role="alert"`) au lieu de l'ancienne phrase « Choisissez une scène… ». Date : `formatSceneModified` (`sceneRoute.ts`). 0 s'accorde au singulier (« 0 SCÈNE », board `Etats` 06).
- Anciennes routes : `legacyRoutes.ts` (table, aucune redirection) ; `OpenInSceneLink.tsx` porte aussi `ScenesHomeLink`. Liens : sous-titre de `UnityDialogueEditor` (prop `openInSceneFilename`, posée par `UnityDialogueDetails` → onglet Éditer et `/unity-dialogues`), états vides de ces deux écrans et tête de `GenerationPanel` (« SCÈNES »).
- ALT+lettre : `matchesShortcut` accepte `event.code === 'Key<L>'` en plus de la lettre. ALT+N ne part jamais d'un champ (Option+N y tape ñ sous macOS) ; la répétition automatique d'une touche maintenue est ignorée. ALT+N est monté aussi par `AdminRoute`.
- Échec de création hors de `/scene` : aussi en toast d'erreur. L'erreur s'efface au changement de scène et à la sortie de l'enveloppe. `/graph-editor` sans dialogue montre « SCÈNES ».
- Scène vide : `services/graph_validation_service.py` ne signale plus « Aucun nœud d'entrée résolu » pour un graphe sans aucun nœud (une scène neuve affichait « 1 ERREUR ») ; des nœuds sans entrée le signalent toujours (pytest). L'onglet Éditer d'une scène vide (« Aucun dialogue à éditer ») porte aussi le lien vers la scène.
- `App.admin-routing.test.tsx` : `NewSceneShortcut` remplacé par un bouchon (il demande React Query, hors sujet du test).
- Vérification : `test:premerge` vert (pytest 2 921, Vitest 380 fichiers / 2 559 tests, lint), typecheck zéro ; corrections suivantes revérifiées en ciblé. Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px, compte écrivain de test créé dans la base locale du worktree : invité (Accueil vide, lecture seule) ; connexion → `/` ; ALT+N depuis Générer → `scene_111ecda5` créée et ouverte, fiche dépliée ; renommée « La forge de Grish » : même id, même adresse, classeur à jour ; « + » → `scene_2d44758c` ; Accueil rempli (2 scènes, dates) ; F5 sur la scène ; Éditer de la scène vide → lien vers la même scène ; `/graph-editor` sans dialogue → « SCÈNES » ; feuille ? RACCOURCIS avec ALT+N, sans CTRL+1–4 ni CTRL+N. Scènes de test supprimées ensuite.

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification.

- B1/E6/V-autre (Option+N sous macOS dans un champ : ALT+N tiré par `event.code`, permis dans les champs, crée une scène et avale « ñ ») · medium · patch — `alt+n` retiré des champs, test depuis un `<textarea>`.
- V2 (ALT+N depuis un champ non testé) · medium · patch — même test.
- B2/E1/E3/E-claim/V-autre (échec d'ALT+N hors `/scene` muet ; `clearError` jamais appelé, vieille erreur réaffichée) · medium · patch — toast hors `/scene`, erreur effacée au changement de scène.
- B3/E-claim (ALT+N absent de `/admin`, `AdminRoute` ne monte pas `NewSceneShortcut`) · low · patch — monté aussi.
- V1 (liens « OUVRIR DANS LA SCÈNE » / « SCÈNES » des anciens écrans sans test) · medium · patch.
- B7 (`/graph-editor` sans dialogue : aucun lien, alors que la spec veut « SCÈNES ») · low · patch.
- B11 (deux listes nommées « Scènes » sur la même page ; `h1`/`h2` selon les données) · low · patch.
- B12 (`#ffffff` en dur sur le bouton bleu) · low · patch si un jeton existe.
- B13 (commentaire de `KeyboardShortcutsHelp.test.tsx` présente encore `Ctrl+/` comme aide générale) · low · patch. Retrait de `ctrl+/` de l'onglet Raccourcis des Options : voulu (décision gelée).
- E5 (ALT+N maintenu : répétition après la première création) · low · patch si le gestionnaire reçoit l'événement.
- B4 (aucun test du critère « renommer garde l'id ») · low · rejeté — vrai par construction : l'id est tiré au hasard et aucun code ne le réécrit ; le titre s'enregistre par le chemin existant de la fiche.
- B5 (Verification et notes surestiment la preuve navigateur) · low · rejeté pour le code — les notes disent déjà ce qui n'a été vu qu'en Vitest ; la preuve navigateur est refaite à la validation.
- B6 (`LEGACY_ROUTES` sans consommateur ni test ; repli `null` de `legacySceneHref` jamais pris) · low · rejeté — la table est posée pour 20.7, 20.11, 20.15 et 20.26 (décision gelée) ; le repli sert à `ScenesHomeLink`.
- B8 (test d'App ignore `enabled`) · low · rejeté — l'invité est couvert par `NewSceneShortcut.test.tsx`.
- B9/E8 (heure de « MODIFIÉE » décalée si le serveur n'est pas dans le fuseau du navigateur : `fromtimestamp().isoformat()` sans fuseau) · maybe-false · defer — dépend du fuseau du VPS ; à trancher en lisant `timedatectl` en prod ou en émettant l'heure en UTC.
- E9 (date dans le futur) · low · rejeté — horloge du serveur décalée, rare.
- B10 (navigation après une création lente) · low · rejeté — la création tient en un PUT ; garde de route en plus.
- B14/E7 (correspondance physique pour tout ALT+lettre : `alt+s`, Dvorak) · low · rejeté — voulu par la décision gelée (`event.code`, AZERTY) ; `alt+s` vit sur une page en sursis (20.11).
- E2 (échec pendant le chargement d'une scène : message nulle part) · low · rejeté — fenêtre de quelques centaines de ms.
- E4 (relecture du classeur en erreur réseau après un PUT réussi : scène ouverte « introuvable ») · low · rejeté — panne réseau juste entre deux requêtes ; recharger suffit.
- E10 (aide d'un invité qui liste ALT+N) · low · rejeté — liste statique de l'aide, garde en plus.

## Design Notes

Titre par défaut « Nouvelle scène » plutôt qu'une invite (`window.prompt` de la liste actuelle) : la fiche d'une scène sans réplique s'ouvre dépliée sur son champ titre, qui enregistre seul ; le titre reste libre et l'id ne le suit pas.

## Verification

**Commands:**
- `npm run test:premerge`, `npm --prefix frontend run typecheck` -- verts

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px : Accueil (liste, vide simulé non requis), ALT+N et « + » (document créé, ouvert, renommé), liens depuis Éditer et `/unity-dialogues`, invité ; captures comparées aux boards ; `npm run dev:stop`.
