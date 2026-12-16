---
title: 'Story 20.6, lot B — Vue Script au clavier et vers le graphe'
type: 'feature'
created: '2026-12-04'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '52037c8a2e0f607154a2337b31e3a217ccc9cf08'
context:
  - '{project-root}/docs/design/refonte-scene/Gestes.dc.html'
  - '{project-root}/docs/design/refonte-scene/Main.dc.html'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-6a-vue-script-lecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Le Script (lot A) se lit à la souris seulement : pour trouver ce qui reste à écrire il faut suivre les réponses une à une, et une réplique lue ne s'ouvre pas dans le graphe.

**Approach:** TAB (aucun contrôle focalisé) amène le chemin à la suite vide suivante de la scène, avec bandeau « TAB → SUITE VIDE SUIVANTE ··· k / N » et halo (board `Gestes`, case 07) ; les flèches parcourent réponses et issues ; CTRL+CLIC sur un bloc ouvre la réplique dans le graphe. Dernier lot de 20.6.

## Boundaries & Constraints

**Always:**
- **Ordre des suites vides** : parcours en largeur depuis l'ouverture (`nextNode`, `targetNode`, issues) ; dans un nœud, réponses dans l'ordre, puis issues É. CRIT → R. CRIT. Une suite vide = une réponse sans suite ou une issue de test sans suite (mêmes règles que `choiceState`/`countOpenTestOutcomes`), réponses vides comprises. Les suites directes (`nextNode` d'une réplique sans réponses) n'en sont pas.
- **TAB** : seulement en vue Script, sans palette, tiroir ni popover ouvert, et quand le focus n'est pas sur un contrôle (bouton, lien, champ, `contenteditable`, rôle interactif). Il prend la suite qui suit, dans l'ordre, celle qui termine le chemin affiché (sinon la première ; après la dernière, retour à la première) ; le chemin devient le **plus court** chemin vers elle (étapes recalculées, gardé dans `scriptPathStore`) ; l'emplacement défile en vue et reçoit le focus (`tabIndex=-1`, pas un contrôle : TAB suivant enchaîne). MAJ+TAB : la précédente. Aucune suite vide atteignable : rien ne bouge, l'emplacement ou la fin restent.
- **N** (décision de l'auteur, 2026-12-04) : N = nombre de suites vides **atteignables depuis l'ouverture**, k = rang de la suite atteinte ; « SUITES À ÉCRIRE » du fil garde le total. Le board `Gestes` est corrigé en conséquence (valeur réelle recalculée).
- **Bandeau et halo** : quand la fin affichée est la suite atteinte par TAB, au-dessus de l'emplacement : touche `TAB` (bordure 2 px en bas), `→`, `SUITE VIDE SUIVANTE`, à droite `k / N` ; halo `0 0 0 3px` accent à 14 %. Un clic qui change le chemin les retire.
- **Flèches** (focus sur un bouton « Suivre la réponse NN ») : ↓ / ↑ vont au numéro de la réponse suivante / précédente, d'un bloc à l'autre ; → sur la réponse suivie à test va à la pastille de l'issue courante ; ← / → passent d'une pastille à l'autre ; ↑ / ↓ depuis une pastille reviennent aux réponses. Elles déplacent le focus seulement ; ↵ ou ESPACE suivent (comportement natif du bouton). Sans focus sur ces contrôles, les flèches font défiler.
- **CTRL+CLIC sur un bloc** (`article`, hors bouton) : vue Graphe, réplique sélectionnée et centrée (`jumpToNode`). Toute demande de centrage (`focusNode`) faite hors vue Graphe — CTRL+CLIC, palette « réplique », popover PROBLÈMES — bascule en vue Graphe ; le canvas masqué garde la demande et la traite une fois affiché, sans que l'ajustement initial ne l'écrase.
- **Pied du fil** (aside et popover) : « TAB · SUITE VIDE SUIVANTE » puis « CTRL+CLIC · OUVRIR DANS LE GRAPHE », mono 10 px `label`.
- **Raccourcis** : `generalShortcuts.ts` liste `tab` (« Suite vide suivante (vue Script) ») et `ctrl+clic` (« Ouvrir la réplique dans le graphe (vue Script) ») ; palette en Script : commande « Suite vide suivante » (`tab`).
- Invité ou lecture seule : TAB, flèches et CTRL+CLIC fonctionnent (lecture seule) ; seul « Écrire » reste absent.

**Never:** écrire le chemin dans le document ; poser un curseur dans une réplique (18.5b) ; « Générer » / CTRL+↵ (20.11) ; changer TAB en vue Graphe (18.9) ; appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu | Erreur |
|---|---|---|---|
| TAB à l'ouverture | forgeron, chemin par défaut | chemin vers la 1re suite vide (ou la suivante si le chemin par défaut y finit déjà), bandeau `k / N` | — |
| TAB répété | k = N | revient à 1 / N | — |
| TAB dans un bouton | focus sur « Suivre la réponse 01 » | navigation native | — |
| Aucune suite vide | toutes écrites | rien | — |
| CTRL+CLIC | bloc 3 en Script | vue Graphe, nœud sélectionné et centré | nœud absent : vue Graphe seule |
| Scène ouverte en Script puis CTRL+CLIC | canvas jamais affiché | centré sur le nœud, pas l'ajustement global | — |

</frozen-after-approval>

## Code Map

- `frontend/src/utils/scriptPath.ts` -- `resolveScriptPath`, `followStep`, `choiceIsTested`, `outcomeField`, `isOpenTarget` : ajouter `listOpenSlots(nodes)` (ordre BFS, `{parentNodeId, choiceIndex, outcome|null, steps}` avec les étapes du plus court chemin) et `slotKeyOfEnding`.
- `frontend/src/components/scene/script/ScriptView.tsx` -- écouteur `keydown` (TAB, MAJ+TAB) au niveau `document` tant que la vue est montée ; état `tabTarget` ; focus de l'emplacement ; prop `onOpenInGraph`.
- `ScriptSlot.tsx` -- bandeau + halo (`highlight?: {rank,total}`), `tabIndex=-1`, ref de focus. `ScriptThread.tsx` -- pied. `ScriptBlock.tsx` -- `onClick` CTRL. `ScriptResponses.tsx` / `ScriptOutcomeSelector.tsx` -- `onKeyDown` des flèches (`data-script-response`, `data-script-outcome`).
- `frontend/src/components/scene/shell/SceneShell.tsx` -- passer `onOpenInGraph` ; effet : `focusQueue` non vide hors Graphe → `selectView('graphe')` ; commande palette « Suite vide suivante » (déclenche le même saut, via un petit store ou un événement du store `scriptPathStore`).
- `frontend/src/components/graph/GraphCanvas.tsx:89-131` -- ne pas consommer `focusQueue` tant que `hidden` ; à l'affichage avec un focus en attente, ne pas lancer l'ajustement initial (marquer le document ajusté).
- `frontend/src/components/shared/generalShortcuts.ts` -- deux entrées.
- Ne pas toucher : `useGraphToolbar` (TAB du graphe), `writeContinuation`.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/utils/scriptPath.ts` + `scriptPath.test.ts` -- `listOpenSlots`, ordre, plus court chemin, `resolveScriptPath(steps)` finit bien sur la suite ; N recalculé sur le forgeron.
- [x] `ScriptView`, `ScriptSlot`, `ScriptBlock`, `ScriptResponses`, `ScriptOutcomeSelector`, `ScriptThread` -- TAB, bandeau, halo, flèches, CTRL+CLIC, pied.
- [x] `SceneShell.tsx`, `GraphCanvas.tsx` -- bascule et centrage différé.
- [x] `generalShortcuts.ts` + palette.
- [x] Vitest : TAB (ordre, bouclage, MAJ+TAB, focus sur contrôle ignoré, palette ouverte ignorée), flèches, CTRL+CLIC, focus différé du canvas.
- [x] `e2e/scene-script.spec.ts` -- TAB affiche le bandeau ; CTRL+CLIC ouvre le graphe avec le nœud sélectionné.
- [x] Harnais : `test-tiers.md` liste `e2e/scene-script.spec.ts` ; `CLAUDE.md` note le graphe monté mais masqué hors vue Graphe ; `deferred-work.md` (retirer lot B et harnais) ; board `Gestes` si N change ; README § 8 ; `sprint-status.yaml` → `done`.

**Acceptance Criteria:**
- Given le Script, when on presse TAB N fois, then on revient à la suite de départ et chaque emplacement atteint porte le bandeau.
- Given un lecteur d'écran, then l'emplacement atteint annonce « Suite à écrire » et le rang (`aria-label` du bandeau).

## Implementation Notes

- Implémenté directement (pas de sous-agent : la session doit rester au premier plan jusqu'à la livraison).
- N du forgeron : **125** atteignables sur 209 (test `scriptPath.test.ts`) ; board `Gestes` et README § 8 corrigés.
- Ordre réel : en largeur, les issues dans l'ordre É. CRIT → R. CRIT, donc l'issue ÉCHEC passe avant RÉUSSITE dans la file.
- `scriptKeyboard.ts` : contrôle focalisé, fenêtre modale ouverte (`aria-modal`), flèches. TAB écouté sur `document` par `ScriptView` ; la palette passe par `scriptPathStore.requestNextSlot`.
- Centrage hors Graphe : `GraphCanvas` ne consomme plus `focusQueue` masqué et saute l'ajustement initial si une demande attend. Après revue (#7) : la vue ne bascule que sur une demande explicite (`graphViewStore.requestRevealGraph`, posée par CTRL+CLIC via `openInGraph`, la palette « réplique » et PROBLÈMES), jamais sur un `focusNode` seul (erreurs d'enregistrement).
- ↵ sur l'emplacement atteint par TAB écrit la réplique (revue #1).

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind | Après TAB, « Écrire » inatteignable au clavier | medium | l'emplacement a le focus sans être un contrôle, TAB suivant repart | patch (↵ sur l'emplacement écrit) |
| 2 | blind | ↓/↑ aux extrémités avalent la touche | low | `focus(...) \|\| true` ; correction directe | patch |
| 3 | blind | Flèches depuis le bouton d'état | low | ↑↓ visent le numéro voisin, cohérent ; ← sans effet | rejet |
| 4 | blind + edge | Popovers de la barre d'état (`role="dialog"` sans `aria-modal`) : TAB détourné | medium | `StatusBarPopover` se focalise lui-même, non couvert par `isModalOpen` | patch (`role="dialog"` affiché compté) |
| 5 | blind + edge | `CONTROL_SELECTOR` incomplet (`tabindex≥0`, rôles) | low | correction directe | patch |
| 6 | blind | CTRL+CLIC sans équivalent clavier | false | l'intent nomme CTRL+CLIC seul | rejet |
| 7 | blind + edge + gap | Toute demande `focusNode` hors Graphe bascule la vue (erreur d'enregistrement, validation, file périmée qui renvoie en Graphe) | medium | `persistenceSlice.ts:266`, `useDialogueLoader.ts:363` ; effet sur `focusQueue` | patch (demande explicite `requestRevealGraph` : CTRL+CLIC, palette, PROBLÈMES) |
| 8 | blind + edge | Nœud demandé introuvable : ni ajustement ni centrage | low | `jumpToNode` vérifie l'existence ; CTRL+CLIC sur absent ne met rien en file | rejet |
| 9 | blind | Centrage vertical non vérifié en e2e | low | assertion ajoutée sur les deux axes, verte | patch |
| 10 | blind | Matrice contradictoire sur le 1er TAB | false | le chemin par défaut finit sur une suite : « la suivante », comme écrit | rejet |
| 11 | blind | Rang annoncé sur la section, pas le bandeau | false | `aria-label` de la section porte le rang ; bandeau décoratif | rejet |
| 12 | blind | `sprint-status` non coché, preuves absentes | false | fait à la livraison (étape 05) | rejet |
| 13 | blind | `nextNode` d'un nœud à réponses ignoré | false | `resolveScriptPath` l'ignore aussi : mêmes chemins | rejet |
| 14 | blind | e2e `@smoke` trop lourd | low | 15 s pour les 4 tests | rejet |
| 15 | edge | Chargement en cours : demande consommée trop tôt | false | `jumpToNode` exige le nœud dans le store, donc chargé | rejet |
| 16 | edge | `reset()` déclenche un saut | false | `reset` sert aux seuls tests | rejet |
| 17 | edge | Palette pendant « CHARGEMENT » sans effet | low | commande servie seulement une fois la lecture montée ; rare | rejet |
| 18 | edge | CTRL+CLIC sur un lien du bloc | false | aucun lien dans un bloc | rejet |
| 19 | edge | `targetNode` pendant compté comme suite | low | cohérent avec `resolveScriptPath` (emplacement affiché) ; document invalide | rejet |
| 20 | gap | Invité : TAB, CTRL+CLIC non testés | medium | tous les tests en écrivain | patch (test) |
| 21 | gap | Gardes popover / `aria-modal` / CTRL non testées | medium | — | patch (test) |
| 22 | gap | Branche « réplique absente » non testée | medium | — | patch (test) |
| 23 | gap | CTRL+CLIC sur un bouton non testé | low | — | patch (test) |
| 24 | gap | ↑ entre réponses, ↓ depuis une issue non testés | low | — | patch (test) |
| 25 | gap | Commande de palette jamais exécutée | medium | bouchon de palette sans `run` | patch (test : clic, bandeau) |
| 26 | gap | e2e `@smoke` hors CI de PR | low | constat de process, pas du changement | rejet |

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/scriptPath.test.ts src/components/scene src/components/graph/GraphCanvas --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; `npx playwright test e2e/scene-script.spec.ts` -- vert

**Manual checks:**
- Captures Playwright headless (sans LLM) : bandeau et halo après TAB, graphe centré après CTRL+CLIC.
