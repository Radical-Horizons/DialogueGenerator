---
title: 'Retrouver et restaurer une version précédente de la scène'
type: feature
ticket: 5
created: '2026-12-24'
status: done
baseline_revision: 'b556de0544493927fe1d377c228b5ba4d14cdb98'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Versions.dc.html
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/graph_editor.md
  - .claude/rules/backend_api.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R6

**Problem:** Une réplique supprimée est perdue dès que la page est rechargée : l'annulation vit en mémoire et le serveur ne garde que le dernier état.

**Approach:** Le serveur garde l'état d'avant un enregistrement comme version de la scène entière (répliques, réponses, liens, mécaniques, titre, fiche, positions). Un tiroir « Versions de la scène » les liste, montre ce qui a changé depuis, les nomme et les restaure en une seule étape annulable.

## Boundaries & Constraints

**Always:**
- Garder une version ne ralentit pas l'enregistrement automatique et ne change pas la révision du document : elle s'écrit dans le PUT existant, sans aller-retour de plus ; son échec est journalisé et ne fait jamais échouer l'enregistrement.
- Une version n'entre jamais dans l'export Unity.
- Aucune fenêtre de confirmation, aucun bouton Enregistrer : restaurer s'annule, un nom se garde à ↵ ou à la sortie du champ.
- La restauration passe par la scène ouverte (une étape d'undo, puis l'enregistrement ordinaire), jamais par une écriture serveur à côté d'elle.
- Un état identique à la dernière version n'en crée pas une seconde.
- « Avant une suppression » vaut aussi quand la dernière version contient la réplique retirée, mais avec un autre texte.
- Heure et auteur d'une version = dernière modification de l'état gardé, pas le moment où il a été mis de côté.
- Tout compte qui lit la scène lit ses versions ; seul un écrivain nomme et restaure.
- Écran = board `Versions`, états `scene` à `entree`.

**Never:** reprendre une seule réplique d'une version ; retrouver une scène supprimée ou copier la bibliothèque chaque jour (10.3) ; téléphone ; toucher au tiroir Versions d'une réplique (20.17) ; route qui crée, supprime ou restaure une version.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R6 | Au fil de l'écriture | 25 min de frappe, scène sans version | 3 versions (première modification, puis > 10 min après la dernière) | — |
| R6 | Suppression rapide | 3 répliques écrites puis supprimées en < 10 min | Version « Avant une suppression » qui les contient avec leurs liens | — |
| R6 | Lot de 3 suites | Première pose | Une seule version « Avant un lot », d'avant la pose | — |
| R6 | Renommage | Scène ouverte et une autre touchées | Une version « Avant un renommage » dans chacune | — |
| R6 | Restaurer | Version choisie | Contenu entier repris ; état remplacé gardé « Avant une restauration » ; toast « Version de HH:MM restaurée · Annuler » | Enregistrement en vol : attendu d'abord |
| R6 | Annuler | CTRL+Z ou toast | Dialogue, titre, fiche, flags et positions d'avant, à l'identique, enregistrés | — |
| R6 | Texte généré après restauration | Réponse encore à écrire / partie ou reliée | Posé / « texte sans place » ; aucun texte payé perdu, sélection multiple comprise | — |
| R6 | Conservation | 60 versions, 1 nommée parmi les plus anciennes | 50 sans nom + la nommée ; toutes partent avec la scène | — |
| R6 | Lecture seule | Invité, lecteur | Liste et différences ; ni Nommer ni Restaurer ; PATCH refusé (403) | — |
| R6 | Aucune version | Scène neuve | « Aucune version précédente » | — |
| R6 | Version illisible | Fichier abîmé ou absent | « VERSION ILLISIBLE », Restaurer inactif, scène inchangée | 422 à code dédié ; index abîmé : reconstruit depuis les fichiers lisibles |

</frozen-after-approval>

## Code Map

- `services/document_persistence_service.py` -- `write_document` (:511, octets d'avant dans `_snapshot` ~:592), `write_layout` (:698), `delete_document` (:837) ; tout sous `_lock`.
- `services/template_service.py` -- modèle : `VERSION_COALESCE_SECONDS`, `_archive_version`, id horodaté.
- `services/mechanics_rename.py:721` -- écrit les autres scènes ; ses tests ont un `FakePersistence`.
- `api/routers/documents.py` -- PUT (:736), journal (:595/:645) comme modèle, `require_access` / `require_edit` ; `api/schemas/documents.py`.
- `services/configuration_service.py:378` -- `get_unity_journal_path`, à imiter ; les fixtures passent un `MagicMock(spec=…)`.
- `frontend/src/store/slices/persistenceSlice.ts` -- `resumeJournal` (:829) est le modèle de la restauration ; `projectStoredDialogue` (:256), `buildSavePayload` (:299), `putDocumentAt`. Piège : le succès du PUT remet le `layout` envoyé (:1123).
- `frontend/src/store/slices/undoSlice.ts` -- ne porte ni titre, ni fiche, ni cycles voulus ; précédent : `dialogueFlagBindings`. Piège : `runAsSingleUndoStep` jette une étape sans changement de graphe.
- `frontend/src/store/writeSlotStore.ts` -- `resolveTargetIndex` (:516), `applyLotArrival` (:2202), `applyJobResult` (:1166), `launchGroup` (:1668), `followRestoredOptions` (:2317).
- `frontend/src/store/sceneLotStore.ts:246`, `frontend/src/hooks/useBatchGenerateFromNodes.ts` (:139, :275) -- premières poses ; la sélection multiple perd le texte si le parent a disparu.
- `frontend/src/store/utils/{saveGraphBeforeLeaving,renameMechanic}.ts`, `frontend/src/hooks/useNodeRemovalToast.ts` -- à réutiliser.
- `frontend/src/components/scene/versions/`, `store/versionsDrawerStore.ts`, `components/scene/discussion/discussionParts.tsx`, `LineDiff` -- tiroir et diff existants ; `SceneShell.tsx` (:489, :640, :887), `SceneSheetMenu.tsx`, `useGraphToolbarMenuItems.tsx` -- entrées.

Pièges relevés à la lecture :
- Auteur de l'état d'avant = `last_modified_by` précédent de l'index, à résoudre en nom d'utilisateur (`DialogueMetadataService._resolve_username`, peut être nul) ; date = `updated_at` précédent. `write_document` et `write_layout` ne reçoivent pas tous deux les dossiers de layout et de versions : les passer ou les injecter. Un id de document peut contenir points et espaces (d'où le suffixe `.versions`) ; l'id de version a sa propre expression régulière.
- `delete_document` a deux appelants (`documents.py:959`, `unity_dialogues.py:804`).
- Restaurer : poser `{scene, sceneDirty: true}` directement (pas `updateScene`, qui nettoie la distribution), `scene: null` compris ; poser aussi `dialogueFlagBindings`, `titleDirty`, `flagsDirty` ; ne pas passer par `applyLoadResult`, qui vide l'undo ; retirer de la sélection les nœuds disparus ; refaire suivre les options affichées (`followRestoredOptions` ne tourne aujourd'hui qu'à l'undo).
- Attendre l'enregistrement en vol avant de restaurer : `saveGraphBeforeLeaving(onSaved?)`.
- L'origine en attente survit à un échec du PUT et à un changement de dialogue sans passer à un autre dialogue.
- `versionsDrawerStore` : ajouter une cible « scène » plutôt qu'un second store, pour que les `close()` existants gardent un seul tiroir ouvert ; `versionsOpen` (`SceneShell.tsx:489`) teste `nodeId !== null`. Droit d'ouverture : `versionsAllowed` (invité et lecteur compris, jamais au téléphone).
- « Actions ▾ » : exemption `canvasHidden` et retour du focus par `focusSceneFallback`. `SceneSheetMenu.test.tsx` fige la liste des entrées.
- Gardes à respecter : `theme/hardcodedColors.test.ts`, `paperContrast.test.ts`, `singleKeyShortcuts`.
- E2E : modèles `scene-versions.spec.ts`, `scene-rename-mechanic.spec.ts`, et `scene-paid-text.spec.ts` pour un vrai lot au modèle factice (`E2E_DUMMY_LLM`).

## Tasks & Acceptance

**Execution:**
- [x] `services/scene_version_service.py` (neuf) -- garder, élaguer, lister, lire, nommer, supprimer ; horloge injectée -- une seule définition des règles.
- [x] `services/document_persistence_service.py`, `configuration_service.py`, `api/container.py` -- appel dans `write_document` et `write_layout`, suppression avec la scène -- état d'avant déjà en main, même verrou.
- [x] `services/mechanics_rename.py` -- origine « renommage » pour les autres scènes.
- [x] `api/schemas/documents.py`, `api/routers/documents.py` -- `versionOrigin` optionnel au PUT ; `GET …/versions`, `GET` et `PATCH …/versions/{id}`.
- [x] `frontend/src/api/sceneVersions.ts`, `store/slices/{undoSlice,persistenceSlice}.ts`, `store/types/graphState.ts` -- origine en attente jusqu'à l'acquittement ; `restoreSceneVersion` ; undo avec titre et fiche.
- [x] `writeSlotStore.ts`, `sceneLotStore.ts`, `useBatchGenerateFromNodes.ts`, `RenameMechanicWindow.tsx` -- enregistrer la saisie en attente puis marquer l'origine avant la première pose ou le renommage ; texte sans place pour la sélection multiple.
- [x] `frontend/src/utils/sceneVersionDiff.ts` (neuf) -- répliques ajoutées, retirées, modifiées (réplique, réponses, liens, mécaniques) et « aussi modifié » (titre, fiche, flags, positions).
- [x] `components/scene/versions/SceneVersionsDrawer.tsx` (neuf), `versionsDrawerStore.ts`, `SceneShell.tsx`, `SceneSheetMenu.tsx`, `useGraphToolbarMenuItems.tsx`, palette -- tiroir et trois entrées.
- [x] Tests -- `tests/services/test_scene_version_service.py`, `tests/api/test_documents_versions.py` (matrice, export identique, révision inchangée), `test_guest_read_only.py`, Vitest (undo, restauration, diff, tiroir), `e2e/scene-history.spec.ts` (suppression, annulation, renommage, lot, restauration pendant un lot).
- [x] `.gitignore`, `docs/deployment/DATA_MAINTENANCE.md`, `docs/api/api-contracts-api.md`, `docs/architecture/refonte-scene-architecture.md`, `docs/guides/auteur/scene-et-vues.md`, README de la refonte § 13, `CLAUDE.md`.

**Acceptance Criteria:**
- R6: WHEN l'auteur ouvre « Versions de la scène », l'application shall lister les versions de la plus récente à la plus ancienne avec heure, auteur, origine et nombre de répliques.
- R6: WHEN l'auteur choisit une version, l'application shall lister les répliques ajoutées, retirées et modifiées depuis, et leurs différences mot à mot à l'ouverture d'une réplique modifiée.
- R6: WHEN l'auteur nomme une version, l'application shall afficher ce nom dans la liste.
- R6: WHEN une vraie scène de l'auteur est restaurée sur une copie, l'export Unity shall être identique à celui d'origine.

## Implementation Notes

- `configuration_service.py` n'a pas changé : le dossier `Versions/` se déduit de celui des dialogues (`scene_versions_dir`), comme frère.
- Supprimer une réponse seule ne garde pas de version « Avant une suppression » (réplique seulement) ; une réplique vide supprimée non plus.
- « 4 ISSUES » (un job par issue vide) compte comme un lot dès deux issues. `expand-tree` n'est pas traité comme un lot.
- L'origine en attente vit en mémoire : page fermée entre la marque et l'enregistrement qui suit, elle est perdue, et l'état relève alors des règles ordinaires.
- Le nombre de répliques est celui du classeur (`count_replies`, répliques écrites) des deux côtés.
- « Restaurer » est inactif quand rien n'a changé depuis la version. Les répliques ajoutées et retirées s'ouvrent aussi, en entier.
- Vraies scènes copiées (forgeron, Voknir, Plis d'ossements) : export JSON identique à l'octet après suppression puis restauration, comparé à la scène déjà enregistrée une fois par l'app. Comparé au fichier d'origine jamais réenregistré, restent les écarts de tout enregistrement ordinaire : réponses vides reçues avec `targetNode: END`, `targetNode` d'une réponse testée remis à `END`, ordre des clés.

## Plan Change Log

## Review Triage Log

| # | Constat | Verdict | Preuve | Route |
|---|---------|---------|--------|-------|
| 1 | `_keep_replaced_document` : une date illisible efface tout l'historique | high | `_recorded_stamp` rend `None` aussi pour un document existant (`ValueError`, `OSError`) ; `recorded is None` y vaut « document neuf » et appelle `delete_versions`. | patch |
| 2 | Restauration rejouée : seconde « Avant une restauration » de l'état restauré | low | Après réponse perdue puis 409, ou annuler puis rétablir, `before` = état restauré ≠ empreinte gardée : version en double. Correction directe qui retire le cas particulier. | patch |
| 3 | `RenameMechanicWindow.apply` : scène non revérifiée après l'attente | medium | `renameMechanicInStore` lit la scène ouverte au retour de l'enregistrement ; la fermeture de la fenêtre n'arrête pas la fonction. | patch |
| 4 | Lot de sélection posé dans un graphe quitté | medium | `stillOpen` et `leftDialogue` ne lisent pas `isGraphLeft` ; après l'attente, la pose n'est plus suivie d'aucun enregistrement. | patch |
| 5 | Marque d'origine jamais retirée quand rien n'est posé | medium | `keepVersionBefore` marque avant la revérification de la cible ; l'enregistrement suivant part en « lot ». | patch |
| 6 | `versionKept` posé sans savoir si la marque l'est | medium | Même cause que 5 : marque et pose ne sont pas dans la même tâche. | patch |
| 7 | Positions lues après coup si le layout arrive avant le document | low | Seulement à la fermeture de l'onglet (`earlyLayout`), dans la fenêtre d'autosave ; seules des positions diffèrent. Le corriger demanderait d'ordonner deux requêtes côté serveur. | rejeté |
| 8 | Lot local : parent sans pose rapporté « ok » | medium | `beforeApply` rend `null`, `generateFromNode` ne lève pas, `newNodes` compte les répliques déjà reliées. | patch |
| 9 | Scène actuelle : compte de répliques faux (constat de la session, copie du forgeron : 50 au lieu de 15) | medium | `s.nodes` contient les barres de test, dont `data.line` recopie le texte de la réponse. | patch |

## Design Notes

- **Fichiers** : `Assets/Versions/<id>.versions/index.json` (date, auteur, origine, nom, nombre de répliques, empreintes) et `<versionId>.json` (`{document, scene, layout}`). L'index en mémoire évite de relire les versions à chaque enregistrement.
- **Origine portée par le PUT** : le serveur ne sait pas distinguer une pose de lot d'une frappe ; une route « garder maintenant » ajouterait un aller-retour et une course. Le front enregistre d'abord ce qui attend, puis le PUT suivant porte `lot`, `rename` ou `restore`. Une reprise du même lot déjà entamé ne le porte plus.
- **Undo** : `GraphSnapshot` gagne une partie facultative (titre, fiche, cycles voulus), posée seulement par la restauration ; une étape ordinaire ne revient toujours pas sur un titre. Undo et redo la marquent modifiée, sinon un conflit reprendrait celle du serveur.
- **Différences côté front** : la version passe par la même conversion que la scène ouverte, sinon la normalisation du chargement paraîtrait comme un changement.

## Verification

Contraintes du poste : un seul pytest à la fois, sur tout le poste ; aucun appel LLM facturé (tout serveur lancé à la main avec `OPENAI_API_KEY=` et `MISTRAL_API_KEY=` vides) ; navigateur en headless seulement ; n'arrêter que ses propres processus ; ne modifier aucune scène d'origine ; ni commit ni push.

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_scene_version_service.py tests/api/test_documents_versions.py tests/api/test_guest_read_only.py tests/services/test_unity_export_golden.py` -- expected: vert
- `npm --prefix frontend run typecheck` et Vitest ciblé -- expected: zéro erreur
- `node scripts/e2e-dummy-llm.cjs e2e/scene-history.spec.ts` -- expected: vert, aucun appel facturé
- `npm run test:premerge` -- expected: vert

**Manual checks (if no CLI):**
- Copie d'une vraie scène : restaurer, exporter, comparer au fichier d'origine ; captures du tiroir comparées au board.
