---
title: Story 18.5b — Monter le champ dans le bloc de script et la carte, verrouiller le panneau
type: feature
ticket: 5b
created: '2026-12-09'
status: done
baseline_revision: 3070def914de4bfdf4dc10ca2d1745cb7632a01b
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-18.md'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-champ-d-ecriture-seul-teste-hors-graphe-fr122-plan.md'
- '{project-root}/docs/design/refonte-scene/Carte.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Le champ d'écriture de 18.5a n'est monté nulle part : dans la scène, un clic dans une réplique (Script ou carte) ne fait que lire ou sélectionner, on écrit encore dans le panneau, et l'aide de gestes « CLIC DANS LE TEXTE : ÉCRIRE » ment. Dès que le champ écrit, le panneau et l'onglet Éditer deviennent des écrivains concurrents (scénarios A, B, C de 18.3).

**Approach:** Monter `DialogueLineField` dans `ScriptBlock` et dans la carte au palier « écrire » (un clic = curseur, A2), router `requestNodeEdit` de la scène vers ce champ, et passer `line` en lecture seule dans `NodeEditorPanel` et `UnityDialogueEditor` (flush qui ne l'écrit plus, A14), avec un lien « Écrire dans la scène ».

## Boundaries & Constraints

**Always:**
- Un clic (sans CTRL/MAJ) dans la réplique d'un bloc, ou d'une carte au palier « écrire » quand au plus cette carte est sélectionnée, monte le champ au point cliqué ; la carte se sélectionne au même clic. Palier « lire »/« situer », plusieurs cartes sélectionnées au moment du clic, lasso : aucun champ. Invité ou sans droit (`useSceneReadOnly`) : lecture, aucune affordance.
- Carte en écriture : « EN ÉCRITURE » à droite de l'en-tête (mono 10 px, `redesignAccent.light`, board `Carte` l. 30), largeur 360 px inchangée, champ borné à 12 lignes qui défile dedans. Hors sélection, la carte garde le fondu « LIRE TOUT » et la molette zoome (20.7) ; sélectionnée, la réplique défile.
- Bloc en écriture : même typographie que la lecture du bloc (serif 19 px, 1,6) et « EN ÉCRITURE » dans l'en-tête du bloc ; CTRL+CLIC garde « ouvrir dans le graphe ».
- Survol de la réplique sans champ : curseur texte et filet discret (`redesignHairline`), sans changer la mise en page.
- `requestNodeEdit` en scène (« Écrire la première réplique », création depuis un emplacement du Script, « Nouveau nœud », « Éditer » du menu) ouvre le champ du nœud, curseur en fin, dans la vue affichée ; en Graphe la demande attend que la carte soit au palier « écrire » ; jamais le formulaire du panneau.
- Verrou (A14) : `line` en lecture seule dans `NodeEditorPanel` partout où il est monté (inspecteur de la scène, section Graphe et onglet « Édition de nœud » de `/`), et dans `UnityDialogueEditor` quand il a une scène (`openInSceneFilename`) ; aucun chemin de flush (debounce, démontage, changement de sélection, `onSubmit`, pré-flush de CTRL+Z) n'écrit `line` ; lien « Écrire dans la scène » vers `/scene?scene=<id>&vue=script`. Les autres champs s'écrivent comme avant, `choices[N].targetNode` préservé.
- Le résultat d'une génération non enregistrée (page Générer, `UnityDialogueEditor` sans scène) reste écrivable.
- Tests de régression A, B, C (saisie in-situ, panneau ouvert sur le même nœud) : aucune saisie écrasée.

**Décidé à l'approbation (2026-12-09, réponses de l'auteur relayées) :**
- **Verrouiller partout** : `line` en lecture seule aussi dans le panneau de la section Graphe de `/`, avec le lien « Écrire dans la scène ».
- **Un seul lot**, spec complète gardée malgré sa taille (~2 900 tokens) : le verrou doit sortir avec le champ.

**Never:** réponses (18.6), locuteur et titre (18.7), clavier entre cartes (18.9), popovers et lentille (20.9) ; changer `DialogueNode` (section Graphe de `/`) ; retirer le panneau ou basculer `legacyInspector` ; toucher au backend ou à l'export.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Clic dans une carte non sélectionnée, 100 % | 1 carte | carte sélectionnée, champ monté au point cliqué, « EN ÉCRITURE » |
| Clic dans une carte, 3 cartes sélectionnées | multi | seule cette carte sélectionnée, aucun champ |
| Lasso sur 10 cartes | 100 % | aucun champ |
| Clic au palier « lire » | 60 % | sélection, aucun champ |
| ÉCHAP dans la carte | champ monté | texte gardé, focus sur la lecture, carte toujours sélectionnée |
| Panneau ouvert en édition sur n1, saisie dans la carte n1 | A | le panneau montre la nouvelle réplique, aucun flush ne la réécrit |
| Saisie dans n1 puis clic n2 | B | n1 garde la saisie |
| Saisie dans n1 puis sauvegarde | C | document enregistré avec la saisie |
| Invité | bloc ou carte | lecture, aucun champ, aucun curseur texte |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/DialogueLineField.tsx` -- champ de 18.5a. À étendre : variante typographique `script` (19 px, 1,6, narration sans 15 px comme `ScriptBlock`), garde « clic seulement si permis » (multi-sélection lue au clic, pas en prop dérivée), survol (filet), consommation de `graphViewStore.nodeEditRequest` pour son nœud quand l'hôte l'accepte (curseur en fin, `clearNodeEditRequest`), molette et défilement de la lecture laissés à l'hôte (la carte non sélectionnée doit zoomer). Ne pas changer `commitLine`, la projection, ÉCHAP, `data-store-undo`.
- `frontend/src/components/graph/nodes/TextCardNode.tsx:166-227,391-429,594-647` -- `CardLine` héberge le champ (`maxHeight` = 12 lignes, fondu hors sélection gardé), « EN ÉCRITURE » dans l'en-tête via `onEditingChange`, en-tête de fichier l. 7-8 à corriger. `▲ RÉPLIQUE VIDE` reste en lecture seule ; écrivable, le placeholder du champ.
- `frontend/src/utils/textCardLayout.ts:16` -- `LINE_BLOCK_PADDING_PX` : ajouter la boîte du champ (marge/padding 18.5a, +13 px) pour que la hauteur estimée suive.
- `frontend/src/components/scene/script/ScriptBlock.tsx:133-150` -- réplique → champ ; `EMPTY_LINE_HINT` (« s'écrit dans le graphe ») retiré ; statut « EN ÉCRITURE » via `ScriptSpeakerHeader`. `ScriptView.tsx:124,217-228` -- passer `readOnly` ; `write`/`writeFirst` appellent `requestNodeEdit(id)`.
- `frontend/src/components/graph/GraphEditor.tsx:203-220` -- en scène (`isScene`), ne plus consommer `nodeEditRequest` (le champ le fait) ; hors scène inchangé.
- `frontend/src/components/scene/SceneFirstSlot.tsx:53-57` -- garder `requestNodeEdit` + `focusNode` (le zoom de `fitView` amène la carte au palier « écrire ») ; retirer le choix d'onglet de l'inspecteur.
- `frontend/src/components/graph/NodeEditorPanel.tsx:867-897` -- textarea `line` → `readOnly` + lien ; `:419-429` focus-ligne inactif. `frontend/src/utils/mergeNodeEditorForm.ts:18-69,105-112,130-142` -- point unique : `line` toujours repris du store (dialogue et test), comme `targetNode` l. 35-38. Toast « réplique vide » de `onSubmit` (:471) à retirer s'il ne dépend que du formulaire.
- `frontend/src/components/generation/UnityDialogueEditor.tsx:984-1016,347-354` -- `line` en lecture (rendu `DialogueLineText`) + lien quand `openInSceneFilename` ; `OpenInSceneLink` (`components/graph/OpenInSceneLink.tsx`) et `buildSceneHref(id, 'script')` (`components/scene/shell/sceneRoute.ts:22`).
- `frontend/src/components/scene/shell/SceneStatusBar.tsx:28` -- aide de gestes : vraie désormais, texte inchangé ; retirer l'entrée correspondante de `deferred-work.md` pour 18.5b (20.9 garde « L »).
- Tests existants à garder verts : `__tests__/TextCardNode.test.tsx`, `GraphCanvas.textCards.test.tsx`, `NodeEditorPanel.*.test.tsx` (`storeTextResync`, `debouncePush`, `selectionFlush`, `focusLine`, `textCards`…), `mergeNodeEditorForm.test.ts`, `GraphEditor.sceneMode.test.tsx`, `scene/script/ScriptView.test.tsx`, `scene/DialogueLineField.test.tsx`, `store/graphViewStore.nodeEdit.test.ts`. Un test qui exigeait d'écrire `line` dans le panneau se migre vers le verrou, il ne se supprime pas.

## Tasks & Acceptance

**Execution:**
- [x] `DialogueLineField.tsx` (+ test) -- variante `script`, garde au clic, survol, demande d'édition.
- [x] `TextCardNode.tsx`, `textCardLayout.ts` (+ `TextCardNode.test.tsx`) -- champ au palier « écrire », multi-sélection, « EN ÉCRITURE », clamp.
- [x] `ScriptBlock.tsx`, `ScriptView.tsx`, `SceneFirstSlot.tsx`, `GraphEditor.tsx` (+ tests) -- champ dans le bloc, routage de `requestNodeEdit` en scène.
- [x] `mergeNodeEditorForm.ts`, `NodeEditorPanel.tsx` (+ `NodeEditorPanel.lineLock.test.tsx` : scénarios A, B, C nommés, `targetNode` préservé) -- verrou.
- [x] `UnityDialogueEditor.tsx` (+ test) -- verrou avec scène, lien.
- [x] `e2e/scene-graph.spec.ts`, `e2e/scene-script.spec.ts` -- clic dans une carte / un bloc, frappe, ÉCHAP, rechargement : texte conservé (sans LLM).
- [x] `README § 13` (ligne « Titre et locuteur » non, ligne Graphe : écriture de la réplique), `CLAUDE.md` (fait « Cartes de texte » : le texte s'écrit dans la carte), `.claude/rules/graph_editor.md` (même phrase), `deferred-work.md`.

**Acceptance Criteria:**
- Given une scène en Graphe à 100 %, when je clique une fois dans la réplique d'une carte et tape, then le store reçoit chaque frappe et l'inspecteur reste en lecture (formulaire non ouvert).
- Given `NodeEditorPanel` monté, then le champ réplique est en lecture seule et porte « Écrire dans la scène ».
- Given la scène rechargée après une saisie dans le bloc de script, then la saisie est là.

## Design Notes

Multi-sélection : React Flow appelle le `onClick` du champ avant `onNodeClick` (bulle) ; lire `selectedNodeIds` dans `useGraphStore.getState()` au clic dit si plusieurs cartes étaient sélectionnées, avant que `setSelectedNode` ne les réduise. Une prop `readOnly` dérivée de la multi-sélection changerait l'apparence de toutes les cartes à chaque lasso : l'éviter.

Verrou au point unique : `mergeDialogueNodeFormIntoStoreData` renvoie `line: nodeData.line` ; tous les chemins de flush y passent, donc A, B, C tombent ensemble.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/scene src/components/graph src/__tests__/TextCardNode.test.tsx src/__tests__/NodeEditorPanel* src/__tests__/mergeNodeEditorForm.test.ts src/__tests__/GraphEditor.sceneMode.test.tsx src/components/generation --reporter=dot` -- vert
- `npm --prefix frontend run lint` et `typecheck` -- zéro erreur ; `npm run test:premerge` -- vert
- `npx playwright test e2e/scene-graph.spec.ts e2e/scene-script.spec.ts` -- vert (clé LLM vidée)

**Manual checks:**
- Captures headless : carte en écriture comparée au board `Carte`, bloc de script en écriture, panneau verrouillé.

## Implementation Notes

- **Garde au clic** : `canStartEditing` lit `selectedNodeIds.length <= 1` au clic. Une autre carte seule sélectionnée laisse écrire d'un clic (D1) ; une multi-sélection, jamais.
- **Demande d'édition** : le champ la consomme (`acceptEditRequest`). Dans la carte, seulement si le canvas est affiché (`TextCardCanvasHiddenContext`, posé par `GraphCanvas`) : en vue Script, c'est le bloc qui la sert. En scène, `GraphEditor` ne la consomme plus ; hors scène, rien ne change.
- **Verrou** : `withStoreLine` dans `mergeNodeEditorForm.ts` (dialogue et test). `textFingerprintFromNodeData` ne compte plus `line`. Le toast « réplique vide » d'`onSubmit` est retiré. Contre-épreuve : sans le verrou, les scénarios A, B, C et le pré-flush de CTRL+Z échouent (`NodeEditorPanel.lineLock.test.tsx`).
- **« EN ÉCRITURE »** : couleur `redesignAccent.text` (#8fb0ff, board `Carte`), pas `light` : la maquette prime.
- **Lien** : `buildSceneHref` retire `.json` (`/scene?scene=<id sans extension>&vue=script`).
- **E2E hors périmètre migrés** : `graph-authoring-journey.spec.ts` écrit les répliques dans les cartes de la scène, et le test CTRL+Z porte sur le locuteur. `documents-layout-adr008.spec.ts` vérifie le verrou et lit `API_BASE`. Runs locaux sur des ports dédiés (4253 et 3013), car 3000 et 4243 étaient occupés par un autre worktree. Clé LLM vidée.
- **Suivis** : ajoutés à `deferred-work.md` (Graphe de `/` sans écriture de réplique sur place, demande d'édition en attente hors palier « écrire », `CHARS_PER_LINE`).

## Review Triage Log

| # | Source | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|---|
| 1 | edge | `handleRemoveChoice` spreads the stale form `line` over the node | high | `NodeEditorPanel.tsx` l. 1317-1356: `{...selectedNode.data, ...{...getValues(), choices}}` bypasses `withStoreLine`; `line` is no longer resynced into the form. Deleting a choice reverts a line typed in the card | patch |
| 2 | blind+edge | Enter/F2 open the field during a multi-selection | medium | `onReadKeyDown` calls `startEditing` without `canStartEditing` | patch |
| 3 | blind | Card read-only rule ≠ `useSceneReadOnly` | low | `TextCardNode` requires a user; the Script uses `useSceneReadOnly()`, which the spec's Always names for both hosts. Direct correction | patch |
| 4 | blind | Panel's read-only line shows raw `*…*` | low | Read display, while CLAUDE.md requires `DialogueLineText` everywhere in read mode (UnityDialogueEditor already uses it). Direct replacement | patch |
| 5 | vgap other + blind | Inline `line` error no longer cleared when the line is fixed in place | medium | The removed panel `onChange` called `clearValidationFieldError(id,'line')`; `DialogueLineField` clears nothing, so the error stays until the next successful save | patch |
| 6 | blind | UnityDialogueEditor label not linked to the read-only line | low | No `htmlFor`/`aria-labelledby` on the div. Direct correction | patch |
| 7 | blind+edge | « Éditer » on a test node does nothing in scene, the request lingers | medium | `GraphEditor` no longer consumes any request in scene, and `TestNode` hosts no field. A test node's `line` is a copy of `choice.text` (`testNodeSync.ts:287`) that is never synced back, so locking it loses nothing (that part of the claim is false) | patch |
| 8 | vgap | `TextCardCanvasHiddenContext` via `GraphCanvas` untested | gap | Filed evidence: only `TextCardNode.test` supplies the Provider itself | patch |
| 9 | vgap | `writeFirst` → `requestNodeEdit` untested | gap | Filed evidence: the slot test asserts only doc nodes and blocks | patch |
| 10 | edge | `graph-connection-target-dropdown.spec.ts:167` waits for the removed `textarea[name="line"]` | high | Field no longer registered, so the e2e times out | patch |
| 11 | edge | `perf-document-load.spec.ts` `startTyping` types into the removed field | medium | Same cause; the typing-latency measure breaks | patch |
| 12 | blind+edge | Unserved request fires much later and steals focus | medium | The spec makes the request wait for the « écrire » tier, but nothing expires it | defer |
| 13 | blind | « Écrire dans la scène » does not target the node | low | The spec's link contract has no node; authors meet this on every use | defer |
| 14 | blind | `legacyInspectorOpens` changes meaning | low | In scene, dialogue-node edit requests no longer open the inspector; the 20.15 measure must be dated | defer |
| 15 | blind+edge | Script block reads the graph projection: a node absent from it shows empty and drops input | maybe-false (low) | `document` and `nodes` are set together on load and in transactions (`persistenceSlice`, `nodeSlice`); only the test stubs separated them. Would need a document node absent from `nodes` in the real app | reject |
| 16 | blind | Writers no longer see « RÉPLIQUE VIDE », toast removed | false | Asked for by the spec (Code Map: label read-only only, writable → placeholder; toast removed) | reject |
| 17 | blind | 18.9 focus of `line` in `/` deleted | false | The line is read-only by the spec (« focus-ligne inactif ») | reject |
| 18 | blind | Speaker, title and choices reachable in scene only through the inspector's « éditer » | false | Out of scope by intent (Never: 18.6, 18.7) | reject |
| 19 | blind | Lock lives only in the merge step (structural) | low | The only bypass found is #1, patched; no other `...getValues()` path writes into the store (grep) | reject |
| 20 | blind | Height constants copied by hand; saved layouts 13 px taller | low | Rank spacing absorbs 13 px; developer-only coupling | reject |
| 21 | blind | `CardLine` finds its scroll box by test id | low | Coupled to a test attribute; fix would add a ref API | reject |
| 22 | blind | Every card is a Tab stop | low | Read box `role=button` inherited from 18.5a; React Flow nodes are already focusable | reject |
| 23 | blind | E2E rely on store internals; `API_BASE` only in one spec | low | Test robustness, no user harm | reject |
| 24 | blind | Spec frontmatter and Always (`redesignAccent.light`) out of step | — | Fix would edit this spec (mockup prevails, noted in Implementation Notes) | reject |
| 25 | edge | Card goes read-only while editing an empty line, « EN ÉCRITURE » stays | low | Rare (rights lost mid-edit); fix adds an effect | reject |

## Critères de l'épic (epics v6, epic-18.md)

As a **auteur de dialogues**,
I want **cliquer dans une réplique du Script ou d'une carte et écrire aussitôt**,
So that **je corrige une ligne en une seconde, sans panneau**.

**Objectif US :** après 20.6 (bloc de script) et 20.7 (carte). C'est la **première** story qui met un champ in-situ en service : elle porte donc le verrouillage qui remplace 18.3 (constat B2).

**Acceptance Criteria:**

**Given** un bloc de script, ou une carte au palier « écrire »
**When** je clique une fois dans la réplique
**Then** le champ de 18.5a se monte, curseur à la position cliquée, et je peux écrire
**And** le panneau de droite ne s'ouvre pas en édition (D1)

**Given** une carte au palier « lire » ou « situer », ou plusieurs cartes sélectionnées
**When** je clique ou fais un lasso
**Then** aucun champ n'est monté (la carte se sélectionne ; un lasso sur dix cartes ne monte aucun champ)

**Given** `NodeEditorPanel` monté (drapeau `legacyInspector` ou état actuel)
**When** un champ in-situ est en service
**Then** son champ `line` est **en lecture seule** et son flush ne l'écrit plus (`choices[].text` suit en 18.6, `speaker` et `title` en 18.7 : aucun champ ne se verrouille avant que son champ in-situ existe)
**And** un test de régression couvre les scénarios A, B, C de 18.3 (boucle d'écrasement, flush au démontage, sauvegarde depuis un formulaire périmé) : aucune saisie in-situ n'est écrasée
**And** `choices[N].targetNode` reste préservé par le flush des champs non textuels (conditions, effets, tests)

**Given** l'onglet Éditer (`UnityDialogueEditor`)
**When** un champ in-situ est en service
**Then** la même règle s'applique, au même rythme, avec le lien « écrire dans la scène » vers le Script ; retrait en 20.15

**Given** `requestNodeEdit` (« Nouveau nœud », « Écrire la première réplique » de la fiche de scène)
**When** le champ in-situ est en service
**Then** la demande route vers le champ, jamais vers un panneau verrouillé

**Given** une carte dont le texte dépasse 12 lignes
**When** le champ est monté
**Then** il défile à l'intérieur de la carte, sans en changer la largeur (360 px, ou 280 px plan B)

**Given** le survol de la zone de réplique
**When** aucun champ n'est monté
**Then** une affordance discrète apparaît (curseur texte, filet), sans dégrader la lisibilité (UX-DR2)

**Dimensionnement :** 1,5 session (estimation).

**References:** FR122, FR126, FR127, NFR-R3, ADR-006, A14, D1, story 18.5a, stories 20.6 et 20.7, scénarios A/B/C de 18.3

---
