---
title: Story 18.6 lot B — Ajouter et supprimer une réponse dans la carte et le bloc, retrait du panneau
type: feature
ticket: 6
created: '2026-12-09'
status: done
baseline_revision: 41dd6f21ff6a05a8eb403ce7e20618f27fddc64b
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-18-6a-texte-des-reponses-dans-la-carte-et-le-bloc.md'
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

## Critères de l'épic (epics v6, epic-18.md)

As a **auteur de dialogues**,
I want **écrire le texte de chaque réponse joueur directement sur sa ligne dans le nœud**,
So that **j'écris une réplique et ses réponses d'un seul geste, au même endroit**.

> **Tranche 2 d'Epic 20, après 18.5b.** Critères réécrits le 2026-11-20 : les réponses ne sont plus les « lignes » de 18.2 (remplacée) mais celles du bloc de script (20.6) et de la carte (20.7), jamais coupées, un port chacune.

**Acceptance Criteria:**

**Given** un bloc de script, ou une carte au palier « écrire », avec N réponses
**When** je clique une fois dans le texte d'une réponse
**Then** le champ de 18.5a s'y monte, curseur à la position cliquée, et je peux écrire, selon les mêmes règles qu'en 18.5a et 18.5b
**And** `choices[].text` passe en lecture seule dans `NodeEditorPanel` et l'onglet Éditer

**Given** la liste des réponses d'un bloc ou d'une carte
**When** je veux en ajouter ou en retirer une
**Then** « + Réponse » est sous la liste ; la suppression apparaît au survol ou au focus de la réponse, avec toast d'annulation, sans modale

**Given** que je modifie le texte d'une réponse
**When** la valeur est poussée au store
**Then** `choices` est reconstruit depuis le tableau **courant du store** avec un seul `text` changé (garde-fou 3)
**And** `choiceId` est **inchangé**, `targetNode` est **préservé** — test de régression vérifiant que l'arête sortante pointe toujours vers le même nœud
**And** l'ordre de `choices[]` est inchangé

**Given** une réponse portant un `test` (skill check)
**When** j'édite son texte
**Then** la barre de test dérivée garde son **identifiant** et ses **quatre arêtes de résultat** pendant toute la frappe (après 20.8 : les quatre handles d'issue de la réponse et leurs `test*Node`)
**And** `updateDialogueNodeDirectly` (`nodeSlice.ts:292-340`) reconstruit les TestNodes sans les recréer — conformité `.claude/rules/testnode_sync.md`
**And** un test de régression couvre la frappe continue sur un choix porteur de test

**Given** une réponse dont le texte devient vide
**When** je quitte le champ
**Then** la réponse **n'est pas supprimée** et son `choiceId` est conservé
**And** elle porte « ▲ RÉPONSE VIDE » : un avertissement, pas une erreur de saisie (board `Carte`), relié au champ par `aria-describedby` (UX-DR11)

**Given** un nœud sans réponse (`nextNode` simple)
**When** sa carte ou son bloc est rendu
**Then** aucune réponse n'est affichée

**Given** une frappe continue dans une réponse du **bloc de script**
**When** elle est poussée au store
**Then** les mêmes garanties de liens s'appliquent (`choiceId`, ordre, `targetNode`, `test*Node`) : c'est le même champ, avec le même test

**Given** un document exporté vers Unity après édition in-situ
**When** la validation de schéma s'exécute
**Then** le document reste conforme v1.1.0 et `choiceId` est présent sur chaque réponse (ADR-008)

**Modes lecture seule :** les exclusions de 18.5a s'appliquent identiquement.

**Dimensionnement :** 1 session, le composant de champ étant posé par 18.5a.

**References:** FR124, FR126, ADR-008, UX-DR11, `testnode_sync`, garde-fou 3, stories 18.5a, 18.5b, 20.6, 20.7

---


## Prior builds

### spec-18-6a-texte-des-reponses-dans-la-carte-et-le-bloc.md (archive-v6/implementation-artifacts/spec-18-6a-texte-des-reponses-dans-la-carte-et-le-bloc.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la scène, la réplique s'écrit sur place (18.5b) mais pas ses réponses : leur texte s'écrit encore dans le panneau, qui reste un second écrivain de `choices[].text`.

**Approach:** Monter le champ d'écriture de 18.5a sur le texte de chaque réponse de la carte (palier « écrire ») et du bloc de script, et passer `choices[].text` en lecture seule dans `NodeEditorPanel` et `UnityDialogueEditor` (A14), avec « Écrire dans la scène ».

## Boundaries & Constraints

**Always:**
- Mêmes règles que la réplique (18.5a, 18.5b) : un clic dans le texte d'une réponse = curseur au point cliqué, texte brut avec ses `*…*`, ÉCHAP sort, `data-store-undo`, « EN ÉCRITURE » dans l'en-tête ; carte au palier « écrire » seulement, jamais pendant une multi-sélection (lue au clic) ; invité ou sans droit (`useSceneReadOnly`) : lecture, aucune affordance. Dans le bloc, le clic sur le texte ne suit pas la réponse ; numéro et état la suivent comme avant ; CTRL+CLIC ouvre dans le graphe.
- Chaque frappe reconstruit `choices` depuis le tableau **courant** du store avec un seul `text` changé : `choiceId`, ordre, `targetNode`, `test*Node` inchangés ; id de la barre de test et ses quatre arêtes de résultat stables pendant toute la frappe ; l'arête suit le texte sans être recréée. En scène, la frappe ne reprojette pas tout le graphe (voie rapide, résultat identique à une reprojection). Une frappe dans une autre réponse ou dans la réplique ouvre une autre étape d'undo.
- Réponse vidée : jamais supprimée, `choiceId` gardé ; « ▲ RÉPONSE VIDE » sur la ligne, relié au champ par `aria-describedby`.
- Verrou (A14) : `choices[].text` en lecture seule dans `NodeEditorPanel` partout et dans `UnityDialogueEditor` quand il a une scène, avec « Écrire dans la scène » ; aucun chemin de flush (debounce, démontage, changement de sélection, `onSubmit`, pré-flush de CTRL+Z, suppression d'un choix) n'écrit le texte d'une réponse existante ; les autres champs d'une réponse s'écrivent comme avant, `targetNode` préservé. Tests A, B, C de 18.3 appliqués à une réponse.
- Export Unity : document v1.1.0 conforme, `choiceId` sur chaque réponse ; golden inchangé.

**Décidé à l'approbation (2026-12-09, réponses de l'auteur relayées) :** story découpée en deux lots. Ce lot A ne porte que le texte. Le lot B (ajouter et supprimer une réponse dans la scène, retrait des mêmes gestes du panneau et de l'onglet Éditer, choix 1a, 2a, 3a) est noté dans `deferred-work.md`.

**Never:** ajout ou suppression d'une réponse, ni retrait de « + Ajouter un choix » du panneau (lot B) ; locuteur et titre (18.7) ; issues de test en sorties (20.8) ; popovers (20.9) ; changer `DialogueNode` (section Graphe de `/`) ; retirer le panneau ou basculer `legacyInspector` ; backend.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Clic dans la réponse 02 d'une carte, 100 % | 1 carte | carte sélectionnée, champ sur la réponse 02, « EN ÉCRITURE » |
| Frappe continue dans une réponse à test | barre + 4 issues écrites | `choiceId`, `test*Node`, id de barre et arêtes de résultat inchangés à chaque frappe |
| Texte effacé puis ÉCHAP | — | réponse gardée, « ▲ RÉPONSE VIDE » |
| Panneau ouvert sur n1, frappe dans une réponse de la carte n1 | A | le panneau montre le nouveau texte, aucun flush ne le réécrit |
| Frappe dans n1 puis clic n2 / sauvegarde | B / C | n1 et le document gardent la saisie |
| Clic dans une réponse au palier « lire », ou lasso | — | aucun champ |
| Invité | carte ou bloc | lecture, aucun champ |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/DialogueLineField.tsx` -- champ de 18.5a/18.5b, propre à `line` (`readLine`, `commitLine`, `clearDocumentFieldError(…,'line')`, demande d'édition). Le rendre générique (valeur lue, écrivain, champ d'erreur, description supplémentaire) sans changer le comportement de la réplique : par exemple un `InSituTextField` partagé et deux enveloppes, `DialogueLineField` et `DialogueChoiceField`. Variantes typographiques des réponses (carte : sans 13,5 px / 1,5 ; bloc : 15 px / 1,55), boîte à marge négative pour que le texte ne bouge pas en entrant. La demande d'édition (`nodeEditRequest`) reste à la réplique.
- `frontend/src/store/slices/nodeSlice.ts:463-478,659-701` -- `patchLineOnly` et `updateNode` (coalescence par `editKey`). Ajouter `updateChoiceText(nodeId, choiceKey, text)` (clé = `choiceId ?? __idx_<i>`) : choix lu dans le store courant, voie rapide en scène (document, données du nœud, `line` de la barre de test, `data.choiceText` et `label` des arêtes de ce choix), sinon `computeNodeUpdate` ; clé de rafale par choix. Reprojection de référence : `documentToGraph.ts:178-188` (`truncateChoiceLabel`), `testNodeSync.ts:287` (la barre copie `choice.text`). Id de barre `test-node-{nodeId}-choice-{index}` : stable, l'index ne change pas.
- `frontend/src/components/graph/nodes/TextCardNode.tsx:341-423` -- `ChoiceRow` : le texte devient le champ (props `nodeId`, `readOnly`, garde multi-sélection `atMostOneCardSelected`), « EN ÉCRITURE » via `onEditingChange` (un seul état « en écriture » par carte, réplique ou réponse). Handles `choice:${choiceId}` inchangés, hors de toute zone qui défile. Palier « lire » / « situer » : inchangés.
- `frontend/src/components/scene/script/ScriptResponses.tsx` -- le span `script-response-text` (qui arrête déjà le clic) héberge le champ ; `ScriptBlock.tsx:142-161` passe `nodeId`, `readOnly`, et met « EN ÉCRITURE » aussi pour une réponse. Commentaire d'en-tête « son champ arrive avec 18.6 » à mettre à jour.
- `frontend/src/utils/mergeNodeEditorForm.ts:31-85,200-217` -- `text` de chaque réponse repris du choix du store (par `choiceId`, index si aucun n'en a), comme `withStoreLine` ; une ligne ajoutée dans le panneau et pas encore dans le store garde son texte vide. `textFingerprintFromNodeData` ne compte plus les textes des réponses (le panneau les lit dans le store).
- `frontend/src/components/graph/ChoiceEditor.tsx:136-180` -- texte de la réponse lu dans le store (`DialogueLineText`, rôle `textbox` `aria-readonly`, « Réponse vide » si vide) + `WriteInSceneLink` ; `NodeEditorPanel.tsx:1317-1370` -- `handleRemoveChoice` reprend les textes du store (`formText || storeText || 'Choix'` aujourd'hui) ; ajout et suppression restent (lot B).
- `frontend/src/components/generation/UnityDialogueEditor.tsx:1140-1150` -- avec `openInSceneFilename` : texte de réponse en lecture (`DialogueLineText`) + lien, comme la réplique (`:1010-1016`) ; sans scène, inchangé.
- Tests à garder verts : `__tests__/TextCardNode.test.tsx`, `NodeEditorPanel.*.test.tsx` (`lineLock`, `storeTextResync`, `newNodeNoInheritedChoices`…), `mergeNodeEditorForm.test.ts`, `scene/DialogueLineField.test.tsx`, `scene/script/*.test.tsx`, `graphStore.updateNodeUndo.test.ts`, golden Unity. Un test qui exigeait d'écrire un texte de réponse dans le panneau migre vers le verrou, il ne se supprime pas.

## Tasks & Acceptance

**Execution:**
- [x] `nodeSlice.ts` (+ `graphStore.choiceText.test.ts`) -- `updateChoiceText` ; P0 : frappe continue sur réponse à test (ids, ordre, `targetNode`, `test*Node`, id de barre, arêtes) ; voie rapide égale à la reprojection ; rafales séparées par réponse.
- [x] `DialogueLineField.tsx` (+ tests) -- généralisation, champ de réponse, description « réponse vide ».
- [x] `TextCardNode.tsx` (+ `TextCardNode.test.tsx`) -- réponses écrivables au palier « écrire ».
- [x] `ScriptResponses.tsx`, `ScriptBlock.tsx` (+ tests) -- réponses écrivables, suivi du chemin intact.
- [x] `mergeNodeEditorForm.ts`, `ChoiceEditor.tsx`, `NodeEditorPanel.tsx` (+ `NodeEditorPanel.choiceTextLock.test.tsx` : A, B, C sur une réponse, `targetNode` préservé) -- verrou.
- [x] `UnityDialogueEditor.tsx` (+ test) -- verrou avec scène.
- [x] `e2e/scene-graph.spec.ts`, `e2e/scene-script.spec.ts` -- écrire une réponse, ÉCHAP, recharger : conservée (sans LLM) ; migrer les specs e2e qui tapaient un texte de choix dans le panneau.
- [x] README § 13 (ligne Graphe), `CLAUDE.md` et `.claude/rules/graph_editor.md` (les réponses s'écrivent dans la carte et le bloc), `deferred-work.md` (entrées « reste vrai pour les réponses » de 18.5b).

**Acceptance Criteria:**
- Given une scène en Graphe à 100 %, when je clique une fois dans une réponse et tape, then le store reçoit chaque frappe, l'arête vers la suite reste la même, et l'inspecteur reste en lecture.
- Given la scène rechargée après une saisie dans une réponse du bloc de script, then la saisie est là et `validate-schema` passe.

## Design Notes

Voie rapide : comme la réplique en 20.2, une reprojection par frappe coûte trop à 500 répliques. Le choix ne change ni d'index ni d'identité : seuls changent son `text`, la `line` de sa barre de test et `choiceText`/`label` de ses arêtes. Le test compare le résultat à `computeNodeUpdate`.

Verrou au point unique (comme `withStoreLine`) : tous les flushs passent par la fusion, donc A, B, C tombent ensemble ; `handleRemoveChoice`, qui contourne la fusion, est corrigé à part.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/scene src/components/graph src/__tests__/TextCardNode.test.tsx src/__tests__/NodeEditorPanel* src/__tests__/mergeNodeEditorForm.test.ts src/__tests__/graphStore.choiceText.test.ts src/components/generation --reporter=dot` -- vert
- `npm --prefix frontend run lint` et `typecheck` -- zéro erreur ; `npm run test:premerge` -- vert
- `npx playwright test e2e/scene-graph.spec.ts e2e/scene-script.spec.ts` -- vert (clé LLM vidée)

**Manual checks:**
- Captures headless : carte avec une réponse en écriture (board `Carte`), bloc de script avec une réponse en écriture, panneau verrouillé.

## Implementation Notes

- **Champ générique** : `DialogueLineField` est devenu une enveloppe de `components/scene/InSituTextField.tsx` (valeur, `onCommit`, `targetKey`, variantes `card`/`script`/`choiceCard`/`choiceScript`, `describedBy`) ; `DialogueChoiceField.tsx` est le champ d'une réponse (clé `choiceKeyOf`, écriture par `updateChoiceText`, efface l'erreur inline `choices.<i>.text`). Les demandes d'édition (`nodeEditRequest`) restent servies par la réplique seule.
- **« EN ÉCRITURE » unique par hôte** : `useEditingFields` (ensemble des champs ouverts) dans la carte et le bloc ; passer de la réplique à une réponse ne fait pas clignoter le marqueur.
- **Store** : `updateChoiceText(nodeId, choiceKey, text)` dans `nodeSlice`, clé `choiceId ?? __idx_<i>` (`choiceKeyOf`, `utils/stableChoiceId.ts`) ; `commitFieldEdit` factorisé avec `updateNode` (même coalescence, `editKey` `nodeId:choice:<clé>:text`). Voie rapide en scène (`patchChoiceTextOnly`) : document, données du nœud, `line` de la barre de test, `label`/`choiceText` des arêtes de ce choix ; ailleurs, `computeNodeUpdate`. Égalité avec la reprojection testée (`graphStore.choiceText.test.ts`).
- **Verrou** : la fusion reprend `text` du choix du store résolu comme `targetNode` (par `choiceId`, sinon même index) ; une ligne absente du store garde `''`. Écart de formulation assumé : le repli par index s'applique aussi quand un seul côté a un `choiceId`, comme pour `targetNode`, pour ne jamais vider un texte écrit dans la scène. `textFingerprintFromNodeData` ne compte plus le texte des réponses.
- **Schéma zod** : `choiceSchema.text` n'exige plus `min(1)` — le panneau ne possède plus ce texte, et une réponse vide est un avertissement (« ▲ RÉPONSE VIDE »), pas une erreur qui bloquerait le flush du formulaire.
- **Indice** « Texte brut · Échap pour sortir » aussi sous un champ de réponse (mêmes règles que la réplique).
- **Arêtes sans `choiceId`** : `buildChoiceEdge` (arêtes posées par `connectNodes`) ne met pas `choiceId` dans `data` pour une réponse sans id ; la voie rapide reconnaît aussi l'arête par sa poignée `choice:<clé>` (test « by its handle », contre-épreuve faite).
- **e2e migrés** : `documents-layout-adr008.spec.ts` (texte du choix en lecture dans le panneau), `graph-authoring-journey.spec.ts` (le panneau ajoute la ligne et sa cible, les textes s'écrivent dans les cartes de la scène, vérifiés sur disque).

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind + verif. (autres) | Un `fitView` différé démonte le champ pendant la frappe ; l'e2e du parcours contourne, celui de scene-graph pas | medium | Décrit et reproduit par l'implémentation (« Et son four ») ; touche déjà la réplique de 18.5b, donc antérieur à 18.6 | defer |
| 2 | blind | `TextCardNode` recopie `choiceId ?? __idx_<i>` au lieu de `choiceKeyOf` | low | `TextCardNode.tsx:120` : clé locale identique, passée à `DialogueChoiceField` qui résout par `choiceKeyOf` : deux définitions de la même clé dans un seul fil | patch |
| 3 | blind | Quatre prédicats de « réponse vide » (`*` seul : carte vide, champ et Script non vides) | low | Vrai pour `*` ; `displayedChoiceText` et `choiceIsEmpty` préexistent ; cas rare, correctif = prédicat partagé nouveau | reject |
| 4 | blind + edge | « EN ÉCRITURE » reste allumé si le champ se démonte ouvert | medium | `InSituTextField` ne signale `false` qu'au changement de `active` ; ex. : ajout d'une réponse au panneau, clic dedans, CTRL+Z → la ligne disparaît, l'ensemble garde `choice:<clé>` (`ScriptBlock` ne le vide jamais) | patch |
| 5 | blind | Scénario C ne vérifie pas `targetNode` | low | `NodeEditorPanel.choiceTextLock.test.tsx` part de `edges: []` ; la matrice demande que le document garde la saisie, la fusion protège `targetNode` | patch |
| 6 | blind | Script : la description d'une réponse vide est l'`aria-label` du bouton d'état | low | `describedBy={stateId}` vise un `<button aria-label="Suivre la réponse NN · …">` ; le calcul de description prend l'`aria-label` : le lecteur entend une consigne d'action | patch |
| 7 | blind | Liens « Écrire dans la scène » de même nom, un par réponse | low | Vrai ; but déterminable par le contexte de la ligne (WCAG 2.4.4) ; correctif = renommage d'un composant partagé avec 18.5b | reject |
| 8 | blind | L'indice sous un champ de réponse fait grandir la carte et bouger les poignées | low | Vrai (~25 px) ; même règle que la réplique de 18.5b, acceptée ; les poignées gardent leurs ids, React Flow suit la taille | reject |
| 9 | blind | Coût des abonnements `nodes.find` par réponse | false | Seuls les champs montés s'abonnent : cartes visibles (`onlyRenderVisibleElements`) et blocs du chemin lu dans le Script ; même motif que `DialogueLineField` (18.5b) | reject |
| 10 | blind | `<div>` dans `<span>` dans `ScriptResponses` | low | `InSituTextField` rend une `<div>` racine, enveloppée par deux `<span>` (`script-response-text` et la couleur) ; correction directe | patch |
| 11 | blind + edge | Repli par index quand le `choiceId` du formulaire manque au store (fusion, `ChoiceEditor`) ; pas de test d'A14 pour l'onglet Éditer | maybe-false | Le repli préexiste pour `targetNode` ; le panneau réinitialise son formulaire quand le store change, à vérifier qu'aucun flush ne part entre les deux. L'onglet Éditer est une autre page qui recharge le document | defer |
| 12 | blind | `handleRemoveChoice` : `?? ''` superflu, `text` périmé recopié puis écrasé | low | Sans effet observable | reject |
| 13 | verif. | Chemin `requestFlush` → `handleSubmit` non couvert après le retrait de `min(1)` | medium | Constat pré-vérifié : aucun test ne passe par `handleSubmit` ; remettre `min(1)` ferait perdre la saisie du panneau à l'enregistrement d'un nœud à réponse vide | patch |
| 14 | verif. (autres) | `edgeSlice.updateChoiceEdgeLabel` écrit encore `choices[].text` (étiquette d'arête, section Graphe de `/`) sans synchroniser barre ni arête | low | Antérieur à 18.6 ; inatteignable dans la scène (liens sans étiquette) ; le commentaire « seul écrivain » de `DialogueChoiceField` est donc faux | defer (+ commentaire corrigé en patch) |
| 15 | edge | Lecture d'une réponse en classe `nowheel` : la molette ne zoome plus sur une carte non sélectionnée | medium | `readScrollable` vaut `true` par défaut, `DialogueChoiceField` ne le passe pas ; sans `maxHeight` la lecture ne défile jamais, la molette est perdue pour rien | patch |
| 16 | edge | Deux réponses au même `choiceId` : la seconde écrit dans la première | low | Document corrompu seulement (ids uniques par construction, ADR-008) ; correctif = garde nouvelle | reject |
