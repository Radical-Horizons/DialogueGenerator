---
title: Story 20.28 — Reprise du journal après plantage
type: feature
ticket: 28
created: '2026-12-03'
status: done
baseline_revision: 0f18ce79a001b60b624e21f7410131bfbf73fec1
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/.claude/rules/graph_editor.md'
- '{project-root}/.claude/rules/frontend_testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Le journal IndexedDB (ADR-006, `utils/graphJournal.ts`) est écrit à chaque modification (lecture + réécriture du graphe entier) mais jamais relu : une saisie non acquittée meurt avec l'onglet, et « HORS LIGNE — MODIFICATIONS GARDÉES » (18.8) ment dès que le navigateur plante ou se ferme.

**Approach:** Le journal garde, une fois par enregistrement, exactement ce que l'autosave envoie (document, fiche, disposition) avec la révision d'où il part ; l'acquittement l'efface. À l'ouverture d'une scène, un journal différent du serveur est proposé à la reprise (bandeau, jamais en silence) ; reprendre = modification ordinaire annulable que l'autosave enregistre.

## Boundaries & Constraints

**Always:**
- Une seule fonction construit le contenu enregistré (`buildSavePayload`) : le PUT et le journal en partent tous deux ; l'égalité journal/serveur se juge en passant l'état fraîchement chargé dans cette même fonction.
- Au plus **une** écriture du contenu par appel de `saveDialogue` (avant le PUT) ; aucune écriture dans `markDirty`. L'acquittement supprime l'entrée sans la relire, seulement si aucune écriture plus récente n'est passée (`seq`).
- Invité ou document en lecture seule (`canEditDocument === false`) : ni écriture ni proposition.
- Conflit (révision serveur > `baseRevision` et contenu différent) : le bandeau le dit ; « Reprendre » remplace alors la version du serveur, comme un 409 de l'autosave, seulement sur ce clic.
- IndexedDB indisponible (ouverture ou écriture refusée, quota) : un toast une fois par session ; l'indicateur hors ligne passe à `HORS LIGNE — NON ENREGISTRÉ`, détail « restent dans cet onglet tant qu'il est ouvert ».
- Libellés et styles : charte Scène (mono capitales, carte `raised` du board `Etats` 04, un seul bouton bleu = « Reprendre »).

**Never:**
- Pas de reprise ni de rejet automatique d'un journal différent du serveur.
- Pas de journal d'édition A12 (autre objet), pas de nouvel endpoint, aucune modification backend.
- Pas de second écrivain du graphe : la reprise passe par une action du store (`_pushUndoSnapshot` puis `set` puis `markDirty`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Plantage simple | journal `baseRevision` = révision serveur, contenu différent | bandeau « MODIFICATIONS NON ENREGISTRÉES RETROUVÉES · hh:mm » : Reprendre / Écarter | — |
| Reprendre | clic Reprendre | graphe, fiche, flags, titre du journal appliqués ; CTRL+Z rend le graphe du serveur ; autosave PUT sur la révision serveur | échec PUT : chemin autosave habituel |
| Écarter | clic Écarter | entrée supprimée, rien ne change | — |
| Déjà acquitté | journal identique à l'état serveur (quelle que soit la révision) | rien proposé, entrée supprimée | — |
| Conflit | révision serveur > `baseRevision`, contenu différent | bandeau + ligne « MODIFIÉ AILLEURS DEPUIS · REPRENDRE REMPLACE CETTE VERSION » | — |
| Invité / lecture seule | ouverture | rien lu, rien écrit, rien proposé | — |
| IndexedDB absent | `indexedDB` indéfini ou `put` en erreur | toast unique, indicateur `HORS LIGNE — NON ENREGISTRÉ` | journal désactivé pour la session |
| Rafale | 30 frappes puis un enregistrement (Voknir, 48 répliques) | 0 écriture pendant la frappe, 1 écriture au `saveDialogue` | — |

</frozen-after-approval>

## Code Map

- `frontend/src/utils/graphJournal.ts` -- réécrire : entrée `{documentId, seq, baseRevision, savedAt, document, scene, layout, flagBindings}` ; `writeJournalEntry`, `acknowledgeJournal(documentId, seq)`, `readJournalEntry`, `discardJournal` ; connexion IDB mise en cache, file d'écritures sérialisée, `seq` écrit gardé en mémoire ; `journalAvailability` (zustand minuscule ou getter + abonné) passé à faux au premier échec. Supprimer `snapshot`/`pending`/`setPending`/`acknowledgeSnapshot` (aucun lecteur).
- `frontend/src/utils/quietWork.ts` -- retirer `queueJournalPending`/`queueJournalAck` et la file journal ; garder `createQuietTask`, `QUIET_WORK_DELAY_MS`.
- `frontend/src/store/slices/persistenceSlice.ts` -- extraire `buildSavePayload(state)` (doc l. 600-622, layout l. 623-629, titre, bindings, fiche) ; `performSave` écrit le journal avant `documentPut` (hors invité / lecture seule) et acquitte après succès (remplace l. 735-770) ; `loadDialogueByDocumentId` lance `checkJournalRecovery` après `applyLoadResult` (non bloquant) ; actions `resumeJournal()` / `discardJournalRecovery()`.
- `frontend/src/store/slices/uiSlice.ts` (l. 315-335) -- `markDirty` n'écrit plus le journal.
- `frontend/src/store/types/graphState.ts` -- `journalRecovery: { documentId, entry, conflict, serverRevision } | null` (remis à null par `applyLoadResult`/`resetGraph`) + signatures des deux actions.
- `frontend/src/components/graph/JournalRecoveryBanner.tsx` (nouveau) -- `role="status"`, ancré en bas du graphe comme `Etats` 04 ; monté dans `GraphEditor.tsx` (couvre la scène et l'ancienne route).
- `frontend/src/utils/graphSaveStatus.ts` -- entrée `journalAvailable` ; libellé/détail hors ligne selon elle. Appelants : `GraphToolbarStatusRow.tsx:181`, `GraphSaveStatusAnnouncer.tsx:46`.
- `frontend/src/hooks/useDialogueLoader.ts` -- toast unique « Ce navigateur ne garde pas de copie locale… » quand la disponibilité passe à faux.
- Tests qui mockent `../utils/graphJournal` (≈ 12 fichiers, `grep -rl "graphJournal" frontend/src`) -- adapter les fabriques au nouvel export.
- Réutiliser : `documentToGraph`, `normalizeGraphForLoad`, `splitScene`, `parseBindingsFromDocument` (déjà dans `persistenceSlice.ts`) pour projeter le journal ; fixture `tests/fixtures/unity_dialogues/inputs/voknir-atelier-cartographe.json`.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/package.json` -- `fake-indexeddb` en devDependency -- tests réels d'IndexedDB.
- [x] `frontend/src/utils/graphJournal.ts` + `quietWork.ts` -- nouvelle API, cache de connexion, disponibilité -- AC 1, 5, 7.
- [x] `frontend/src/store/slices/persistenceSlice.ts`, `uiSlice.ts`, `types/graphState.ts` -- builder partagé, écriture par enregistrement, contrôle à l'ouverture, reprendre/écarter -- AC 1-6.
- [x] `frontend/src/components/graph/JournalRecoveryBanner.tsx`, `GraphEditor.tsx` -- bandeau.
- [x] `frontend/src/utils/graphSaveStatus.ts`, `GraphToolbarStatusRow.tsx`, `GraphSaveStatusAnnouncer.tsx`, `useDialogueLoader.ts` -- indisponibilité.
- [x] Tests : `utils/graphJournal.test.ts` (fake-indexeddb), `__tests__/journalRecovery.test.ts` (plantage → réouverture → reprise/écart/conflit/identique/invité, undo), test d'inventaire (le corps du PUT et l'entrée journal du même enregistrement sont égaux, champ par champ), test de rafale Voknir, `graphSaveStatus.test.ts`, `JournalRecoveryBanner.test.tsx`.

**Acceptance Criteria:**
- Given un journal plus récent que le serveur, when l'auteur rouvre la scène, then le bandeau propose Reprendre ou Écarter, et rien ne change avant son choix.
- Given « Reprendre », when l'auteur fait CTRL+Z, then le graphe revient à la version du serveur ; sans CTRL+Z, l'autosave enregistre la reprise (indicateur ENREGISTRÉ).
- Given un champ ajouté au PUT, then le test d'inventaire échoue tant que le journal ne le garde pas.
- Given le backend coupé, when l'auteur tape, ferme l'onglet, relance le backend et rouvre la scène, then le bandeau apparaît et la reprise restaure la saisie (preuve dans le navigateur intégré).

## Implementation Notes

- `graphJournal.ts` réécrit (base v2, store `entries`, l'ancien `documents` supprimé à la mise à niveau) : connexion en cache, file sérialisée, `lastWrittenSeq` en mémoire ; `useJournalAvailability` passe à faux au premier refus et coupe le journal pour la session. `resetGraphJournalForTests` exporté pour les tests.
- `persistenceSlice.ts` : `buildSavePayload` (PUT, journal et comparaison à l'ouverture) et `projectStoredDialogue` (projection du chargement, réutilisée par `resumeJournal`). L'acquittement attend que document **et** layout soient acquittés.
- `markDirty` n'écrit plus rien ; la file journal de `quietWork.ts` est retirée.
- Bandeau `JournalRecoveryBanner` monté dans `GraphEditor.tsx` (scène et ancienne route).
- 13 fichiers de test qui simulaient `graphJournal` adaptés ; `textCards.fluidity.test.tsx` perd les deux tests de la file supprimée.
- Mesure Voknir (`voknir-atelier-cartographe.json`) : 30 modifications → 0 écriture ; un `saveDialogue` → 1 écriture (`journalRecovery.test.ts`).
- Vérifié par l'implémenteur : Vitest ciblé 29 fichiers / 287 tests verts, typecheck et lint à zéro, `npm run test:premerge` vert (pytest 2924, Vitest 2609), parcours navigateur (coupure des PUT dans la page, rechargement, bandeau, Reprendre, ENREGISTRÉ, CTRL+Z).

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Suite |
|---|---|---|---|---|
| 1 | blind, edge E4/E5/E13 | Une saisie avant le choix réécrit puis efface l'entrée retrouvée ; Écarter peut effacer une entrée plus récente | medium — `performSave` écrit et acquitte sans regarder `journalRecovery` | patch : ni écriture ni acquittement tant que la reprise attend |
| 2 | blind, edge E2 | Document acquitté, layout non : faux « MODIFIÉ AILLEURS » | medium — `conflict` ne regarde que la révision | patch : conflit seulement si document, fiche ou flags diffèrent |
| 3 | edge E1/E14 | Reprendre applique fiche, titre, flags non touchés par la saisie perdue et écrase une version serveur plus récente | medium — `resumeJournal` les applique toujours ; l'autosave, lui, garde ceux du serveur sur 409 | patch : drapeaux sale dans l'entrée, n'appliquer que ceux-là |
| 4 | blind, edge E7 | `onblocked` rejette et la promesse rejetée reste en cache : journal coupé pour la session | low — réel pendant la montée de version v1 → v2 avec un vieil onglet ouvert ; correction = suppression | patch |
| 5 | blind | Boutons 28 px sous la règle des cibles tactiles ; `role="status"` autour de boutons | low — `responsive_frontend.md` demande ≥ 44 px sous 1024 | patch |
| 6 | verification-gap 1 | Aucun test de reprise de la fiche, du titre, des flags | gap | patch (avec 3) |
| 7 | verification-gap 2, blind | Toast « pas de copie locale » sans test, verrou non réinitialisable | gap | patch |
| 8 | verification-gap 3, blind | Bandeau non vérifié monté dans `GraphEditor` | gap | patch |
| 9 | blind, edge E6 | Deux onglets sur la même scène : l'acquittement de l'un efface l'entrée de l'autre | low — exige deux onglets et un plantage ; correction = identifiant d'onglet | rejeté (low, complexité) |
| 10 | blind | Entrée non liée à l'utilisateur (poste partagé) | low — l'autre utilisateur a déjà le droit d'éditer le document et choisit | différé |
| 11 | blind, edge E10 | L'écriture IndexedDB n'est pas attendue avant le PUT ; au déchargement elle peut ne pas aboutir | low — ordre garanti par la file ; best effort au déchargement | rejeté |
| 12 | blind, edge E3 | Un 4xx définitif laisse l'entrée proposée à chaque ouverture | false — c'est le contenu que le serveur n'a pas pris : le garder est voulu (« rien ne se perd ») | rejeté |
| 13 | blind | CTRL+Z ne défait pas fiche ni flags | false — choix écrit dans la spec (Design Notes), comme pour leurs propres modifications | rejeté |
| 14 | blind | Bandeau absent hors `GraphEditor` | false — aucune autre vue n'écrit le graphe (Script pas encore livré) | rejeté |
| 15 | blind | ADR-006 et `CLAUDE.md` non mis à jour | low — fichiers de contexte agent | différé (fait `CLAUDE.md` ajouté à la livraison) |
| 16 | blind | Mock `graphJournal` recopié dans 12 fichiers | low — duplication de test sans défaut | rejeté |
| 17 | blind | Lecture différée comparée à l'état du chargement | low — la lecture attend une file vide à l'ouverture | rejeté |
| 18 | blind | Store v1 supprimé sans lecture | false — jamais relu (constat de la story) | rejeté |
| 19 | edge E8 | `versionchange` pendant une opération coupe le journal | low — seulement à une montée de version concurrente | rejeté |
| 20 | edge E9 | Utilisateur nul pendant l'amorçage invité | maybe-false — vérifier si un document peut se charger avant la session invitée ; `can_edit` serveur faux pour un invité | rejeté (low si vrai) |
| 21 | edge E11 | `NaN` jamais égal | false — JSON ne porte pas `NaN` | rejeté |
| 22 | edge E12 | Entrée plus ancienne que le serveur proposée | false — c'est le cas conflit de la matrice | rejeté |

## Design Notes

- `seq` = `clientSeq` de l'instantané enregistré ; l'acquittement ne supprime que si `lastWrittenSeq[documentId] ≤ seq`, sur la même file sérialisée que les écritures : une sauvegarde plus récente déjà journalisée survit à l'acquittement d'une plus ancienne.
- L'annulation couvre nœuds, arêtes, document, disposition (snapshot d'undo existant) ; fiche, flags et titre suivent la règle actuelle (leurs propres modifications ne s'annulent pas non plus).
- Plusieurs onglets sur la même scène partagent l'entrée : le dernier qui enregistre l'emporte, comme sur le serveur.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/graphJournal.test.ts src/__tests__/journalRecovery.test.ts src/utils/graphSaveStatus.test.ts --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- zéro erreur
- `npm run test:premerge` -- vert

**Manual checks (if no CLI):**
- Navigateur intégré (`dialogue-generator-dev-sans-llm`) : saisie backend coupé, rechargement, backend relancé, bandeau, Reprendre, ENREGISTRÉ.

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** retrouver ce que j'ai écrit quand le navigateur plante ou se ferme avant
l'enregistrement, **afin que** « HORS LIGNE — MODIFICATIONS GARDÉES » (18.8) dise vrai au-delà de l'onglet ouvert.

Ajoutée le 2026-12-03 (décision de l'auteur), avant 20.25. Reprend deux reports de `deferred-work.md` : le journal
IndexedDB (ADR-006, `frontend/src/utils/graphJournal.ts`) n'est relu par aucun code de production — `readDocument`
n'a pas d'appelant —, et chaque modification y relit puis réécrit tout le graphe.

- **Given** un document dont le journal garde un `pending` plus récent que la révision du serveur (plantage, fermeture
  hors ligne), **When** l'auteur rouvre la scène, **Then** l'app le dit et propose de reprendre ces modifications ou de
  les écarter — jamais de reprise ni de rejet en silence ; reprendre les applique comme une modification ordinaire
  (annulable, enregistrée par l'autosave), écarter vide le `pending`.
- **Given** un `pending` identique à l'état du serveur, ou déjà acquitté, **Then** rien n'est proposé et il est vidé.
- **Given** un serveur modifié ailleurs depuis le `pending` (révision plus récente que celle d'où il part), **Then** la
  reprise ne l'écrase pas en silence : l'auteur voit le conflit et choisit, comme pour un 409 de l'autosave.
- **Given** ce que l'autosave enregistre (nœuds, arêtes, fiche de scène, flags du dialogue), **Then** le journal en
  garde autant ; un champ enregistré mais absent du journal est une perte, couverte par un test d'inventaire.
- **Given** une rafale de frappes, **Then** le journal n'est pas relu ni réécrit en entier à chaque modification : une
  écriture par lot d'autosave au plus, mesurée sur Voknir (48 répliques).
- **Given** un invité ou un document en lecture seule, **Then** rien n'est journalisé ni proposé.
- **Given** IndexedDB indisponible (navigation privée, quota), **Then** l'app le dit une fois et l'indicateur 18.8
  n'annonce plus « MODIFICATIONS GARDÉES » hors ligne.
- Tests : Vitest (`fake-indexeddb` si absent du dépôt), dont un scénario plantage → réouverture → reprise ; preuve dans
  le navigateur intégré en coupant le backend.
