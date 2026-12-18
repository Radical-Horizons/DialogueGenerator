---
title: 'Téléphone, tactile et petits gestes (intègre 18.10)'
type: feature
ticket: '18'
created: '2026-12-18'
status: done
baseline_revision: 'c321954f12f8df801b84804b5fd0f409537f21f3'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Mobile.dc.html
  - docs/design/refonte-scene/Gestes.dc.html
  - docs/design/refonte-scene/README.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/responsive_frontend.md
  - _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-18.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R7 (parent R128) — « by touch on tablets and phones » ; README § 9, § 12 ; boards `Mobile`, `Gestes` ; story 18.10 (epic-18.md l. 772-813).

**Problem:** Au téléphone (< 768 px) la scène est tassée : onglets de 26 px, réponses et emplacement à 24–34 px, barre d'état de 28 px, et le graphe s'y modifie au doigt. Sur tablette, un appui long sur le texte d'une carte ouvre le menu du nœud, rien ne garde le champ au-dessus du clavier logiciel, il n'y a aucun moyen visible de sortir d'un champ sans ÉCHAP, et le × d'une réponse n'apparaît qu'au survol. Supprimer une réplique passe par une modale, sans annulation.

**Approach:** Trois lots dans un seul plan. **A — téléphone** : Script et Jouer à 44 px selon le board `Mobile`, graphe en lecture, barre d'état réduite à 44 px, « Générer la suite » en bouton pleine largeur avec l'estimation en € dedans. **B — tactile** (pointeur grossier) : exemption d'appui long sur toute zone de texte, bouton « Terminé », champ gardé au-dessus du clavier, densité tactile de la carte. **C — gestes** : suppression de réplique sans modale, toast « Annuler » de 6 s avec barre de décompte, et deux états vides encore muets.

**Decision (2026-12-18, approbation) :** un lot par session et par PR. Cette session : lot A seulement ; B et C dans des sessions suivantes, depuis ce plan. Acceptés : modale de suppression de nœud retirée partout (lot C), ⋯ qui ouvre le classeur (lot A).

## Boundaries & Constraints

**Always:** Maquette d'abord (board `Mobile`, `Gestes`). Toute valeur de 44 px vient de `TOUCH_TARGET_MIN_PX` / `SCENE_TOUCH_TARGET_PX`. Le téléphone se lit sur `SCENE_TABLET_QUERY` (une seule source, comme `useSceneBinderLayout`). Bureau ≥ 1024 px et souris : rendu inchangé au pixel (aucune densité tactile sans `(pointer: coarse)`). Supprimer une réplique ou une réponse = une seule étape d'undo ; « Annuler » ne défait que si elle est encore au sommet de la pile (modèle `useChoiceGestures`). Supprimer une scène garde sa confirmation. Comportement testé en jsdom, pas seulement en CSS.

**Never:** Réécrire (CTRL+K) au téléphone (README § 5 : « jamais … téléphone »). Tiroirs (Contexte, Lot, Discussion, Versions, Demander) au téléphone : inchangés. Ni modale ni question pour une réplique ou une réponse. Pas de nouvel écran Graphe pour téléphone (lecture seule du graphe existant). Lasso et barre de lot : 18.11. Catalogues des puces : 20.19.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R7-A1 | Écrire au téléphone | 375 px, écrivain, réponse sans suite | Bouton « Générer la suite » 44 px pleine largeur, « ≈ N TOKENS · ≈ X € » dedans avant tout appel | Estimation en échec : bouton actif, ligne d'estimation absente |
| R7-A2 | Graphe au téléphone | 375 px, vue Graphe | Cartes en lecture : ni glisser, ni lien, ni champ, ni suppression, ni menu d'édition ; barre d'état « GRAPHE · LECTURE AU TÉLÉPHONE » | Passage à ≥ 768 px : édition rendue sans rechargement |
| R7-B1 | Appui long sur le texte rendu ou le champ | pointeur tactile, 500 ms | Sélection native, aucun menu du nœud | — |
| R7-B2 | Sortir d'un champ au doigt | champ ouvert par toucher | Bouton « Terminé » 44 px ; appui = sortie, texte déjà enregistré | — |
| R7-B3 | Clavier logiciel | `visualViewport` réduit sous le champ | Script : défilement minimal ; Graphe : la vue se décale du dépassement, zoom inchangé | Pas de `visualViewport` : rien |
| R7-C1 | Supprimer une réplique | menu « Supprimer », Suppr, Retour arrière, sélection multiple | Aucune modale ; toast « Réplique supprimée » (ou « n répliques supprimées ») · Annuler CTRL+Z, 6 s, barre de décompte | Autre geste empilé depuis : « Annuler » n'agit pas |
| R7-C2 | Supprimer une scène | Accueil ou fiche ▾ | Confirmation conservée | — |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/shell/useSceneBinderLayout.ts` -- `SCENE_TABLET_QUERY`, `compact = !tablet` ; y ajouter `useScenePhone()` (même requête) pour les composants profonds sans passage de prop.
- `frontend/src/components/scene/shell/SceneHeader.tsx` (l. 122-231) -- compact : CLASSEUR, fil, recherche, compte. Board : ‹ 44×44, titre serif 19, ⋯ 44×44.
- `.../shell/SceneViewBar.tsx` (l. 34, 171-234) -- onglets 26 px ; board : grille 3 colonnes, 42 px, mono 10,5.
- `.../shell/SceneStatusBar.tsx` (l. 127 hauteur 28, 142 branche Jouer, 201) -- compact = ENREGISTRÉ · PROBLÈMES · MODÈLE.
- `.../script/ScriptResponses.tsx` (78, 267), `ScriptOutcomeSelector.tsx` (41), `ScriptSlot.tsx` (38), `ScriptThread.tsx` (184) -- cibles 20–28 px.
- `.../slot/WriteSlot.tsx` (151, 187 libellé, 377, 405-409 `estimateLine`, 512, 525-591 bouton et estimation), `slot/slotStyles.ts` (`secondaryButton` 30), `slot/OptionsBar.tsx` (247, 257, 289).
- `frontend/src/components/graph/GraphCanvas.tsx` (574 `coarsePointer`, 799-809 appui long, 1163-1204 props RF, 1329 `sceneReadOnly` des cartes) -- lecture seule au téléphone à brancher ici.
- `frontend/src/hooks/useGraphContextMenuLongPress.ts` (l. 72) -- exempte `button` par balise, pas `[role=button]` : le texte rendu (`InSituTextField` l. 496) ouvre le menu.
- `frontend/src/components/scene/InSituTextField.tsx` (416-426 ouverture au clic, 449-480 classes et `onBlur`, `IN_SITU_FIELD_HINT` l. 45), `InSituLineField.tsx` (294-320 rejeu du clic, 380) -- y loger « Terminé ».
- `frontend/src/components/scene/fieldChain.ts` (`focusOpenedField`, `preventScroll`).
- `frontend/src/hooks/useVisualViewportBottomInsetPx.ts` -- inset du clavier (17.4), à réutiliser.
- `frontend/src/components/scene/choiceRowGestures.ts` (29-46 : × 24 px, `pointerEvents: none` hors survol ; ■ FIN 24), `graph/nodes/TextCardNode.tsx` (202 ports, 651 « + Réponse » 30, ~680 puces 24, ~1509 `onContextMenu`), `mechanics/mechanicChipsModel.ts` (38).
- `frontend/src/components/scene/useChoiceGestures.ts` (54-78) -- modèle du toast d'annulation à généraliser.
- `frontend/src/components/shared/Toast.tsx` (57 défaut 5000 ms), `scene/shell/SceneToastRegion.tsx` (137).
- Suppression de réplique : `graph/NodeContextMenu.tsx` (55-60), `hooks/useGraphToolbar.ts` (324-335), `NodeEditorPanel.tsx` (513-516), `graph/DeleteNodeConfirmModal.tsx` (rendu `GraphEditor.tsx:778`), `hooks/useReactFlowHandlers.ts` (198-202, Retour arrière sans toast), `hooks/useBatchOperations.ts` (49-76, `ConfirmDialog` `GraphEditor.tsx:790`), `store/slices/nodeSlice.ts` (1129 `deleteNode`, 1324 `batchDeleteNodes`), `uiSlice.ts` (358).
- États vides : `GraphEditor.tsx` (629-662, renvoie à l'ancienne liste), `play/PlayView.tsx` (319 `startMissing`, silencieux).
- `rewrite/useRewriteAvailable.ts` -- commentaire « attend 20.18 » à corriger (le téléphone reste exclu).
- Tests existants : `SceneShell.test.tsx` (944, 1549), `SceneStatusBar.test.tsx`, `PlayView.test.tsx` (674, 744), `__tests__/GraphCanvas.touchLongPress.test.tsx`, `e2e/scene-play.spec.ts:346`, helper `e2e/helpers/writeSlotJob.ts`.

## Tasks & Acceptance

**Execution — lot A (téléphone)**
- [x] `shell/useSceneBinderLayout.ts` -- `useScenePhone()` -- une source du seuil.
- [x] `shell/SceneHeader.tsx` -- scène ouverte au téléphone : ‹ (lien Accueil, 44×44, « Toutes les scènes »), titre serif 19 tronqué, recherche 44, ⋯ « Plus d'actions » 44 qui ouvre le classeur (remplace CLASSEUR) -- board `Mobile`.
- [x] `shell/SceneViewBar.tsx` -- téléphone : grille 3 colonnes, onglets 42 px.
- [x] `shell/SceneStatusBar.tsx` + `StatusBarPopover.tsx` -- téléphone : 44 px, éléments cliquables 44 ; vue Graphe : « GRAPHE · LECTURE AU TÉLÉPHONE ».
- [x] `script/ScriptResponses.tsx`, `ScriptOutcomeSelector.tsx`, `ScriptSlot.tsx`, `ScriptThread.tsx` -- téléphone : rangées et boutons ≥ 44.
- [x] `slot/WriteSlot.tsx`, `slotStyles.ts`, `OptionsBar.tsx` -- téléphone : libellé « SUITE DE LA RÉPONSE nn — À ÉCRIRE », consigne 44, « Générer la suite » pleine largeur 44 avec l'estimation dedans, sans indication CTRL+↵ ; boutons d'options 44.
- [x] `graph/GraphCanvas.tsx` (+ `TextCardNode`) -- téléphone : `sceneReadOnly` vrai pour les cartes, `nodesDraggable`/`nodesConnectable`/`deleteKeyCode`/menu d'édition coupés.
- [x] `rewrite/useRewriteAvailable.ts` -- commentaire.
- [x] Vitest : `SceneHeader`, `SceneViewBar`, `SceneStatusBar`, `WriteSlot`, `ScriptView`, `GraphCanvas` au téléphone (matchMedia 375).
- [x] `e2e/scene-mobile.spec.ts` (375 px, client factice) -- écrire dans le Script, estimation € visible avant « Générer la suite », graphe en lecture.

**Execution — lot B (tactile)**
- [x] `useGraphContextMenuLongPress.ts` -- exempter `[role="button"]`, `.dg-in-situ-read`, `.dg-in-situ-field` ; marquer la lecture d'`InSituTextField`/`InSituLineField` `dg-in-situ-read` et y stopper `contextmenu` ; test unitaire du hook.
- [x] `InSituTextField.tsx`, `InSituLineField.tsx` -- ouvert par un pointeur tactile : bouton « Terminé » 44 px (blur = sortie) ; hook `useKeepFieldAboveKeyboard` (inset `visualViewport`) : Script `scrollIntoView` minimal, Graphe décalage de la vue via un `panBy` posé par `GraphCanvas` dans `graphViewStore`.
- [x] `choiceRowGestures.ts`, `TextCardNode.tsx`, `mechanicChipsModel.ts` -- sous `(pointer: coarse)` : × visible sans survol, cibles 44 (×, ■ FIN, + Réponse, puces), 8 px entre elles.
- [x] Vitest : appui long sur texte rendu et champ, « Terminé », densité tactile ; `e2e/scene-mobile.spec.ts` (768 px, `hasTouch`) -- toucher ouvre le champ, « Terminé » le ferme, texte relu par GET.
- [x] `shell/SceneViewBar.tsx` (seconde rangée de commandes du téléphone) -- à 375 px, un bouton s'y affichait tronqué en « S… » (capture du lot A). Vérifier d'abord si le masquage d'ÉDITER par défaut (20.15) suffit ; sinon chaque bouton tient en entier ou passe en icône avec son libellé accessible (`aria-label`). Test à 375 px (matchMedia) : aucun libellé coupé par `text-overflow`.
  - *Constat (2026-12-18)* : « S… » n'était pas un bouton mais le fil d'Ariane du Script (« START › … »), réduit à 16 px quand ÉDITER (réglage « Ancien éditeur ») prend la place ; aucun bouton de la rangée ne rétrécit (emplacements en `flex: none`). Le masquage d'ÉDITER par défaut ne suffit pas réglage affiché : le fil garde 64 px au moins (`PHONE_CRUMB_MIN_WIDTH_PX`), la rangée défile au-delà.

**Execution — lot C (gestes)**
- [x] `shared/Toast.tsx` -- `UNDO_TOAST_MS = 6000` ; `SceneToastRegion.tsx` -- barre de décompte 2 px accent (statique sous `data-motion="reduce"`) pour un toast d'annulation ; `useChoiceGestures` passe à 6 s.
- [x] `hooks/useNodeRemovalToast.ts` (nouveau, sur le modèle de `useChoiceGestures`) -- menu, Suppr, Retour arrière, `NodeEditorPanel`, sélection multiple : suppression en une étape d'undo puis toast ; `DeleteNodeConfirmModal` et le `ConfirmDialog` de lot retirés (et le flag d'`uiSlice`).
- [x] `GraphEditor.tsx` (état vide) et `PlayView.tsx` (`startMissing`) -- phrase qui dit quoi faire.
- [x] Vitest : toast, Annuler sous et hors sommet de pile, aucune modale ; spec e2e touchée par la modale migrée.
  - *Constat (2026-12-18)* : aucune spec e2e ne passait par la modale ; le parcours est ajouté à `e2e/scene-graph.spec.ts` (menu de la carte, toast et sa barre, « Annuler », puis Suppr, document relu par GET). Écarts assumés : le toast partagé vit dans `showUndoToast` (même module), que `useChoiceGestures` réutilise ; la suppression des orphelins du panneau de validation passe aussi par le toast (elle était silencieuse) ; Retour arrière retire de la confirmation de liens ceux partis avec le nœud (React Flow les signale avant lui : une modale de liens suivait chaque suppression). État vide de Jouer sans départ : avis `startLost` dans `playStore`, levé au premier geste qui bouge la partie.

**Acceptance Criteria:**
- R7: WHEN la largeur est < 768 px, every interactive element of the Script, of the write slot and of Jouer shall measure ≥ 44 px on its touch axis.
- R7: WHEN la largeur passe ≥ 768 px, the system shall restore the current tablet and desktop rendering unchanged.
- R7: WHILE le pointeur est une souris, the card shall keep today's sizes and hover-only × button.

## Design Notes

- **Arithmétique de la carte (18.10, refaite)** : 360 px − 2 × 14 de marge = 332 px ; une rangée de réponse tactile = texte + × 44 + ■ FIN 44 + 2 × 8 → ≥ 228 px de texte (65 % de la carte, contre 100 % à la souris). Hauteur : la carte n'a pas de maximum, chaque rangée passe à 44 px au moins, la réplique reste bornée à 12 lignes. Ça tient : pas de typographie tactile à part, seulement des cibles plus hautes. La disposition ne lit jamais la hauteur au DOM : l'estimation elle-même (`estimateTextCardHeight`, qui nourrit dagre et les placements) suit le pointeur, lu à l'appel (`textCardTouchDensity`, `(pointer: coarse)`) — au doigt, rangées de puces de 44 px avec « ■ Fin », texte de réponse rétréci, « + Réponse » de 44 px. Une scène disposée à la souris peut encore se chevaucher au doigt ; « Disposer » au doigt corrige.
- **Graphe au téléphone** : lecture par `sceneReadOnly` des cartes (même chemin qu'un invité), pas un second drapeau dans chaque composant.
- **Suppression** : la modale de nœud disparaît partout (section Graphe de `/` comprise), pas seulement en scène : un seul comportement, et le toast existe hors scène (`placement` par défaut).

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/scene src/__tests__/GraphCanvas.touchLongPress.test.tsx --reporter=dot` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: 0 erreur
- `OPENAI_API_KEY= npx playwright test e2e/scene-mobile.spec.ts e2e/scene-play.spec.ts` -- expected: vert. Clé vidée obligatoire : le worktree hérite du `.env` du dépôt principal (vraie clé facturée). Headless seulement, aucune fenêtre de navigateur ; ne tuer aucun processus qu'on n'a pas lancé (`npm run dev:stop` ne vise que les siens).
- `npm run test:premerge` -- expected: vert

**Manual checks (if no CLI):**
- Captures Playwright headless cadrées à 375 px (emplacement « Générer la suite » + estimation) et 768 px (champ ouvert, « Terminé »). Appareil réel : Marc, en fin de tranche.

## Review Triage Log

Lot C, auto-revue de l'implémenteur (2026-12-18), avant la lentille.

| # | Finding | Verdict | Route | Evidence |
|---|---|---|---|---|
| 1 | Retour arrière sur une carte reliée : la confirmation de liens s'ouvre après la suppression du nœud (modale qui reste malgré R7-C1) | medium | patch | React Flow 11 `deleteElements` appelle `onEdgesChange` (liens du nœud) avant `onNodesChange` ; `setEdgeIdsToDelete` ouvrait la modale. Test `useReactFlowHandlers.test.tsx` « Retour arrière… ». |
| 2 | « Supprimer les orphelins » du panneau de validation : suppression silencieuse, sans annulation proposée | low | patch | `GraphValidationPanel.tsx` appelait `batchDeleteNodes` nu ; README § 9 : « toast d'annulation après toute suppression ». |
| 3 | Suppr dans un champ de texte supprimerait la réplique maintenant qu'il n'y a plus de modale | false | reject | `useKeyboardShortcuts` ignore Suppr dans un champ (`isTextEntryElement`), React Flow aussi (`isInputDOMNode`). |
| 4 | Deux toasts d'annulation (réponse puis réplique) : le premier « Annuler » défait la mauvaise étape | false | reject | Un seul toast d'annulation à la fois (`lastUndoToastId` partagé) et garde du sommet de pile ; test « un seul toast… ». |

Lot C, lentille `quick` (2026-12-18).

| # | Finding | Verdict | Route | Evidence |
|---|---|---|---|---|
| 1 | « Annuler » du toast de la scène à 30 px au téléphone, seul geste tactile qui rattrape une suppression | medium | patch | `SceneToastRegion.tsx` `MessageToast`, bouton `height: 30` sans variante téléphone ; R7 exige ≥ 44 px dans le Script, où le toast se pose (× d'une réponse au téléphone). Préexistant pour la réponse, mais le toast devient le seul filet en lot C. |
| 2 | Avis « départ supprimé » de Jouer muet sur la marche à suivre au téléphone | low | patch | `PlayView.tsx` : `!compact && ' Pour partir … : J.'`, J n'existe pas au téléphone ; la tâche demande une phrase qui dit quoi faire. |
| 3 | Apostrophes mêlées dans le même avis | low | patch | « l'ouverture » (U+0027) et « d’une » (U+2019) ; le fichier écrit U+0027. |
| 4 | Compte de « n répliques supprimées » en sans-serif | low | patch | Charte : aucun chiffre en sans-serif (compteurs en mono) ; `toast.message` rendu en police de texte dans les deux conteneurs. Rencontré à chaque suppression de sélection. |
| 5 | `useNodeRemovalToast()` sans importeur | low | patch | Tous les appelants passent par `removeNodesWithUndoToast` / `showUndoToast` ; suppression directe. |
| 6 | README : colonne de couverture de la ligne « Graphe : inspecteur… » sans le nouveau parcours e2e ni les gardes Vitest | low | patch | Description mise à jour, liste ☑ inchangée. |
| 7 | Double ligne vide dans `graphState.ts` | low | patch | Reste du retrait de `setShowDeleteNodeConfirm`. |

## Session courante

**Cette session (2026-12-18) construit le seul lot C (gestes), le dernier.** Les lots A (PR #206) et B (PR #208) sont fusionnés. Depuis le plan, la story 20.15 (PR #207) a masqué l'ancien éditeur (`NodeEditorPanel`, inspecteur, sections Éditer et Graphe de `/`) derrière le réglage « Ancien éditeur » (`uiLayoutStore.legacyInspector`) : la suppression sans modale doit marcher aussi réglage allumé (bouton Supprimer de `NodeEditorPanel`, section Graphe de `/`), et les e2e de cette surface passent par `enableLegacyEditor(page)`. Les numéros de ligne du Code Map datent d'avant 20.15 : relire les fichiers. À la fin, retirer l'entrée « 20.18 lot C » de `_bmad-output/initiative-dialoguegenerator/deferred-work.md`.

## Prior builds

- **Lot B (tactile)** — baseline `2ac2c16bce5bb91e3c8bf4c41d8be902de1cb10c`, branche `claude/story-20-18b-9a1192`, fusionné par la PR #208. Écarts assumés au plan : le Script prend aussi la rangée tactile sous `(pointer: coarse)` (même rangée que le téléphone, sinon × et « ■ Fin » restaient invisibles au doigt sur tablette) ; le texte rendu d'une réplique ou d'une réponse devient sélectionnable (`user-select: text`) sous pointeur grossier seulement, React Flow l'interdisant dans un nœud ; `panBy` est l'action `graphViewStore.panCanvasBy`, sur l'instance que `GraphCanvas` y inscrit déjà.

- **Lot A (téléphone)** — baseline `f107d004bb064bdf472518ec11b168ab7ae372ff`, fusionné par la PR #206. Revue `quick` ; son triage suit.

### Review Triage Log (lot A)

| # | Finding | Verdict | Route | Evidence |
|---|---|---|---|---|
| 1 | Barre d'état, vue Graphe au téléphone : l'état d'enregistrement et le segment LOT disparaissent alors que ↶ ↷ écrivent encore | medium | patch | `SceneStatusBar.tsx`, branche `GRAPH_PHONE_STATUS_LABEL` : seuls l'avis et « ? » restent ; l'auteur perd « ENREGISTRÉ » / « HORS LIGNE » après un ↶. |
| 2 | Gestes d'écriture qui mènent au graphe en lecture (Nouveau / Générer nœud depuis le Script, CTRL+G, `serveWriteSlotRequest`, « écrire » de Santé hors Script) | medium | patch | `graphWritable` exempte `canvasHidden` ; `sceneWriteSlots.ts:39-48` pose l'emplacement puis `requestRevealGraph` ; `SceneHealthPopover.tsx:195-225` pose `requestNodeEdit` que la carte en lecture ne sert jamais. |
| 3 | `SceneFirstSlot` reste écrivable sur le graphe du téléphone | low | patch | `GraphEditor.tsx:713` ne lit que `useSceneReadOnly()` ; « taper » crée START puis une demande d'édition jamais servie. |
| 4 | Cibles du Script sous 44 px : locuteur / titre de l'en-tête de bloc, lien « réglages du budget » ; aides clavier (`TabBanner`, `tabHint`) visibles au téléphone | medium | patch | R7-A1 exige ≥ 44 px pour tout élément interactif du Script et de l'emplacement ; ces champs n'ont pas de hauteur tactile. |
| 5 | × et « ■ Fin » du Script au téléphone : visibles seulement au survol | medium | patch | `useRowReveal` garde `opacity: 0` / `pointerEvents: 'none'` sans survol : inutilisables au doigt, trou vide dans la rangée des puces. |
| 6 | Écarts au board Mobile : recherche dans l'en-tête, seconde rangée de commandes, MODÈLE et « ? » dans la barre d'état ; bandeau « fiche de scène ▾ » de 44 px absent | low | patch (README) + defer (bandeau) | Écarts voulus pour garder les fonctions (plan approuvé) : notés au README § 12. Le bandeau de fiche compact est celui de 20.4/20.5, préexistant : différé. |
| 7 | `useScenePhone` (faux sans `matchMedia`) diverge de `useRewriteAvailable` / `AskDrawerHost` | false | reject | Aucun navigateur réel n'est sans `matchMedia` ; seul jsdom nu, où le rendu bureau est voulu. |

### Review Triage Log (lot B)

Lot B, lentille `quick` (2026-12-18).

| # | Finding | Verdict | Route | Evidence |
|---|---|---|---|---|
| 1 | Au doigt, la carte grandit (puces 44 px, « ■ Fin » en puce, colonne du ×, « + Réponse » 44) mais `estimateTextCardHeight` ne le sait pas : cartes qui se chevauchent, « Disposer » reproduit | medium | patch (+ Design Note corrigée) | `textCardLayout.ts:214-235` à valeurs fixes ; `graph_editor.md` : toute disposition lit `textCardNodeSize`, jamais le DOM. La Design Note supposait le contraire. Correctif borné (estimation qui lit le pointeur), le reste du diff gardé tel quel plutôt que re-dérivé. |
| 2 | Locuteur et titre de l'en-tête : appui long ni sélection ni menu | medium | patch | Lecture marquée `dg-in-situ-read` et `contextmenu` stoppé, mais sans `user-select: text` (React Flow pose `user-select: none` au nœud). |
| 3 | Champ ouvert au doigt : « Échap pour sortir » à côté de « Terminé » | low | patch | Branche `touchEditing` d'`InSituTextField` garde `IN_SITU_FIELD_HINT`. |
| 4 | `useKeepFieldAboveKeyboard` ne réutilise pas l'aide de 17.4 | low | patch | Le plan nomme `useVisualViewportBottomInsetPx` ; le hook recalcule `offsetTop + height`. |
| 5 | Champ plus haut que la zone visible : le haut (et le curseur) sort de l'écran | low | patch | `keepAboveKeyboard` aligne le bas sur le clavier sans borne haute ; réplique non bornée dans le Script. |
| 6 | Section Graphe de `/` : appui long sur une arête n'ouvre plus le menu | low | patch | React Flow 11 pose `role="button"` sur une arête focalisable (`edgesFocusable={!textCards}`) ; l'exemption `[role="button"]` ne retire que le nœud. |
| 7 | Le contrôle e2e d'appui long n'a pas de témoin positif | false | reject | Exemption retirée exprès, la même spec échoue (`getByRole('menu')` : 1 au lieu de 0, `tmp/lotb/e2e-touch-neg.txt`) : le geste CDP atteint bien le hook. |
| 8 | « Terminé » focalisable dans une carte, hors de la chaîne (règle 18.9) | low | patch | Bouton sans `tabIndex=-1` ni `chainStopProps`. |
