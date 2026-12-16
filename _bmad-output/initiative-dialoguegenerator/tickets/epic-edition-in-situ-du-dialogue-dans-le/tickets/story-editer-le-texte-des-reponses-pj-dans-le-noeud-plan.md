---
title: 'Story 18.6 lot B — Ajouter et supprimer une réponse dans la carte et le bloc, retrait du panneau'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: '41dd6f21ff6a05a8eb403ce7e20618f27fddc64b'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-18-6a-texte-des-reponses-dans-la-carte-et-le-bloc.md'
  - '{project-root}/docs/design/refonte-scene/Carte.dc.html'
  - '{project-root}/docs/design/refonte-scene/Gestes.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la scène, le texte des réponses s'écrit sur place (lot A) mais ajouter ou supprimer une réponse passe encore par le panneau. Par ailleurs, un ajustement d'ensemble différé du chargement (`pendingFitView`) repasse la vue au palier « lire » après un zoom ou un recentrage et démonte le champ en pleine frappe (« Et son fourreau. » enregistré « Et son four »).

**Approach:** « + Réponse » et une suppression au survol ou au focus dans la carte (palier « écrire ») et le bloc du Script, avec toast « Annuler », et retrait de ces deux gestes du panneau et de l'onglet Éditer avec scène. Un ajustement automatique du chargement n'est plus joué une fois la vue déplacée par autre chose que lui.

## Boundaries & Constraints

**Always:**
- « + Réponse » (board `Carte` : 30 px, padding gauche 45 px, filet haut) sous la liste, dans la carte et sous les réponses du bloc (ou sous « AUCUNE RÉPONSE ») ; ajoute `{ choiceId, text: '', targetNode: 'END' }` avec `choiceId = stableChoiceId(nodeId, i)` au premier `i` libre du nœud, puis ouvre le champ de cette réponse. Masqué au maximum du schéma (8, 4 si `cutsceneMode`).
- **2a** : sur une réplique sans réponse, la première réponse prend la suite écrite (`nextNode` → son `targetNode`, `nextNode` retiré) ; le lien reste, rien ne se détache.
- Suppression : bouton de 24 px « Supprimer la réponse NN », visible au survol ou au focus de la ligne, sans modale ; toast « Réponse supprimée · Annuler CTRL+Z » (board `Gestes` n° 02) ; « Annuler » n'appelle `undo` que si le sommet de la pile est encore l'étape de la suppression. **3a** : la dernière réponse se supprime aussi, la carte redevient « SUITE → ».
- Ajout et suppression = une étape d'undo chacun, jamais fondue avec une frappe ; la suite de la réponse supprimée reste dans le graphe (détachée), l'undo la raccroche.
- Mêmes gardes que le champ : palier « écrire », jamais en multi-sélection, invité ou sans droit (`useSceneReadOnly`) : aucun des deux gestes.
- **1a** : « + Ajouter un choix » et la suppression quittent `NodeEditorPanel` (partout, comme le texte au lot A) et `UnityDialogueEditor` quand il a une scène ; la mécanique de chaque réponse y reste. Le flush du panneau construit `choices` sur la liste du store (ligne du formulaire absente du store abandonnée, mécanique reprise par `choiceId`, sinon même index).
- `fitView` différé : l'ajustement du chargement (initial et `pendingFitView`) ne se joue plus si la vue a bougé depuis le dernier ajustement automatique ou si un recentrage (`focusNode`) a été servi pour ce document.
- Export Unity : golden inchangé.

**Décidé à l'approbation (2026-12-09, réponse de l'auteur relayée) :** spec gardée entière (~2 600 tokens), correctif `fitView` compris ; choix tranchés par l'agent acceptés (limite du schéma, suite détachée, +30 px).

**Never:** locuteur et titre (18.7) ; issues de test en sorties (20.8) ; popovers de mécanique (20.9) ; changer `DialogueNode` ; retirer le panneau ; backend ; `edgeSlice.updateChoiceEdgeLabel`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Ajout | carte à 2 réponses, « + Réponse » | réponse 03 vide, champ ouvert, « EN ÉCRITURE » | — |
| Ajout après suppression | ids `_0`, `_2` restants | nouveau `choice_<n>_1`, aucun doublon | — |
| 2a | réplique « SUITE → » vers n2 | réponse 01 vers n2, même cible | — |
| 3a | une seule réponse, supprimer | « SUITE → » dashed, toast | — |
| Annuler du toast | frappe ailleurs après la suppression | rien n'est défait | sommet de pile ≠ étape |
| Zoom 100 % puis frappe | scène tout juste ouverte | la vue reste à 100 %, saisie complète | — |

</frozen-after-approval>

## Code Map

- `frontend/src/store/slices/nodeSlice.ts` -- `addChoice(nodeId) → choiceKey | null` et `removeChoice(nodeId, choiceKey) → boolean` via `computeNodeUpdate` dans `runGraphTransaction` (une étape, `lastFieldEdit` clos d'office : le sommet de pile change). Reprojection et `testNodeSync` gèrent arêtes et barres de test.
- `frontend/src/utils/stableChoiceId.ts` -- `nextFreeChoiceId(nodeId, choices)`.
- `frontend/src/store/graphViewStore.ts` -- `choiceEditRequest { nodeId, choiceKey }`, servie par `DialogueChoiceField` (`editRequested` d'`InSituTextField`, comme la réplique).
- `frontend/src/components/graph/nodes/TextCardNode.tsx` -- `ChoiceRow` (bouton supprimer), `WriteBody` (« + Réponse », aussi sous « SUITE → ») ; `utils/textCardLayout.ts` `estimateTextCardHeight` +30 px.
- `frontend/src/components/scene/script/ScriptResponses.tsx`, `ScriptBlock.tsx` -- mêmes gestes ; le clic sur les boutons ne suit pas la réponse.
- Nouveau `frontend/src/components/scene/useChoiceGestures.ts` -- ajout + demande d'édition ; suppression + toast (`useToast`, action « Annuler » + indice CTRL+Z : `ToastAction.hint` optionnel dans `shared/Toast.tsx`).
- `frontend/src/components/graph/NodeEditorPanel.tsx:1300-1430` -- `ChoicesEditor` sans `append`/`handleRemoveChoice` ; `ChoiceEditor` sans `onRemove`.
- `frontend/src/utils/mergeNodeEditorForm.ts` -- `mergeDialogueNodeFormIntoStoreData` itère le store.
- `frontend/src/components/generation/UnityDialogueEditor.tsx:381-410,1418,1458` -- gestes masqués avec `openInSceneFilename`.
- `frontend/src/components/graph/GraphCanvas.tsx:104-177` -- garde des ajustements automatiques (viewport de référence après chaque ajustement auto, recentrage servi), remise à zéro par document.
- `e2e/graph-authoring-journey.spec.ts:233-239` -- boucle `toPass` retirée si le correctif tient ; `e2e/scene-script.spec.ts` CTRL+CLIC à rejouer.

## Tasks & Acceptance

**Execution:**
- [x] `nodeSlice.ts`, `stableChoiceId.ts` (+ `graphStore.choiceAddRemove.test.ts`) -- ids libres, 2a, 3a, test et issues retirés avec la réponse, une étape d'undo, frappe suivante = autre étape.
- [x] `graphViewStore.ts`, `DialogueChoiceField.tsx`, `useChoiceGestures.ts`, `Toast.tsx` (+ tests) -- demande d'édition, toast et garde du sommet de pile.
- [x] `TextCardNode.tsx`, `textCardLayout.ts` (+ `TextCardNode.test.tsx`) -- gestes, gardes palier/multi-sélection/invité, hauteur estimée.
- [x] `ScriptResponses.tsx`, `ScriptBlock.tsx` (+ tests) -- gestes, suivi du chemin intact.
- [x] `NodeEditorPanel.tsx`, `mergeNodeEditorForm.ts`, `UnityDialogueEditor.tsx` (+ tests migrés) -- retrait 1a, fusion sur le store.
- [x] `GraphCanvas.tsx` (+ `GraphCanvas.loadFit.test.tsx`) -- garde des ajustements automatiques ; régression : focus puis dimensions mesurées → pas d'ajustement d'ensemble.
- [x] `e2e/scene-graph.spec.ts`, `e2e/scene-script.spec.ts`, `graph-authoring-journey.spec.ts` -- ajouter, supprimer, annuler, recharger ; specs qui ajoutaient un choix au panneau migrées.
- [x] README § 13, `CLAUDE.md`, `.claude/rules/graph_editor.md`, `deferred-work.md` (entrées livrées retirées).

**Acceptance Criteria:**
- Given une carte au palier « écrire », when j'ajoute une réponse, tape, supprime une autre, puis recharge, then le document a la réponse écrite, sans l'autre, et `validate-schema` passe.
- Given le panneau ouvert, then aucun bouton n'ajoute ni ne supprime de réponse, et son flush ne recrée pas une réponse supprimée dans la scène.

## Design Notes

Le correctif `fitView` traite la cause (un ajustement auto rejoué après un autre mouvement) plutôt que de garder le champ monté à un palier où la carte n'a pas sa forme d'écriture. Référence : viewport relevé juste après chaque ajustement auto (durée 0, lecture immédiate) ; un ajustement différé dont le viewport courant en diffère est abandonné.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/scene src/components/graph src/__tests__/TextCardNode.test.tsx src/__tests__/NodeEditorPanel* src/__tests__/mergeNodeEditorForm.test.ts src/__tests__/graphStore.* src/__tests__/GraphCanvas.* src/components/generation --reporter=dot` -- vert
- `npm --prefix frontend run lint`, `typecheck` -- zéro erreur ; `npm run test:premerge` -- vert
- `npx playwright test e2e/scene-graph.spec.ts e2e/scene-script.spec.ts e2e/graph-authoring-journey.spec.ts` -- vert, clé LLM vidée

**Manual checks:**
- Captures headless : « + Réponse » et bouton supprimer au survol (carte), toast, bloc du Script, panneau sans gestes.

## Implementation Notes

- **Store** : `addChoice` / `removeChoice` (`nodeSlice`) passent par `editChoiceList`, qui modifie le document puis le reprojette (`reprojectDocument`, extrait des deux `update*InDocumentSoT`) ou, hors document, met le nœud à jour directement en retirant l'arête `nextNode` devenue sans objet. `lastFieldEdit` remis à `null` avant la transaction : la frappe suivante ouvre une autre étape. Le `choiceId` se calcule sur la liste du nœud **et** des réponses déjà ajoutées dans la même édition (`nextFreeChoiceId`). La sélection est gardée si le nœud sélectionné survit (`keepSelectionOnSurvivors`) : supprimer une réponse testée retire la barre de test, qui pouvait être sélectionnée.
- **Gestes** : `useChoiceGestures(nodeId)` (ajout → `requestChoiceEdit`, effacement de l'erreur inline `choices` ; suppression → toast `info` dont l'action compare le sommet de `undoStack` à celui relevé juste après la suppression). Un seul toast de suppression à la fois (le précédent, qui ne pourrait plus rien annuler, est retiré). `ToastAction.hint` affiche « CTRL+Z » en mono dans le bouton (nom accessible « Annuler CTRL+Z », le même que ↶ de la barre : les e2e visent le libellé du toast).
- **Après revue** : une suppression réécrit le chemin gardé du Script (`pathAfterChoiceRemoved`, `utils/scriptPath.ts`) — réponse suivie retirée : le chemin s'arrête au bloc ; réponse suivie plus bas : son index recule. `nextFreeChoiceId` réserve `stableChoiceId(nodeId, i)` à toute réponse sans id à l'index `i` (elle le recevra à l'enregistrement). Barre de test sélectionnée disparue : `selectedNodeId` et `selectedNodeIds` reprennent tous deux la réplique. Après une suppression, le focus va à « + Réponse » de la carte ou du bloc (`useFocusAddAfterRemoval`, sans défilement). Révélation au survol/focus et style du bouton de 24 px partagés par les deux hôtes : `components/scene/choiceRowGestures.ts`.
- **Carte** : le bouton de suppression occupe la colonne du numéro (12 px, 24 × 24) et ne se montre qu'au survol ou au focus de la ligne : la carte garde sa géométrie. Seul l'hôte affiché sert la demande d'édition (`acceptEditRequest={!canvasHidden}` dans la carte ; le Script n'est monté qu'en vue Script). `estimateTextCardHeight` compte toujours la rangée (+30 px), écrivable ou non : l'estimation ne dépend pas des droits.
- **Script** : 4e colonne de 24 px dans la grille des réponses ; boutons en `stopPropagation`, le clic ne suit jamais la réponse. « + Réponse » aussi sous « AUCUNE RÉPONSE ». Pas de garde de multi-sélection (comme le champ du bloc).
- **Panneau** : `ChoicesEditor` n'est plus qu'une liste (mécanique de chaque réponse) avec « Écrire dans la scène » ; `ChoiceEditor` perd `onRemove`. `mergeDialogueNodeFormIntoStoreData` et `applyStoreConnectionFieldsToDialogueFormChoices` itèrent le store, dans **son** ordre (deux tests anciens qui attendaient l'ordre du formulaire ont été mis à jour : l'ordre ne se change plus dans le panneau). `formChoiceFor` : même `choiceId`, sinon même index sauf si les deux ids existent et diffèrent.
- **fitView** : `runAutoFit(reference)` dans `GraphCanvasInner` ; référence = viewport relevé juste après le dernier ajustement automatique, ou à défaut celui du moment de la demande ; `focusServed` posé par l'effet de recentrage ; remise à zéro au changement de document. `pendingFitView` passe à une durée 0. Tolérance 0,5 px / 0,001 de zoom. Le test de régression échoue (2/4) si les deux gardes sont neutralisées. Effet de bord attendu et constaté : le CTRL+CLIC de `scene-script.spec.ts` (« recentrage puis ajustement d'ensemble », préexistant, 4 échecs sur 4 sur `main`) passe ; entrée retirée de `deferred-work.md`.
- **e2e** : `graph-authoring-journey.spec.ts` ajoute les réponses dans les cartes (« + Réponse », frappe, ÉCHAP) puis ne fait que viser leur cible dans l'inspecteur (`linkChoiceTo`) ; boucle `toPass` retirée. Nouveaux tests dans `scene-graph.spec.ts` (ajout, suppression au survol, « Annuler » du toast, suppression, rechargement, suite détachée gardée) et `scene-script.spec.ts` (ajout, suppression, rechargement, chemin suivi intact). Lancés sur des ports de rechange (3010 / 4253, configuration temporaire hors dépôt) : 3000 et 4243 étaient occupés par des serveurs d'autres sessions.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | edge (+ claim) | Supprimer une réponse d'index inférieur à celle suivie fait suivre au Script une autre réponse | medium | `scriptPathStore` garde `choiceIndex` ; le test « le chemin s'arrête au bloc » ne vérifiait que le premier bloc | patch |
| 2 | edge (+ claim) | `nextFreeChoiceId` ne réserve pas l'id implicite d'une réponse sans id : doublon à l'enregistrement | medium | `documentToGraph` donne `stableChoiceId(node, idx)` aux réponses sans id ; le test attendait le doublon | patch |
| 3 | edge | Repli par index de `formChoiceFor` entre réponses sans id après une suppression | low | Réponses sans id = documents anciens seulement (ids posés à la projection) ; correctif = garde nouvelle | reject |
| 4 | edge | Deux réponses au même `choiceId` : une suppression retire les deux | low | Document corrompu seulement, même verdict qu'en 18.6 lot A (#16) | reject |
| 5 | edge + verif. | Branche sans document d'`editChoiceList` : arêtes et barres non nettoyées | low | Inatteignable dans l'app : la scène charge toujours un document (document source de vérité) ; seuls des tests de composants la prennent | reject |
| 6 | edge | Barre de test sélectionnée qui change de réponse après décalage d'index | low | Cas rare (barre sélectionnée + suppression d'une réponse antérieure) ; correctif = suivi de propriété | reject |
| 7 | blind + edge + verif. | `keepSelectionOnSurvivors` : `selectedNodeId` revient à la réplique, `selectedNodeIds` vide | medium | Les gardes de multi-sélection et React Flow lisent `selectedNodeIds` ; test qui figeait `[]` | patch |
| 8 | edge | Nœud absent du document : clic sans effet ni message | false | Graphe projeté depuis le document en scène : un nœud du graphe y existe toujours | reject |
| 9 | edge + blind | MAJ+clic sur « + Réponse » : champ ouvert en multi-sélection ; pas de `stopPropagation` | low | Geste improbable ; correctif = garde nouvelle | reject |
| 10 | edge | Suppression au clavier : focus perdu sur `document.body` | medium | « Tout se fait au clavier » (epic 20) ; la ligne se démonte | patch |
| 11 | edge | `focusServed` posé avant un recentrage annulé : ni recentrage ni ajustement | false | Le minuteur du recentrage n'est annulé que par un recentrage suivant (qui se joue) ou le démontage du canvas | reject |
| 12 | blind | Deux boutons au nom « Annuler CTRL+Z » (toast et ↶) | low | Vrai ; le toast est éphémère et dit « Réponse supprimée » ; correctif = nouveau paramètre `ToastAction` | reject |
| 13 | blind | Second lien « Écrire dans la scène » de même nom dans le panneau | low | Même verdict qu'en 18.6 lot A (#7), contexte de la section | reject |
| 14 | blind | Onglet Éditer sans scène : 4 réponses au plus, la scène 8 | low | Antérieur au lot (limite de `UnityDialogueEditor` sans scène, hors périmètre) | reject |
| 15 | blind | Hauteur estimée : +30 px même au maximum ou en lecture seule | low | Sur-réserve de 30 px dans des cas rares ; correctif = paramètre de contexte à l'estimation | reject |
| 16 | blind | Révélation survol/focus et style du bouton écrits deux fois | low | Deux hôtes qui divergeraient (carte, Script) ; correction directe | patch |
| 17 | verif. | Les +30 px de `estimateTextCardHeight` ne sont vérifiés par aucun test | medium | Tous les tests relisent l'estimation par la même fonction | patch |
| 18 | blind | Suppression de la réponse en cours d'écriture non testée | maybe-false | Le démontage d'un champ ouvert signale la fin d'écriture depuis 18.6 lot A (#4) ; non testé ici | reject (low si vrai) |
| 19 | blind | `deferred-work.md` : entrée `updateChoiceEdgeLabel` périmée ; entrée livrée gardée avec `status: done` | low | Texte « retirer avec le lot B » faux ; deux traitements des entrées livrées | patch |
| 20 | blind | Réponses ajoutées exposées au flush silencieux `requestFlush` (zod) | low | Déjà consigné dans `deferred-work.md` (préexistant, poussée différée qui écrit quand même) | reject |
| 21 | blind | `typeof getViewport === 'function'` dans `GraphCanvas` : garde inutile en prod | low | Ne sert qu'aux mocks partiels ; retirer impose de reprendre plusieurs mocks de tests | reject |
| 22 | blind | Animation de l'ajustement après mesure perdue (200 ms → 0) non documentée | low | Notée dans les Implementation Notes ; effet visuel mineur | reject |
| 23 | blind | Assertion finale de `graph-authoring-journey` sans `poll`, dépend de l'ordre | low | Passe de façon déterministe après le `poll` des liens ; e2e non typé | reject |
| 24 | revue de l'orchestrateur | Toast en haut à droite (conteneur global) au lieu d'en bas au centre du canvas (board `Gestes` n° 02) | low | Capture `3-toast-annuler.png` ; position commune à tous les toasts de l'app | defer |
