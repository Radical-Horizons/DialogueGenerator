---
title: 'Story 18.6 lot A — Écrire le texte des réponses dans la carte et le bloc, verrouiller le panneau'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: '8a0cff0ff444daefd3e52715547b030a386be234'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-18.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-18-5b-monter-le-champ-bloc-carte-verrouiller-panneau.md'
  - '{project-root}/docs/design/refonte-scene/Carte.dc.html'
---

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
