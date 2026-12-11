---
title: 'Story 20.9 lot C — Panneau de droite éteint par défaut dans la scène'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '188d7a34ddc52641647a7074fb3151399477e9a9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-9b-lentille-technique.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Depuis les lots A et B, la carte et le bloc portent le texte et la technique, mais la scène monte encore l'inspecteur de droite (`uiLayoutStore.legacyInspector` vrai par défaut, A14). Quatre specs e2e ne prouvent leurs parcours (créer, relier, dupliquer, glisser) que par ce panneau, dans la section Graphe de `/`.

**Approach:** Le drapeau passe à faux par défaut ; ce qui en dépendait dans la scène trouve sa place (outils en fenêtres flottantes, enregistrement qui n'attend plus un panneau absent). Les quatre specs refont leurs parcours dans la scène, par la carte, ses ports, son menu et les popovers. Dernier lot de 20.9.

## Boundaries & Constraints

**Always:**
- Scène : aucun inspecteur par défaut. `ui.legacyInspector = '1'` (localStorage, sans bouton) le remonte ; toute autre valeur, l'ancienne `'0'` comprise, le laisse éteint. Le compteur `ui.legacyInspectorOpens` ne compte que les éditions dans un inspecteur affiché, toutes routes. La section Graphe de `/` garde son inspecteur (retrait en 20.15).
- Scène sans inspecteur : « Qualités ▾ » (Qualité LLM, Anti-slop IA, Coûts, Validation schéma) et le badge de santé ouvrent leurs panneaux flottants, ceux du graphe étroit. Santé reste le popover PROBLÈMES de la barre d'état.
- Une demande d'édition d'un nœud sans champ in situ (nœud de test) est retirée sans rien ouvrir.
- `requestSave` (enregistrement explicite, e2e) n'attend le flush que si un `NodeEditorPanel` est monté ; sinon il enregistre aussitôt.
- Specs migrées (Playwright, scène, sans LLM), sans perte de vérification :
  - `graph-manual-node` : « Nouveau nœud » d'Actions ▾ en scène → curseur dans la réplique de la carte créée, aucun inspecteur.
  - `graph-connection-target-dropdown` : glisser « SUITE → » de START sur une autre carte → arête START → cible dans le store, `nextNode` relu par GET.
  - `documents-layout-adr008` : influence d'une réponse posée par son popover ; réponse sans test reliée à une carte par son port ; « Dupliquer » du menu de la carte (ids uniques) ; glisser l'en-tête ; tout relu par GET. Le test API reste ; la lecture seule du panneau de `/` (réplique, locuteur, titre, réponses, « Écrire dans la scène ») reste un test sur `/` tant que ce panneau existe.
  - `graph-authoring-journey` @smoke : création sur `/`, puis tout en scène : 4 cartes par « Nouveau nœud », locuteurs, répliques, réponses, 3 liens tirés des ports, autosave, F5 sur la scène, export Unity d'Actions ▾. Le test CTRL+Z crée sa carte en scène.
  - `e2e/helpers.ts` : gestes de scène partagés (carte à 100 %, glisser d'un port) ; `openNodeEditor` reste pour `/`.

**Never:** retirer l'inspecteur ou `NodeEditorPanel` (20.15) ; déplacer Qualité, Slop ou Coût ailleurs que leur menu actuel (20.14) ; toucher à la section Graphe de `/` ; bouton ou réglage pour rallumer le panneau ; supprimer une spec.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Ouverture d'une scène | localStorage vide | pas de `graph-inspector` |
| Ouverture d'une scène | `ui.legacyInspector = '1'` | inspecteur monté |
| « Qualités ▾ › Coûts » en scène | drapeau faux | panneau Coûts flottant ouvert |
| `requestSave` en scène | aucun `NodeEditorPanel` | PUT parti sans attendre 5 s |
| `requestSave` sur `/` | `NodeEditorPanel` monté | flush confirmé puis PUT (inchangé) |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `store/uiLayoutStore.ts:36-54,128-137` -- `readLegacyInspectorFlag` (`!== '0'` → `=== '1'`), `setLegacyInspector` (vrai écrit `'1'`, faux retire la clé), commentaires.
- `components/graph/GraphEditor.tsx:246,546,694-732` -- `inspectorShown` existe : `inspectorAvailable={inspectorShown}` ; les panneaux flottants (validation, qualité, slop, schéma, coût) passent de `isGraphEditorNarrow` à `!inspectorShown` (identique hors scène). `editRequestGoesToForm` (l. 204) inchangé : sans inspecteur, `openNodeEditor` ne monte rien et ne compte pas.
- `components/graph/useGraphToolbarMenuItems.tsx:161-175` -- `openToolPanel` bascule déjà vers le flottant quand `inspectorAvailable` est faux : rien à changer.
- `components/graph/GraphToolbarStatusRow.tsx:115-122` -- badge santé : pose onglet et booléen, le flottant suit.
- `store/graphViewStore.ts:195,361,430-434` -- ajouter un compteur d'écouteurs de flush (`flushListeners`, `registerFlushListener()` qui rend la désinscription).
- `components/graph/NodeEditorPanel.tsx:500-508` -- s'inscrire au montage.
- `hooks/useDialogueLoader.ts:719-749` -- `handleSave` : sans écouteur, pas d'attente `FLUSH_WAIT_MS`.
- Tests : `store/uiLayoutStore.legacyInspector.test.ts`, `__tests__/GraphEditor.sceneMode.test.tsx:241-391` (défaut faux, `'1'`, demande sur nœud de test sans inspecteur, Coûts flottant), `components/graph/GraphEditor.combobox-17_7.test.tsx:338`, `__tests__/useDialogueLoader.test.ts:307`, `__tests__/GraphEditorHeader.toolMenus.test.tsx`.
- e2e : `graph-4-test-results.spec.ts:118-160` (`showAtFullZoom`, `dragPortTo`, `seedCardPositions` : modèles à déplacer dans `helpers.ts`) ; `scene-graph.spec.ts:132-183` (glisser l'en-tête), `:342` (popover de réponse) ; carte : `[data-handleid="choice:<clé>"]`, port SUITE sans id (`TextCardNode.tsx:940`) ; menu de carte : clic droit → `menuitem` « Dupliquer » (`NodeContextMenu.tsx:31`) ; `onConnectEnd` relie si l'on lâche sur une carte (`useReactFlowHandlers.ts:392`).

## Tasks & Acceptance

**Execution:**
- [x] `store/uiLayoutStore.ts` (+ test) -- défaut faux, `'1'` rallume.
- [x] `components/graph/GraphEditor.tsx` (+ tests) -- outils flottants sans inspecteur.
- [x] `store/graphViewStore.ts`, `NodeEditorPanel.tsx`, `hooks/useDialogueLoader.ts` (+ tests) -- flush attendu seulement s'il a un écouteur.
- [x] `e2e/helpers.ts`, `graph-4-test-results.spec.ts` -- gestes de scène partagés.
- [x] `e2e/graph-manual-node`, `graph-connection-target-dropdown`, `documents-layout-adr008`, `graph-authoring-journey` -- migrés en scène.
- [x] `deferred-work.md` (retirer le lot C), README § 13 (ligne Graphe : panneau éteint, e2e cochés), `graph_editor.md`, `epic-20-context.md` (A14), `sprint-status.yaml` (story `done`).

**Acceptance Criteria:**
- Given une scène ouverte sans réglage, when la vue Graphe s'affiche, then aucun inspecteur n'est monté et la carte reste la seule surface d'écriture.
- Given les quatre specs migrées, when elles tournent sans LLM, then elles passent sans `graph-inspector` dans leurs parcours de scène.

## Implementation Notes

- `waitForEditorFlush` (`useDialogueLoader.ts`) relit `flushCompleted` juste après s'être abonné : le formulaire pouvait confirmer pendant le tick qui précède l'abonnement, et l'enregistrement attendait alors les 5 s du délai (révélé par le nouveau test « NodeEditorPanel monté »).
- Bug trouvé par la migration de `graph-connection-target-dropdown` : tirer « SUITE → » (port sans id) d'une réplique sans réponse vers une autre carte ajoutait une seconde arête sans changer `nextNode`. `onConnect` (`useReactFlowHandlers.ts`) traite désormais ce port en `nextNode` ; régression Vitest dans `useReactFlowHandlers.test.tsx` (échoue sans le correctif).
- `scene-keyboard.spec.ts` (hors liste, rejouée par précaution) attendait encore × juste après le texte de la réponse : le « + » des mécaniques (20.9 lot A) s'y est inséré dans la chaîne TAB. Assertion mise à jour.
- `documents-layout-adr008` : la fixture vise `node-fin` (id valide au schéma) au lieu d'`END` pour la cible des liens ; les positions des cartes sont seedées sous `nodesLR` avant l'ouverture.
- `graph-authoring-journey` : les cartes créées par « Nouveau nœud » s'empilent au centre de la vue ; le parcours les range par « Disposer ▾ › De gauche à droite » avant d'ajouter réponses et liens, et cadre chaque paire (source, cible) à 100 % au plus avant de tirer le port.

## Spec Change Log

## Review Triage Log

Revue (itération 0) : blind-hunter, edge-case-hunter, verification-gap.

| # | Constat | Verdict | Route | Preuve |
|---|---|---|---|---|
| 1 | Panneau flottant de validation schéma en scène sans test | medium | patch | gap pré-vérifié : aucun test `mode: 'scene'` avec `showSchemaValidationPanel` |
| 2 | Relecture de `flushCompleted` après abonnement sans test | medium | patch | gap pré-vérifié : le test « NodeEditorPanel monté » confirme après l'abonnement |
| 3 | Combobox `connection-target-next-node` de `/` sans e2e | medium | patch | le panneau de `/` reste jusqu'à 20.15 ; l'ancien test a été remplacé, pas doublé |
| 4 | Écriture d'influence du panneau de `/` sans e2e | low | patch | l'ancien Task 2.1 la vérifiait par GET ; le champ reste éditable sur `/` |
| 5 | `linkResponseInScene` : `^="choice:"` attrape les ports d'issue, sondage trop large | low | patch | correction directe du sélecteur et du sondage |
| 6 | `graph-manual-node` lit `selectedNodeId` une fois | low | patch | `expect.poll` direct |
| 7 | Test « badge de santé » ne clique pas le badge | low | patch | il pose `showValidationPanel` dans le faux toolbar |
| 8 | Commentaire e2e « le PUT part sans attendre de flush » non prouvé | low | patch | l'attente va jusqu'à `E2E_MS.savePut` |
| 9 | `graph_editor.md` : garde `formNodeIdRef` cite un e2e qui ne monte plus l'inspecteur ; protocole flush sans `flushListeners` | low | patch | fichier déjà mis à jour par la tâche de doc de ce lot |
| 10 | `flushRequested` reste vrai quand pagehide / `saveGraphBeforeLeaving` le pose sans écouteur | maybe-false | defer | antérieur (même cas avant ce lot avec l'inspecteur fermé) ; le formulaire monté ensuite se vide sur les valeurs du store |
| 11 | Glisser « SUITE → » lâché sur le corps d'une carte ne relie pas | low | defer | antérieur : `onConnectStart` ne suit que les ports de réponse |
| 12 | Correctif `onConnect` actif aussi sur `/` | false | rejet | sur `/` aussi le port sans id d'une réplique sans réponse ne peut être que `nextNode` ; l'ancien comportement y perdait le lien à l'export |
| 13 | Demande d'édition d'un nœud de test : onglet `node` posé sans inspecteur | low | rejet | aucune barre de test n'est dessinée en scène (20.8) ; état local seulement, onglet relu au prochain inspecteur |
| 14 | Arête `${src}->${tgt}` déjà présente → retour anticipé, `nextNode` inchangé | low | rejet | l'arête id-less n'existe que si `nextNode` la porte déjà |
| 15 | Coûts sans `activeDialogueFilename` n'ouvre rien | low | rejet | une scène a toujours un document ; comportement identique du graphe étroit |
| 16 | Plus d'assertion `.react-flow__edge` = 3 après F5 | low | rejet | liens relus dans le store après F5 ; `onlyRenderVisibleElements` rendrait l'assertion fragile |
| 17 | Task 2.2 ne déconnecte pas ; Task 2.3 ne compare pas le contenu | false | rejet | l'ancien test ne le faisait pas non plus |
| 18 | Matrice sans ligne « `/` sans formulaire monté » | — | rejet | correctif = éditer la spec |
| 19 | Spec `in-progress` vs story `done` ; nom de fichier `…-dropdown` ; `toolMenus.test` non touché | false | rejet | la spec se clôt à l'étape 5 ; le fichier garde un test de combobox (#3) ; `toolMenus.test` couvre déjà `inspectorAvailable=false` |

## Verification

**Commands:**
- `cd frontend && npx vitest run <fichiers touchés> --reporter=dot` -- verts
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur
- `npx playwright test e2e/graph-manual-node.spec.ts e2e/graph-connection-target-dropdown.spec.ts e2e/documents-layout-adr008.spec.ts e2e/graph-authoring-journey.spec.ts e2e/graph-4-test-results.spec.ts e2e/scene-graph.spec.ts --workers=1` (`OPENAI_API_KEY` vidée) -- verts
- `npm run test:premerge` -- vert
