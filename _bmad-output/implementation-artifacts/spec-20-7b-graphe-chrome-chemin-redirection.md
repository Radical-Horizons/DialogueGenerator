---
title: 'Story 20.7, lot B — Chrome du Graphe, répliques jamais atteintes, chemin Script ↔ Graphe, redirection de /graph-editor'
type: 'feature'
created: '2026-12-09'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '5ca24cd21b4141ec6512ac8a6ed4d0509ba798dc'
context:
  - '{project-root}/docs/design/refonte-scene/Graphe.dc.html'
  - '{project-root}/docs/design/refonte-scene/Paliers.dc.html'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-7a-graphe-cartes-de-texte-scene.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La vue Graphe de la scène a ses cartes (lot A) mais pas son chrome (zoom par palier, carte « CARTE · n RÉPLIQUES », bascule de lentille, aide de gestes), ne montre pas les répliques jamais atteintes, oublie le chemin quand on passe du Script au Graphe, et `/graph-editor` reste une seconde porte vers le même dialogue.

**Approach:** Dernier lot de 20.7 : chrome du board `Graphe`, cadre « ▲ JAMAIS ATTEINTES — n » du board `Paliers`, chemin partagé par `scriptPathStore`, redirection de `/graph-editor(/:id)` vers `/scene?scene=<id>&vue=graphe` avec migration des e2e et du harnais de perf, mesure NFR-P1.

## Boundaries & Constraints

**Always:**
- Tout ce chrome n'existe que dans `GraphEditor mode="scene"` ; la section Graphe de `/` garde le sien (zoom à gauche, « Carte » à la demande).
- Zoom (board `Graphe`) : barrette à droite, au-dessus de la carte : « − · `<n> % · <PALIER>` · + │ AJUSTER », palier en capitales (ÉCRIRE / LIRE / SITUER) lu dans `graphViewStore.zoomTier` (posé à la fin du geste, jamais par image).
- Carte (minimap) : toujours affichée en scène hors canvas étroit, cadre 196 × 118 en bas à droite, titre mono « CARTE · n RÉPLIQUES » (n = nœuds du document, pas du canvas) ; le bouton « Carte » disparaît en scène.
- Aide de gestes : dans la barre d'état, vue Graphe seulement, hors `compact`, entre l'espace flexible et « MOTS · LECTURE », qui restent ; jamais en vue Script.
- Jamais atteintes : calculées dans le front depuis `document.nodes` (parcours depuis l'ouverture, réponses, issues et `nextNode`), sans appel réseau ni redisposition ; au palier « situer » seulement, un cadre pointillé `#f5a623` (rayon 8) par groupe connexe de répliques non atteintes (avec leurs barres de test), libellé mono 10 px « ▲ JAMAIS ATTEINTES — n » ; le cadre ne se sélectionne, ne se glisse et ne se relie pas.
- Chemin, une seule source (`scriptPathStore`) : passer de Script à Graphe (ALT+2, barre de vue, palette) sélectionne et centre la dernière réplique du chemin lu ; passer de Graphe à Script avec une carte sélectionnée atteignable fait défiler le Script jusqu'à son bloc ; si elle est déjà sur le chemin lu, ce chemin reste, sinon il est remplacé par le plus court de l'ouverture jusqu'à elle (parcours en largeur, ordre des réponses puis des issues). Une barre de test sélectionnée vaut sa réplique. Carte non atteinte ou aucune sélection : chemin inchangé. « Aller à » (palette, PROBLÈMES, CTRL+CLIC) garde sa cible et ne touche pas au chemin.
- Redirection : `/graph-editor` → `/scene` (Accueil) ; `/graph-editor/:id` → `/scene?scene=<id>&vue=graphe`, en `replace`. `GraphEditorPage` et son test disparaissent ; `legacyRoutes.ts` marque ces deux entrées actives.
- E2E : chaque spec qui ouvrait `/graph-editor` est migrée vers la scène (cartes de texte), jamais supprimée ; le harnais de perf n'utilise plus les clés `ui.textCards*` (variantes : scène, et graphe historique par `/?section=graph&dialogue=…`).
- NFR-P1 : p95 load < 3 s sur `e2e/fixtures/perf-graph-500.json` en scène, `PERF_STRICT=1`, navigateur et machine notés, sortie citée dans la PR ; poste chargé : le dire, ne pas maquiller. Glisser et frappe à 500 répliques : mesurés pour information, jugés par 20.8.
- Aucun appel LLM facturé (clé vidée pour tout serveur lancé).

**Décidé à l'approbation (2026-12-09, réponses de l'auteur relayées) :**
- **Bascule TEXTE / TECHNIQUE posée, inactive** : TEXTE enfoncé ; TECHNIQUE et la touche L inactifs (`aria-disabled`, infobulle « Lentille Technique : story 20.9 »), « TOUCHE L » grisé ; 20.9 les active.
- **Aide de gestes = texte de la maquette tel quel** : « CLIC DANS LE TEXTE : ÉCRIRE · EN-TÊTE : DÉPLACER · L : TECHNIQUE » (l'auteur préfère le libellé cible, juste après 18.5b et 20.9, à un libellé provisoire).
- **Un seul lot**, spec complète gardée malgré sa taille.
- **Aller-retour Graphe → Script : garder le chemin lu** (réponse de l'auteur après la revue, constat 1) : carte déjà sur le chemin lu → chemin inchangé, Script défile jusqu'à elle ; sinon le plus court.
- Choix de l'agent acceptés : synchronisation du chemin à tout changement de vue explicite, carte toujours visible, un cadre par groupe connexe.

**Never:** contenu de la lentille Technique et popovers (20.9) ; retirer les nœuds de test (20.8) ; écrire dans la carte (18.5b) ; compter les jamais atteintes dans PROBLÈMES (20.14) ; toucher au rendu de `/` section Graphe.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Script → Graphe | chemin gardé `[{0},{1,outcome:2}]` | dernière réplique du chemin lu sélectionnée et centrée |
| Graphe → Script | carte X hors du chemin lu, atteinte par 2 chemins | chemin = le plus court ; Script défile jusqu'à X |
| Graphe → Script | carte X déjà sur le chemin lu (même plus long) | chemin inchangé ; Script défile jusqu'à X |
| Graphe → Script | carte non atteinte / rien de sélectionné | chemin et défilement inchangés |
| Palier situer | 8 répliques non atteintes en un groupe | un cadre « ▲ JAMAIS ATTEINTES — 8 » |
| Palier situer | deux groupes disjoints (3 et 5) | deux cadres, « — 3 » et « — 5 » |
| Tout atteint / palier écrire ou lire | — | aucun cadre |
| `/graph-editor/foo` | — | `/scene?scene=foo&vue=graphe`, pas d'entrée d'historique |
| Invité | scène en Graphe | chrome et cadre identiques (lecture) |

</frozen-after-approval>

## Code Map

- `frontend/src/components/graph/GraphCanvas.tsx:738-830` -- barrette de zoom et `MiniMap` : variante scène (`textCards`) à droite, palier, carte permanente titrée ; `:609` `shownNodes` reçoit les nœuds de cadre au palier « situer ».
- `frontend/src/store/graphViewStore.ts:87,265` -- `zoomTier` existant, à lire ; `utils/zoomTiers.ts` -- libellés du palier.
- `frontend/src/utils/scriptPath.ts:336` (`listOpenSlots`) -- son parcours en largeur `pathTo` devient `shortestScriptPaths(nodes)` (export), réutilisé par `listOpenSlots`, les jamais atteintes et ALT+1. Ne pas changer `resolveScriptPath`.
- `frontend/src/utils/unreachedGroups.ts` (nouveau) -- groupes connexes de nœuds non atteints + boîte englobante (hauteur de `textCardNodeSize`, `utils/textCardLayout.ts:148`).
- `frontend/src/components/graph/nodes/UnreachedFrameNode.tsx` (nouveau) -- cadre et libellé, enregistré dans `nodeTypes` en mode cartes ; couleur `#f5a623` déjà utilisée pour ▲ dans `TextCardNode`.
- `frontend/src/store/scriptPathStore.ts` -- ajouter une demande de défilement `{ sceneId, nodeId, seq }` ; `components/scene/script/ScriptView.tsx:77,242` -- la servir avec `blockRefs` / `scrollIntoView`.
- `frontend/src/components/scene/shell/SceneShell.tsx:140-236,317-337` -- `selectView` (barre, ALT, palette) synchronise le chemin ; `openInGraph` et `revealGraphRequests` gardent `selectView` sans synchronisation. Sélection : `useGraphStore.selectedNodeId`, test → parent par `parseTestNodeId` (`utils/testNodeSync.ts`) ; centrage par `jumpToNode` (`uiSlice.ts:190`).
- `frontend/src/components/graph/GraphEditorHeader.tsx:255-312` -- portail de la barre de vue : ajouter le groupe « Lentille » après « Actions ▾ » (espace flexible, bascule 26 px, « TOUCHE L »).
- `frontend/src/components/scene/shell/SceneStatusBar.tsx` -- prop `view` (passée par `SceneShell`) pour l'aide de gestes.
- `frontend/src/App.tsx:130-145`, `pages/GraphEditorPage.tsx` (+ test), `components/scene/shell/legacyRoutes.ts`, `test/App.scene-route.test.tsx`, `test/App.auth-boot.test.tsx:42` (mock à retirer) -- redirection.
- E2E : `e2e/helpers.ts:60-72` (`gotoGraphEditorAndWaitForDocument` → scène, renommé), `graph-export-image.spec.ts`, `graph-load-display-nodes.spec.ts`, `graph-node-accept-reject.spec.ts` (« Accepter » → « Garder » de la carte), `scene-graph.spec.ts:108-170` (positions historiques vérifiées par `/?section=graph&dialogue=`, plus `/graph-editor`), `perf-document-load.spec.ts:61,107-118,158,492,600-608` ; commentaires qui citent `/graph-editor` dans `documents-layout-adr008`, `graph-connection-target-dropdown`, `graph-manual-node`.
- Tests Vitest qui citent `/graph-editor` : `SceneShell.test.tsx`, `GraphEditor.combobox-17_7.test.tsx`, `textCards.layout.test.ts`, `GraphEditorHeader.*.test.tsx`, `Dashboard*.test.tsx`, `fr119-touch.chrome.test.tsx` -- vérifier chacun : la plupart montent `GraphEditor` directement.

## Tasks & Acceptance

**Execution:**
- [x] `utils/scriptPath.ts`, `utils/unreachedGroups.ts` (+ tests) -- `shortestScriptPaths`, groupes non atteints et leurs cadres.
- [x] `GraphCanvas.tsx`, `nodes/UnreachedFrameNode.tsx` (+ `GraphCanvas.textCards.test.tsx`) -- zoom de scène, carte titrée, cadres au palier « situer ».
- [x] `GraphEditorHeader.tsx`, `SceneStatusBar.tsx`, `SceneShell.tsx` (+ tests) -- bascule de lentille, aide de gestes selon la vue.
- [x] `scriptPathStore.ts`, `ScriptView.tsx`, `SceneShell.tsx` (+ `SceneShell.test.tsx`, `scriptPathStore.test.ts`) -- chemin Script ↔ Graphe.
- [x] `App.tsx`, `legacyRoutes.ts`, retrait de `GraphEditorPage` (+ `App.scene-route.test.tsx`) -- redirection.
- [x] `e2e/*` listés au Code Map -- migration ; `e2e/scene-graph.spec.ts` couvre chrome, cadre (zoom sous 40 %), ALT+2 / ALT+1, redirection.
- [x] `CLAUDE.md` (fait « Cartes de texte de la scène »), `.claude/rules/graph_editor.md`, `README § 13` (ligne Graphe, colonne e2e) -- `/graph-editor` redirigé ; `deferred-work.md` -- retirer l'entrée lot B et la note du harnais ; `sprint-status.yaml` → `done`.

**Acceptance Criteria:**
- Given une scène en Graphe à 100 %, then la barrette lit « 100 % · ÉCRIRE », la carte « CARTE · n RÉPLIQUES » avec n = répliques du document, la barre de vue porte TEXTE / TECHNIQUE et « TOUCHE L », la barre d'état l'aide de gestes et toujours « MOTS · LECTURE ».
- Given la vue Script, then la barre d'état n'a pas l'aide de gestes.
- Given `npm run test:perf:graph` (`PERF_STRICT=1`, `PERF_STEPS=load`) sur 500 répliques en scène, then p95 load < 3 s, chiffres cités dans la PR.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/scriptPath.test.ts src/components/scene src/components/graph src/__tests__/textCards.layout.test.ts src/test --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert
- `npx playwright test e2e/scene-graph.spec.ts e2e/graph-export-image.spec.ts e2e/graph-load-display-nodes.spec.ts e2e/scene-script.spec.ts` -- vert (sans LLM)

**Manual checks:**
- Captures Playwright headless (sans LLM) : scène en Graphe à 100 % (chrome), sous 40 % (cadre), comparées aux boards `Graphe` et `Paliers`.

## Implementation Notes

- Atteignabilité et plus court chemin : une seule fonction, `shortestScriptPaths` (BFS, réponses puis issues dans l'ordre de `TEST_RESULT_EDGE_CONFIG`) ; `listOpenSlots` (TAB) la réutilise, même ordre qu'avant. Les cadres sont des nœuds React Flow dérivés à l'affichage (`unreachedFrameNodes`), jamais écrits dans le store ; leurs changements sont filtrés avant `onNodesChange`. Insets et libellé repris du board `Paliers` (14 / 42 / 10 / 20 px écran, mis à l'échelle 1/zoom).
- Chemin : `SceneShell.switchView` synchronise avant de changer de vue (ALT+1/2, barre de vue, palette) ; `openInGraph`, `requestRevealGraph` (« aller à ») gardent `selectView` seul. Le défilement Graphe → Script passe par `scriptPathStore.requestScrollTo`, consommé au montage de `ScriptView`.
- Lentille : `SceneLensToggle` dans la barre de vue, hors vue Script (`canvasHidden`) ; l'emplacement des actions de `SceneViewBar` s'étire pour la caler à droite.
- E2E : `gotoGraphEditorAndWaitForDocument` → `gotoSceneGraphAndWaitForDocument` ; `API_BASE` des specs touchées lisible par la variable d'environnement `API_BASE` (comme 8 specs existantes), ce qui permet de lancer la suite sur d'autres ports quand 3000/4243 sont pris. Harnais de perf : variantes `scene` (jugée) et `historic` (`/?section=graph&dialogue=…`), frappe mesurée dans l'inspecteur pour les deux (la carte ne s'écrit pas avant 18.5b).
- NFR-P1 (2026-12-09, `PERF_STRICT=1 PERF_STEPS=load PERF_VARIANTS=scene`, 5 passages × 20 ouvertures, build de prod, Chrome 158.0.8127.108 headless sur RTX 5090, Ryzen 9 7950X, 191 Go ; poste partagé, 0,5 à 2,6 cœurs occupés au départ) : p95 première ouverture 2 210,7 ms (médiane des passages, 2 100 à 2 634,5), p95 ouverture suivante 1 557,7 ms (1 473,9 à 1 980,8) : tenu. Un premier lancement, plus chargé (4,4 à 6,1 cœurs), avait tenu sur la première ouverture (2 599,1 ms) mais perdu une réouverture du passage 4 : graphe jamais affiché en 90 s (chrome de la scène présent, pas de viewport React Flow), non reproduit au second lancement, cause non établie.
- `GraphEditor mode="standalone"` n'a plus d'appelant applicatif (seulement des tests) : laissé en place, à retirer avec 20.15.

## Spec Change Log

- 2026-12-09 — Revue, constat 1 (intent gap) : l'aller-retour ALT+2 puis ALT+1 remplaçait la branche lue par le plus court chemin. Question posée à l'auteur, réponse A « Garder le chemin lu ». Always, décisions et matrice amendés ; `syncScriptPath` garde le chemin quand la carte y figure. Avoided : perdre la branche choisie à chaque aller-retour entre les vues. KEEP : tout le reste de la spec (aucune autre ligne touchée).

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind, edge | ALT+2 puis ALT+1 remplace le chemin lu (branche choisie) par le plus court jusqu'à la dernière réplique : l'aller-retour perd la branche | medium | `syncScriptPath` (graphe → script) remplace toujours par `shortestScriptPaths().get(nodeId)` ; la ligne de matrice « atteinte par 2 chemins → le plus court » l'exige à la lettre | intent_gap → tranché A par l'auteur, patch (`syncScriptPath` + 2 tests SceneShell) |
| 2 | blind, edge | Branche `mode: 'standalone'` de `GraphEditor` et du header sans appelant depuis le retrait de `GraphEditorPage` | low | seul `GraphEditorPage` passait `mode="standalone"`, `onBack`, `onDialogueSelected` | patch |
| 3 | blind | Docs d'architecture et de test décrivent encore `/graph-editor` comme une page | low | `GRAPH_EDITOR.md`, `GRAPH_EDITOR_IMPLEMENTATION.md`, `TESTING.md`… ; correction directe | patch |
| 4 | blind | `.claude/agents/playwright-e2e-specialist.md` nomme l'ancien helper et la page autonome | low | lignes 48 et 55 | defer (fichier de contexte agent) |
| 5 | blind | L'aide de gestes dit « ÉCRIRE » à un invité | medium | règle produit de `CLAUDE.md` (l'interface dit la lecture seule) ; test « invité en vue Graphe : même aide de gestes » | patch (aide réservée à l'écrivain) |
| 6 | blind | Libellé de l'aide affirmé (« ÉCRIRE », « L ») avant 18.5b et 20.9, sans rappel pour ces stories | low | choix de l'auteur (texte de la maquette) ; rien ne fait revérifier l'aide | defer |
| 7 | blind | Deux noms de variable pour la base API des e2e (`E2E_API_BASE` ajouté, `API_BASE` existant) | low | 8 specs lisent `API_BASE` | patch |
| 8 | blind | `LEGACY_ROUTES.redirectActive` sans test contre les routes réelles | low | table sans consommateur, préexistante (20.5) ; correctif = test en plus | rejeté |
| 9 | blind | Carte toujours visible peut couvrir une carte focalisée en bas à droite | maybe-false (low) | choix de l'auteur (board, carte toujours visible) ; `pointerEvents: none` sur le cadre, recouvrement non montré | rejeté |
| 10 | blind | Recherche des jamais atteintes recalculée à chaque modification du document hors palier « situer » | low | mémo dépend de `[textCards, documentNodes]` seulement ; correction directe | patch |
| 11 | blind | Test e2e ALT+1 sélectionne par le store, pas par un clic | low | `__graphStoreE2E.setSelectedNode` ; correction directe | patch |
| 12 | blind | Test e2e de redirection `/graph-editor` accepte `/scene` et `/scene?vue=graphe` | false | `SceneShell` corrige l'adresse sans vue en `vue=graphe` (`replace`) : les deux états se succèdent réellement | rejeté |
| 13 | blind | Résumé de perf choisit la variante jugée par position | low | `VARIANTS[0]` ; correction directe | patch |
| 14 | blind | Variante `cards-testbars` supprimée sans note | false | depuis le lot A les barres de test sont toujours rendues en scène : la variante `scene` les mesure | rejeté |
| 15 | blind, edge, gap | `scrollRequest` d'une autre scène jamais effacée | low | effet de `ScriptView` ne l'efface qu'à scène égale ; correction directe | patch |
| 16 | edge | `pendingScroll` gardé si le bloc ne s'affiche jamais | false | après `setPath(plus court)`, le bloc cible est sur le chemin lu | rejeté |
| 17 | edge | Nœud réel dont l'id commence par `unreached-frame:` perdrait ses changements | false | ids de nœuds Unity générés (`NODE_…`, uuid) ; aucun chemin ne produit ce préfixe | rejeté |
| 18 | edge | Cadres pris comme obstacles de routage des liens en disposition « De haut en bas » | low | `StableLabelSmoothStepEdge` collecte tous les `nodeInternals` en Bottom → Top | patch |
| 19 | blind | `aria-disabled` sur le `<span>` « TOUCHE L » | low | ARIA non permis sur un élément non interactif ; correction directe | patch |
| 20 | blind | Explication de TECHNIQUE par `title` seul ; TEXTE en `aria-pressed` ; bascule en compact | low | infobulle décidée par l'auteur ; correctif = surface en plus | rejeté |
| 21 | blind | Docblock « Sans ouverture lisible : aucun » faux, `readNodes` dupliqué | low | `shortestScriptPaths` retombe sur `nodes[0]` | patch |
| 22 | blind | Échec « graphe non affiché en 90 s » revu en scène, entrée existante non mise à jour | maybe-false (medium) | 1 réouverture sur ~200 sous charge, non reproduit au passage complet suivant | defer |
| 23 | gap | Aide de gestes non vérifiée au niveau `SceneShell` | — | gap pré-vérifié | patch (test) |
| 24 | gap | Lambda `testParentOf` de `GraphCanvas` non couverte | — | gap pré-vérifié | patch (test) |
