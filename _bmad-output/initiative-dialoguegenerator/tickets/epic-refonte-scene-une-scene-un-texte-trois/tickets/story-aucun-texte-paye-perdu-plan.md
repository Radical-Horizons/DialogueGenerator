---
title: 'Aucun texte payé perdu'
type: bugfix
ticket: '29'
created: '2026-12-23'
status: done
baseline_revision: '15a3b62a1e73c4e3890992fb092135362317a7a5'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/README.md'
  - '{project-root}/docs/design/refonte-scene/Lot.dc.html'
  - '{project-root}/docs/design/refonte-scene/Generer.dc.html'
  - '{project-root}/docs/design/refonte-scene/Etats.dc.html'
  - '{project-root}/docs/architecture/refonte-scene-architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R12, R13, R19, R20

**Problem:** Un texte généré et facturé peut se perdre, se poser sous une autre réponse ou être payé deux fois quand l'auteur change de scène, recharge, annule, interrompt ou reprend.

**Approach:** Désigner chaque emplacement par l'identité de sa réponse, garder tout texte reçu jusqu'à sa pose ou son écart, et ne jamais appliquer une arrivée à une autre scène que la sienne.

## Boundaries & Constraints

**Always:** Le serveur n'écrit jamais le document d'un lot. Rien n'entre dans l'export Unity. Une arrivée posée = une seule étape d'undo. Un texte rejeté ne revient jamais tout seul. Taper reste possible sur un emplacement refusé.

**Never:** Droits d'édition et notes d'intention des lots, historique après « SUITE », renommage des options (F10 à F14). Aucun appel facturé pendant les tests. Pas de déploiement.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R20-a | Reprise, réponses déplacées | Lot de 3 interrompu après 1, première réponse supprimée | Chaque texte sous sa réponse | — |
| R20-b | Reprise, réponse supprimée | Réponse d'un emplacement restant supprimée | `skipped`, un appel de moins | Message « Réponse supprimée » |
| R20-c | Exclusion | Génération en cours ou texte reçu sur A, lot A, B, C | Lot de 2, tiroir « 1 exclu » | — |
| R20-d | Lot en cours | CTRL+↵ sur un emplacement encore à écrire du lot | Refus qui nomme le lot, aucun appel | Frappe permise |
| R20-e | Changement de scène | Réponse de lancement, reprise ou interruption arrivée sur B | B inchangée ; lot de A visible au retour | Erreur de A jamais montrée sur B |
| R12-a | Génération finie scène fermée | Page rechargée, scène rouverte | Texte rendu dans l'emplacement | — |
| R12-b | Sans place | Réponse supprimée ou reliée ailleurs | Texte lisible, copiable, gardé jusqu'à « Écarter », rechargement compris | — |
| R12-c | « 4 ISSUES » puis autre scène | 4 requêtes | Toutes construites sur la scène de départ | — |
| R13-a | « Réessayer » fini scène fermée | Réouverture | Nouvelle option proposée, réplique affichée inchangée | Options pleines : texte sans place |
| R13-b | Variante, CTRL+Z, ‹ puis › | — | Option affichée = texte du nœud ; chaque option garde son texte | — |
| R13-c | Rejet puis un CTRL+Z | Réponse, issue, suite | Réplique reliée à son origine | — |
| R19-a | Lecture du journal en échec | — | Relue seule, délai croissant | Réessai manuel conservé |
| R19-b | Scène quittée, journal non lu | Retour | Versions et options de la séance fusionnées | — |

</frozen-after-approval>

## Code Map

- `api/routers/scene_lots.py` -- reprise par clé positionnelle (F2) ; aperçu et lancement.
- `services/scene_slots.py` -- identité d'un emplacement : parent, `choice_key`, issue.
- `api/schemas/scene_lot.py`, `frontend/src/api/sceneLots.ts` -- contrat de l'aperçu.
- `frontend/src/store/writeSlotStore.ts` -- générations, options, persistance (F3 à F7).
- `frontend/src/store/sceneLotStore.ts` -- arrivées après changement de scène (F7), exclusions.
- `frontend/src/store/slices/generationSlice.ts` -- `rejectNode` détache avant l'étape d'undo (F8).
- `frontend/src/store/editJournalStore.ts` -- lecture sans relance (F9).
- `frontend/src/components/scene/lot/`, `…/slot/`, `…/shell/SceneShell.tsx` -- affichage.

## Tasks & Acceptance

**Execution:**
- [x] `services/scene_slots.py`, `api/routers/scene_lots.py`, `api/schemas/scene_lot.py` -- reprise par identité ; `busy_slots` à l'aperçu, `removed_busy` rendu -- R20-a à c
- [x] `frontend/src/store/receivedTexts.ts` (nouveau) -- textes sans place, gardés sur le poste -- R12-b
- [x] `frontend/src/store/writeSlotStore.ts` -- résultats reçus persistés, garde du lot, scène de départ capturée, options resynchronisées -- R12, R13, R20-d
- [x] `frontend/src/store/sceneLotStore.ts` -- scène de départ vérifiée, emplacements occupés envoyés, arrivée sans place gardée -- R20
- [x] `frontend/src/store/slices/generationSlice.ts` -- rejet en une étape -- R13-c
- [x] `frontend/src/store/editJournalStore.ts` -- relance et séance gardée -- R19
- [x] `frontend/src/components/scene/` -- ligne d'exclusion du tiroir, panneau des textes sans place -- R12-b, R20-c
- [x] `tests/`, `frontend/src/**/*.test.ts`, `e2e/scene-paid-text.spec.ts` -- un test par ligne, rouge d'abord ; parcours sur le vrai serveur

**Acceptance Criteria:**
- When un lot et des générations isolées se terminent sur le vrai serveur, the système shall compter autant d'appels que de textes posés, sans place ou rejetés.
- While un texte sans place attend, the scène shall le montrer dans les vues Script et Graphe, téléphone compris.

## Implementation Notes

- Trou trouvé par le parcours réel, absent de la matrice : à l'Accueil, le graphe reste en mémoire sans éditeur ; une arrivée s'y posait sans jamais être enregistrée (`isGraphLeft`).
- La configuration e2e par défaut ne joue pas `scene-paid-text.spec.ts` : il lui faut l'API sans clé (`npm run test:e2e:paid-text`). Pas de job CI ajouté.

## Plan Change Log

## Review Triage Log

| # | Où | Constat | Verdict | Preuve | Suite |
|---|---|---|---|---|---|
| 1 | sceneLotStore / dialogueOrigin | Suite de lot posée dans le graphe qu'un chargement remplace, puis notée au serveur | high | `isLoading` non lu ; test « autre scène en chargement » rouge avant | patch |
| 2 | writeSlotStore applyJobResult | Variante posée dans la même fenêtre | high | même cause, même test | patch |
| 3 | writeSlotStore resumeJobs | Deux jobs repris après un décalage : l'un efface l'autre | high | clé persistée retirée après réécriture ; test rouge | patch |
| 4 | writeSlotStore settleWaiting | CTRL+Z d'une suppression : texte resté sous la mauvaise réponse | high | déplacements un par un, bloqués par la clé occupée ; test rouge | patch |
| 5 | writeSlotStore persistance | Texte interrompu ou en erreur perdu au rechargement | medium | seul `ready` était gardé ; tests rouges | patch |
| 6 | writeSlotStore forgetResumed | Coupure réseau à la reprise : job payé oublié | high | le serveur répond `not_found` pour un job inconnu, une coupure ne prouve rien ; test rouge | patch |
| 7 | writeSlotStore onStopped/fail | Réponse supprimée puis arrêt : texte invisible | medium | aucun recalage à l'arrêt ; test rouge | patch |
| 8 | writeSlotStore settleWaiting | Variante arrêtée d'une réplique supprimée : texte invisible | medium | `continue` avant le contrôle ; test rouge | patch |
| 9 | writeSlotStore refusalOf | « 4 ISSUES » écrase un texte interrompu | medium | seuls les statuts actifs refusaient ; test rouge | patch |
| 10 | receivedTexts | Stockage refusé : le second texte efface le premier | medium | relecture du seul stockage ; test rouge | patch |
| 11 | sceneLotStore garde | Génération isolée acceptée pendant un lancement ou avant lecture du lot | high | la garde ne lisait que `job` ; deux tests rouges | patch |
| 12 | SceneLotDrawer | Raison d'une suite ignorée jamais montrée (R20-b) | medium | `results[].error` sans affichage ; test rouge | patch |
| 13 | editJournalStore mergeReplyOptions | Appel, coût et consigne d'une option unique perdus | medium | l'option reconstituée du nœud passait pour connue ; test rouge | patch |
| 14 | editJournalStore saveDetached | 409 puis panne : séance perdue | medium | seconde erreur seulement journalisée ; test rouge | patch |
| 15 | plan, Verification | Commande Playwright qui saute tout | low | corrigée en `npm run test:e2e:paid-text` | patch |

## Design Notes

`writeSlotStore.ts` n'est pas découpé : la story touche sa logique, un déplacement en masse cacherait le correctif. Seul le stockage des textes sans place vit dans un module neuf. Les textes reçus sont gardés dans `localStorage` (un onglet fermé ne perd rien), jamais dans le document ni le journal.

Checkpoint 1 : la story et ses trois choix ont été validés par l'auteur ; la commande va jusqu'à la PR.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_scene_lots.py tests/services/test_scene_slots.py` -- expected: vert
- `npm run test:premerge` -- expected: vert
- `npm --prefix frontend run typecheck` -- expected: zéro erreur
- `npm run test:e2e:paid-text` (vraie API, clés LLM vidées, modèle factice) -- expected: vert
