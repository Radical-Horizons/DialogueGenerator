---
title: Story 20.6, lot B — Vue Script au clavier et vers le graphe
type: feature
ticket: 6
created: '2026-12-04'
status: done
baseline_revision: 52037c8a2e0f607154a2337b31e3a217ccc9cf08
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/docs/design/refonte-scene/Gestes.dc.html'
- '{project-root}/docs/design/refonte-scene/Main.dc.html'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-6a-vue-script-lecture.md'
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

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** lire et écrire un chemin de ma scène comme un scénario. (FR132, A4, README § 7
« Bloc de script », § 8, board `Main`)

- **Given** une scène, **Then** le Script affiche le chemin suivi depuis l'ouverture, réplique en serif, didascalies
  mises en forme (20.1) et à la ligne (comme partout en lecture), réponses avec leur état mono (README § 6).
- **Given** un bloc, **Then** il porte l'en-tête (point et nom du locuteur, VALIDÉ / À VALIDER, titre) et les puces
  sous les réponses ; la vue porte le fil d'Ariane du chemin, la liste « FIL — CHEMIN SUIVI », le compteur LECTURE et
  « CTRL+CLIC · OUVRIR DANS LE GRAPHE » ; entre 1024 et 1280 px le fil se replie dans la barre de vue (README § 12).
  A− / A+ / Focus arrivent en 20.16. Le point de couleur suit l'ordre de la distribution.
- **Given** une réponse, **Then** un clic dans son texte pose le curseur ; son numéro, son état mono et les marges
  suivent le chemin (le board, qui fait de toute la ligne un bouton, est moins bon).
- **Given** la fin du chemin, **Then** un emplacement propose « Écrire », qui crée la réplique vide (« Générer » en
  20.11) ; un renvoi vers une réplique déjà affichée donne une ligne « → titre » sans la redérouler.
- **Given** une réponse à test, écrite ou non, **Then** le sélecteur d'issue apparaît ; **When** on choisit une issue,
  le chemin la suit ; le choix vit dans l'état d'interface (jamais dans le document).
- **Given** le fil, **Then** répliques, mots, suites à écrire et réponses vides sont dérivés du document en une
  passe et égaux à un calcul de référence testé sur les fixtures. Un mot est une suite de lettres, chiffres ou `_` au
  sens Unicode : `/[\p{L}\p{N}_]+/gu` (en JavaScript, `\w` sans drapeau `u` est ASCII : « Uresaïr » compterait deux
  mots). La valeur de référence est recalculée sur la fixture du forgeron de 20.1 par la story, jamais recopiée du
  README.
- **Given** un clic dans une réplique, **Then** c'est le champ de 18.5a, monté par 18.5b : toute la réplique en texte
  brut, curseur à la position cliquée ; sortie = mise en forme ; sauvegarde au fil de la saisie (p95 frappe < 100 ms,
  harnais 16.6). Cette story affiche le bloc ; le montage du champ dans le bloc est le livrable de 18.5b.
- **Given** la vue Script, **When** on presse TAB alors qu'aucun contrôle n'a le focus, **Then** il va à la suite vide
  suivante de toute la scène (compteur « 2 / 209 ») ; les flèches parcourent réponses et issues.
- **Given** un lecteur d'écran (NVDA sous Windows), **Then** chaque bloc, réponse et sélecteur d'issue a un nom
  accessible.


## Prior builds

### spec-20-6a-vue-script-lecture.md (archive-v6/implementation-artifacts/spec-20-6a-vue-script-lecture.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans une scène, SCRIPT est grisé : on ne lit une réplique qu'une carte à la fois dans le graphe ou le panneau, sans jamais voir un chemin de la scène se dérouler comme un scénario ni ce qui reste à écrire.

**Approach:** Activer la vue SCRIPT (board `Main`) : la colonne de lecture déroule le chemin suivi depuis l'ouverture, bloc par bloc ; le fil à droite liste le chemin et les compteurs dérivés du document en une passe. Premier de deux lots de 20.6 ; le lot B porte TAB (suite vide suivante), les flèches et CTRL+CLIC.

## Boundaries & Constraints

**Always:**
- **Chemin** (A4) : liste `[{choiceIndex, outcome?}]` dans un store d'interface par scène, copiée dans `localStorage` (clé par scène, lecture/écriture sous `try/catch`), jamais dans le document. Sans chemin gardé : réponse 01 à chaque bloc, issue RÉUSSITE pour un test. Une étape devenue invalide (réponse supprimée, issue sans test) tronque le chemin là. Un nœud sans réponses mais avec `nextNode` se suit seul. Un test au niveau du nœud (`START` du forgeron) ne change pas le chemin.
- **Bloc** : ligne de lien « RÉPONSE 01 · RÉUSSITE » (dès le 2e bloc), en-tête (point 7 px, locuteur en mono capitales, `VALIDÉ` en `ok` pour `status: accepted`, `À VALIDER` en `pend` pour `pending`, rien sinon ; titre à droite), réplique par `DialogueLineText` en Instrument Serif 19 px/1.6, didascalies à la ligne en sans italique 15 px. Réponses : en-tête « <PJ> — N RÉPONSES », lignes `28px 1fr auto`, numéro `01` et état mono en boutons « Suivre la réponse 01 », marges cliquables (suivent), **texte non cliquable** (sélectionnable ; son champ vient de 18.6), `Réponse vide` en italique si vide. Puces sous le texte en mono capitales (`textCardChips`, `−` typographique). Réponse suivie : fond `selBg`, filet gauche 2 px accent, état = issue suivie.
- **États mono** (README § 6) : `SUITE À ÉCRIRE`, `SUITE ÉCRITE`, `4 ISSUES · À ÉCRIRE`, `4 ISSUES · n ÉCRITES`, `4 ISSUES · 4 ÉCRITES`, `▲ RÉPONSE VIDE` (en `pend`, prioritaire). Cible `END` ou vide = suite à écrire. `■ FIN` n'existe pas avant 20.8.
- **Sélecteur d'issue** sous la réponse suivie qui porte un test, écrite ou non : `role="group"` « Issue du test à suivre », quatre pastilles 24 px `É. CRIT`, `ÉCHEC`, `RÉUSSITE`, `R. CRIT` (`aria-pressed`, couleurs `err`/`err`/`ok`/`rcrit`).
- **Fin du chemin** : réponse ou issue sans suite → emplacement pointillé (board) avec la ligne « SUITE DE LA RÉPONSE 01 · RÉUSSITE — À ÉCRIRE », le locuteur attendu (celui du bloc parent) et le bouton « Écrire la réplique de <locuteur>… » qui crée le nœud vide relié (un seul CTRL+Z : `runAsSingleUndoStep`, `addNode` + `connectNodes` ; issue : depuis le nœud de test, handle de l'issue), puis l'affiche dans le chemin. Le champ d'écriture du bloc arrive avec 18.5b ; le texte d'invite de la réplique vide le dit (« Réplique vide — elle s'écrit dans le graphe jusqu'à l'écriture dans le Script »). Renvoi vers une réplique déjà affichée dans le chemin : ligne mono « → <titre> » sans redérouler.
- **Fil** (aside 220 px, `aria-label="Fil de la lecture"`) : « FIL — CHEMIN SUIVI », une ligne par bloc (pastille, titre ou `À écrire`, sous-titre `RÉPONSE 01 SUR 4` / `4 RÉPONSES` / `SUITE DE LA RÉPONSE 01 · RÉUSSITE`), un clic ramène le bloc en vue ; compteurs `RÉPLIQUES`, `MOTS`, `LECTURE ≈ n MIN`, `SUITES À ÉCRIRE`, `RÉPONSES VIDES` (en `pend`) ; pied « CTRL+CLIC · OUVRIR DANS LE GRAPHE » seulement avec le lot B. Fil d'Ariane `START › 01 › RÉUSSITE › 01` dans la barre de vue. Entre 768 et 1280 px, l'aside devient un bouton « FIL ▾ » de la barre de vue qui ouvre le même contenu en popover (ÉCHAP ferme, rend le focus) ; sous 768 px, idem.
- **Compteurs** : une fonction pure en une passe sur `document.nodes` ; mots = `countWords` existant (`/[\p{L}\p{N}_]+/gu`) ; suites à écrire = comptage de `graphChoiceLabels` (une issue sans suite compte 1, une réponse sans suite compte 1) ; réponses vides = réponses sans texte. Valeurs de référence recalculées par un test sur la fixture du forgeron, jamais recopiées du README.
- **Couleur du locuteur** : 1er PNJ de la fiche `spk` (#5fb8ac), 2e `spk2` (#c895c9), tout autre locuteur `label` ; nouveaux tokens dans `tokenValues.ts`.
- **Vue** : `script` dans `AVAILABLE_SCENE_VIEWS`, onglet actif, ALT+1, « Vue Script » dans la palette et `generalShortcuts.ts`. Le graphe reste monté (document, autosave, ↶ ↷ et « Actions ▾ » par portail) mais masqué en Script ; les exports PNG/SVG, qui exigent le canvas visible, n'apparaissent qu'en Graphe.
- **États** : invité ou lecture seule → bandeau « LECTURE SEULE · MODE INVITÉ — Se connecter pour écrire » et « Connexion requise pour écrire la suite. » à la place du bouton ; chargement → « CHARGEMENT · n RÉPLIQUES » ; scène sans réplique → emplacement de la première réplique. Noms accessibles sur chaque bloc (`article` « Réplique <titre> de <locuteur> »), réponse et sélecteur.

**Never:** TAB vers la suite vide suivante, flèches, CTRL+CLIC (lot B) ; « Générer » et la consigne (20.11) ; monter `DialogueLineField` ou un champ de réponse (18.5b, 18.6) ; A−/A+/Focus (20.16) ; écrire le chemin dans le document ; appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu | Erreur |
|---|---|---|---|
| Ouverture sans chemin gardé | forgeron | START › 01 › RÉUSSITE › … jusqu'à un emplacement ou un renvoi | — |
| Clic sur l'état d'une autre réponse | bloc 2 | chemin tronqué après le bloc 2, suit la nouvelle réponse | — |
| Issue ÉCHEC choisie | réponse testée | bloc suivant = cible `testFailureNode` ; document inchangé | — |
| Écrire | réponse sans suite | nœud vide relié, un CTRL+Z le retire | invité : pas de bouton |
| Chemin gardé invalide | réponse 03 supprimée | chemin tronqué à l'étape invalide | `localStorage` refusé : chemin par défaut |
| Boucle | cible déjà affichée | ligne « → titre » | — |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/shell/sceneRoute.ts:14` -- `AVAILABLE_SCENE_VIEWS` ; `SceneViewBar.tsx:24-28` -- retirer `pendingReason` de SCRIPT, accueillir fil d'Ariane et « FIL ▾ ».
- `frontend/src/components/scene/shell/SceneShell.tsx:170-212,293-302,378-388` -- ALT+1 déjà câblé ; palette ; rendu conditionnel : `GraphEditor` toujours monté (masqué en Script), `ScriptView` à côté.
- `frontend/src/components/graph/GraphEditorHeader.tsx:281`, `useGraphToolbarMenuItems.tsx` -- portail ↶ ↷ / Actions ▾ ; masquer PNG/SVG hors vue Graphe (prop `sceneView`).
- `frontend/src/store/graphStore.ts` -- `document.nodes` (lecture), `runAsSingleUndoStep`, `createEmptyNode`, `addNode`, `connectNodes` (`edgeSlice.ts:29` ; issue : source = id du nœud de test, `parseTestNodeId`/`CHOICE_FIELD_TO_HANDLE` dans `utils/testNodeSync.ts`).
- `frontend/src/utils/graphChoiceLabels.ts` (`isOpenTarget`, `choiceHasNonemptyTest`, `countOpenTestOutcomes`), `graphEdgeBuilders.ts:40` (`TEST_RESULT_EDGE_CONFIG`, ordre des issues), `sceneWordCount.ts` (`countWords`, `readingMinutes`), `textCardLayout.ts:40` (`textCardChips`).
- `frontend/src/components/shared/DialogueLineText.tsx` -- réplique en lecture ; `hooks/useSceneSheet.ts`, `utils/sceneDramatis.ts:191` (`speakerKey`) -- ordre des PNJ.
- `frontend/src/hooks/useSceneReadOnly.ts`, `components/scene/shell/useSceneBinderLayout.ts` (`tier`) -- invité, palier de largeur.
- `frontend/src/theme/tokenValues.ts`, `redesignTokens.ts` -- tokens `speaker`, `selBg`, `rcrit` s'ils manquent.
- `frontend/src/components/shared/generalShortcuts.ts` -- `alt+1`.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/utils/scriptPath.ts` -- pur : résoudre le chemin (défaut, troncature, renvoi, fin), états mono, fil d'Ariane, compteurs en une passe.
- [x] `frontend/src/utils/scriptPath.test.ts` -- matrice + référence sur `tests/fixtures/unity_dialogues/inputs/` (forgeron et les autres).
- [x] `frontend/src/store/scriptPathStore.ts` -- chemin par scène + `localStorage`.
- [x] `frontend/src/components/scene/script/` -- `ScriptView`, `ScriptBlock`, `ScriptResponses`, `ScriptOutcomeSelector`, `ScriptSlot`, `ScriptThread` (+ popover replié).
- [x] `sceneRoute.ts`, `SceneViewBar.tsx`, `SceneShell.tsx`, `generalShortcuts.ts`, `GraphEditorHeader`/menu, tokens -- branchement.
- [x] Vitest composants -- suivre, issue, Écrire (un CTRL+Z), invité, renvoi, noms accessibles, fil replié.
- [x] `e2e/scene-script.spec.ts` -- scène seedée : ALT+1, suivre une réponse, issue, Écrire.
- [x] README § 13 (si une ligne bouge), `deferred-work.md` (lot B), `sprint-status.yaml`.

**Acceptance Criteria:**
- Given le Script, when on change de vue et revient, then le chemin est le même ; when on recharge, then aussi.
- Given les compteurs, then ils égalent la fonction de référence sur chaque fixture.

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | gap + blind + edge | Retour arrière supprime en silence le nœud sélectionné du graphe masqué | high | `GraphCanvas` ne fixe pas `deleteKeyCode` (défaut React Flow : Backspace, écouté sur `document`) ; `onNodesChange` → `deleteNode` | patch |
| 2 | edge | P (aperçu de scénario) reste actif en Script | medium | `GraphEditor.tsx:283`, hors `silencedWhen` | patch |
| 3 | blind + edge | Actions ▾ en Script : l'action tourne avant que le canvas soit visible (0×0) | medium | `revealCanvas()` puis `action.run()` dans le même tick | patch |
| 4 | blind + edge | Scène ouverte en `vue=script` : canvas initialisé à 0×0, mal cadré au passage en Graphe | maybe-false | à prouver par e2e (ALT+2 après ouverture en Script, nœud visible) | patch (test + correctif si rouge) |
| 5 | blind | Nœud créé en Script jamais mesuré | maybe-false | même e2e : après Écrire, ALT+2, nœud visible | patch (test) |
| 6 | blind + edge | Écrire sous une issue sans barre de test : nœud orphelin | low | repli `test-node-…` non vérifié avant `addNode` ; correction directe | patch |
| 7 | blind + edge | `writeOpening` hors étape d'annulation unique | medium | `ensureSceneStored` + `addNode` hors `runAsSingleUndoStep` | patch |
| 8 | blind + edge | « FIL ▾ » affiché pour une scène vide ; popover reste ouvert après un clic d'entrée | low | `threadSlot && !threadInline` sans `!isEmpty` ; correction directe | patch |
| 9 | blind | `aria-readonly` sur un `div` sans rôle ; pas d'`aria-controls` sur « FIL ▾ » | low | balisage ; correction directe | patch |
| 10 | blind | Deux boutons « Suivre » par réponse | false | imposé par l'intent gelé (numéro et état en boutons) | rejet |
| 11 | blind | Fil d'Ariane sans marque pour un saut `nextNode`, libellé « RÉPLIQUE » | low | rare (modèle sans « continuer ») ; changement de format | rejet |
| 12 | blind | Test des compteurs non indépendant des helpers | medium | `referenceCounters` réutilise `countOpenTestOutcomes` etc. | patch (valeurs du forgeron écrites en dur, calculées ici) |
| 13 | gap + blind | Aucun test de `silencedWhen`, du filtrage d'Actions ▾, de `narrationStyle`, de la branche `nextNode` absente | medium | aucun appel avec `canvasHidden` dans les tests | patch |
| 14 | blind | Après Écrire, aucune voie vers la réplique créée | false | CTRL+CLIC et l'ouverture dans le graphe sont le lot B ; l'invite le dit | rejet |
| 15 | blind | Chemins gardés jamais purgés ; e2e après rechargement peu exigeant | low | quelques octets par scène ; e2e : assertion du fil d'Ariane ajoutée | patch (e2e) |
| 16 | blind | `test-tiers.md` et `CLAUDE.md` non mis à jour | low | fichiers d'agent | defer |
| 17 | edge | `null` dans `choices` : index décalé | false | le document Unity ne porte pas de choix `null` (schéma) | rejet |
| 18 | edge | Clic sur la réponse déjà suivie tronque le chemin plus bas | medium | `followStep` coupe toujours | patch |
| 19 | edge | `pendingScroll` resté en attente | low | rare, sans dommage | rejet |
| 20 | edge | Élision « de Yvain » | low | regex incomplète ; correction directe | patch |
| 21 | edge | Statut autre que `accepted`/`pending` | false | seuls ces deux statuts existent (`DialogueNode.tsx:89`) | rejet |

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/scriptPath.test.ts src/components/scene --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; `npx playwright test e2e/scene-script.spec.ts` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440, 1100 et 390 px : comparé au board `Main`.
