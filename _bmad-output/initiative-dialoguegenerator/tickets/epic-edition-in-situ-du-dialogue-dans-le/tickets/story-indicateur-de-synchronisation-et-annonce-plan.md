---
title: 18.8 — Indicateur d'enregistrement honnête et annonce au lecteur d'écran (UX-DR4)
type: feature
ticket: 8
created: '2026-12-03'
status: done
baseline_revision: 9e8b94ac5b49139247bf204b0a34151ce1c881a5
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/.claude/rules/graph_editor.md'
- '{project-root}/.claude/rules/frontend_testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'indicateur du graphe (`GraphSaveStatusIndicator`) existe mais ment ou se tait : entre une frappe et l'envoi il affiche « NON ENREGISTRÉ » alors que l'enregistrement part seul ; une coupure réseau s'affiche en « ERREUR SAVE » (le store ne pose jamais `offline`) ; un échec de validation sans message retombe sur « NON ENREGISTRÉ » ; en barre étroite on ne voit qu'une pastille ; et rien n'est annoncé au lecteur d'écran.

**Approach:** Un dérivé pur (état de synchro → `saved | saving | offline | error` + libellé) alimente **le même composant**, en large comme en étroit, avec les libellés et pastilles du board `Gestes` (01). Le store distingue une coupure réseau (`offline`) d'une erreur HTTP. Une région `status` invisible annonce les changements d'état informatifs une fois stabilisés, et une région `alert` annonce l'erreur.

## Boundaries & Constraints

**Always:** libellés mono capitales du board `Gestes` : `ENREGISTREMENT…` (pastille accent pulsée, aucun compteur), `ENREGISTRÉ · hh:mm` (pastille validé ; `ENREGISTRÉ` seul tant qu'aucun enregistrement n'a eu lieu), `HORS LIGNE — MODIFICATIONS GARDÉES` (pastille et texte « à valider », `theme.state.pending`). Erreur : `ÉCHEC D'ENREGISTREMENT` en couleur d'erreur, message serveur en `title` et dans l'annonce. État jamais porté par la seule couleur. Annonces en français, sans répéter un état déjà annoncé ; `polite` après 1,5 s de stabilité, erreur immédiate en `role="alert"`. `prefers-reduced-motion` : pas de pulsation.

**Never:** aucun bouton « Enregistrer » ni « Synchroniser maintenant » ; aucun second indicateur ; pas de changement de la logique d'autosave, de relance (3 s pour le transitoire) ni du 409 ; pas de relecture du journal IndexedDB au rechargement (reportée, voir Design Notes) ; `SaveStatusIndicator` partagé (page Générer) inchangé ; mode invité / lecture seule hors périmètre (20.10).

## I/O & Edge-Case Matrix

| Scénario | État | Affichage | Annonce |
|---|---|---|---|
| Repos après chargement | synced, rien en attente, `lastSavedAt` null | `ENREGISTRÉ` | aucune |
| Frappe puis envoi | `hasUnsavedChanges` ou `isSaving` | `ENREGISTREMENT…` | aucune tant que l'état ne s'est pas stabilisé |
| Acquittement | synced, `lastSavedAt` posé | `ENREGISTRÉ · 11:24` | « Enregistré à 11:24 » seulement si l'état annoncé avant était hors ligne ou erreur |
| Réseau coupé (pas de réponse HTTP) ou `navigator.onLine` faux | `offline` | `HORS LIGNE — MODIFICATIONS GARDÉES` | polite après 1,5 s |
| 4xx / 5xx / 409 non résolu / document supprimé / validation | `error` | `ÉCHEC D'ENREGISTREMENT` (+ `title`) | alert immédiate, avec le message |
| Retour réseau | relance auto → synced | `ENREGISTRÉ · hh:mm` | « Enregistré à hh:mm » |

</frozen-after-approval>

## Code Map

- `frontend/src/components/graph/GraphToolbarStatusRow.tsx:156-254` -- `GraphSaveStatusIndicator` : libellés `MONO_SAVE_LABELS`, variante étroite = `SaveStatusIndicator` en pastille seule (à remplacer par le libellé mono).
- `frontend/src/store/slices/persistenceSlice.ts:560-800` -- `saveDialogue` : pose `syncStatus` ; `catch` final (~l. 772) met tout en `error`.
- `frontend/src/store/types/graphState.ts:64-73` -- `syncStatus: 'synced' | 'offline' | 'error'` déjà typé.
- `frontend/src/hooks/useDialogueLoader.ts:29,64-71` -- `TRANSIENT_ERROR_CODES`, `isTransientSaveError` : la partie « pas de réponse HTTP » se factorise dans un util partagé.
- `frontend/src/components/graph/GraphHistoryAnnouncer.tsx` + `GraphEditor.tsx:440` -- modèle de région invisible (`visuallyHidden`, clé par annonce) et point de montage.
- `frontend/src/__tests__/GraphEditorHeader.saveStatusMount.test.tsx` -- le cas étroit attend `SaveStatusIndicator` monté une fois : à migrer vers un seul `graph-save-status-mono`.
- `docs/design/refonte-scene/Gestes.dc.html:26-43` -- valeurs exactes (10,5 px, `0.05em`, pastille 6 px, gap 7 px).

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/utils/graphSaveStatus.ts` (nouveau) -- `isNetworkSaveError(err)` (pas de `response.status` et `TypeError` ou code réseau) ; `deriveGraphSaveStatus({syncStatus, isSaving, hasUnsavedChanges, lastSavedAt, lastSaveError, online})` → `{kind, label, detail}` ; `saveStatusAnnouncement(kind, …)` -- une seule table de libellés.
- [x] `frontend/src/hooks/useDialogueLoader.ts` -- `isTransientSaveError` réutilise `isNetworkSaveError` -- pas de deux listes de codes.
- [x] `frontend/src/store/slices/persistenceSlice.ts` -- dans le `catch` final, `syncStatus: isNetworkSaveError(error) ? 'offline' : 'error'` -- distinguer coupure et refus.
- [x] `frontend/src/hooks/useOnlineStatus.ts` (nouveau) -- `navigator.onLine` + événements `online`/`offline` -- l'indicateur se met à jour sans autre rendu.
- [x] `frontend/src/components/graph/GraphToolbarStatusRow.tsx` -- `GraphSaveStatusIndicator` rend pastille + libellé mono dérivés, identiques en large et en étroit ; retire `MONO_SAVE_LABELS` et l'usage de `SaveStatusIndicator`.
- [x] `frontend/src/components/graph/GraphSaveStatusAnnouncer.tsx` (nouveau) + `GraphEditor.tsx` -- région `status` (polite, 1,5 s, dédoublonnée) et région `alert` ; monté à côté de `GraphHistoryAnnouncer`.
- [x] Tests : `frontend/src/utils/graphSaveStatus.test.ts` (matrice entière), `frontend/src/__tests__/GraphSaveStatusAnnouncer.test.tsx` (fake timers : rafale = aucune annonce, hors ligne après 1,5 s, erreur immédiate, pas de doublon), `graphStore` : coupure réseau → `offline`, 500 → `error` ; migration de `GraphEditorHeader.saveStatusMount.test.tsx`.

**Acceptance Criteria:**
- Given l'éditeur ouvert en barre large ou étroite, when rien n'est en attente, then le libellé `ENREGISTRÉ · hh:mm` est visible sans action, rendu par un seul composant.
- Given une erreur d'enregistrement, when elle se produit, then la saisie reste dans le store et le journal (`setPending` inchangé) et rien n'est écrasé.
- Given NVDA, when l'utilisateur tape en continu, then aucune annonce n'est émise par frappe ni par rafale enregistrée.

## Design Notes

- Le journal IndexedDB est écrit (`uiSlice` → `setPending`) mais `readDocument` n'est jamais appelé : la saisie survit à une coupure tant que l'onglet est ouvert (store + relance toutes les 3 s + `keepalive` à la fermeture), pas à un plantage du navigateur. « MODIFICATIONS GARDÉES » est vrai dans ce cadre. La relecture au rechargement (fusion avec la révision serveur) est une story à part, notée dans `deferred-work.md`.
- `ENREGISTREMENT…` couvre l'attente d'envoi (≈ 50 ms) et l'envoi : pour l'auteur, c'est un seul état, comme sur le board.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/graphSaveStatus.test.ts src/__tests__/GraphSaveStatusAnnouncer.test.tsx src/__tests__/GraphEditorHeader.saveStatusMount.test.tsx --reporter=dot` -- expected: vert
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- expected: zéro erreur

**Manual checks:**
- Navigateur intégré (`dialogue-generator-dev-sans-llm`) : taper dans un nœud → `ENREGISTREMENT…` puis `ENREGISTRÉ · hh:mm` ; hors ligne simulé (`navigator.onLine` forcé à faux + événement `offline`) → `HORS LIGNE — MODIFICATIONS GARDÉES` ; retour en ligne → `ENREGISTRÉ`. (API arrêtée derrière le proxy Vite = 502 → `ÉCHEC D'ENREGISTREMENT`, attendu.) Captures comparées au board `Gestes`.

## Implementation Notes

- Sous-agent : `utils/graphSaveStatus.ts`, `hooks/useOnlineStatus.ts`, `GraphSaveStatusAnnouncer.tsx` (monté dans `GraphEditor`), `GraphToolbarStatusRow.tsx` (même libellé mono en large et étroit, `lastAckSeq` retiré), `persistenceSlice` (`offline` sur coupure ; une relance hors ligne reste `offline` pendant l'envoi, sinon « ENREGISTREMENT… » clignoterait toutes les 3 s).
- Ajouté après la remise : plus de toast d'erreur sur coupure réseau (`useDialogueLoader`), il contredisait « MODIFICATIONS GARDÉES » ; mémoire des annonces remise à zéro à chaque changement de dialogue. Tests : `useDialogueLoader.autosaveRetry.test.ts`, `GraphSaveStatusAnnouncer.test.tsx`.
- Reprise du journal au rechargement : `deferred-work.md`.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Route / preuve |
|---|---|---|---|---|
| 1 | blind, edge, verif | Tout `TypeError` classé coupure réseau : un bug de code s'afficherait HORS LIGNE, sans toast, relancé sans fin | medium | patch — `isNetworkSaveError` limité aux messages d'échec de fetch ; axios signale une coupure par `ERR_NETWORK` |
| 2 | edge | `TypeError` levé après un PUT réussi → `offline` à tort | medium | même cause que 1, même patch |
| 3 | verif | Aucun test ne vérifie le montage de l'annonceur dans `GraphEditor` | medium | patch — assertion à côté de `graph-history-announcer` |
| 4 | edge, blind | Changement de dialogue : régions gardant l'ancien message, annonce non relancée si même état | low | patch — direct : vider les régions et ajouter `dialogueKey` aux dépendances |
| 5 | blind, edge | Serveur arrêté (ECONNREFUSED, timeout) affiché HORS LIGNE et sans toast | low | rejet — la matrice figée classe « pas de réponse HTTP » en hors ligne ; l'indicateur reste visible |
| 6 | blind | `SceneFlagsWindow.SaveState` : second affichage d'état, `role="status"` à chaque rafale | medium | defer — préexistant, hors de l'en-tête du graphe ; noté dans `deferred-work.md` |
| 7 | blind | Hors ligne, `lastSaveError` reste non nul | low | rejet — sert de détail ; les lecteurs passent par `deriveGraphSaveStatus` (sauf 6) |
| 8 | blind | `ENREGISTREMENT…` pendant une génération alors qu'aucune requête ne part | low | rejet — la matrice figée met toute attente d'envoi en ENREGISTREMENT… ; l'envoi suit la génération |
| 9 | blind, edge | Navigateur hors ligne sans rien en attente : « MODIFICATIONS GARDÉES » | low | rejet — ligne de la matrice figée et du board `Gestes` |
| 10 | blind | Retour réseau : pas de relance immédiate | low | rejet — relance déjà planifiée sous 3 s |
| 11 | blind | Pulsation en `<style>` local ; `gap: 7` hors échelle | low | rejet — `gap: 7px` est la valeur du board `Gestes` (la maquette prime) |
| 12 | blind, edge | Branche de toast « serveur inaccessible » devenue quasi morte | low | rejet — encore atteinte par les messages 5xx du proxy |
| 13 | edge | Indicateur bloqué HORS LIGNE si l'undo ramène à un état propre | maybe-false | rejet — un undo marque le graphe modifié (`runGraphTransaction`), donc relance ; non reproduit, au plus low |
| 14 | verif | `lastAckSeq` resté dans la fixture `GraphEditor.combobox-17_7.test.tsx` | false | typecheck à zéro erreur (sortie de la vérification) |
| 15 | edge | Après chargement, `ENREGISTRÉ` sans heure | false | voulu : ligne « Repos après chargement » de la matrice |
| 16 | blind | Tests manquants (`useOnlineStatus`, couleurs, transitions offline↔error, Playwright) | low | rejet — matrice couverte ; parcours hors ligne vérifié en navigateur (preuve UI) |

## Critères de l'épic (epics v6, epic-18.md)

As a **auteur de dialogues**,
I want **un signal permanent et honnête me disant que mon texte est enregistré**,
So that **l'absence de bouton « Enregistrer » ne se traduise pas par un doute permanent**.

> **Tranche 1 bis d'Epic 20 (2026-11-20).** Aucune dépendance de géométrie : l'indicateur vit aujourd'hui dans l'en-tête du graphe et rejoindra la barre d'état en 20.5 sans changer de composant. Lecteur d'écran de référence : NVDA sous Windows.
>
> ⚠️ **Story fortement réduite.** La première rédaction la présentait comme un chantier neuf. **L'essentiel existe déjà** : `SaveStatusIndicator.tsx` porte `SyncStatusDisplay = 'synced' | 'offline' | 'error'`, `ackSeq` et `pendingCount` ; `graphJournal.ts` implémente le journal IndexedDB avec `snapshot.ackSeq` / `pending.seq` ; la maquette le dessine déjà (`README.md:104-105`, `etats-2a-2e.dc.html:102` → `ENREGISTRÉ · 11:24`). **Vérifier et compléter, ne pas recréer** — un second indicateur concurrent serait une régression.

**Contexte de l'arbitrage :** ADR-006 supprime le bouton Enregistrer, et c'est la bonne décision. Mais `responsive-design-accessibility.md:35` fixe la cible du projet à **WCAG 2.1 niveau A**, et **3.2.2 *On Input* est de niveau A** — pas « l'esprit » d'un critère AA optionnel. L'arbitrage reste défendable (3.2.2 interdit un *changement de contexte* sur saisie ; un autosave sans déplacement de focus n'en est pas un), mais il se paie. **Cette story est la contrepartie non négociable de D2**, avec la story 18.4.

**Acceptance Criteria:**

**Given** l'éditeur de graphe ouvert
**When** aucune modification n'est en attente
**Then** l'indicateur existant (`GraphSaveStatusIndicator`, libellés mono) affiche « ENREGISTRÉ · hh:mm », visible sans action — **composant réutilisé, pas un second**

**Given** que je viens de saisir du texte in-situ
**When** les modifications sont en cours d'envoi
**Then** il affiche « ENREGISTREMENT… », sans compte de changements (le compteur actuel ne vaut que 0 ou 1)
**And** revient à « ENREGISTRÉ · hh:mm » à l'acquittement (`ackSeq`, ADR-006) ; hors ligne, « HORS LIGNE — MODIFICATIONS GARDÉES » (board `Gestes`)

**Given** une erreur de synchronisation (hors-ligne, 409, erreur serveur)
**When** l'envoi échoue
**Then** l'indicateur passe en **erreur** distinguable, et le travail reste conservé dans le journal IndexedDB
**And** aucun texte saisi n'est perdu ni écrasé silencieusement (**NFR-R3**)

**Given** un lecteur d'écran actif
**When** l'état de synchronisation change
**Then** les états informatifs sont annoncés via `aria-live="polite"`, **agrégés** et non émis à chaque frappe
**And** l'état **erreur** est annoncé en `assertive` / `role="alert"` — conforme à `epic-14.md:316-317` et `component-strategy.md:171`, et **non en `polite`** comme le prévoyait la première rédaction

**Given** le principe produit (2026-11-11 : tout se sauvegarde seul)
**Then** aucun bouton « Synchroniser maintenant » ni « Enregistrer » n'est ajouté

**Dimensionnement :** 1 session (vérification + complétion + ARIA).

**References:** FR126, NFR-A3, NFR-R3, UX-DR4, ADR-006 (exigence porteuse réelle de l'indicateur), D2

---
