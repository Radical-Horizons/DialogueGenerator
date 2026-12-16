---
title: 'Story 20.26 lot C — Accueil : fonctions de la liste des dialogues'
type: feature
ticket: 26
created: '2026-12-11'
status: done
baseline_revision: c08ad87645b1ab68da3d04071df105bcb07eb653
route: dispatch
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

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** retrouver mes scènes et reprendre où j'en étais, **sans** perdre ce que la liste
actuelle sait faire. (README § 5, § 13, boards `Bibliotheque`, `Ambiance` écran `accueil`)

Ajoutée le 2026-11-28 (décision de l'auteur). Après 20.5 ; avant 20.11. Les couvertures viennent de 20.20.

- **Given** aucune scène ouverte, **Then** l'Accueil s'affiche comme sur le board `Bibliotheque` : « Scènes », les
  totaux « n SCÈNES · n RÉPLIQUES · n SUITES À ÉCRIRE », « Nouvelle scène ALT+N », et par scène son titre, un
  extrait, ses comptes (répliques, à valider, suites à écrire, réponses vides), sa date et sa distribution ; un filtre
  sans résultat dit « Aucune scène ne correspond » avec « Retirer les filtres ».
- **Given** une scène déjà ouverte sur ce poste, **Then** « REPRENDRE » la nomme avec la réponse et l'issue où l'auteur
  l'a laissée et l'heure (la date hors du jour même) ; ↵ y revient. La position est gardée en `localStorage` (A4),
  jamais dans le document.
- **Given** la barre de filtres, **Then** elle porte la recherche « Titre, personnage, réplique… », Collection,
  Personnage, les états (à valider, suites à écrire, avec leurs comptes) et le tri (« récentes d'abord » par défaut),
  plus les filtres **date** et **auteur** de la liste actuelle. « Avec problèmes » et le compte d'erreurs arrivent avec
  20.14 et sont absents d'ici là.
- **Lot serveur** : la liste rend les agrégats par scène (aujourd'hui `UnityDialogueMetadata` donne `node_count` et les
  locuteurs, mais ni suites à écrire, ni réponses vides, ni à valider, ni extrait), tenus à jour à l'enregistrement,
  avec un test miroir si le front les calcule aussi (A6).
- **Given** les fonctions de la liste actuelle (`UnityDialogueList`), **Then** aucune ne disparaît : collections (créer,
  modifier, supprimer, ajouter la sélection, filtrer), sélection multiple avec sa barre d'actions, export par lot et
  ses options de téléchargement, aperçu d'export, validation par lot avec ouverture de la réplique fautive, journal
  d'export ; en réutilisant les composants existants, specs e2e migrées.
- **Given** un invité, **Then** l'écran est en lecture (`guest_first_auth.md`) ; `/unity-dialogues` redirige vers
  l'Accueil (table de 20.5) et la ligne du README § 13 est cochée.


## Prior builds

### spec-20-26a-accueil-liste-et-reprise.md (archive-v6/implementation-artifacts/spec-20-26a-accueil-liste-et-reprise.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'Accueil provisoire de 20.5 (`SceneHome`) ne montre que le titre, les répliques et la date, et ne dit pas où l'auteur s'était arrêté. La liste du serveur ne donne ni extrait, ni « à valider », ni suites à écrire, ni réponses vides, ni distribution.

**Approach:** Le listing calcule ces agrégats sur chaque fichier lu (donc à jour après chaque enregistrement). Un test miroir les compare aux compteurs du front. `SceneHome` suit le board `Bibliotheque` en vue Liste : totaux, lignes complètes, distribution. Le front garde dans `localStorage` la position où l'auteur a laissé la dernière scène ouverte, et « REPRENDRE » la nomme et y ramène.

## Boundaries & Constraints

**Always:**
- Mêmes définitions que le front : suites à écrire = `count_open_slots` (miroir `scriptCounters().openSlots`, fin voulue exclue) ; réponse vide = texte vide après trim (`choiceIsEmpty`) ; à valider = nœuds `status == "pending"` ; extrait = `line` de `START` (sinon premier nœud), au plus 280 caractères.
- Distribution = fiche `Scenes/{id}.scene.json` (PNJ puis PJ). Sans fiche : `speakers` du listing, avec le rôle PJ si le nom est un `PLAYABLE_CHARACTERS` (`speakerKey`), sinon PNJ.
- La position de reprise n'est jamais écrite dans le document (A4). Stockage refusé : pas de « REPRENDRE », rien ne casse.
- Valeurs du board (tailles, espacements, couleurs par tokens), chiffres en mono, compte nul omis, milliers groupés (`groupThousands`).
- Invité : la liste et « REPRENDRE » se lisent, aucun bouton de création (comportement actuel).

**Never:**
- Barre de filtres, tri, « Aucune scène ne correspond » (lot B) ; collections, sélection multiple, export et validation par lot, journal, redirection `/unity-dialogues` (lot C).
- Bascule COUVERTURES / LISTE (avec 20.20) ; « AVEC PROBLÈMES » et le compte d'erreurs (20.14).
- Aucun nouvel index ni cache serveur : calcul au listing, sur le JSON déjà parsé.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Ligne complète | scène avec fiche, 2 nœuds `pending`, 12 réponses vides | « 19 RÉPLIQUES · 2 À VALIDER · 209 SUITES À ÉCRIRE · 12 RÉPONSES VIDES · MODIFIÉE … », extrait, distribution PNJ / PJ | N/A |
| Extrait narration | réplique d'ouverture qui commence par `*…*` | didascalie en italique sans-serif, sans guillemets ; sinon la parole entre « » en serif italique | `*` non fermé = texte |
| JSON illisible | fichier corrompu | agrégats `null`, ligne sans comptes ni extrait | listing inchangé (warning) |
| Reprise du jour | dernière scène laissée aujourd'hui à 11:24, réponse 01, issue Réussite, suite vide | « REPRENDRE  Titre — réponse 01 · Réussite, suite à écrire  LAISSÉE À 11:24 › » | N/A |
| Reprise ancienne | laissée un autre jour | « LAISSÉE LE 09/12 À 11:24 » (année ajoutée si autre année) | N/A |
| Reprise périmée | scène supprimée ou absente de la liste | pas de « REPRENDRE » | N/A |
| ↵ | focus hors champ et hors bouton sur l'Accueil, ou sur « REPRENDRE » | ouvre la scène dans la vue où elle a été laissée ; le Script y reprend le chemin gardé | N/A |

</frozen-after-approval>

## Code Map

- `api/routers/unity_dialogues.py:287-402` -- boucle du listing, JSON déjà parsé : y brancher les agrégats et la lecture de la fiche.
- `services/unity_dialogue_search_fields.py` -- helpers du listing (`count_replies`, `extract_speakers_and_text`) : y ajouter `count_scene_aggregates(nodes)` et `extract_excerpt(nodes)`.
- `services/graph_choice_slots.py:91` -- `count_open_slots`, à réutiliser tel quel.
- `services/document_persistence_service.py:35,417` -- `scene_sheet_path`, `_read_scene` : exposer une lecture publique de la fiche.
- `api/schemas/dialogue.py:712` -- `UnityDialogueMetadata` : `excerpt`, `pending_count`, `open_slot_count`, `empty_choice_count`, `cast` (`[{name, role}]`), tous optionnels.
- `frontend/src/types/api.ts:580` -- type miroir.
- `frontend/src/utils/scriptPath.ts:346` -- `scriptCounters` (référence du miroir), `resolveScriptPath`, `stepLink`, `ScriptEnding`.
- `frontend/src/utils/dialogueLineBlocks.ts` -- `parseDialogueLine` pour l'extrait.
- `frontend/src/utils/sceneSheet.ts`, `sceneDramatis.ts` -- `PLAYABLE_CHARACTERS`, `speakerKey`.
- `frontend/src/components/scene/shell/SceneHome.tsx` -- Accueil à compléter (garder l'état vide `Etats` 06 et ses testids).
- `frontend/src/components/scene/shell/sceneRoute.ts:72` -- `formatSceneModified`, `buildSceneHref(id, view)`.
- `frontend/src/components/scene/shell/SceneShell.tsx:379-437,605` -- scène ouverte (`storeHoldsScene`, `view`), montage de `SceneHome`.
- `frontend/src/store/scriptPathStore.ts` -- chemin par scène en `localStorage` : modèle d'accès gardé (try/catch).
- `frontend/src/theme/tokenValues.ts:89` -- `speaker.first/second` pour les pastilles PNJ.
- `tests/fixtures/unity_dialogues/inputs/` -- corpus du test miroir.

## Tasks & Acceptance

**Execution:**
- [x] `services/unity_dialogue_search_fields.py` -- `count_scene_aggregates` (pending, open slots, empty choices) et `extract_excerpt` -- calcul partagé, typé, docstrings.
- [x] `services/document_persistence_service.py` -- `read_scene_sheet(base_dir, document_id)` public (réutilise `_read_scene`) -- lecture de la distribution.
- [x] `api/schemas/dialogue.py`, `api/routers/unity_dialogues.py` -- nouveaux champs, remplis dans la boucle ; `cast` depuis la fiche (`npcs` → PNJ, `pc` → PJ), `null` sans fiche.
- [x] `tests/fixtures/scene_list_aggregates.json` + `tests/services/test_scene_list_aggregates.py` + `frontend/src/__tests__/sceneListAggregates.mirror.test.ts` -- attendus par fichier d'entrée, vérifiés côté serveur et par `scriptCounters` côté front.
- [x] `tests/api/test_unity_dialogues_list_counts.py` -- champs au listing : avec et sans fiche, JSON illisible.
- [x] `frontend/src/types/api.ts` -- champs optionnels.
- [x] `frontend/src/utils/sceneResume.ts` (+ test) -- lecture et écriture gardées de `ui.sceneResume` (`{sceneId, view, at, position}`), libellé de position depuis `resolveScriptPath`, format « LAISSÉE … ».
- [x] `frontend/src/components/scene/shell/SceneShell.tsx` -- tant que la scène est ouverte : enregistrer la reprise quand le chemin, la fin de lecture ou la vue change, et au départ (changement de scène, démontage, `pagehide`).
- [x] `frontend/src/components/scene/shell/SceneHome.tsx` (+ test) -- totaux, « REPRENDRE », lignes (extrait, comptes, date, distribution en colonne de 210 px, sous le texte en dessous de 768 px), ↵.
- [x] `e2e/scene-home.spec.ts` -- ouvrir une scène, revenir à l'Accueil, « REPRENDRE » la nomme, ↵ y ramène.

**Acceptance Criteria:**
- Given aucune scène ouverte, when l'Accueil s'affiche, then on voit « Scènes », « n SCÈNES · n RÉPLIQUES · n SUITES À ÉCRIRE », « Nouvelle scène ALT+N », et pour chaque scène son titre, son extrait, ses comptes, sa date et sa distribution.
- Given un document enregistré qui change ses suites à écrire, when l'Accueil est relu, then le compte suit (listing recalculé, classeur invalidé à l'enregistrement).
- Given le corpus `tests/fixtures/unity_dialogues/inputs`, when serveur et front comptent, then ils rendent les mêmes valeurs (test miroir, A6).
- Given une scène laissée dans la vue Jouer, when on fait ↵ sur « REPRENDRE », then la scène s'ouvre en vue Jouer.

## Design Notes

Le libellé de reprise se calcule à l'enregistrement de la position (document chargé), jamais sur l'Accueil, qui n'a que le listing. Position = `stepLink` de la dernière étape, en minuscules sauf le nom de l'issue (« réponse 01 · Réussite »), puis l'état de la fin de lecture : `slot` → « suite à écrire », `return` → « renvoi vers TITRE », `none` → « fin ». Sans étape : « ouverture ».

Initiales de la distribution : premières lettres des deux premiers mots, élision `l'`/`d'` retirée (« Korga l'Effritée » → KE).

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_scene_list_aggregates.py tests/api/test_unity_dialogues_list_counts.py -q` -- vert.
- `cd frontend && npx vitest run src/__tests__/sceneListAggregates.mirror.test.ts src/utils/sceneResume.test.ts src/components/scene/shell/ --reporter=dot` -- vert.
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur.
- `npx playwright test e2e/scene-home.spec.ts` -- vert.

**Manual checks (if no CLI):**
- Captures Playwright headless de l'Accueil (1440 px et 375 px) comparées au board `Bibliotheque`.

## Implementation Notes

- `cast[].role` vaut `npc` / `pc` (clés de la fiche) ; le front affiche PNJ / PJ. Une fiche sans personnage (`[]`) retombe aussi sur `speakers`.
- Extrait : la coupe serveur (279 caractères + « … ») peut ouvrir une didascalie ; `sceneExcerptView` la referme (même convention que `formatNodeLinePreview`). L'extrait montre les blocs du premier genre seulement (didascalie seule, ou parole seule entre « »).
- Reprise : `SceneResumeRecorder` (composant sans rendu, clé = scène) lit le libellé par sélecteur du store du graphe, n'écrit que si le store tient bien cette scène ; `SceneHome` lit `ui.sceneResume` après montage (la scène quittée l'écrit en se démontant).
- Téléphone (< 768 px, `layout.compact`) : distribution sous le texte, position de reprise sous « REPRENDRE » (retour à la ligne au lieu d'une coupe à 375 px).
- Totaux : « n SUITES À ÉCRIRE » omis quand il vaut 0 ; scènes et répliques toujours montrées. Dans une ligne, le compte de répliques reste toujours montré (premier compte du board), les autres comptes nuls sont omis.

## Spec Change Log

## Review Triage Log

| # | Couche | Constat | Verdict | Preuve / route |
|---|---|---|---|---|
| 1 | verification-gap | Écriture au départ (démontage, `pagehide`) non testée : `at` pourrait rester celui du dernier changement | medium | rien ne lit `at` après un départ dans les tests ; patch (test) |
| 2 | verification-gap | `compact` de `SceneShell` vers `SceneHome` non testé | low | tests à 375 px n'affichent jamais l'Accueil ; patch (test) |
| 3 | blind | Miroir « à valider » : compté dans le test, corpus sans `pending` | low | aucun compte front en production (l'Accueil lit le serveur) ; tests synthétiques serveur ; rejeté |
| 4 | blind | `SCENE_VIEWS` duplique `AVAILABLE_SCENE_VIEWS` | low | correction directe ; patch |
| 5 | blind | 3e PNJ coloré comme le PJ | low | deux tokens de locuteur seulement, libellé PNJ présent ; rare ; rejeté |
| 6 | blind + edge | Distribution sans dédoublonnage (clés React en double) ; pas de plafond | low | doublon réel si la fiche répète un nom ; patch (dédoublonnage par `speakerKey`) ; plafond non demandé, rejeté |
| 7 | blind | Fiche vide → repli sur les locuteurs | false | choix noté dans les Implementation Notes (fiche encore à déduire) |
| 8 | blind | Extrait : blocs du même genre joints, ce qui est entre eux disparaît | medium | « Ah. *Il sourit.* Entrez. » → « Ah. Entrez. » ; patch (première suite de blocs) |
| 9 | edge | Coupe serveur dans une didascalie ouverte après une parole : `*` dans les « » | low | `last.raw` ne commence pas par `*` ; patch (nombre impair de `*`) |
| 10 | blind | Distribution : `aria-label` sur un span sans rôle, nom et rôle collés | low | correction directe ; patch |
| 11 | blind + edge | Recorder : ref écrite au rendu ; `nodes` non tableau écrit « ouverture » | low | correction directe ; patch |
| 12 | blind | Tests manquants : changement de scène, fiche illisible, coupe serveur dans une didascalie | low | fiche illisible : patch (test API) ; le reste couvert par 1 et 9, rejeté |
| 13 | blind | Listing plus coûteux à chaque autosave | low | une lecture de petit fichier par document, à côté du JSON déjà parsé ; non mesuré ; rejeté |
| 14 | blind | Position de reprise ambiguë ou figée | false | libellé défini par la spec (Design Notes) |
| 15 | blind | Invité : « SUITES À ÉCRIRE » montrées | false | compte informatif, aucun champ ni bouton d'écriture |
| 16 | blind | Regex e2e construite sur un id non échappé | low | ids `uniqueE2EDocumentId` sans métacaractère ; rejeté |
| 17 | edge | Vérité Python / JS sur `choices` ou `targetNode` tableau | low | hors schéma Unity (documents validés) ; rejeté |
| 18 | edge | `strip()` et `trim()` n'ont pas le même jeu d'espaces | low | caractères de contrôle seuls dans une réponse : improbable ; rejeté |
| 19 | edge | Fichier avec BOM illisible au listing | low | préexistant (titre et comptes existants lus pareil) ; rejeté |
| 20 | edge | `PermissionError` sur la fiche retire la ligne | low | `_read_scene` attrape `OSError` à la lecture ; `exists()` sous Windows : improbable ; rejeté |
| 21 | edge | Reprise stockée avec une position vide | low | seulement un stockage altéré à la main ; rejeté |

### spec-20-26b-accueil-filtres.md (archive-v6/implementation-artifacts/spec-20-26b-accueil-filtres.md)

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
- [x] `_bmad-output/initiative-dialoguegenerator/deferred-work.md` -- retirer l'entrée du lot B, garder le lot C.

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
