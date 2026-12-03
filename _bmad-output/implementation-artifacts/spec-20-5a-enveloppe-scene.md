---
title: 'Story 20.5, lot A — L''enveloppe d''une scène ouverte'
type: 'feature'
created: '2026-12-03'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '8f57d57cf939ceb72e1253788b2c045eb23e1c06'
context:
  - '{project-root}/docs/design/refonte-scene/Graphe.dc.html'
  - '{project-root}/docs/design/refonte-scene/Main.dc.html'
---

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
