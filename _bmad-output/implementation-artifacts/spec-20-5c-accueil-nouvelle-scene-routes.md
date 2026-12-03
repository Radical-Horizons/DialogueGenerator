---
title: 'Story 20.5, lot C — Accueil provisoire, nouvelle scène, anciennes routes et raccourcis'
type: 'feature'
created: '2026-12-03'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '6deadcdf62903735ee0cf9b24ce9bc44c3edcf8c'
context:
  - '{project-root}/docs/design/refonte-scene/Bibliotheque.dc.html'
  - '{project-root}/docs/design/refonte-scene/Etats.dc.html'
---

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
