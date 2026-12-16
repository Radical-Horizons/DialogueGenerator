---
title: Story 20.4, lot C — Le menu « fiche de scène ▾ »
type: feature
ticket: 4
created: '2026-11-28'
status: done
baseline_revision: 9d2f79ff36fe1bc56bf352eb7b7d0d77efa5cd66
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/docs/guides/templates-et-profils-auteur.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Depuis la fiche de scène, on ne peut ni régler les flags du dialogue, ni réutiliser la scène, ni voir ses métadonnées, la partager, voir ses permissions ou la supprimer : il faut passer par les pages Générer et Éditer, que la refonte retire.

**Approach:** Un menu « fiche de scène ▾ » sur la fiche, repliée comme dépliée, qui ouvre les composants existants (README § 13), et le titre de la scène écrit sur place. Ce lot ferme la story 20.4.

## Boundaries & Constraints

**Always:**
- Entrées et droits identiques à la section Éditer : « Flags du dialogue » et « Métadonnées » toujours ; « Partager » au propriétaire ou à l'admin ; « Permissions » hors invité ; « Supprimer » si le serveur l'autorise. Une entrée sans droit n'apparaît pas.
- Flags : le panneau existant, en fenêtre, sur le dialogue ouvert ; sauvegarde au fil du geste. Invité ou sans droit d'écriture : lecture seule, sans ajout, retrait ni saisie.
- Métadonnées, partage, permissions : `DialogueMetadataPanel`, `DialogueSharingModal`, `DialoguePermissionsPanel`, inchangés.
- Supprimer : confirmation native actuelle, avec le titre, « irréversible », et l'avertissement sur les modifications non enregistrées. Après suppression, la scène se ferme, la liste se rafraîchit, aucune sauvegarde ne recrée le fichier. Échec : message, scène intacte.
- Template (décidé) : « Enregistrer comme template » (hors invité) garde distribution, lieu, brief et fiches liées par la fenêtre de création existante ; ni tons ni profil. Un template ainsi gardé se recharge aussi par la page Générer.
- « Appliquer un template… » (décidé ; avec droit d'écriture) : remplace distribution, lieu, brief et fiches liées de la scène ouverte, avec confirmation si la fiche est remplie ; répliques, tons et profil intacts. Les réglages de modèle du template sont ignorés.
- Titre (décidé) : éditable dans la fiche, sauvegarde au fil de la saisie, nom du fichier inchangé ; un titre vide n'est pas enregistré. Lecture seule : texte.
- Clavier : menu et fenêtres s'actionnent au clavier, ont un nom accessible ; ÉCHAP ferme le plus proche et rend le focus.

**Never:**
- Recréer une fonction existante, retirer ou modifier les pages Générer et Éditer.
- Enveloppe (20.5), tiroir Contexte (20.25), changer l'API de partage, de permissions ou de templates, le format des nœuds, l'export ou le golden ; appel LLM facturé.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Propriétaire | writer sur son dialogue | Flags, Enregistrer comme template, Appliquer un template, Métadonnées, Partager, Permissions, Supprimer |
| Co-éditeur | écrit, ne possède pas | ni « Partager » ni « Supprimer » |
| Writer sans droit d'écriture | dialogue d'un autre | pas d'« Appliquer » ; « Flags » en lecture seule |
| Invité | session guest | « Flags » (lecture seule) et « Métadonnées » seuls |
| Flag ajouté | puis rechargement | liaison relue |
| Suppression annulée | confirmation refusée | rien ne change |
| Suppression avec saisie en attente | autosave programmé | fichier absent, non recréé |
| Template appliqué, refusé | fiche remplie | fiche inchangée |
| Titre vidé | champ vide à la sortie | titre précédent rétabli |
| Autre dialogue ouvert | fenêtre ouverte, changement de scène | la fenêtre se ferme |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/SceneSheetBar.tsx` -- `SceneSheetPanel` : en-tête (titre, « déplier la fiche ▾ ») ; y monter le menu, dans un composant voisin. `useSceneReadOnly` pour la lecture seule.
- `components/unityDialogues/DialogueMetadataPanel.tsx`, `DialogueSharingModal.tsx`, `DialoguePermissionsPanel.tsx` -- props `{documentId, open, onClose}`.
- `components/unityDialogues/UnityDialogueDetails.tsx` -- règles de droits (`canManageShares`, `canViewPermissions`, `canDelete`).
- `components/unityDialogues/DialogueListContextMenu.tsx` (l. 72-103) -- confirmation et suppression à partager : `deleteUnityDialogue`, `notifyDialogueDeleted`.
- `hooks/useDialogueLoader.ts` (l. 187-202) -- ferme le graphe à la suppression ; vérifier aussi la route `/graph-editor/:dialogueId`.
- `store/slices/persistenceSlice.ts` (l. 463, 532), `store/types/graphState.ts` -- seul `canEditDocument` est gardé : ajouter `can_delete` et `is_owner`.
- `components/generation/DialogueFlagsPanel.tsx` -- lit le store du graphe (`dialogueFlagsSlice` marque le document modifié) ; ajouter `readOnly`.
- `components/generation/TemplateCreatorModal.tsx` (`{isOpen, snapshot, onClose}`), `store/templateStore.ts`, `hooks/usePresetManagement.ts` (l. 262, 387 : forme de la configuration), `utils/sceneSheet.ts` -- enregistrer et appliquer un template (conversion fiche ↔ configuration, fonctions pures).
- `persistenceSlice.ts` (l. 591-623) -- titre repris de `state.document` et du serveur à la sauvegarde.

## Tasks & Acceptance

**Execution:**
- [x] `store/` -- droits `can_delete` / `is_owner` du dialogue ouvert ; tests.
- [x] `components/generation/DialogueFlagsPanel.tsx` -- lecture seule ; tests.
- [x] `utils/` + `DialogueListContextMenu.tsx`, `UnityDialogueDetails.tsx` -- suppression et confirmation partagées ; tests existants verts.
- [x] `components/scene/` -- menu, fenêtres, droits, clavier ; tests de la matrice.
- [x] `utils/` + `components/scene/` -- enregistrer et appliquer un template ; titre éditable ; tests.
- [x] `docs/design/refonte-scene/README.md` § 13 -- aligner la ligne ; `deferred-work.md` -- retirer le lot C, noter le manque « voix et templates sans écran après 20.11 » ; `sprint-status.yaml` -- story `done`.

**Acceptance Criteria:**
- Given un dialogue ouvert dans le graphe, when on ouvre « fiche de scène ▾ », then chaque fonction que le README § 13 y range est atteignable sans passer par Générer ni Éditer.
- Given les pages Éditer et bibliothèque, when on supprime un dialogue, then la confirmation et l'effet sont ceux d'avant.

## Implementation Notes

- Menu : `SceneSheetMenu` ; fenêtres : `SceneWindow` (focus, ÉCHAP, frappes retenues, `body` compris).
- Scène sans réplique : l'autosave s'écrit aussi pour un titre ou des flags changés (`titleDirty`, `flagsDirty`) et se suspend pendant une suppression.
- Un titre écrit ici prime sur celui du serveur à un 409 et n'est pas repris par l'annulation.
- Lieu libre : le serveur le retire de `locations`, il est gardé dans `subLocation`. La page Générer signale alors la référence avant de charger.
- Personnages absents du GDD : retirés du template par le serveur (reporté).
- Vérification finale : `test:premerge` vert (2864 pytest, 2331 Vitest, lint zéro), typecheck zéro, preuve UI sur un dialogue jetable (menu, flags, titre, template à lieu libre, suppression : un DELETE, aucun PUT). Invité, co-éditeur et sans droit d'écriture : Vitest seulement. Pas de spec Playwright.

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification, T : tri.

- B1 (sans PJ, Générer met le PNJ en PJ) · low · rejeté — la configuration est positionnelle ; dire « pas de PJ » demande un champ neuf pour un cas rare.
- B2 (sans PJ, un PNJ jouable devient PJ) · low · rejeté — voir B1.
- B3 (template de Générer : tous les personnages en PNJ) · low · rejeté — réel, mais la génération reçoit les mêmes fiches ; le format ne distingue pas protagonistes et contexte, un marqueur serait une surface neuve. Signalé à l'auteur.
- B4 (focus sur `body`, raccourcis du graphe derrière la fenêtre) · medium · patch — `keepKeysInside` n'entend que le conteneur ; le dialogue n'a pas de `tabIndex`.
- B5 (garde de suppression limitée à l'autosave) · low · rejeté — fenêtre de quelques ms ; `mustExist` empêche déjà de recréer le fichier.
- B6 (409 : flags du serveur écrasés) · medium · defer — antérieur : `putDocumentAt` envoyait déjà les liaisons locales.
- B7 (titre vidé puis page quittée sans sortie) · low · rejeté — il faut recharger pendant que le champ est vide ; ajoute un anti-rebond.
- B8 (titre long rogné dans un champ d'une ligne) · medium · patch — le `<h2>` passait à la ligne.
- B9 (usage du template non compté) · low · rejeté — les suggestions ne vivent que sur la page Générer, qui sera retirée ; ajoute un appel.
- B10 (appliquer n'est pas annulable) · low · rejeté — confirmation décidée ; l'annulation serait une fonction neuve.
- B11 (la fenêtre de création demande des réglages ignorés) · low · rejeté — fenêtre existante réutilisée telle quelle (décidé) ; Générer lit ces réglages.
- B12 (aucun retour pendant l'enregistrement du template) · low · rejeté — lectures locales brèves.
- B13 (flèches bloquées sur « Suppression… ») · low · patch — correction directe du sélecteur.
- B14 (renommage non reflété dans la bibliothèque) · low · rejeté — il faut un échec du layout ou une génération entre-temps ; la liste se relit au chargement suivant.
- B15 (en-tête de `dialogueDeletion.ts` : confirmation « partagée » avec Éditer) · low · patch — commentaire faux.
- B16 (story `done` sans e2e) · false · rejeté — la colonne e2e du README § 13 conditionne le retrait du panneau (20.15), pas cette story.
- B17 (entrée du lot C effacée de `deferred-work.md`) · false · rejeté — la consigne de la mission est de retirer ce qui est livré ; la décision est dans cette spec.
- E1 (le serveur retire les noms absents du GDD) · medium · patch (lieu) et defer (PNJ, PJ) — reproduit au navigateur : « La Forge » libre perdue ; garder les personnages libres demande de changer l'API des templates, exclu.
- E2 (sans PJ) · low · rejeté — voir B1.
- E3 (PJ déduit du statut jouable) · low · rejeté — voir B1 ; avec un PJ, il est premier dans la liste.
- E4 (personnages de contexte en PNJ) · low · rejeté — voir B3.
- E5 (focus sur `body`) · medium · patch — voir B4.
- E6 (flèches et entrée désactivée) · low · patch — voir B13.
- E7 (fenêtre de création qui s'empile) · low · rejeté — lectures locales brèves ; ajoute une garde.
- E8 (onglet masqué ou dialogue changé pendant la suppression) · low · rejeté — voir B5.
- E9 (suppression pendant un PUT en vol) · low · rejeté — le PUT part avant le DELETE et `confirm` bloque la page entre les deux.
- E10 (titre partiel si le champ est démonté) · low · rejeté — voir B7.
- E11 (titre vidé puis rétabli : marqué modifié) · low · patch — un 409 écraserait un renommage fait ailleurs.
- E12 (scène vide, layout en échec) · low · rejeté — le document est écrit ; le layout d'une scène vide ne porte rien.
- E13 (renommage et liste après échec du layout) · low · rejeté — voir B14.
- E14 (« En attente » après un refus avec erreurs de champs) · low · rejeté — des flags ou un titre n'en produisent pas.
- E15 (menu flottant au redimensionnement) · low · rejeté — un clic ailleurs le ferme ; ajoute des écouteurs.
- V1 (titre d'une scène sans réplique non vérifié à l'autosave) · medium · patch.
- V2 (rafraîchissement de la liste non vérifié) · medium · patch.
- V3 (retour à `/graph-editor` non vérifié) · medium · patch.
- V4 (recherche du lieu à l'enregistrement du template non vérifiée) · medium · patch.
- V5 (alias et noms absents à l'application non vérifiés) · medium · patch.
- V6 (état d'échec de la fenêtre des flags non vérifié) · medium · patch.
- V autre 1 (renommage et liste) · low · rejeté — voir B14.
- V autre 2 (« En attente ») · low · rejeté — voir E14.
- T1 (en-tête du graphe : « Enregistré · HH:MM » rogné à 1440 px avec la bibliothèque ouverte) · low · defer — antérieur au lot C, vu au navigateur.

## Design Notes

La section Éditer et le menu contextuel de la bibliothèque ont deux confirmations différentes ; celle du menu contextuel (titre, modifications non enregistrées) est retenue pour la fiche.

## Verification

**Commands:**
- `npm run test:premerge`, `npm --prefix frontend run typecheck` -- verts

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm` : chaque entrée du menu sur un dialogue jetable, suppression comprise ; `npm run dev:stop`.

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** que chaque scène garde ses personnages et son contexte, **afin qu'**une suite ne
parle jamais avec le PNJ d'une autre scène. (FR131, A1, README § 7 « Fiche de scène », § 13, board `Fiche`)

Démarrable dès la fin de 20.1 (aucune dépendance sur la tranche 1 bis ; elle corrige un bug vécu le 2026-11-19).

- **Given** un document sans clé `scene`, **When** on l'ouvre, **Then** la fiche est déduite une fois
  (`resolveGraphGenerationDramatis`), affichée avec la mention « déduite — vérifier », et enregistrée seulement quand
  l'auteur la touche ou génère.
- **Given** des graphies de locuteur multiples (`T'vok` / `T’vok`, locuteur vide), **When** la fiche est déduite,
  **Then** le rapprochement est proposé à l'auteur ; aucun `speaker` n'est réécrit sans lui.
- **Given** une scène A ouverte après une scène B, **When** on génère une suite dans A, **Then** la requête porte les
  PNJ et PJ de la fiche de A (test de non-régression du 2026-11-19).
- **Given** l'inventaire des lecteurs de `contextStore` dans le chemin de génération, **Then** plus aucun appel de
  génération ne lit les sélections globales (test qui échoue si l'un d'eux le fait).
- **Given** un document avec `scene`, **When** on exporte vers Unity par l'un des trois chemins (front
  `exportToUnity`, invité `useUnityExport.ts`, Python `save-and-write` et lot), **Then** la clé est absente (A1 : le
  contrat publié la permettrait à la racine, mais le chargeur C# n'est pas dans le dépôt) et les deux golden de 20.1
  restent identiques.
- **Given** l'écriture du document sur disque, **Then** `scene` n'est **jamais** dans le fichier
  `Assets/Dialogue/{id}.json` : `DocumentPersistenceService.write_document` l'écrit dans un fichier compagnon
  `Assets/Scenes/{id}.scene.json` (frère de `Assets/Layouts/`, hors du dossier listé comme bibliothèque), dans la même
  transaction que le document (même instantané et même restauration en cas d'échec, même révision), et
  `read_document` la remet dans la réponse. Raison, vérifiée le 2026-11-20 : le fichier persisté est celui qu'on
  copie dans le projet Unity (voir A1).
- **Given** un `PUT /api/v1/documents/{id}` qui porte `scene`, **When** on relit par `GET`, **Then** `scene` est
  identique (aller-retour testé en pytest), la révision a monté d'une seule unité, et un document sans fiche reste
  valide (aucun fichier compagnon créé).
- **Given** une scène ouverte, **Then** la fiche s'affiche comme sur le board `Fiche` : compacte en une ligne (titre,
  PNJ, PJ, lieu, brief), dépliable ; titre éditable, enregistré à la frappe ; brief avec mention `@` et aperçu de la
  fiche du GDD ; tons ; profil d'auteur (= voix d'écriture, distincte des templates) ; sur une scène neuve, le premier
  emplacement à écrire sous la fiche, avec « Écrire la première réplique » (son geste « Générer » arrive en 20.11).
- **Given** le menu « fiche de scène ▾ », **Then** il porte ce que le README § 13 y range : Flags du dialogue,
  « Enregistrer comme template », « Appliquer un template… », métadonnées, partage, permissions, supprimer — en
  réutilisant les composants existants (aucune fonction recréée) ; supprimer la scène garde la confirmation actuelle.


## Prior builds

### spec-20-4a-fiche-de-scene-document-et-generation.md (archive-v6/implementation-artifacts/spec-20-4a-fiche-de-scene-document-et-generation.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La distribution et le contexte d'une génération viennent de la colonne Contexte GDD, globale, ou sont devinés à chaque appel : une suite d'un dialogue peut parler avec le PNJ d'une autre scène (vécu le 2026-11-19).

**Approach:** Le dialogue porte sa fiche de scène (A1) : enregistrée à côté du document, jamais exportée, déduite quand elle manque, montrée en tête de la vue Graphe, et seule source de PNJ, PJ, lieu, brief et fiches pour toute génération du dialogue ouvert.

## Boundaries & Constraints

**Always:**
- Clé `scene` : `npcs[]`, `pc`, `place` (`{entryId, name}` ; `entryId` = `notion_page_id`, nul pour un nom libre), `brief`, `tones`, `authorProfileId`, `linkedEntries`, `contextBudget`. Les champs sans interface ici sont conservés tels quels.
- Disque : `Assets/Scenes/{id}.scene.json` seulement, dans le même instantané, la même restauration et la même révision que le document. `PUT` sans `scene` : fiche inchangée ; `scene: null` : fiche supprimée. Supprimer le dialogue la supprime ; une création n'hérite pas d'une fiche orpheline.
- Aucun chemin d'export ne contient `scene` ; les attendus du golden ne changent pas.
- Fiche absente : déduite du seul dialogue (jamais de la colonne), mention « déduite — vérifier », enregistrée au premier geste de l'auteur sur la fiche ou à la première génération.
- Générations du dialogue ouvert (suite, test, lot et job, régénération, estimations) : la fiche remplace la colonne, l'instantané du nœud et la déduction à la volée. PNJ = locuteur du parent s'il est un PNJ de la fiche, sinon le premier ; les autres PNJ sont envoyés en fiches. PNJ ou PJ absent de la fiche : lu dans le dialogue. Le brief précède la consigne envoyée, sans entrer dans la consigne mémorisée sur le nœud.
- Graphies multiples ou locuteur vide : proposés dans la fiche ; un `speaker` n'est réécrit qu'au clic, en un seul CTRL+Z.
- Fiche : repliée en une ligne (titre, PNJ, PJ, lieu, brief), dépliable ; PJ parmi les jouables, PNJ hors L'Éthérée ; titre en lecture. Sauvegarde automatique. Invité ou sans droit d'écriture : lecture seule.
- Fiches cochées dans la colonne Contexte GDD (décidé) : un bouton « Reprendre les fiches cochées » de la fiche les copie dans `linkedEntries`, sans doublon, en liste visible et retirable. Sans ce geste, la colonne ne compte pour aucune génération du dialogue ouvert.
- Page Générer (décidé) : inchangée, exception nommée dans le test d'inventaire jusqu'à son retrait (20.11). Le dialogue qu'elle crée reçoit une fiche déduite, sans lieu ni brief.

**Never:**
- Lots B et C : `@`, tons, profil d'auteur, premier emplacement, menu « fiche de scène ▾ ».
- Enveloppe (20.5), tiroir Contexte (20.25).
- Changer la construction du prompt côté serveur, le format des nœuds ou le golden ; réécrire un `speaker` seul ; appel LLM facturé.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Aller-retour | PUT avec `scene`, puis GET | `scene` identique, révision +1, fichier du dialogue sans `scene` |
| Sans fiche | PUT sans `scene`, aucun compagnon | document valide, aucun fichier créé |
| Échec d'écriture | erreur après le compagnon | document, `.meta` et fiche restaurés |
| Fiche mal formée | `scene` non objet | 400, rien d'écrit |
| Scène A après B | colonne remplie par B, suite dans A | requête avec les PNJ, PJ, lieu de A seulement |
| 409, fiche non touchée | fiche changée ailleurs | celle du serveur est gardée et adoptée |
| Onglet Éditer | enregistre après un changement de fiche | fiche inchangée |
| Export d'un document avec `scene` | front, invité, `save-and-write`, lot, aperçu | clé absente |

</frozen-after-approval>

## Code Map

- `services/document_persistence_service.py` -- `read_document`, `write_document`, `delete_document` (liste de chemins), `_snapshot` / `_restore`. Séparer `scene` ici couvre aussi `unity/export`, `save-and-write`, `expand-tree`. Dériver `base_dir.parent / "Scenes"` (les mocks de `ConfigurationService` rendraient un `MagicMock`) ; en test, `tmp_path / "Dialogue"`. Ne pas muter le dict de l'appelant ; indexer sans `scene`.
- `api/routers/documents.py` -- GET et charge utile du 409 rendent `scene`.
- `services/unity_export_normalizer.py` (`normalize_unity_export_document`) -- garde les clés de tête inconnues : retirer `scene` (le lot « preserve » réécrit le fichier).
- `frontend/src/store/slices/persistenceSlice.ts` -- chargement (l. 292, 397) et `saveDialogue` (l. 540), qui rebâtit le document par `graphToDocument`. Tenir la fiche hors de `state.document`.
- `frontend/src/components/generation/UnityDialogueEditor.tsx` (l. 440) -- renvoie `{...documentLu}` : en retirer `scene`.
- `frontend/src/hooks/useUnityExport.ts` (l. 115) -- invité : sérialise `state.document`.
- `frontend/src/utils/sceneDramatis.ts` -- `resolveGraphGenerationDramatis` (déduction, sans repli) ; `resolveDialogueDramatis` a aujourd'hui le dernier mot sur les ids passés. `utils/gddEntityNames.ts` -- rapprochement des noms.
- Appels à brancher : `generationSlice.ts` (générer l. 207, régénérer l. 775, détection l. 36), `AIGenerationPanel.tsx` (l. 43, 242), `NodeEditorPanel.tsx` (l. 131, 664), `GraphCanvas.tsx` (l. 287, 410, 443), `useBatchGenerateFromNodes.ts` (l. 50-108, 171).
- Serveur inchangé : `services/scene_dramatis.py` enrichit à partir de `scene_protagonists`, `scene_location`, `*_full` / `*_excerpt` ; il remplace un PJ non jouable ; la régénération ne lit le PNJ que dans `scene_protagonists`.
- Interface : `GraphEditor.tsx` (sous `GraphEditorHeader`) ; `useGraphContextBreadcrumb.ts` montre les personnages de la colonne ; `FuzzyPickerInput.tsx` pour les champs ; board `Fiche`.

## Tasks & Acceptance

**Execution:**
- [x] `services/document_persistence_service.py`, `api/routers/documents.py`, `services/unity_export_normalizer.py`, `.gitignore` -- compagnon, contrat GET / PUT, retrait à l'export.
- [x] `tests/services/`, `tests/api/` -- matrice côté serveur, suppression, orpheline ; golden Python avec `scene`.
- [x] `frontend/src/utils/sceneSheet.ts` (nouveau) -- déduction, graphies, contexte de génération depuis la fiche ; fonctions pures testées.
- [x] `persistenceSlice.ts`, `UnityDialogueEditor.tsx`, `useUnityExport.ts` -- état de la fiche, sauvegarde, 409, retrait aux exports ; golden front avec `scene`.
- [x] Les appels cités -- la fiche, et rien de `contextStore` ; test d'inventaire et test scène A après B.
- [x] `components/scene/SceneSheetBar.tsx` (nouveau), `GraphEditor.tsx`, fil d'Ariane -- la fiche et ses tests.
- [x] `docs/deployment/DATA_MAINTENANCE.md` -- `Assets/Scenes/`.

**Acceptance Criteria:**
- Given un dialogue sans fiche, when on l'ouvre sans rien toucher, then la fiche déduite s'affiche et rien n'est écrit.
- Given les graphies `T'vok` et `T’vok`, when la fiche est déduite, then le rapprochement est proposé et aucun `speaker` ne change sans clic.
- Given les fichiers d'appel de génération du graphe, when l'un lit `contextStore`, then un test échoue.

## Implementation Notes

- `NodeEditorPanel` : les listes (choix, conditions) ne se montent qu'une fois le formulaire à jour ; la fiche affichée en tête du graphe avait fait réapparaître l'héritage des choix d'un nœud à l'autre.
- `e2e/graph-test-node-generation-4results.spec.ts` redemande le recentrage tant que celui de l'application l'écrase.
- `linkedEntries` écarte à la lecture une entrée sans `category` ou `name` ; l'architecture (A1) est alignée.
- Vérification finale : `test:premerge` vert (2850 pytest, 2224 Vitest), typecheck zéro, deux specs e2e du graphe (4 passés), preuve UI sur une copie temporaire du forgeron.

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification, I : rapport d'implémentation.

- B1 · medium · patch — `deduceFromNodes` groupe par graphie brute puis résout les alias (`matchesAliasOrHistoricalName`) : deux PNJ identiques possibles.
- B2 (alias) · medium · patch — `buildSceneGeneration` compare le locuteur brut du parent aux noms canoniques : avec 2 PNJ, un alias fait parler le premier.
- B2 (locuteur hors fiche) · false · rejeté — l'intention gelée dit « sinon le premier ».
- B3 · false · rejeté — « PNJ ou PJ absent de la fiche : lu dans le dialogue » (intention gelée) ; le panneau affiche ce qui part.
- B4 (catalogue absent) · low · rejeté — fenêtre étroite, le chargement repart au remontage de la barre ; le correctif rendrait l'enregistrement asynchrone.
- B4 (fiche vide figée) · low · patch — `ensureSceneStored` écrit une déduction sans PNJ ni PJ, qui n'est plus recalculée.
- B4 (course de révisions) · low · rejeté — il faut une re-sync GDD pendant le chargement ; garde supplémentaire.
- B5 (graphie du lieu) · low · patch — `setPlace` garde la saisie au lieu du nom du catalogue.
- B5 (lieu sans notion_page_id, renommage) · low · rejeté — les 69 lieux ont un `notion_page_id` ; la re-résolution par `entryId` serait une fonction de plus.
- B6 · low · rejeté — seul un auteur qui a supprimé tous ses nœuds écrit un graphe vide, ce qu'il voit à l'écran ; échec de chargement : pas de `documentId` neuf.
- B7 · low · rejeté — l'autosave existant (50 ms, champs du nœud à 100 ms) écrit déjà à ce rythme ; un anti-rebond ajoute un chemin de perte.
- B8 · low · patch — `parseSceneSheet` laisse passer des `linkedEntries` nulles que le rendu lit.
- B9 (`UnicodeDecodeError`) · low · patch — c'est un `ValueError`, non attrapé ; le GET échouerait.
- B9 (compagnon corrompu écrasé) · low · rejeté — écriture atomique par l'application ; corruption à la main seulement.
- B10 · low · patch — l'ancienne empreinte GDD est gardée à côté du nouvel instantané.
- B11 · low · defer — le recalcul à l'application du rapport existait avant (colonne globale).
- B12 · low · patch — un locuteur « PNJ » n'est signalé nulle part.
- B13 · medium · patch — correctif `listsReady` sans test unitaire.
- B14 · low · patch — le test d'inventaire n'interdit pas `sceneSelection`.
- E1 · medium · patch — PJ absent de la fiche : un autre PNJ de la fiche peut être envoyé comme PJ (`notPlayer` non passé).
- E2 · medium · patch — même défaut que B1.
- E3 · medium · patch — même défaut que B2 (alias).
- E4 · low · rejeté — voir B4 (catalogue absent).
- E5 · low · patch — voir B4 (fiche vide figée).
- E6 · low · rejeté — voir B4 (course de révisions).
- E7 · low · patch — voir B8.
- E8 · low · patch — voir B5 (graphie du lieu).
- E9 · low · patch — `isForbiddenNpc` ne neutralise pas l'apostrophe typographique ; le GDD écrit l'apostrophe droite, donc seul un catalogue absent y mène.
- E10 · low · patch — voir B9 (`UnicodeDecodeError`).
- E11 · low · defer — voir B11.
- E12 · low · patch — voir B10.
- E13 · low · defer — le fait « PJ/PNJ » de `CLAUDE.md` cite un helper supprimé (fichier de contexte d'agent).
- E14 (figurant) · low · defer — le serveur ajoute un figurant en extrait depuis avant cette story ; l'intention interdit de changer le prompt serveur.
- E14 (libellé) · low · patch — la fiche affirme que seuls PNJ, PJ et lieu partent.
- V1 · medium · patch — rien ne vérifie que `GraphEditor` monte la fiche.
- V2 · medium · patch — chargement du catalogue jamais exercé.
- V3 · medium · patch — la requête d'estimation n'est vérifiée nulle part.
- V4 · medium · patch — édition de la fiche pendant un enregistrement non testée.
- V5 · medium · patch — gardes d'adoption sur 409 non testées.
- V6 · medium · patch — voir B13.
- V7 · low · patch — instantané et empreinte après régénération non vérifiés.
- V8 · low · patch — « Attribuer à » et retrait d'un PNJ non testés.
- V9 · low · patch — `scene: null` non testé à la frontière HTTP.
- V autre 1 · medium · patch — voir E1.
- V autre 2 · low · rejeté — voir B4 (catalogue absent).
- V autre 3 · low · defer — l'analyse manuelle de context dropping lit toujours la colonne (comportement inchangé, désormais différent de l'analyse automatique).
- I1 · medium · patch — brief sans consigne (lot, job) : la consigne par défaut du serveur (guillemets, didascalies) est remplacée par « Continue la conversation… ».

## Design Notes

La fiche reste hors de `state.document` : les exports qui en partent sont propres par construction, et un `PUT` ne la porte que si l'auteur l'a changée, ce qui évite qu'une copie périmée l'écrase.

`linkedEntries` : `[{category, name, mode, entryId}]`, avec `category` = clé de base de `ContextSelection` (`characters`, `locations`, `items`, …) et `mode` = `full` ou `excerpt` (absent pour les catégories sans mode), de quoi reconstruire la sélection envoyée au serveur sans relire la colonne. Le PNJ, le PJ et le lieu de la fiche ne sont pas recopiés dans la liste.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest` sur les tests ajoutés, de persistance et golden -- verts
- `npm --prefix frontend run typecheck`, `npm --prefix frontend run lint` -- zéro erreur
- `npm run test:premerge` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm` : fiche déduite, corrigée, relue après rechargement ; `Assets/Dialogue/{id}.json` sans `scene` ; captures comparées au board `Fiche` ; `npm run dev:stop`.

### spec-20-4b-fiche-de-scene-complete.md (archive-v6/implementation-artifacts/spec-20-4b-fiche-de-scene-complete.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La fiche de scène (lot A) n'a ni tons, ni profil d'auteur, ni fiches du GDD citables et consultables depuis le brief ; une scène sans réplique ne montre qu'un canvas vide.

**Approach:** Compléter la fiche selon le board `Fiche` : tons et profil d'auteur envoyés à toute génération du dialogue ouvert, mention `@` dans le brief avec aperçu de la fiche du GDD, premier emplacement à écrire sous la fiche d'une scène neuve.

## Boundaries & Constraints

**Always:**
- Tons : puces `tension`, `intime`, `humour`, `révélation`, `menace`, `solennel`, `dramatique`, plus « + » (ton libre) ; rangés dans `scene.tones`. Les puces de ton du panneau de génération IA du graphe deviennent celles de la fiche (les cocher y écrit la fiche) : une seule source.
- Profil d'auteur (décidé) : les voix d'écriture, profils de l'équipe et voix fournies, pas les templates. Un choix ou aucun, `scene.authorProfileId`, description affichée à côté. Texte introuvable (supprimé, privé d'un autre) : la fiche le dit et la génération part sans profil.
- Tons et profil partent avec suite, test, lot et job, régénération et estimations, par les champs `narrative_tags` / `author_profile` du prompt existant (même construction que « Générer »).
- Mention : `@` + saisie propose les fiches (personnages, lieux, objets, espèces, communautés) ; choisir écrit `@Nom` et ajoute la fiche à `linkedEntries` (mode complet), sauf PNJ, PJ, lieu et doublon. Effacer la mention ne retire pas la fiche (liste visible, retirable). Le modèle reçoit le nom sans `@`.
- Brief : lu avec les mentions cliquables ; un clic dans le texte le passe en texte brut, ÉCHAP ou sortie le remet en forme ; sauvegarde au fil de la frappe.
- Aperçu (mention ou puce de fiche liée) : nom, épithète, catégorie, métier, résumé, « Ouvrir la fiche » (détail complet existant, en fenêtre) ; ÉCHAP ferme et rend le focus.
- Ligne « Ce que le modèle saura » : fiches envoyées, brief, ton, profil ; ni tokens ni « voir le prompt » (20.25).
- Scène neuve (aucune réplique) : fiche dépliée, premier emplacement à écrire dessous. Son geste (décidé) : « Écrire la première réplique » crée la réplique d'ouverture vide (`START`, locuteur = premier PNJ de la fiche) et la sélectionne dans l'éditeur existant ; pas de saisie dans l'emplacement.
- Invité ou sans droit d'écriture : tout se lit, rien ne s'édite, pas d'emplacement actif.

**Never:**
- Menu « fiche de scène ▾ » (lot C), titre éditable, enveloppe (20.5), tiroir Contexte (20.25), « Générer » la réplique d'ouverture (20.11).
- « Utilisée dans N scènes » (20.25 : la plupart des fiches sont encore déduites, le nombre serait faux).
- Modifier la page Générer, le format des nœuds, l'export ou le golden ; perdre les réponses à test à la sauvegarde (connu, hors mission) ; appel LLM facturé.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Tons et profil | `tones`, `authorProfileId` remplis | requêtes des cinq voies : `narrative_tags` et `author_profile` ; le prompt contient `narrative_tone` et `author_directives` |
| Fiche sans l'un ni l'autre | `tones` vide, pas de profil | champs absents, prompt inchangé |
| Profil pas encore chargé | génération juste après l'ouverture | le texte est attendu avant l'envoi |
| Profil introuvable | identifiant inconnu | avertissement, envoi sans `author_profile` |
| Mention répétée ou du PNJ | `@Nom` déjà lié | aucun doublon |
| Mention sans fiche | `@xyz` | reste du texte |
| Scène neuve | dialogue à zéro réplique | emplacement affiché ; il disparaît dès qu'une réplique existe |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/SceneSheetBar.tsx` -- fiche du lot A (613 l.) : extraire brief, tons, profil et aperçu en composants voisins.
- `frontend/src/utils/sceneSheet.ts` -- `SceneSheet` (champs libres `tones`, `authorProfileId` déjà conservés), `buildSceneGeneration`, `composeSceneInstructions`, `sceneRefFor`. Fonctions pures.
- `store/slices/sceneSlice.ts` (`updateScene`), `store/sceneCatalogStore.ts` (personnages et lieux seuls), `api/context.ts`, `api/authorProfiles.ts` (`listAuthorProfilesApi`, `listPrebuiltAuthorProfilesApi`).
- Voies de génération : `generationSlice.ts` (l. 205-290, 765-800), `useBatchGenerateFromNodes.ts` (`buildParentSpec`), `AIGenerationPanel.tsx` (puces l. 56 et 650, estimation l. 217), `NodeEditorPanel.tsx` (estimation l. 650).
- Serveur : `api/schemas/graph.py` (estimate, generate, regenerate), `api/schemas/batch_node_generation.py`, `api/routers/graph_cost.py`, `graph_generation.py` (l. 269, 395), `graph_node_history.py` (l. 306, sans tons aujourd'hui), `services/graph_node_orchestrator.py`, `batch_node_generation_service.py` (l. 245), `graph_prompt_context.py` (`build`, `render`). `PromptInput.author_profile` existe : le graphe ne le passe pas.
- `components/context/ContextDetail.tsx` -- détail à réutiliser ; `utils/gddSummary.ts` -- résumé.
- `components/graph/GraphEditor.tsx` (l. 484, 600) ; `nodeSlice.ts` (`addNode`).
- Valeurs de style : `Fiche.dc.html`, via `theme/redesignTokens`.

## Tasks & Acceptance

**Execution:**
- [x] Serveur ci-dessus + `tests/` -- `author_profile` et `narrative_tags` jusqu'au prompt sur les cinq voies.
- [x] `utils/sceneSheet.ts` -- tons, profil, mentions (découpage, ajout de fiche, retrait du `@`) ; tests.
- [x] Voies de génération du front + `types/graph.ts` -- envoi depuis la fiche ; tests.
- [x] `components/scene/` -- tons, profil, brief à mentions, aperçu, ligne de contexte ; tests.
- [x] `components/scene/` + `GraphEditor.tsx` -- premier emplacement ; tests.
- [x] `CLAUDE.md` -- fait « PJ/PNJ d'une génération du graphe » : `buildSceneGeneration` / `useSceneGeneration`.
- [x] `deferred-work.md` -- retirer le lot B, marquer faite l'entrée `CLAUDE.md`, garder le lot C ; `sprint-status.yaml` : story `in-progress`.

**Acceptance Criteria:**
- Given une fiche avec tons et profil, when on rouvre le dialogue, then ils sont relus et `Assets/Dialogue/{id}.json` n'a pas de `scene`.
- Given un lecteur au clavier, when il atteint tons, profil, mentions et aperçu, then chacun a un nom accessible et s'actionne.

## Implementation Notes

- Point d'envoi unique : `openSceneGeneration` (`sceneSlice.ts`) ; `useSceneGeneration` pour les estimations.
- `scene.authorProfileId` seul est enregistré ; le texte est relu avant chaque génération (`store/sceneProfileStore.ts`), sans attente quand la fiche n'a pas de profil.
- Lot en job : tons et profil au niveau du job (`BatchGenerateFromNodesJobRequest`), pas par parent.
- Le `@` n'est retiré que devant un nom connu (fiche de scène ou catalogue GDD).
- Aperçu : résumé coupé à 420 caractères ; « Ouvrir la fiche » montre `ContextDetail` sans l'historique local.

- Revue : une passe, 17 correctifs par le sous-agent, plus Tab depuis l'aperçu (il le laissait ouvert).
- Vérification finale (Python 3.11.0, version de la CI) : 2864 pytest, 2270 Vitest, lint et typecheck à zéro, deux specs e2e du graphe (5 passés), preuve UI sur une scène jetable.
- La story reste `in-progress` : lot C à faire.

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification, T : tri.

- B1 · low · patch — `sceneProfileStore` : sur lecture incomplète, les voix de la liste réussie sont aussi reprises (un profil supprimé revient).
- B2 · medium · patch — « introuvable » est aussi dit d'un profil sans texte ou de listes illisibles ; la ligne de contexte se tait quand les listes sont en erreur.
- B3 (attente sans fin) · false · rejeté — `apiClient` a un délai par défaut de 30 s (`api/client.ts:20`) et `load` n'échoue jamais.
- B3 (changement de dialogue pendant l'attente) · false · rejeté — la requête part de l'état lu avant l'attente, pour le dialogue où l'auteur a cliqué ; la même fenêtre existe pendant tout l'appel LLM.
- B3 (régénération sans garde de séquence) · medium · defer — antérieur : `regenerateNode` applique la réponse par `nodeId` sans vérifier le dialogue ouvert.
- B3 (avertissement répété en lot séquentiel) · low · rejeté — il faut un profil supprimé ; dédoublonner ajoute un état.
- B4 · low · patch — la ligne « fiches envoyées » compte des noms sans fiche GDD. Le lieu libre n'est pas une fiche : son omission est juste.
- B5 (ÉCHAP et piège à focus après un clic) · medium · patch — les deux fenêtres n'ont pas de `tabIndex`.
- B5 (Tab hors de l'aperçu) · low · patch — l'aperçu reste ouvert et ÉCHAP ne le ferme plus.
- B5 (position au défilement) · low · rejeté — un clic ailleurs ferme l'aperçu ; suivre le défilement ajoute des écouteurs.
- B6 · medium · patch — après un choix, effacer le nom ne repropose rien.
- B7 · low · rejeté — décocher un ton libre le retire : le garder demande une liste enregistrée de plus.
- B8 · false · rejeté — la fiche n'est dépliée que pour une scène neuve ; une première réplique n'apparaît que par un geste de l'auteur, et le repli lui rend le canvas.
- B9 (catégorie en échec gardant l'ancienne révision) · low · rejeté — garder la dernière liste connue vaut mieux que vider.
- B9 (cinq listes relues tant qu'une échoue) · low · rejeté — cinq lectures locales au changement de dialogue.
- B9 (révision plus ancienne écrasant la récente) · low · rejeté — il faut une re-sync pendant le chargement (même course que le lot A).
- B9 (pas d'état de chargement) · low · rejeté — fenêtre courte ; ajoute une surface.
- B9 (`@` gardé avant l'arrivée du catalogue) · low · rejeté — les noms des fiches liées suffisent à le retirer.
- B10 · low · rejeté — il faut un PNJ rangé sous un alias, ce que `sceneRefFor` évite dès que le catalogue est là.
- B11 · medium · patch — le test du job ne vérifie pas l'état final et boucle sans pause.
- B12 (catalogue partiel, profils illisibles) · low · patch — voir V4 et V5.
- B12 (reprise d'un job) · false · rejeté — toute génération lit la fiche du moment, reprise comprise.
- B12 (régénération serveur sans ton ni profil) · low · patch — cas absent du paramétrage.
- B13 · low · rejeté — mêmes champs sans borne que `author_profile` et `user_instructions` existants.
- B14 · low · rejeté — « de L'Éthérée » est correct pour un nom propre ; aucun jouable ne commence par Œ, Ë ou Ï.
- E1 · medium · patch — curseur dans une mention écrite : la liste rouvre et Entrée double la fin du nom.
- E2 · low · patch — Maj+Entrée et Ctrl+Entrée insèrent une mention.
- E3 · medium · patch — voir B6.
- E4 · medium · patch — la perte de focus de la fenêtre (Alt+Tab) démonte le champ du brief.
- E5 · medium · patch — voir B5 (piège à focus).
- E6 · low · patch — voir B5 (Tab hors de l'aperçu).
- E7 · low · rejeté — voir B5 (position au défilement).
- E8 · low · patch — `ContextDetail` reçoit un `item` neuf à chaque rendu et replie les sections lues.
- E9 · medium · patch — voir B2.
- E10 · medium · patch — voir B2 (ligne de contexte).
- E11 · low · patch — voir B1 ; le cas du changement de compte tombe avec le même filtre.
- E12 · low · rejeté — voir B9 (révision plus ancienne).
- E13 · low · patch — brief en lecture seule : plus de focus clavier, donc plus de défilement.
- V1 · medium · patch — rien ne vérifie que `GraphEditor` monte l'emplacement.
- V2 · medium · patch — estimation de `NodeEditorPanel` sans tons ni profil vérifiés.
- V3 · medium · patch — chargement des objets, espèces et communautés non vérifié.
- V4 · medium · patch — échec partiel du catalogue non vérifié.
- V5 · medium · patch — échec de lecture des profils non vérifié.
- V6 · medium · patch — relecture du profil avant chaque génération non vérifiée.
- V7 · medium · patch — flèches dans la liste des mentions non vérifiées.
- V8 · low · patch — ÉCHAP sur un ton libre non vérifié.
- V autre 1 · medium · patch — voir B2.
- V autre 2 · medium · patch — voir B11.
- T1 · low · patch — un nom connu qui préfixe un plus long (« La Forge » puis « La Forge ambulante ») ferme la liste avant le nom long.

## Verification

**Commands:**
- `npm run test:premerge`, `npm --prefix frontend run typecheck` -- verts

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm` : fiche complète et scène neuve comparées au board, relues après rechargement ; `npm run dev:stop`.
