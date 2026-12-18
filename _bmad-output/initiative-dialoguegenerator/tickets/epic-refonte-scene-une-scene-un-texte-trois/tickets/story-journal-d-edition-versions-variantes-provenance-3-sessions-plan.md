---
title: 'Journal d''édition — versions, variantes, provenance'
type: feature
ticket: '17'
created: '2026-12-18'
status: built
baseline_revision: 'fe25b888919cdf34bd40bebcfc7e999827dfeffc'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Versions.dc.html
  - docs/design/refonte-scene/Gestes.dc.html
  - docs/architecture/refonte-scene-architecture.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R13, R19

**Problem:** Les options `‹ n/N ›`, la provenance « généré » et les notes de relecture ignorées ne vivent qu'en mémoire de session (`writeSlotStore`, `sceneReviewStore`) : un rechargement les perd. Aucune version d'une réplique n'est gardée : une retouche, une régénération ou une réécriture écrase le texte sans retour possible au-delà de la pile d'annulation.

**Approach:** Un journal d'édition par dialogue (A12), artefact serveur à côté du layout (`GET/PUT /api/v1/documents/{id}/journal`, sa propre `revision` et son 409), jamais lu par l'export ; un store front qui y range versions, variantes, provenance et notes écartées, l'enregistre seul et le recharge à l'ouverture de la scène ; un tiroir Versions de 380 px (board `Versions`) qui montre chaque version en diff, la restaure sans rien perdre et liste les discussions de la réplique.

## Boundaries & Constraints

**Always:** La maquette `Versions.dc.html` prime : libellés, ordre (plus ancienne en haut, actuelle en bas), pastille « VERSIONS · n » à droite de l'en-tête du bloc (seulement si la réplique a des versions), tiroir « HISTORIQUE » / « Versions de la réplique », section « DISCUSSIONS · n », diff « DE HH:MM À LA VERSION ACTUELLE » avec « −n · +m MOTS » (composant `LineDiff` de 20.21), « Restaurer cette version » / « Version en cours », note « CTRL+Z ANNULE AUSSI LA DERNIÈRE MODIFICATION ». Un seul tiroir à la fois (Contexte, Lot, Discussion, Demander, Versions), fermés par l'ouvreur dans le même rendu. ÉCHAP ferme et rend le focus. Écrire le journal ne fait jamais monter la révision du document ni sa date de modification. Restaurer = une étape d'annulation et une nouvelle version « Restaurée » ; aucune version n'est supprimée. Sauvegarde automatique, aucun bouton Enregistrer. Raccourcis en CTRL.

**Never:** Exporter quoi que ce soit du journal (fixtures golden 20.1 inchangées). Retirer `regenerationHistory` / `lastGenerationInstructions` des nœuds ou de l'export (changerait les goldens). Notes d'intention (20.23). Tactile et téléphone (20.18) : pas de tiroir en `compact`. Supprimer ou renommer une version depuis l'UI. Provenance par plage colorée mot à mot (la règle reste « teinté jusqu'à la première retouche »). Écrire un nouvel appel LLM.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R19 | Lire | `GET …/journal`, fichier absent | `{journal: {entries: {}}, revision: 1}` | 404 seulement si le document n'existe pas |
| R19 | Écrire | `PUT` à la révision courante | révision + 1 ; révision et `updated_at` du document inchangés | révision périmée → 409 avec l'état serveur ; le front fusionne (union par `id` de version) et relance une fois |
| R19 | Invité / lecteur | `GET` | 200 (lecture) ; `PUT` → 403 `dialogue_access_denied` | le front n'écrit jamais en invité ni en lecture seule |
| R19 | Retouche | champ de la réplique ouvert, texte changé, sortie du champ | version « Retouchée » · « À LA MAIN · n MOTS » | texte identique à la sortie → aucune version |
| R13 | Génération | réplique reçue (emplacement, lot, ouverture) | version « Générée » · « MODÈLE · OPTION n SUR N · n MOTS » ; options et provenance au journal | — |
| R13 | Régénération | Variante / Réessayer / Régénérer arrive | version « Régénérée », consigne citée si non vide | — |
| R13 | Changer d'option | `‹ ›` tant que la réplique est À VALIDER | la version générée suit l'option affichée (rang, texte), pas de nouvelle version | — |
| R13 | Réécriture | proposition CTRL+K acceptée | version « Retouchée » (réécrite) | — |
| R19 | Restaurer | version ancienne sélectionnée, « Restaurer cette version » | réplique = son texte (une étape d'undo), nouvelle version « Restaurée » · « DEPUIS HH:MM » | bouton absent en invité / lecture seule |
| R13 | Rechargement | scène rouverte | options `‹ n/N ›`, teinte « généré », versions et notes écartées reviennent | journal illisible → scène ouverte sans journal, message mono dans le tiroir |
| R19 | Historique ancien | nœud avec `regenerationHistory` | une version « Régénérée » par entrée (heure, consigne), « TEXTE NON CONSERVÉ », ni diff ni restauration | — |
| R19 | > 20 versions | 21e version | les plus anciennes ne gardent que `{at, text}`, rangées sous « PLUS ANCIENNES · n » | — |
| R19 | Discussions | la réplique a des discussions (20.21) | « DISCUSSIONS · n », chaque ligne ouvre le tiroir Discussion | invité : section absente (aucun appel) |

</frozen-after-approval>

## Code Map

Back-end
- `api/routers/documents.py` -- `get_layout` (L442) / `put_layout` (L499), `_resolve_layout_base` (L224), `_raise_access_denied` (L86), 409 = `JSONResponse(409, LayoutGetResponse(...))` : recopier pour le journal ; `delete_document` (L786) passe le dossier du journal.
- `api/schemas/documents.py` L72-92 -- `LayoutGetResponse` / `PutLayoutRequest` / `PutLayoutResponse` (champ `revision`) : même forme avec `journal`.
- `services/document_persistence_service.py` -- `read_layout` (L638, `require_access`), `write_layout` (L665, `require_edit`, `_lock`, `_replace_file`, `_meta_bytes`, `_snapshot`) ; **ne pas** appeler `_repository.update_after_write` pour le journal ; `delete_document` (L721) supprime aussi le journal ; `scene_sheet_path` (L31-45) pour le chemin frère.
- `services/configuration_service.py` L366 `get_unity_layouts_path` -- ajouter `get_unity_journal_path()` (= dossier `Journal` frère).
- `api/routers/unity_dialogues.py` L771-782 -- autre appelant de `delete_document`.
- Tests : `tests/api/test_documents.py` (`TestGetLayout` L584, `TestPutLayout` L664), `tests/api/test_dialogues_rbac.py` (L96), `tests/services/test_unity_export_golden.py`.

Front
- `frontend/src/api/documents.ts` (`getLayout` :126, `putLayout` :138, `putKeepalive` :60), `types/documents.ts`.
- `frontend/src/store/slices/persistenceSlice.ts` -- `revisionConflictOf` (:448), `loadDialogueByDocumentId` (:724), `activeLoadSeq`, `canEditDocument` : modèle à suivre, sans toucher à `saveDialogue`.
- `frontend/src/store/writeSlotStore.ts` -- `ReplyOption` (:190), `ReplyOptions` (:215), `GeneratedProvenance` (:162), `generatedKey` (:325) ; points d'arrivée `settleCreated` (:755) et `applyVariant` (:809) ; `showIndex` (:1260), `keepOption` (:1613), `rejectReply` (:1685), `forgetReply` (:1722) ; modèle lu au lancement (`createJob` :1134, `buildOpeningRequest` :614, `useLLMStore`).
- `frontend/src/components/scene/DialogueLineField.tsx` (:44, `onEditingChange` :72) et `useInSituEditing.ts` -- entrée / sortie du champ de la réplique.
- `frontend/src/store/rewriteStore.ts` `writeAcceptance` (:130) -- acceptation d'une réécriture.
- `frontend/src/store/sceneReviewStore.ts` `ignore` (:192), `visibleReviewNotes` ; `api/sceneReview.ts` (`kind`, `node_id`, `field`, `choice_id`, `excerpt`).
- `frontend/src/store/slices/nodeSlice.ts` `showNodeContent` (:989), `commitNodeText` (`components/scene/nodeTextField.ts:15`), `runAsSingleUndoStep` (`undoSlice.ts:142`).
- `frontend/src/components/shared/LineDiff.tsx`, `utils/wordDiff.ts` (`lineDiffCounts`), `utils/sceneWordCount.ts` (`countWords`).
- `frontend/src/components/scene/discussion/` -- `discussionParts.tsx` (`DrawerFrame`, `DrawerHeader`, `DrawerBody`), `discussionAccess.ts` (`openDiscussion`, `useDiscussionAccess`), `store/discussionStore.ts` (`discussions`, `loadDiscussions`).
- `frontend/src/components/scene/shell/SceneShell.tsx` -- tiroirs (:449, :497-525, :836-840), palette (:634).
- `frontend/src/components/scene/script/ScriptBlock.tsx` (:297, `ScriptSpeakerHeader`), `components/graph/NodeContextMenu.tsx` (Régénérer :177), `GraphCanvas.tsx` (:1322).
- Tests à imiter : `DiscussionDrawer.test.tsx`, `discussionStore.test.ts`, `writeSlotStore.options.test.ts`, `persistenceSlice.revisionConflict.test.ts`, `e2e/scene-discussion.spec.ts` + `e2e/helpers/discussion.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `services/configuration_service.py`, `services/document_persistence_service.py` -- `get_unity_journal_path`, `read_edit_journal` / `write_edit_journal` (`Journal/{id}.journal.json` + `.journal.meta`, même verrou, révision propre, `require_access` / `require_edit`, sans `update_after_write`) ; suppression avec le document -- artefact distinct comme le layout.
- [x] `api/schemas/documents.py`, `api/routers/documents.py`, `api/routers/unity_dialogues.py` -- `GET/PUT /documents/{id}/journal` ; contenu validé (objet `entries`, taille bornée à 2 Mo → 413) ; suppression passe le dossier.
- [x] `tests/api/test_documents_edit_journal.py`, `tests/api/test_dialogues_rbac.py` -- 200, absent = révision 1, 409 avec état serveur, révision et `updated_at` du document inchangés, 403 lecteur/invité en écriture, suppression ; golden : un journal présent ne change aucune sortie.
- [x] `frontend/src/api/editJournal.ts`, `types/editJournal.ts` -- client et types (`EditJournal`, `JournalVersion`, …).
- [x] `frontend/src/utils/editJournalModel.ts` -- fonctions pures : ajouter une version (dédoublonne le texte identique à la dernière, résume au-delà de 20), fusion de deux journaux (409), migration de `regenerationHistory`, libellés de méta.
- [x] `frontend/src/store/editJournalStore.ts` -- chargé avec la scène (`dialogueId`, ordre des chargements), écrit 800 ms après la dernière modification, à `pagehide` (keepalive) et au changement de dialogue ; 409 → fusion + une relance ; invité / lecture seule : jamais de `PUT`.
- [x] `writeSlotStore.ts` -- versions à l'arrivée (`settleCreated`, `applyVariant`), suivi de l'option affichée (`showIndex`), modèle gardé avec la génération ; options et provenance recopiées au journal et réhydratées au chargement.
- [x] `DialogueLineField.tsx`, `rewriteStore.ts` -- version « Retouchée » à la sortie du champ si le texte a changé, et à l'acceptation d'une réécriture.
- [x] `sceneReviewStore.ts` -- « ignorer » écrit `{rule, nodeId, field, choiceId, span}` au journal ; une note qui y correspond n'est plus montrée.
- [x] `frontend/src/components/scene/versions/` -- `VersionsDrawer.tsx`, `VersionsButton.tsx`, `versionsLabels.ts` ; `store/versionsDrawerStore.ts` (nœud ouvert, `drawerAllowed`).
- [x] `ScriptBlock.tsx`, `NodeContextMenu.tsx`, `GraphCanvas.tsx`, `SceneShell.tsx` -- pastille, entrée « Versions » du menu de la carte, montage et exclusivité, commande de palette « Versions de la réplique ».
- [x] Vitest : modèle, store (chargement, 409, invité), `VersionsDrawer.test.tsx` (liste, diff, restaurer, lecture seule, résumé, discussions, historique ancien), arrivées et retouche, notes écartées, exclusivité dans `SceneShell.test.tsx`.
- [x] `e2e/scene-versions.spec.ts` -- retoucher une réplique, recharger, ouvrir Versions, restaurer, relire par GET (document et journal).
- [x] `docs/architecture/refonte-scene-architecture.md` (A12 : chemin réel, forme de la provenance), `docs/design/refonte-scene/README.md` § 13, `docs/api/api-contracts-api.md`, `CLAUDE.md` (Faits techniques).

**Acceptance Criteria:**
- R19: WHEN le journal est écrit, the system shall laisser inchangés la révision du document, sa date de modification et chaque sortie d'export golden.
- R19: WHEN l'auteur restaure une version, the system shall poser son texte en une étape d'annulation et ajouter une version « Restaurée » sans en retirer aucune.
- R13: WHEN la scène est rouverte dans une nouvelle session, the system shall rendre les options `‹ n/N ›`, la teinte « généré » intacte et les versions de chaque réplique.
- R19: WHEN un tiroir Contexte, Lot, Discussion ou Demander s'ouvre, the system shall fermer Versions, et inversement.

## Design Notes

- **Nom** : « journal » est déjà pris côté front (journal local de reprise, 20.28). Code front : `editJournal*` ; URL et dossier serveur : `journal` (A12).
- **Forme** : `{entries: {nodeId: {versions, variants, provenance, dismissed}}}`. `versions[]` : `{id, at, by: 'llm'|'auteur', kind: 'generee'|'retouchee'|'regeneree'|'restauree', model?, instruction?, optionRank?, optionCount?, restoredFrom?, text, legacy?}` ; au-delà de 20, `summarized[]` `{at, text}`. `variants` = l'instantané `ReplyOptions` (options + `shown`) ; `provenance` = `GeneratedProvenance` (texte reçu) : la teinte « intacte » se recalcule comme aujourd'hui. Écart assumé à la forme par plages d'A12 : le texte reçu suffit à la règle de la maquette et permet de dériver des plages plus tard.
- **Option affichée** : tant que la réplique a des options, la dernière version « Générée/Régénérée » suit l'option montrée (rang, texte) au lieu d'en créer une par clic `‹ ›`.
- **`regenerationHistory`** : entrées sans texte ; reprises à la lecture (jamais réécrites dans le nœud) en versions `legacy` : heure, consigne, « TEXTE NON CONSERVÉ », non sélectionnables pour le diff.
- **États absents de la maquette** : invité / lecteur → tiroir lisible, pied « LECTURE SEULE » sans bouton ; chargement → « CHARGEMENT DES VERSIONS… » ; échec → « VERSIONS INDISPONIBLES · RÉESSAYER ». Mono, comme les autres tiroirs.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_documents_edit_journal.py tests/api/test_documents.py tests/api/test_dialogues_rbac.py tests/services/test_unity_export_golden.py -q` -- expected: vert
- `cd frontend && npx vitest run src/utils/editJournalModel.test.ts src/store/editJournalStore.test.ts src/components/scene/versions src/store/writeSlotStore.options.test.ts src/components/scene/shell/SceneShell.test.tsx src/__tests__/unityExport.golden.test.ts --reporter=dot` -- expected: vert
- `OPENAI_API_KEY= E2E_API_PORT=4253 E2E_WEB_PORT=3010 npx playwright test e2e/scene-versions.spec.ts` -- expected: vert. Jamais sur les ports 3000 / 4243 (app de l'auteur, que `reuseExistingServer` réutiliserait) ; `OPENAI_API_KEY` vidée (le worktree hérite du `.env` principal). Jamais deux pytest à la fois sur le poste.
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur
- `npm run test:premerge` -- expected: vert

## Implementation Notes

- Avant le codage (session) : `frontend/vite.config.ts` lit `VITE_DEV_PORT` et `VITE_API_PROXY_TARGET`, `playwright.config.ts` lit `E2E_API_PORT` / `E2E_WEB_PORT` (et pose `API_BASE`) ; défauts inchangés (3000 / 4243). Sert à lancer les e2e d'un worktree sans réutiliser l'app de l'auteur.
- Serveur : `Journal/<id>.journal.json` + `.journal.meta` (`ConfigurationService.get_unity_journal_path`), existence du document vérifiée avant les droits (GET d'un document absent = 404, pas 403), 413 `edit_journal_too_large` au-delà de 2 Mio, journal supprimé avec le document (deux routes de suppression).
- Version `originale` ajoutée au modèle (« Texte d'origine », « AVANT LE JOURNAL ») : texte d'avant la première version journalisée d'une réplique écrite avant le journal ; sans elle, la première retouche ou régénération perdait le texte de départ (aucune version à restaurer).
- Rangée synthétique « Version actuelle · TEXTE DE LA RÉPLIQUE » quand la réplique diffère de sa dernière version (retouche encore ouverte, édition hors journal, ou seulement des entrées `regenerationHistory`).
- Les versions ne portent que `line` (la maquette ne compare que la réplique). Une variante arrivée scène fermée ne crée pas de version : options et provenance sont recopiées au journal à la réouverture.
- Notes écartées : `rule` = `kind` de la note de relecture (`quality`, `language`…), filtrées par passage exact (`span`) et emplacement.
- Section DISCUSSIONS : écrivain seulement (le lecteur ne liste pas les discussions, comme le tiroir Discussion).
- CTRL+K accepté partiellement (CTRL+→ sans aller au bout) : la version « Retouchée » naît à la sortie du champ, pas à chaque fragment.

## Plan Change Log

## Review Triage Log

Passe `quick` (itération 0), 11 constats. Correctifs appliqués par la session (l'implémenteur n'était plus joignable après la compaction), chacun avec son test de régression.

| # | Constat | Verdict | Route | Suite |
|---|---|---|---|---|
| 1 | Restaurer vers le texte de la dernière version (après un undo) : la version « Restaurée » était avalée par la déduplication et le texte courant, jamais consigné, était perdu | medium | patch | `recordVersion(…, { restore: true })` consigne d'abord le texte courant non consigné (« Retouchée »), puis ajoute toujours « Restaurée » (`appendVersion` `allowRepeat`) ; test `editJournalStore.test.ts` « après un undo… » |
| 2 | Le keepalive du journal, inscrit à l'import, partait avant celui du document et pouvait lui prendre le quota de 64 Kio partagé (la réplique retombait sur axios, annulé au déchargement) | high | patch | à `pagehide`, le journal ne part en keepalive que si le document n'a rien à enregistrer ; envoi immédiat à `visibilitychange: hidden` ; test « page quittée » |
| 3 | Journal > 2 Mio : 413, chaque modification suivante échoue en silence | low | reject | hors usage courant (20 versions par réplique, 4 options) ; le corriger ajoute un état d'erreur et un signal, plus qu'une correction directe |
| 4 | Fichier de journal corrompu : GET et chaque PUT en 500, le journal ne se réparait jamais | medium | patch | `_read_edit_journal_unlocked` : illisible ⇒ vide à la révision du `.meta`, journalisé ; la prochaine écriture le remplace ; test `test_unreadable_journal_starts_empty_and_can_be_rewritten` |
| 5 | Une arrivée de lot citait le modèle du réglage courant, pas celui du lot | low | patch | `LotArrival.model` = `job.model_id`, passé à `settleCreated` ; test `sceneLotStore.test.ts` |
| 6 | CTRL+K partiel en revue en série (sans champ) ne crée aucune version | maybe-false | reject | vérifié : une acceptation partielle est toujours défaite (ÉCHAP = `refuse`, `close`) sauf si l'auteur écrit ensuite, ce qui passe par un champ qui consigne sa retouche |
| 7 | CTRL+K pendant la saisie : la version « d'origine » prenait le texte à moitié tapé | medium | patch | registre `beginLineEdit` / `endLineEdit` / `lineEditStartText` (texte à l'ouverture du champ) lu par `recordAcceptedRewrite` ; test `rewriteStore.test.ts` |
| 8 | Méta de la version actuelle : « RETOUCHÉE · À LA MAIN » au lieu de « RETOUCHÉE À LA MAIN » (maquette, `Versions.dc.html` l. 489) | low | patch | séparateur retiré ; tests et e2e alignés |
| 9 | En-tête du tiroir « n VERSIONS » comptait la rangée « TEXTE DE LA RÉPLIQUE », pas la pastille | low | patch | l'en-tête lit `recorded`, comme la pastille ; assertion ajoutée |
| 10 | Une retouche refermée après un changement de dialogue (même id de nœud) s'écrivait dans le journal de l'autre dialogue | low | patch | le dialogue d'ouverture est gardé avec le texte ; `recordLineRetouche({ dialogueId })` ne consigne que dans celui-là ; test « champ refermé après un changement de dialogue » |
| 11 | Code mort : `editJournalDialogueOf`, `VERSIONS_LABELS.diffCounts`, `contextMenu` non lu | low | patch | les deux premiers retirés ; le menu de la carte lit `VERSIONS_LABELS.contextMenu` |
