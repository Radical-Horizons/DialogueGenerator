---
title: 'Story 20.26 lot C — Accueil : fonctions de la liste des dialogues'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'c08ad87645b1ab68da3d04071df105bcb07eb653'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Bibliotheque.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'Accueil (lots A et B) liste, cherche et filtre les scènes, mais les fonctions de `UnityDialogueList` n'y sont pas : collections (créer, modifier, supprimer, ajouter la sélection), sélection multiple et actions par lot (valider, aperçu, export, options d'export et de téléchargement), journal d'export, menu d'une scène (ouvrir, valider le schéma, télécharger, supprimer). `/unity-dialogues` mène encore à l'ancienne page.

**Approach:** Porter ces fonctions sur l'Accueil en réutilisant les hooks et composants existants (logique de lot extraite de `UnityDialogueList` dans un hook partagé, dialogues de collection extraits de `CollectionManager`), placées là où le board `Bibliotheque` ne dit rien ; activer la redirection `/unity-dialogues` → Accueil ; migrer `e2e/unity-dialogues-crud.spec.ts` ; cocher la ligne du README § 13.

## Boundaries & Constraints

**Always:**
- Comportements identiques à la liste actuelle : mêmes appels API, mêmes toasts, même garde « modifications non sauvegardées » avant l'export, même rapport de validation ; « ouvrir la réplique fautive » ouvre la scène et y sélectionne le nœud (`setPendingValidationFocus`, consommé par `useDialogueLoader`).
- `UnityDialogueList` reste dans la section Éditer de `/` (jusqu'à 20.15) et ne change pas de comportement : ses tests restent verts sans être modifiés sur le fond.
- Invité : aucune case, aucune barre de sélection, aucune action d'écriture sur les collections (lecture et filtre gardés) ; le menu d'une scène garde ses règles (`can_delete`).
- La sélection porte sur des scènes ; « Tout sélectionner » prend les scènes affichées (filtres compris). Une scène qui disparaît du listing quitte la sélection. Sélection gardée en mémoire de composant seulement.
- Charte : un seul bouton plein (« Nouvelle scène ») ; chiffres en mono ; cibles ≥ 24 px, ≥ 44 px au téléphone ; tout au clavier, chaque nouvel élément nommé (ARIA) ; un état jamais porté par la seule couleur.
- `/unity-dialogues` → `/scene` sans entrée d'historique (`replace`) ; `redirectActive: true` ; les entrées de la palette qui y menaient vont à l'Accueil, une entrée « dialogue » ouvre la scène.
- **Décisions de placement (2026-12-11, « Approuvé, les quatre A ») :**
  - Sélection : case de 16 px (`control.border`) dans la marge gauche de chaque ligne, toujours visible ; tant qu'une scène est cochée, barre « n SÉLECTIONNÉES » sous la barre de filtres : Tout sélectionner, Valider, Aperçu de l'export, Exporter, Ajouter à une collection ▾, Désélectionner.
  - Bouton texte « Exports ▾ » à gauche de « Nouvelle scène » : Journal d'export, Options d'export, Options de téléchargement.
  - Collections : dans le menu Collection de la barre de filtres, après les collections, « Nouvelle collection… » et, quand une collection est filtrée, « Modifier « X »… » et « Supprimer « X »… » (formulaire et confirmation de `CollectionManager`).
  - Menu d'une scène : clic droit sur la ligne, plus un bouton « ⋯ » de 24 px en fin de ligne, visible au survol et au focus de la ligne, toujours au téléphone.
- Spec gardée entière malgré sa taille (dernier lot d'une story découpée ; décision de l'auteur).

**Never:**
- Nouvel endpoint ou calcul serveur ; changement du format d'export ou des options d'export.
- Inscrire la barre de lot dans le menu du `Header` (`useRegisterUnityBatchExportMenu`) depuis l'Accueil : la scène n'a pas ce `Header`.
- Vue Couvertures (20.20), « AVEC PROBLÈMES » (20.14), pagination.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Nouvelle collection avec sélection | 2 scènes cochées, « Nouvelle collection… » | collection créée avec les 2, toast « Collection créée avec 2 dialogues » | échec : message dans le formulaire, rien créé |
| Supprimer la collection filtrée | collection active, « Supprimer… », confirmé | filtre levé, toast du nombre retiré | échec : message, collection gardée |
| Tout sélectionner filtré | recherche active, 3 affichées sur 12 | 3 cochées ; re-clic : aucune | N/A |
| Export avec dialogue modifié | scène ouverte non enregistrée dans la sélection | toast d'avertissement, pas d'export | N/A |
| Validation par lot | 2 scènes, une fautive | rapport ; « ouvrir » sur l'erreur ouvre la scène, nœud sélectionné | nœud absent : scène ouverte sans focus |
| Scène supprimée par le menu | « Supprimer » confirmé | ligne retirée (listing rechargé), retirée de la sélection | échec : toast, ligne gardée |
| Ancienne adresse | `/unity-dialogues` | Accueil, sans entrée d'historique | N/A |

</frozen-after-approval>

## Code Map

- `frontend/src/components/unityDialogues/UnityDialogueList.tsx:83-519,1032-1201` -- logique de lot (validation, aperçu, export, options, téléchargement, ouverture depuis le rapport, collections) et ses fenêtres ; à extraire, pas à changer.
- `frontend/src/hooks/useBatchUnityExport.ts`, `useBatchDialogueValidation.ts`, `useUnityExportPreview.ts`, `useDocumentSchemaValidation.ts` -- hooks réutilisés tels quels.
- `frontend/src/components/unityDialogues/{BatchExportToolbar,BatchExportSummaryBanner,BatchValidationModal,ExportPreviewModal,ExportLogsPanel,DownloadExportOptionsPanel,DialogueListContextMenu}.tsx`, `components/graph/SchemaValidationPanel.tsx` -- fenêtres réutilisées.
- `frontend/src/components/unityDialogues/CollectionManager.tsx:320-578` -- formulaire (modal) et confirmation de suppression à extraire en composants exportés, réutilisés par `CollectionManager` lui-même.
- `frontend/src/api/collections.ts` -- `createCollection`, `updateCollection`, `deleteCollection`, `addDialoguesToCollection` ; invalider `SCENE_HOME_COLLECTIONS_QUERY_KEY` après chaque écriture.
- `frontend/src/components/scene/shell/SceneHome.tsx` -- lignes (`SceneRow`), en-tête, barre de filtres ; y brancher cases, barre de sélection, « Exports ▾ », menu « ⋯ », fenêtres.
- `frontend/src/components/scene/shell/SceneHomeFilterBar.tsx` -- menu Collection (natif sous habillage) : y ajouter les actions de collection (non-invité).
- `frontend/src/components/scene/shell/SceneShell.tsx:437,615-627` -- `openSceneFromHome`, `refreshBinder` (`SCENE_BINDER_QUERY_KEY`) à passer à l'Accueil pour recharger après suppression et ouvrir une scène depuis le rapport.
- `frontend/src/utils/pendingValidationFocus.ts`, `hooks/useDialogueLoader.ts:411` -- focus du nœud fautif au chargement de la scène.
- `frontend/src/App.tsx:117-126` -- route `/unity-dialogues` → `<Navigate to={SCENE_HOME_HREF} replace />` ; `UnityDialoguesPage.tsx` (+ test) devient mort : le supprimer (liste et détails restent dans la section Éditer).
- `frontend/src/components/scene/shell/legacyRoutes.ts:36` -- `redirectActive: true`.
- `frontend/src/components/shared/CommandPalette.tsx:94-104,180-190` -- navigation vers l'Accueil / la scène.
- `e2e/unity-dialogues-crud.spec.ts` -- lister (recherche de l'Accueil), lire (ouvrir la scène), supprimer (clic droit → `dialogue-list-context-delete`).
- `docs/design/refonte-scene/README.md:264` -- ligne « Liste des dialogues » : Test e2e coché avec les specs.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/hooks/useDialogueBatchActions.ts` (+ test) -- extraire de `UnityDialogueList` l'état et les gestes de lot (sélection, validation, aperçu, export, options, téléchargement, ajout à une collection, ouverture depuis le rapport) -- une seule logique pour les deux listes.
- [x] `frontend/src/components/unityDialogues/DialogueBatchDialogs.tsx` -- les fenêtres du lot (options, téléchargement, aperçu, rapport, journal, progression, schéma) en un composant -- réutilisé par les deux listes.
- [x] `frontend/src/components/unityDialogues/CollectionManager.tsx` -- extraire `CollectionFormDialog` et `CollectionDeleteDialog` -- réutilisés par l'Accueil.
- [x] `frontend/src/components/unityDialogues/UnityDialogueList.tsx` -- passer sur le hook et les composants extraits, rendu inchangé -- tests existants verts.
- [x] `frontend/src/components/scene/shell/SceneHomeSelectionBar.tsx` (+ test), `SceneHome.tsx`, `SceneHomeFilterBar.tsx`, `SceneShell.tsx` (+ tests) -- cases, barre de sélection, « Exports ▾ », actions de collection, menu « ⋯ » et clic droit, fenêtres ; invité exclu -- fonctions portées.
- [x] `frontend/src/App.tsx`, `legacyRoutes.ts`, `CommandPalette.tsx`, suppression de `UnityDialoguesPage` (+ test) -- redirection.
- [x] `e2e/unity-dialogues-crud.spec.ts`, `e2e/scene-home.spec.ts` -- CRUD migré ; redirection ; cocher deux scènes, créer une collection avec elles, la filtrer, la supprimer.
- [x] `README.md` § 13, `deferred-work.md` -- ligne cochée ; entrée du lot C retirée.

**Acceptance Criteria:**
- Given un auteur connecté sur l'Accueil, when il coche des scènes, then la barre de sélection dit « n SÉLECTIONNÉES » et ses actions agissent sur elles exactement comme dans la liste actuelle.
- Given l'Accueil, when l'auteur ouvre le journal d'export, then `ExportLogsPanel` s'affiche ; ÉCHAP ou « Fermer » le referme et rend le focus.
- Given un invité, then ni case, ni barre de sélection, ni action de collection ; recherche, filtres et ouverture d'une scène fonctionnent.
- Given la section Éditer de `/`, then sa liste fonctionne comme avant (Vitest `UnityDialogueList*` verts).

## Implementation Notes

- `useDialogueBatchActions` + `DialogueBatchDialogs` servent les deux listes ; `UnityDialogueList` les utilise sans changer de rendu. Seul écart : « Tout sélectionner » n'y vide la sélection que si toutes les lignes affichées sont cochées (avant : simple comparaison de comptes, fausse quand des cochés sont hors filtre).
- `CollectionFormDialog` et `CollectionDeleteDialog` exportés de `CollectionManager.tsx`, qui s'en sert lui-même ; menu Collection : groupe « Gérer » (valeurs réservées, jamais un id).
- `ConfirmDialog` : `role="alertdialog"`, `aria-label`, options `closeOnEscape` et `initialFocus`.
- Case de 16 px dans une cible de 24 px (44 px au téléphone), ✓ en plus de la couleur ; « ⋯ » de 24 px dans la marge droite (44 px et toujours visible au téléphone).
- « Exports ▾ » visible aussi pour l'invité : lecture (journal) et options locales seulement.
- Échec de suppression d'une scène : message dans le menu (comportement d'origine) plus toast « Suppression impossible : … » sur l'Accueil (`onDeleteError`).
- Rapport de validation : `setPendingValidationFocus` puis la scène en vue Graphe ; un nœud absent est ignoré par `jumpToNode` (test `graphStore.jumpToNode.test.ts`).
- `/unity-dialogues` mène à `/scene`, que l'Accueil complète en `?vue=graphe` (sans entrée d'historique) ; `UnityDialoguesPage` supprimée.
- Après une suppression par le menu, le focus revient à la première scène si, au listing relu, il est tombé sur la page ; le drapeau ne survit pas à cette relecture.

## Spec Change Log

## Review Triage Log

| # | Couche | Constat | Verdict | Preuve / route |
|---|---|---|---|---|
| 1 | gap | « Ouvrir » du rapport : focus posé mais jamais consommé au chargement par route de la scène | high | `finalizeLoad` (`useDialogueLoader.ts:541`) n'appelle pas `consumePendingValidationFocus` ; le test SceneShell lisait la valeur lui-même ; patch |
| 2 | gap + blind | Navigation de la palette changée sans test | low | aucun test n'exécute les actions ; patch (test) |
| 3 | gap + blind | « Modifier » une collection jamais exercé ; `updateCollection` jamais vérifié | medium | seul l'option est testée ; patch (tests Accueil et hook) |
| 4 | gap | Flèches du menu d'une scène non testées | low | aucun événement clavier dans `DialogueListContextMenu.test.tsx` ; patch (test) |
| 5 | gap + blind + edge | Focus non rendu par `ConfirmDialog` et `CollectionFormDialog` ; ÉCHAP non testé | medium | `activeElement` lu dans un `useEffect` après l'`autoFocus` du commit : c'est le champ du dialogue ; patch |
| 6 | blind | « Ajouter à une collection ▾ » natif : ↓ sur le select fermé (Windows) écrit sur le serveur | medium | Chrome Windows change la valeur et émet `change` sur flèche ; l'ancienne liste avait un bouton « Ajouter » ; patch (flèches bloquées sur le select fermé) |
| 7 | blind | Flèches du menu Collection qui atteignent « Gérer » ouvrent un dialogue | low | dialogue annulable par ÉCHAP ; garde = complexité ; rejeté |
| 8 | blind | Erreur de suppression de collection sous le fond du dialogue | medium | `collection-delete-error` rendu à côté de `ConfirmDialog` (`CollectionManager.tsx:514`) ; patch |
| 9 | blind | Deux confirmations (scène : `window.confirm`, collection : dialogue) | low | comportement d'origine du menu partagé (invariant « identiques ») ; rejeté |
| 10 | blind | Touche menu / MAJ+F10 : le focus n'entre pas dans le menu | medium | `onContextMenu` pose `returnFocus: null` ; patch |
| 11 | blind | TAB sort du menu ouvert ; clic souris sur « ⋯ » met le focus dans le menu | low | motif courant, sans perte ; rejeté |
| 12 | blind | Scènes cochées masquées par un filtre restent dans le lot | low | même règle que la liste actuelle ; rejeté |
| 13 | blind | « Exports ▾ » visible pour l'invité | low | décision consignée (lecture et options locales) ; rejeté |
| 14 | blind | `useMemo` du hook recalculé à chaque rendu | low | aucun mal nommé (quelques dizaines de lignes) ; rejeté |
| 15 | blind + edge | ↵ « REPRENDRE » part derrière un dialogue ouvert (focus sur `body`) ; `alertdialog` sans description | medium | `isInteractive` ne voit ni `alertdialog` ni le focus sur `body` ; patch (garde modale, `aria-describedby`) |
| 16 | blind | Pas de test de la progression et du bandeau d'export depuis l'Accueil ; e2e sans lots | low | composants réutilisés, déjà testés dans la liste ; README dit ce que chaque spec couvre ; rejeté |
| 17 | blind | Note « AVEC PROBLÈMES → 20.14 » perdue avec l'entrée reportée | false | écrite dans la story 20.26 d'`epic-20.md` ; rejeté |
| 18 | blind | Fenêtres de lot au style ancien ; progression en bas de page | low | réutilisation demandée par la story ; rejeté |
| 19 | blind | Listage des collections en échec : pas de « Nouvelle collection… » | low | rare ; rejeté |
| 20 | edge | Scène supprimée par « ⋯ » : focus sur `body`, ↵ reprend une autre scène | medium | bouton de retour démonté au rechargement ; patch (focus sur la liste) |
| 21 | edge | « Tout sélectionner » sans scène affichée vide toute la sélection | low | `selectAllFiltered([])` remplace par un ensemble vide ; correction directe ; patch |
| 22 | edge | Création réussie puis ajout en échec : doublon au nouvel essai | low | logique d'origine déplacée telle quelle ; rare ; rejeté |
| 23 | edge | ÉCHAP pendant un envoi : dialogue fermé, erreur perdue | low | rare ; garde = complexité ; rejeté |
| 24 | edge | « ⋯ » ne referme pas son propre menu | low | `onMouseDown` stoppe la fermeture, `onClick` sort ; correction directe ; patch |
| 25 | edge | Pas de piège de focus dans les panneaux en surimpression | low | comportement d'origine des panneaux ; rejeté |
| 26 | edge | Repli d'`openFromReport` sans `onOpenSceneAt` | low | branche inatteignable (SceneShell passe toujours la prop) ; rejeté |
| 27 | edge | `onDeleted` absent sans `onScenesChanged` | false | SceneShell passe la prop ; rejeté |
| 28 | edge | « Tout sélectionner » de la section Éditer plus strict | low | corrige l'ancien défaut (comptes égaux hors filtre) ; consigné en Implementation Notes ; rejeté |

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/scene/shell/ src/components/unityDialogues/ src/hooks/useDialogueBatchActions.test.ts --reporter=dot` -- vert.
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur.
- `npx playwright test e2e/scene-home.spec.ts e2e/unity-dialogues-crud.spec.ts` -- vert.

**Manual checks (if no CLI):**
- Captures Playwright headless (1440 et 375 px) : sélection et sa barre, menu « Exports ▾ », menu Collection avec actions, menu « ⋯ ».
