---
description: "État du graphe — écrire un champ, transactions, undo, document ↔ graphe, enregistrement, réponse asynchrone"
paths:
  - "frontend/src/store/graphStore.ts"
  - "frontend/src/store/slices/**"
  - "frontend/src/store/types/graphState.ts"
  - "frontend/src/store/persistence/**"
  - "frontend/src/store/utils/{runGraphTransaction,fieldEditBurst,nodeTextField,dialogueOrigin,batchPlacement,saveGraphBeforeLeaving,renameMechanic,sceneAccess}.ts"
  - "frontend/src/store/writeSlot/documentWrites.ts"
  - "frontend/src/hooks/{useDialogueLoader,useReactFlowHandlers}.ts"
  - "frontend/src/utils/graph{Choice,Connection,EdgeBuilders,Links,MechanicPatches,Node,Normalizers,Payload,SavePayload,TextPatches}*.ts"
  - "frontend/src/utils/{documentToGraph,reprojectDocument,receivedReplies,stableChoiceId,syncDocLayout,storedDialogueProjection,savedScene}.ts"
  - "frontend/src/types/{graph,dialogueNode,documents}.ts"
  - "frontend/src/api/{documents,graph}.ts"
  - "frontend/src/testFixtures/{openScene,loadScene}.ts"
  - "services/graph_conversion_service.py"
  - "api/schemas/graph.py"
  - "frontend/src/components/scene/useChoiceGestures.ts"
  - "services/unity_export_normalizer.py"
  - "frontend/src/utils/{sceneMerge,comparableScene}.ts"
---
# État et mutations du graphe

- **Écrire un seul champ à la fois** : tout champ de la scène écrit par l'action qui ne touche que lui (`updateNode` sur les données lues à l'instant dans le store, `updateChoiceText`, `updateChoiceMechanics`, `updateNodeMechanics`), jamais par une copie du nœud ou de sa liste de réponses gardée côté interface. Une copie en retard efface ce que le store a reçu entre-temps : `choices[i].targetNode` posé par `connectNodes`, une réponse ajoutée ou retirée, le test d'une réponse. L'ancien inspecteur l'a fait plusieurs fois (liaisons perdues, réponses d'une réplique héritées par la suivante).

- **Document ↔ graphe** : le graphe ne porte que les nœuds. Toute reconstruction du document depuis le graphe (`syncDocAndLayout`) reçoit le document courant et en garde les champs de tête (titre…). Vécu le 2026-11-12 : chaque ajout de nœud effaçait le `title`, et l'autosave enregistrait un dialogue sans titre. Le store n'a jamais de nœuds sans document : toute écriture passe par lui, sans voie de repli. Un test qui écrit dans le graphe le pose donc par `openScene` (`testFixtures/openScene.ts`), pas par `setState({ nodes })`.
- **Nouveau champ d'une réplique ou d'une réponse** : propre à l'éditeur, il s'ajoute à `EDITOR_ONLY_NODE_FIELDS` ou `EDITOR_ONLY_CHOICE_FIELDS` (`services/unity_export_normalizer.py`), sinon le schéma Unity refuse l'export (422) ; champ de tête du document, il s'ajoute aussi à la fusion (`MergeableScene`, `utils/sceneMerge.ts`).

- **Autosave et disposition** :
  - L'autosave (`useDialogueLoader`) est un abonnement au store, hors du rendu : il se réarme quand un champ d'`autosaveInputs` change. La frappe part après 700 ms de pause, 3 s au plus si elle continue, et dès que le champ ou la fenêtre perd le focus ; tout autre changement (supprimer, relier, texte généré, annuler) part après 50 ms, frappe en attente comprise. Est une frappe ce qui s'écrit au store pendant l'événement `input` du champ : une écriture de champ différée (debounce, effet) compterait comme un geste, un envoi par lettre. Un nouvel état qui doit retenir ou déclencher un envoi s'ajoute à `autosaveInputs` **et** aux gardes d'`arm`.
  - Le layout ne part que s'il diffère de `acknowledgedLayout`, celui que le serveur tient (lu à l'ouverture ou acquitté) ; `null` = incertain (envoi en vol, échoué ou croisé), il part alors toujours, comme après un conflit sur le document. Le journal s'acquitte dans les deux cas. Tout PUT de layout passe par `trackAcknowledgedLayout`. Un test qui attend `putLayout` déplace d'abord une carte.

- **Enregistrement refusé par le schéma** :
  - Échec PUT/save → `reportSaveError` (`store/persistence/saveErrors.ts`) remplit `documentFieldErrors` (`uiSlice`) depuis `structured_errors` de l'API, sélectionne la première réplique en faute et la centre (`graphViewStore.focusNode`). La barre d'état dit « ÉCHEC D'ENREGISTREMENT » ; le champ en faute n'est nommé nulle part à l'écran.
  - Écrire un texte, ajouter ou retirer une réponse efface l'erreur de ce champ (`clearDocumentFieldError`, dans `nodeTextField.ts` et `useChoiceGestures`) ; un enregistrement réussi les efface toutes. Mapper : `documentValidationFieldErrors.ts`. Règle API : `.claude/rules/api_validation_errors.md`.

- **Helper de transaction graphe (`runGraphTransaction`)** :
  - Toute mutation de store qui doit pousser un snapshot undo + mettre à jour nodes/edges + synchroniser document/layout + marquer dirty doit utiliser `runGraphTransaction` (`frontend/src/store/utils/runGraphTransaction.ts`).
  - Le helper accepte des options (`skipUndo`, `skipSyncDoc`, `skipMarkDirty`) pour les cas spéciaux (ex: undo/redo lui-même).
  - `edgeSlice` (`connectNodes`, `disconnectNodes`) et `nodeSlice` (`addNode`, `deleteNode`) l'utilisent déjà. `layoutSlice` conserve sa logique custom de sync.
  - `edgeSlice` refuse ou écrit ; ce que devient le graphe quand un lien est posé, remplacé ou retiré (réponse, suite, issue de test, dont la barre et les fils se recalent) se calcule dans `utils/graphLinks.ts`, sans toucher au store.
  - `nodeSlice` ne fait que réunir quatre slices : `nodeLifecycleSlice` (créer, copier, supprimer), `nodeContentSlice` (champs d'un nœud, option affichée, tag), `nodeChoicesSlice` (réponses), `nodeMechanicsSlice`. Une action y lit le store, refuse ou écrit ; ce que devient le graphe se calcule dans `utils/` sans toucher au store (`graphNodeUpdate`, `graphChoiceList`, `graphTextPatches`, `graphMechanicPatches`, `graphNodeDeletion`, `reprojectDocument`).
  - Toute saisie passe par `commitFieldEdit`, ou par `writeInFieldBurst` si elle vit hors du graphe (brief et lieu de la fiche) : `store/utils/fieldEditBurst.ts`, seul détenteur de la rafale en cours ; une action qui forme sa propre étape d'undo appelle `endFieldEditBurst()` avant sa transaction.

- **Réponse asynchrone et dialogue changé** : les ids de nœuds (`START`…) se répètent d'un dialogue à l'autre. Toute action qui mute le graphe après un `await` capture `captureDialogueOrigin` avant l'appel et vérifie `isOriginStillOpen` avant d'écrire (`frontend/src/store/utils/dialogueOrigin.ts`), rollback et `markDirty` compris, et dit à l'auteur ce qu'est devenue la réponse. Un résultat différé (job batch) garde son `DialogueRef` et attend la réouverture de son dialogue. À l'ouverture, `validateGraph` part sans être attendu (la scène s'affiche et s'enregistre d'abord) et ne marque que la scène qui l'a demandé, sans les répliques supprimées depuis ni par-dessus une vérification plus récente. « Annuler » un lot serveur n'arrête pas le polling : le rapport des nœuds déjà facturés n'arrive qu'après le nœud en cours. Un lot en `error` rend aussi un rapport (reconstruit depuis ses points de reprise), appliqué comme un lot annulé. Avant de remplacer le graphe, `saveBeforeLeaving` réenregistre tant que des modifications arrivent pendant le PUT. Reproduit par test le 2026-11-28 : « Rejeter » supprimait, et la régénération écrasait, le nœud de même id de l'autre dialogue.

- **Flux de données graphe** :
  - `persistenceSlice` réunit les modules de `store/persistence/`, un par sujet : ouvrir (`loading.ts`), enregistrer (`saveQueue.ts` pour le tour de chacun, `performSave.ts` pour l'ordre journal → document → disposition, `documentPut.ts`, `layoutPut.ts`, `revisionsInFlight.ts`, `saveErrors.ts`), reprendre (`journalEntry.ts`, `journalRecovery.ts`), restaurer (`sceneVersions.ts`). Un enregistrement en cours est un `OngoingSave` (`ongoingSave.ts`) : après une fusion, document et disposition lisent le même instantané. Ce qu'un enregistrement envoie se construit dans `utils/graphSavePayload.ts` (`buildSavePayload`, la même fonction pour le PUT, le journal local et la comparaison des versions, `utils/comparableScene.ts`) ; ce qu'on lit du serveur passe par `utils/storedDialogueProjection.ts` (positions des cartes comprises).
  - Chargement / sauvegarde s'effectuent uniquement via `graphStore` → `api/documents.ts` (`PUT /documents/{id}`, révision optimiste). `/api/v1/unity-dialogues/graph/*` sert le reste (`validate`, `generate-node`) ; seul `expand-tree` y crée un document.
  - **Ne jamais créer** d'endpoints dédiés `/connections`, `/position`, `/batch-*` : toute persistance passe par le document entier (ADR-008).
  - La conversion Unity JSON ↔ React Flow reste confinée aux services backend (`GraphConversionService`) et aux schémas `api/schemas/graph.py`.

- **Lecture seule** : toute écriture du store passe par `isSceneReadOnly` (`store/utils/sceneAccess.ts`), déjà lu par `runGraphTransaction`, `writeInFieldBurst`, `updateNodePosition`, undo et la pose d'une génération. Un geste nouveau hors de ces voies l'appelle, et l'écran le rend inactif avec sa raison.

- **Undo/redo et auto-layout** :
  - L'historique undo/redo est géré via `undoSlice` (`undoStack` / `redoStack`, `_pushUndoSnapshot`, `undo`, `redo`) avec limite stricte à 50 snapshots.
  - On ne pousse un snapshot qu'aux **entrées de transactions** (add/delete/connect/disconnect/move stop…), jamais sur chaque frame de drag (utiliser le throttling existant).
  - **Une action utilisateur = un Ctrl+Z.** Plusieurs mutations pour une seule action passent par `runAsSingleUndoStep` (synchrone). Les déclarations de flags (`dialogueFlagBindings`) n'entrent dans le snapshot que si l'étape les a changées (`GraphSnapshot.dialogueFlagBindings?`, renommage d'un flag, 20.19 lot B) : undo/redo ne les restaurent qu'alors, jamais sur une étape ordinaire. Même principe pour la fiche de scène (`GraphSnapshot.scene?`, `_pushUndoSnapshot({ withScene: true })`, posé par `updateScene` seul ; `null` = fiche déduite) : défaire un geste du graphe ne revient pas sur la fiche. Un résultat reçu par `receiveInScene` se range dans `sheetArrivals` et se rejoue sur la fiche des étapes d'avant (`arrivalsSeen`), comme `remoteChanges` pour une fusion : les étapes gardent leur objet, que toasts, rafale et réécriture comparent. Toute étape porte en revanche l'option affichée des répliques générées (`replyOptions`, `write_slot.md`). `nodeDragThreshold` reste > 0 sur `<ReactFlow>` : à 0, `onNodeDragStart` part au mousedown et chaque clic pousse un snapshot.

- **`via_choice_index: null`** : Pydantic sérialise `None` en `null`. Côté front, seul un entier désigne un choix (`plannedReplies` et `linksOf`, `utils/receivedReplies.ts`) ; tester `!== undefined` laissait passer `null` et « Générer la suite » d'une feuille créait une arête de choix fantôme au lieu de `nextNode` (vécu le 2026-11-19).
