---
title: Story 20.9 lot C — Panneau de droite éteint par défaut dans la scène
type: feature
ticket: 9
created: '2026-12-11'
status: done
baseline_revision: 188d7a34ddc52641647a7074fb3151399477e9a9
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9b-lentille-technique.md'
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

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** la technique à un geste, sans panneau. (FR136, README § 7 « Puce mécanique »,
§ 8, boards `Technique`, `Graphe`)

- **Given** le graphe, **When** on presse L hors champ de texte, **Then** la lentille Technique s'active (conditions,
  effets, flags, ids, tags de nœud, badge GDD↑, COND.) ; L ou la bascule cliquable la retire. Réplique sur 2 lignes
  sans mise en forme, réponses sur 1 ligne, pied « ENTRÉE / POSE ». L ne sert qu'à la lentille.
- **Given** une puce (trait, test, respect, influence, fin) ou le « + » au bout de la rangée, sur la carte et dans le
  Script, **When** on clique (cible 24 px), **Then** un popover ancré, unique pour toutes les mécaniques de la réponse
  (Influence comprise), réutilise le contenu de `ChoiceEditor` / `AttributeSkillTestEditor` / `ConditionEditor` /
  `EffectEditor` ; ÉCHAP le ferme et rend le focus.
- **Given** le clavier seul, **Then** chaque puce est atteignable dans le widget composite de la carte (Epic 18 D5,
  livré par 18.9).
- **Given** cette story livrée, **Then** la valeur par défaut de `uiLayoutStore.legacyInspector` passe à faux (A14) ;
  les specs e2e qui passaient par le panneau de droite (`documents-layout-adr008`, `graph-authoring-journey` @smoke,
  `graph-connection-target-dropdown`, `graph-manual-node`, et `e2e/helpers.ts`) sont migrées vers la carte et les
  popovers dans la même PR, pas supprimées.


## Prior builds

### spec-20-9a-puces-et-popover-de-la-reponse.md (archive-v6/implementation-artifacts/spec-20-9a-puces-et-popover-de-la-reponse.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la scène, les puces d'une réponse (trait, test, respect, influence) ne sont que du texte : test, traits, deltas, conditions et effets d'une réponse ne s'écrivent que dans le panneau de droite, que 20.9 doit éteindre par défaut (A14).

**Approach:** Chaque puce, et un « + » au bout de la rangée, devient un bouton de 24 px qui ouvre un popover ancré unique pour la réponse (board `Graphe`, prop `popover`), sur la carte et dans le bloc du Script ; il réutilise `AttributeSkillTestEditor`, `TraitRequirementsEditor`, `ConditionEditor`, `EffectEditor` et écrit dans le store au fil de la saisie. Lot A de 20.9 (lots B et C ci-dessous).

## Boundaries & Constraints

**Always:**
- Popover du board : 340 px, titre mono « MÉCANIQUES — RÉPONSE 01, TITRE DE LA CARTE », bouton « ÉCHAP » ; test (Caractéristique, Compétence, Difficulté) en tête s'il existe ; puis rangées Trait requis, Respect, Influence, Condition, Effets (résumé + « modifier » ou « + ajouter » qui déplie l'éditeur existant) ; pied mono « ENREGISTRÉ AU FIL DE LA SAISIE », précédé de « 4 ISSUES · CHACUNE SA SUITE · » pour une réponse testée. Sans test : rangée « Test · aucun · + ajouter ».
- Ancré sous la puce (flip au-dessus si la place manque), hors du zoom du canvas, un seul ouvert dans l'app ; ÉCHAP ou clic dehors ferme, le focus revient à la puce qui l'a ouvert. Toute puce d'une réponse ouvre le même popover.
- Rangée de puces sur toute réponse non vide : puces existantes puis « + » (`aria-label="Ajouter une mécanique"`). Script : puces de 24 px (le board `Main` en dessine 20, sous la cible WCAG 2.5.8 du README § 11 : la carte fait foi).
- Clavier : chaque puce et le « + » sont des arrêts de la chaîne de la carte et du bloc (18.9), après le texte de la réponse, avant × et ■ Fin ; ENTRÉE ou ESPACE ouvre.
- Écriture : une action de store par champ (`updateChoiceMechanics`), une étape d'undo par rafale sur un champ (comme `updateChoiceText`) ; jamais `text`, `targetNode`, `test*Node` ni `intendedEnd` hors des règles ci-dessous. Bloc de conditions vide et delta vide ou `NaN` retirés de la réponse, pas écrits.
- Retirer un test garde ses issues écrites dans le graphe, détachées (comme `removeChoice`) ; CTRL+Z les raccroche.
- Décision (2026-12-11) : ajouter un test à une réponse qui mène déjà à une carte fait de cette carte l'issue « Réussite » (`testSuccessNode`) ; les 3 autres issues restent « À ÉCRIRE ». Un seul geste, une étape d'undo.
- Décision (2026-12-11) : un clic sur la puce « ■ FIN » retire la fin voulue, comme en 20.8 lot B ; elle n'ouvre pas le popover.
- Décision (2026-12-11) : découpage en trois lots, celui-ci est le A ; B et C sont notés dans `deferred-work.md`, la story reste `in-progress`.
- La hauteur estimée de la carte (`estimateTextCardHeight`) compte la rangée de puces de toute réponse non vide.
- Invité ou lecture seule : puces en texte, ni « + » ni popover.

**Never:** catalogue imposé et saisie inconnue refusée (A7, story 20.19) ; lentille Technique et touche L (lot B) ; drapeau `legacyInspector` (lot C) ; section Graphe de `/` et `ChoiceEditor` du panneau ; mécanique au niveau de la réplique (condition d'entrée, flag posé : lot B).

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Clic sur « TEST RAISON · DD 12 » | réponse testée | popover ouvert, test en tête |
| « + » puis Respect +1 | réponse sans mécanique | `respectDelta: 1`, puce « RESPECT +1 » |
| Delta effacé | `respectDelta: 1` | champ retiré, puce retirée |
| Test retiré | 2 issues écrites | test et 4 `test*Node` retirés, les 2 cartes restent, détachées |
| ÉCHAP dans un champ du popover | — | popover fermé, focus sur la puce |
| Carte hors du palier « écrire » ou démontée | popover ouvert | popover fermé |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `components/graph/nodes/TextCardNode.tsx:622-731` -- `cardChipStyle`, `ChoiceRow`, rendu des puces (`textCardChips`) ; modèle de bouton de chaîne : `scene/intendedEnd.tsx:39-56` (`chainStopProps`, `tabIndex=-1`, `nodrag nopan`, `onKeyDown` stop).
- `components/scene/script/ScriptResponses.tsx:197-218` -- puces du Script (`scriptChoiceChips`), en `<span>` aujourd'hui.
- `components/scene/fieldChain.ts` -- ordre des arrêts = ordre du DOM ; un bouton reçoit `focus()`.
- `utils/textCardLayout.ts:113,146-170` -- `textCardChips`, `estimateTextCardHeight` (`CHIP_ROW_CHARS`, `CHIP_ROW_PX`).
- `store/slices/nodeSlice.ts:226,684,818,883` -- `editChoiceList` (reprojette barres et issues), `commitFieldEdit` (coalescence 1 s), `updateChoiceText`, `setChoiceIntendedEnd` (modèles) ; `store/types/graphState.ts:189`.
- `components/graph/AttributeSkillTestEditor.tsx`, `components/shared/TraitRequirementsEditor.tsx` -- contrôlés (`value`/`onChange`).
- `components/graph/conditions/ConditionEditor.tsx`, `effects/EffectEditor.tsx` -- `useFormContext<DialogueNodeData>` sur `choices.N.*` : les monter dans un `FormProvider` local amorcé depuis le store, réinitialisé quand le store change de l'extérieur (undo).
- `components/scene/shell/StatusBarPopover.tsx` (ÉCHAP en capture, clic dehors, retour du focus) ; `components/shared/InSituSuggestionList.tsx:47-65` (portail + `position: fixed` suivi par rAF).
- `store/graphViewStore.ts:85-95` -- état de vue de la scène : y loger le popover ouvert.
- Tests : `components/graph/nodes/TextCardNode.test.tsx`, `components/scene/script/ScriptResponses.test.tsx`, `__tests__/graphStore.*.test.ts`, `e2e/scene-graph.spec.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `store/slices/nodeSlice.ts`, `store/types/graphState.ts` (+ test `graphStore.choiceMechanics.test.ts`) -- `updateChoiceMechanics` : normalisation, test ajouté ou retiré, coalescence par champ.
- [x] `store/graphViewStore.ts` (+ test) -- popover ouvert (nœud, réponse, puce d'origine) et sa fermeture.
- [x] `components/scene/mechanics/ChoiceMechanicsPopover.tsx` (+ test) -- popover, rangées, éditeurs réutilisés, focus.
- [x] `components/scene/mechanics/MechanicChips.tsx` (+ test) -- rangée de puces et « + », partagée par carte et Script.
- [x] `TextCardNode.tsx`, `ScriptResponses.tsx` (+ tests) -- brancher la rangée ; ordre de chaîne.
- [x] `utils/textCardLayout.ts` (+ test) -- hauteur avec la rangée.
- [x] `e2e/scene-graph.spec.ts`, `e2e/scene-script.spec.ts` -- ouvrir, écrire un delta et un test, ÉCHAP, relu par `GET`.
- [x] `deferred-work.md` (lots B, C), README § 13, `sprint-status.yaml`.

**Acceptance Criteria:**
- Given une réponse de la carte au palier « écrire », when je pose un test par « + » puis ferme par ÉCHAP, then la réponse porte 4 issues « À ÉCRIRE », le focus est sur le « + » et le document relu contient le test.
- Given le clavier seul, when je parcours la chaîne d'une carte, then chaque puce et le « + » sont atteints entre le texte de la réponse et ×.

## Design Notes

Lots proposés : **A** (ce lot) puces et popover de la réponse ; **B** lentille Technique (L, bascule, carte en vue technique : id, réplique sur 2 lignes, réponses sur 1, tags, GDD↑, COND., pied ENTRÉE / POSE cliquable vers un popover de la réplique — condition d'entrée et flag posé, que seul le panneau écrit aujourd'hui) ; **C** `legacyInspector` à faux par défaut et ses suites en scène (onglets Santé, Qualité, Slop, Coût sans panneau, attente de 5 s du flush sans `NodeEditorPanel`), couverture e2e en scène des fonctions du panneau.

## Verification

**Commands:**
- `cd frontend && npx vitest run <fichiers touchés> --reporter=dot` -- verts
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur
- `npm run test:premerge` -- vert

## Implementation Notes

- Saisie partielle du test (relevée par l'implémentation) : seul un test complet (`isCompleteAttributeSkillTest`) s'écrit dans le store ; sinon la suite serait déjà déplacée en « Réussite » sur une saisie inachevée.
- Revue passe 1 appliquée en un cycle de correctifs (constats 1–7, 9–25 ; voir le journal de tri) : poser un test retire `targetNode`, `intendedEnd` et les issues résiduelles ; le retirer rend la seule `testSuccessNode` en `targetNode` ; deltas entiers, 0 = absent ; puce de test « Test <Compétence> · DD <n> » (board `Carte`) ; `data-store-undo` sur les rangées dont la valeur vit dans le store, pas sur l'éditeur de test ; pied « TEST INCOMPLET — NON ENREGISTRÉ » ; ancre figée à l'ouverture ; ÉCHAP ferme d'abord une liste de suggestions ; TAB boucle dans le popover ; popover borné à la fenêtre ; clé `popover:<ancre>` (la clé `add` entrait en collision avec le bouton « + »).
- Le serveur remet `targetNode: 'END'` sur une réponse testée au PUT (normalisation préexistante) : reporté dans `deferred-work.md`.

## Spec Change Log

## Review Triage Log

Passe 1 (relecteurs : aveugle, cas limites, trous de vérification).

| # | Source | Constat | Verdict | Route |
|---|---|---|---|---|
| 1 | vérif. | Rangées Condition / Effets / Trait requis et pont `ChoiceMechanicsForm` jamais exercés par un test | medium — aucun test n'ouvre ces rangées (recherche citée par le relecteur) ; le pont lui-même est correct (`updateChoiceMechanics` ignore une valeur inchangée, reset à l'undo) | patch (tests) |
| 2 | vérif. | CTRL+Z depuis un champ du popover non vérifié | medium — aucun `ctrlKey` sous `scene/mechanics` | patch si les raccourcis de la barre se montent en test, sinon defer |
| 3 | vérif. | `scriptChoiceChips` a perdu son commentaire | low — correction directe | patch |
| 4 | aveugle | CTRL+Z dans un test incomplet annule une autre étape du store | medium — la `<section>` porte `data-store-undo` alors que la saisie incomplète n'est pas dans le store | patch |
| 5 | aveugle | Test incomplet perdu sans le dire, pied « ENREGISTRÉ » ; l'éditeur ouvert par « + ajouter » ne se replie pas | medium — contraire au principe « là où l'écriture est impossible, l'interface le dit » | patch |
| 6 | aveugle | Poser un test laisse `intendedEnd`, qui revient au retrait du test | medium — vérifié dans `withChoiceMechanic` | patch |
| 7 | aveugle | Retirer le test détache la suite d'avant le test | medium — pose et retrait asymétriques ; seul `testSuccessNode` écrit → il redevient `targetNode` | patch |
| 8 | aveugle | Hauteur avec « + » même pour un invité ; positions `nodesLR` enregistrées plus serrées | low — hauteur indépendante du rôle voulue (dispositions identiques pour tous) ; un chevauchement se règle par « Disposer » | reject |
| 9 | aveugle | `textCards.layout.test.ts` affaibli en `toBeGreaterThanOrEqual(2)` | low — correction directe | patch |
| 10 | aveugle | ÉCHAP ferme tout le popover même avec une liste de suggestions ouverte | medium — capture sur `document` avant le champ | patch |
| 11 | aveugle | TAB sort du popover vers la fin de la page | medium — portail en fin de `body`, pas de bouclage | patch (TAB boucle, ÉCHAP sort) |
| 12 | aveugle | L'ancre saute quand la puce d'ouverture disparaît (ancres de trait par index) | medium — repli sur « + » et focus rendu ailleurs | patch |
| 13 | aveugle | Un trait sans nom donne une puce « ≥ 0 » | low — filtrer à l'affichage ; la normalisation garde la ligne en cours d'édition | patch |
| 14 | aveugle | Puce de test « Test Raison+Artisanat:12 » au lieu de « TEST ARTISANAT · DD 12 » (`Carte.dc.html` l. 51) | medium — la maquette prime | patch |
| 15 | aveugle | Pas de test de placement du popover ; pas de doc dans `graph_editor.md` ; e2e figeant `targetNode: 'END'` sur une réponse testée | medium — « + Réponse » crée `targetNode: 'END'` et poser un test ne le retire pas (invariant « un choix testé n'a jamais de targetNode ») | patch (code + e2e + test), doc ajoutée à `graph_editor.md` |
| 16 | cas limites | Réponse au texte vide : sa seule puce retirée en cours d'édition démonte la rangée et le popover, focus perdu, état ouvert résiduel | medium | patch |
| 17 | cas limites | Popover plus haut que la place au-dessus et au-dessous : déborde de la fenêtre | medium | patch |
| 18 | cas limites | TAB sort du popover | medium — même cause que #11 | patch (avec #11) |
| 19 | cas limites | Clic sur une autre puce de la même rangée popover ouvert : la rangée cliquée ne se déplie pas | medium — `openRow`/`testOpen` initialisés une fois | patch |
| 20 | cas limites | Delta décimal enregistré tel quel (backend : entier) → PUT 4xx | high | patch (arrondi entier) |
| 21 | cas limites | Delta 0 enregistré sans puce, résumé « −0 » | low — correction directe | patch (0 = vide) |
| 22 | cas limites | Test complet existant modifié en incomplet puis fermé : modification perdue sans le dire | medium — même cause que #5 | patch (avec #5) |
| 23 | cas limites | Trait vide enregistré, puce « ≥ 0 », bouton « modifier » contre résumé « aucun » | low — affichage aligné sur le résumé ; la normalisation garde la ligne en cours (comme le panneau historique) | patch (affichage) |
| 24 | cas limites | Test posé sur une réponse qui porte encore des `test*Node` résiduels : anciennes issues réactivées | medium | patch |
| 25 | cas limites | `intendedEnd` gardé sous un test | medium — même cause que #6 | patch (avec #6) |
| 26 | cas limites | Hauteur avec « + » pour un invité | low — même constat que #8 | reject |
| 27 | cas limites | Chaîne : « ■ FIN » atteint avant « + » | false — le critère demande les puces et « + » entre le texte et × ; c'est le cas | reject |

### spec-20-9b-lentille-technique.md (archive-v6/implementation-artifacts/spec-20-9b-lentille-technique.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La bascule TEXTE / TECHNIQUE et la touche L sont posées mais inactives (20.7) ; ids, tags, GDD↑, conditions, effets et flags ne se voient que dans le panneau de droite, seul aussi à écrire la condition d'entrée et le flag posé d'une réplique.

**Approach:** Lentille Technique de la vue Graphe (board `Technique`) : L hors champ de texte ou la bascule cliquable. La carte passe en vue technique ; son pied ENTRÉE / POSE ouvre un popover ancré « Mécaniques de la réplique », sur le même socle que celui de la réponse (lot A). Lot B de 20.9 ; le lot C reste à faire.

## Boundaries & Constraints

**Always:**
- Carte technique, au palier « écrire » (board `Graphe`, `lens="technique"`) : en-tête inchangé ; rangée mono : id du nœud, tag (`data.tag`), « GDD↑ » si le contexte GDD est périmé (`useGddStaleIndicator`, appelé seulement en vue technique), « COND. » si la réplique a une condition d'entrée ; réplique en 12,5 px sans mise en forme (astérisques retirés, didascalie ni italique ni retour à la ligne), bornée à 2 lignes ; chaque réponse sur 1 ligne (ellipse), suivie de ses puces : celles du lot A, plus « Cond. … » et « Effets … » (résumés, une ligne, ellipse, titre complet) qui ouvrent le popover de la réponse sur leur rangée ; issues de test, « + Réponse », ×, ■ Fin inchangés ; pied `dl` « ENTRÉE » (résumé de la condition, sinon « toujours atteignable ») et « POSE » (`consequences.flag`, sinon « — »).
- Un clic dans la réplique ou une réponse technique écrit, comme en vue texte (curseur au point cliqué) : le champ s'ouvre entier le temps de l'écriture.
- L : bascule la lentille en vue Graphe d'une scène, jamais dans un `input`, `textarea`, `select`, contenteditable ni dans un popover ou une liste ouverte ; MAJ+L, CTRL+L ne font rien. L ne sert qu'à la lentille. Bascule : TEXTE et TECHNIQUE cliquables, `aria-pressed`. Lentille gardée au rechargement (`localStorage`, lecture et écriture protégées). Commande « Lentille Technique » dans la palette, raccourci L, en vue Graphe.
- ENTRÉE, POSE et COND. sont des boutons de 24 px, arrêts de la chaîne de la carte dans l'ordre du DOM, qui ouvrent le popover de la réplique sur leur rangée. Popover : 340 px, titre mono « MÉCANIQUES — RÉPLIQUE, TITRE DE LA CARTE », « ÉCHAP » ; rangées « Condition d'entrée » (`ConditionEditor variant="node"`) et « Flag posé » (champ mono) ; pied « ENREGISTRÉ AU FIL DE LA SAISIE ». Mêmes règles que le lot A : un seul popover ouvert dans l'app, réplique et réponses confondues ; ancrage, ÉCHAP qui rend le focus au bouton, clic dehors, TAB qui boucle, borne à la fenêtre ; une étape d'undo par rafale sur un champ ; `data-store-undo` sur les champs dont la valeur vit dans le store.
- Flag posé : saisi en majuscules (les minuscules converties à la frappe) ; seul un flag au format Unity `^[A-Z][A-Z0-9_]*$` s'écrit, sinon pied « FLAG INVALIDE — NON ENREGISTRÉ ». Vidé : `consequences` retiré. La `description` existante est gardée. Condition d'entrée vide : retirée.
- Invité ou lecture seule : vue technique lisible, boutons en texte, aucun popover.
- Décision (2026-12-11) : la vue technique n'agit qu'au palier « écrire » ; aux paliers « lire » et « situer », la carte reste en vue texte et la bascule reste sur TECHNIQUE (option A).
- Décision (2026-12-11) : spec gardée entière, un seul lot B (lentille et popover de la réplique).

**Never:** lot C (`legacyInspector`, migration des specs e2e du panneau) ; vue Script et section Graphe de `/` (aucune lentille) ; catalogue de flags imposé (20.19) ; redisposition au changement de lentille (les cartes gardent leurs positions, calculées en vue texte).

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| L, focus sur la carte | lentille texte | vue technique ; L de nouveau : texte |
| L dans la réplique ouverte | champ actif | « l » tapé, lentille inchangée |
| POSE puis « met_grish » | aucun flag | `consequences: { flag: 'MET_GRISH' }`, pied « POSE MET_GRISH » |
| « 1ER » tapé | flag `A` | store inchangé, « FLAG INVALIDE — NON ENREGISTRÉ » |
| Flag vidé | `{ flag: 'A', description: 'd' }` | `consequences` retiré |
| ÉCHAP dans le popover de la réplique | — | fermé, focus sur POSE |
| Réponse ouverte en popover, clic sur ENTRÉE | — | popover de la réponse fermé, celui de la réplique ouvert |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `components/graph/SceneLensToggle.tsx` -- bascule posée inactive (20.7) : la rendre active, lue dans le store.
- `store/graphViewStore.ts:85-95,142,220,311,362` -- `choiceMechanicsPopover` / `open|closeChoiceMechanics` : généraliser en `mechanicsPopover` (`choiceKey: string | null`, `null` = réplique) ; y ajouter `sceneLens` + `setSceneLens` / `toggleSceneLens`. Utilisateurs : `MechanicChips.tsx`, `MechanicChips.test.tsx`, `ScriptView.test.tsx`, `TextCardNode.test.tsx`.
- `components/scene/mechanics/ChoiceMechanicsPopover.tsx` -- extraire le socle (portail, suivi de l'ancre, ÉCHAP en capture, clic dehors, TAB qui boucle, en-tête, pied) en `AnchoredMechanicsPopover.tsx` ; le popover de la réponse le réutilise sans changer de comportement.
- `components/scene/mechanics/choiceMechanicsForm.tsx` -- modèle du pont `FormProvider` ; `ConditionEditor variant="node"` lit `visibilityConditions` à la racine du formulaire.
- `components/scene/mechanics/mechanicChipsModel.ts` (`rowOfAnchor`) et `utils/textCardLayout.ts:113-140` (`mechanicChipItems`) -- ancres `condition` / `effects` et puces techniques (option `technical`).
- `components/graph/nodes/TextCardNode.tsx` -- `WriteBody` (l. 863), `ChoiceRow` (l. 640), `CardLine` (l. 420), `ports` (l. 1230, y ajouter la lentille pour `updateNodeInternals`), `EntryPort` inchangé.
- `components/scene/InSituTextField.tsx:108-115,370-385`, `components/shared/DialogueLineText.tsx` -- variantes `cardTech` / `choiceCardTech` : lecture sans mise en forme (blocs en ligne, `data-text-start` gardés pour le curseur), bornée par `line-clamp`.
- `components/graph/nodes/DialogueNode.tsx:175,219,511-533,683` -- tag, `useGddStaleIndicator`, badge GDD↑, COND. : modèle d'affichage.
- `components/graph/NodeEditorPanel.tsx:860-905` -- écriture actuelle de `consequences.flag` (au blur, description gardée).
- `store/slices/nodeSlice.ts:588,651,775,1001` -- `normalizeMechanicValue`, `patchChoiceMechanicOnly`, `commitFieldEdit`, `updateChoiceMechanics` : modèles de `updateNodeMechanics(nodeId, field: 'visibilityConditions' | 'consequences', value)` ; `store/types/graphState.ts`.
- `components/scene/shell/SceneShell.tsx:225-260,370` -- raccourcis (`useKeyboardShortcuts`, `enabled` dynamique) et palette ; `hooks/useKeyboardShortcuts.ts:128` ignore déjà `input`/`textarea`/contenteditable, pas `select`.
- Tests : `__tests__/TextCardNode.test.tsx`, `components/scene/mechanics/MechanicChips.test.tsx`, `__tests__/graphStore.choiceMechanics.test.ts`, `components/scene/shell/SceneShell.test.tsx`, `e2e/scene-graph.spec.ts:342,586`.

## Tasks & Acceptance

**Execution:**
- [x] `store/graphViewStore.ts` (+ test) -- `sceneLens` persisté, popover généralisé.
- [x] `store/slices/nodeSlice.ts`, `store/types/graphState.ts` (+ test `graphStore.nodeMechanics.test.ts`) -- `updateNodeMechanics` : normalisation, `description` gardée, coalescence par champ.
- [x] `components/scene/mechanics/AnchoredMechanicsPopover.tsx`, `ChoiceMechanicsPopover.tsx`, `LineMechanicsPopover.tsx`, `LineMechanics.tsx` (+ tests) -- socle commun, popover et boutons de la réplique.
- [x] `components/shared/DialogueLineText.tsx`, `components/scene/InSituTextField.tsx`, `DialogueLineField.tsx`, `DialogueChoiceField.tsx` (+ tests) -- lecture technique.
- [x] `utils/textCardLayout.ts`, `mechanicChipsModel.ts` (+ tests) -- puces techniques.
- [x] `components/graph/nodes/TextCardNode.tsx` (+ tests) -- carte technique.
- [x] `components/graph/SceneLensToggle.tsx`, `components/scene/shell/SceneShell.tsx` (+ tests) -- bascule, touche L, palette.
- [x] `e2e/scene-graph.spec.ts` -- L, carte technique, POSE écrit un flag relu par `GET`, L de retour ; test du chrome mis à jour.
- [x] `deferred-work.md` (retirer le lot B, aide « L : TECHNIQUE » vérifiée), README § 13 (ligne « Tags de nœud, badge GDD↑, COND. »), `graph_editor.md`, `sprint-status.yaml` (story `in-progress`).

**Acceptance Criteria:**
- Given une scène en vue Graphe au palier « écrire », when je presse L sur une carte, then elle montre id, réplique sur 2 lignes, réponses sur 1 ligne et ENTRÉE / POSE, et TECHNIQUE est `aria-pressed`.
- Given la vue technique, when je pose un flag par POSE au clavier seul puis ÉCHAP, then le focus est sur POSE et le document relu contient le flag.

## Design Notes

Ordre de chaîne de la carte technique : locuteur → titre → COND. (rangée d'id, s'il y a une condition) → réplique → réponse 1 (texte, puces, +, ×, ■ Fin) → … → « + Réponse » → ENTRÉE → POSE. Un seul `mechanicsPopover` dans le store : ouvrir l'un ferme l'autre sans code de plus.

## Verification

**Commands:**
- `cd frontend && npx vitest run <fichiers touchés> --reporter=dot` -- verts
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur
- `npm run test:premerge` -- vert

## Implementation Notes

- Popover généralisé : `graphViewStore.mechanicsPopover` (`choiceKey: null` = réplique), actions `openMechanics` / `closeMechanics(owner)` ; l'ancien nom `choiceMechanicsPopover` est retiré partout (tests compris).
- `updateNodeMechanics` patche directement document et nœud (`patchNodeMechanicOnly`) : `updateDialogueNodeInDocumentSoT` ne recopie pas `consequences`. `consequences` reçoit le flag seul ; un flag hors `UNITY_FLAG_PATTERN` renvoie `false` sans rien écrire.
- Socle `AnchoredMechanicsPopover` extrait du popover de la réponse ; styles partagés dans `mechanicChipsModel.ts`, constantes de la réplique dans `lineMechanicsModel.ts`, hook dans `useLineMechanics.tsx` (règle `react-refresh/only-export-components`).
- La commande de palette « Lentille Technique » bascule (TECHNIQUE puis TEXTE), libellé fixe ; raccourci `l` ajouté à `GENERAL_SHORTCUTS` pour que la palette l'affiche.
- La carte porte `data-lens` (`texte` | `technique`), utilisé par l'e2e.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind, edge | Vider le flag efface `consequences.description`, contrairement à l'en-tête de `LineMechanicsPopover` | low | `normalizeNodeMechanicValue` renvoie `undefined` pour un flag vide ; le schéma exige `flag` (`required: ["flag"]`), donc `{description}` seul serait invalide : le comportement est le bon, l'en-tête ment ; CTRL+Z rend la description | patch (en-tête corrigé) |
| 2 | blind | Flag invalide : le store garde le dernier préfixe valide (« MET ») alors que le pied dit « NON ENREGISTRÉ » | medium | `onFlagChange` écrit chaque frappe valide ; à « MET- » plus rien ne s'écrit, POSE montre « MET » à la fermeture | patch (pied : valeur réellement enregistrée) |
| 3 | edge | `clampStyle` pose `overflow` (raccourci) sur une boîte qui porte `overflowY` : au retour en TEXTE, React retire `overflow` et efface `overflowY` | medium | `InSituTextField.tsx` l. 130 et 393 : `overflowY` inchangé entre les deux rendus n'est pas réappliqué, la réplique déborde de `MAX_FIELD_HEIGHT_PX` | patch (longhands) |
| 4 | edge | CTRL+Z dans le flag avec un brouillon invalide défait un pas du store sans rapport | low | Seul cas : brouillon invalide dès la première frappe ; rare, et le correctif ajoute une bascule d'attribut | rejeté |
| 5 | edge | `toUpperCase` qui change la longueur (ß → SS) décale le curseur | low | Aucune touche ß sur un clavier français ; flags ASCII | rejeté |
| 6 | blind, edge | `useGddStaleIndicator` : un POST d'empreinte par montage de carte technique | low | Le hook n'a pas de cache (déjà vrai pour `DialogueNode`) ; un cache module ajoute un état non démontré | defer |
| 7 | blind, edge | Carte technique plus haute que l'estimation de disposition : chevauchement possible | maybe-false (medium si vrai) | Rangée d'id + pied ENTRÉE/POSE (~84 px) contre réplique bornée à 2 lignes ; la redisposition est exclue par l'intention (Never) ; à mesurer sur la scène de démonstration | defer |
| 8 | edge | Réponse disparue sous un popover ouvert : `mechanicsPopover` reste posé | false | La rangée propriétaire est la réponse elle-même ; elle se démonte avec elle et ferme le popover (lot A) | rejeté |
| 9 | edge | Ancre jamais résolue : le focus n'entre pas dans le popover | false | Sans ancre le popover n'est jamais placé ni visible ; rien à focaliser | rejeté |
| 10 | blind | Test SceneShell « menu ou liste déroulée : rien » : une seule vérification finale, deux bascules s'annulent | low | Deux gardes cassées ⇒ L bascule deux fois ⇒ `texte`, test vert | patch |
| 11 | blind | Test de répétition envoie `key: 'L'` : ne distingue pas répétition et majuscule | low | Le cas `repeat` peut passer pour une autre raison | patch |
| 12 | blind | En-tête de `LineMechanics.tsx` copié de `useLineMechanics.tsx` | low | Identique mot pour mot ; le fichier ne contient plus que le pied | patch (fait) |
| 13 | blind | rgba écrit en dur dans `lineConditionChipStyle` | false | Valeur du board `Graphe` (`rgba(255,255,255,0.12)`) sans token équivalent ; même motif que les puces du lot A | rejeté |
| 14 | blind | Lignes vides en trop (4 fichiers) | low | Constat direct | patch |
| 15 | blind | Palette « Lentille Technique » ramène aussi à TEXTE | low | Libellé fixe alors que la commande bascule | patch (libellé selon `sceneLens`) |
| 16 | blind | README coche l'e2e pour tag, GDD↑, COND. alors que seul Vitest les couvre | low | `scene-graph.spec.ts` ne vérifie que l'id, ENTRÉE et POSE | patch (README) |
| 17 | blind, verif-gap | Undo avec le popover de la réplique ouvert non vérifié (`NodeMechanicsForm` reset, `setFlagDraft(null)`) | medium | Retirer l'un ou l'autre effet ne casse aucun test | patch (tests) |
| 18 | verif-gap | Clic → curseur dans la lecture `plain` (`cardTech`) non vérifié | medium | Retirer `data-text-start` du span `plain` ne casse aucun test | patch (test) |
| 19 | verif-gap | Absence de « LIRE TOUT » en technique : test vacant (carte toujours sélectionnée) | low | Retirer `&& !technical` ne casse aucun test | patch (test) |
| 20 | verif-gap | Focus initial sans `getInitialFocus` (popover de réponse, ENTRÉE, COND.) non vérifié | medium | Retirer le repli `?? sectionRef.current` ne casse aucun test | patch (tests) |
