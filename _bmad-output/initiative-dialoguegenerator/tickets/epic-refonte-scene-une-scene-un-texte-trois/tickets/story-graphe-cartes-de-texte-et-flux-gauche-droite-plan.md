---
title: Story 20.7, lot B — Chrome du Graphe, répliques jamais atteintes, chemin Script ↔ Graphe, redirection de /graph-editor
type: feature
ticket: 7
created: '2026-12-09'
status: done
baseline_revision: 5ca24cd21b4141ec6512ac8a6ed4d0509ba798dc
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/docs/design/refonte-scene/Graphe.dc.html'
- '{project-root}/docs/design/refonte-scene/Paliers.dc.html'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-7a-graphe-cartes-de-texte-scene.md'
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

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** lire les répliques dans le graphe sans ouvrir de panneau. (FR136, A9, A10,
README § 7 « Carte de réplique », boards `Graphe`, `Carte`, `Paliers`)

- **Given** un dialogue, **When** on l'ouvre pour la première fois en Graphe, **Then** il est redisposé de gauche à
  droite (dagre `LR`) et les positions précédentes sont conservées dans le layout (retour par « Disposer ▾ »).
- **Given** la vue Graphe, **Then** elle porte ↶ ↷, « Disposer ▾ », la bascule TEXTE / TECHNIQUE, le zoom
  « − 100 % · ÉCRIRE + AJUSTER » et la minimap « CARTE · n RÉPLIQUES » ; l'aide de gestes s'ajoute à la barre d'état
  sans retirer ses compteurs ; seul l'en-tête d'une carte se glisse ; les liens n'ont plus d'étiquette.
- **Given** une carte au palier « écrire », **Then** elle fait 360 px (ou 280 px si plan B), réplique bornée à
  12 lignes avec fondu « LIRE TOUT », défilement interne une fois sélectionnée, un port par réponse.
- **Given** les paliers « écrire » (≥ 75 %), « lire » (≥ 40 % et < 75 %) et « situer » (< 40 %), sans trou entre
  eux (A10), **Then** au palier « lire », la réplique occupe toute la place que la carte garde de son palier
  « écrire » (deux lignes au moins) ; au palier « situer », le titre s'il y en a un, puis la première phrase (allongée
  jusqu'à 40 caractères) sur les lignes que cette place permet ; les cartes ne bougent pas (disposition
  calculée sur la hauteur au palier « écrire ») ; au palier « situer », les répliques jamais atteintes sont réunies
  sous « ▲ JAMAIS ATTEINTES — n » (cadre, sans redisposition), et une réplique vide est marquée ▲.
- **Given** une carte `pending` (générée, à valider), **Then** son pied « à valider » porte Garder, Régénérer et
  Rejeter (board `Carte`, zone 8 ; README § 13 « Accepter / Rejeter / Régénérer »), branchés sur les actions
  existantes (`accept`, `regenerate`, `reject`).
- **Given** une réplique dont l'entrée porte une condition de visibilité, **Then** son port d'entrée est marqué « ? »
  (board `Carte`, zone 2) avec un nom accessible qui dit la condition.
- **Given** l'insertion par « / » en début de ligne (board `Carte` : réplique, didascalie, réponse, test, couper la
  carte, générer la suite), **Then** elle est **hors epic 20** (README § 15, décision 8) : c'est un menu à part
  entière dans un `<textarea>` (D4), aucune story ne la porte et le board la garde comme piste.
- **Given** l'ancienne route Graphe, **Then** elle redirige vers la vue Graphe de la scène (table de 20.5).
- **Given** une carte plus haute que l'écran, au palier « écrire », **Then** ses réponses ne sont jamais coupées (chacune porte un port) ;
  la sélectionner la fait défiler en vue, et le palier « lire » la montre entière (écart 3 à Epic 18, README § 14).
- **Given** un chemin suivi en Script, **When** on passe en Graphe (ALT+2), **Then** la dernière réplique du chemin est
  sélectionnée et centrée ; **given** une carte sélectionnée en Graphe, **when** on passe en Script (ALT+1), **then**
  le Script montre le chemin le plus court de l'ouverture jusqu'à elle (une seule source : l'état d'interface du
  chemin, A4).
- **Given** le graphe le plus grand des fixtures, **Then** NFR-P1 tient (harnais étendu en 20.2).
- **Given** le graphe de 500 répliques de 20.2, **Then** p95 glisser < 200 ms et p95 frappe < 100 ms
  (`npm run test:perf:graph`, `PERF_STRICT=1`), jugés selon le « Protocole de mesure » de
  `spec-20-2-preuve-performance-cartes-360.md`. Ce critère se mesure **sans nœuds de test** : il se juge donc une fois
  que 20.8 les a retirés, et 20.8 le rejoue. 20.2 n'a tenu ces seuils que dans ce cas (avec les nœuds de test
  actuels, le glisser prend 7 à 10 s), sur le prototype, en sortant du chemin du glisser et de la frappe : la
  reprojection du document, le journal local, la validation d'après enregistrement, les positions du glisser (hors du
  store du graphe jusqu'au lâcher), la reconstruction des nœuds inchangés du canvas (réutilisés) et la copie
  d'annulation coûteuse (ses `## Implementation Notes`) : le graphe réel doit en faire autant. Rejoué en 20.8 lot A :
  frappe tenue ; glisser tenu poste calme (186 et 194 ms), dépassé poste chargé (227 et 300 ms à 15 cœurs occupés).


## Prior builds

### spec-20-7a-graphe-cartes-de-texte-scene.md (archive-v6/implementation-artifacts/spec-20-7a-graphe-cartes-de-texte-scene.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la vue Graphe d'une scène, les répliques restent tronquées (« carav… ») et il faut ouvrir le panneau pour lire ; la carte de 360 px et le flux gauche → droite existent, prouvés par 20.2, mais seulement derrière un drapeau `localStorage` sans interface.

**Approach:** La vue Graphe de la scène passe aux cartes de texte du prototype (plus de drapeau) : redisposition `LR` à la première ouverture avec retour par « Disposer ▾ », paliers, carte conforme au board `Carte` (fondu « LIRE TOUT », ▲, pied « à valider », port d'entrée « ? », glisser par l'en-tête, liens sans étiquette). Premier lot de 20.7.

## Boundaries & Constraints

**Always:**
- Cartes et flux `LR` **dans la vue Graphe de la scène seulement** (`GraphEditor mode="scene"`) ; `/graph-editor` et la section Graphe de `/` gardent `DialogueNode` en `TB` jusqu'à la redirection (lot B). Le mode est posé par `GraphEditor`, plus par `localStorage` (les deux drapeaux `ui.textCards*` disparaissent).
- Les nœuds de test restent rendus (20.8 les retire) : une réponse testée garde un port unique vers son nœud de test.
- Première ouverture en scène : positions `LR` calculées et enregistrées sous `nodesLR`, `nodes` (positions d'avant) intact ; ouvertures suivantes : `nodesLR` repris sans recalcul.
- Carte, palier « écrire » (board `Carte`) : 360 px ; réplique bornée à 12 lignes ; au-delà, fondu de 46 px et « ▾ LIRE TOUT · CLIC » (mono 10 px) quand la carte n'est pas sélectionnée ; un clic sur le texte sélectionne la carte, dont la réplique défile alors (`nowheel`) ; une carte sélectionnée plus haute que la vue défile en vue ; réponses jamais coupées, un port chacune ; réplique vide : « ▲ RÉPLIQUE VIDE » ; réponse vide : « Réponse vide » + « ▲ RÉPONSE VIDE » (#f5a623).
- Seul l'en-tête se glisse (`dragHandle`) ; le grip « ⋮⋮ » apparaît sur la carte sélectionnée.
- Carte `pending` : pied Garder / Régénérer / Rejeter (26 px, bordure `#2e2e36`), branchés sur `acceptNode`, `RegenerateNodeModal`/`regenerateNode`, `rejectNode` ; absent pour un invité.
- Entrée sous condition de visibilité (`data.visibilityConditions` non vide) : port d'entrée marqué « ? », nom accessible « Entrée sous condition : … » (la condition en clair).
- Liens sans étiquette (déjà `toTextCardEdges`).
- Glisser, journal et validation différés, réutilisation des nœuds (voies courtes de 20.2) conservés : l'écart à ADR-007 (positions du glisser dans `graphViewStore.dragPositions` jusqu'au lâcher) est **confirmé** et écrit dans `graph_editor.md`.
- Export Unity inchangé (golden 20.1 verts sans régénération).

**Décidé à l'approbation (2026-12-09, réponses de l'auteur relayées) :**
- Découpage : lot A (cette spec), puis lot B (chrome du Graphe, « JAMAIS ATTEINTES », chemin Script ↔ Graphe, redirection de `/graph-editor`, mesure de perf).
- **Clic dans le texte d'une carte = sélection seulement** : aucune écriture dans la carte avant 18.5b (le `CardTextEditor` du prototype est retiré) ; on écrit dans le panneau, seul écrivain.
- **« Disposer ▾ › De haut en bas (ordre d'avant) »** : disposition haut → bas recalculée pour les cartes de 360 px (aucun chevauchement), frères dans l'ordre gauche → droite de leurs positions d'avant (`nodes`) ; ce ne sont pas les positions d'avant au pixel. Le résultat s'enregistre sous `nodesLR` (positions de la scène, quelle que soit la direction) ; `nodes` reste intact.

**Never:** retirer les nœuds de test ou dessiner les 4 issues en ports (20.8) ; lentille Technique et popovers (20.9) ; chrome du lot B (zoom « ÉCRIRE », minimap « CARTE · n RÉPLIQUES », bascule TEXTE / TECHNIQUE, aide de gestes, cadre « JAMAIS ATTEINTES », chemin Script ↔ Graphe, redirection de `/graph-editor`) ; insertion par « / » (hors epic) ; appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Première ouverture en scène | layout sans `nodesLR` | dagre `LR`, `PUT` layout (`nodes` intact, `nodesLR` écrit) |
| Ouverture suivante | `nodesLR` présent | positions reprises, aucun recalcul |
| « Disposer ▾ › De haut en bas (ordre d'avant) » | `nodes` présent | dagre `TB` aux hauteurs des cartes, frères ordonnés par leur x d'avant (une étape d'annulation) ; nœud sans position d'avant : à la suite de ses frères |
| « Disposer ▾ › De gauche à droite » | toute disposition | dagre `LR` recalculé (une étape d'annulation) |
| Même dialogue par `/graph-editor` | `nodesLR` présent | `DialogueNode`, positions `nodes` |
| Réplique de 2 400 caractères | non sélectionnée | 12 lignes + fondu « LIRE TOUT » ; sélectionnée : défilement interne |
| Invité | carte `pending` | pas de pied d'actions |

</frozen-after-approval>

## Code Map

- `frontend/src/store/uiLayoutStore.ts:35-157` -- `textCardsPrototype`, `textCardsTestBars` et leurs clés : retirer ; remplacer par un état « cartes de texte » posé par `GraphEditor` selon son `mode` (scène vrai, sinon faux), lu par le canvas et `persistenceSlice`.
- `frontend/src/components/graph/GraphCanvas.tsx:246-692` -- branches du prototype (`TextCardNode`, `toTextCardEdges`, palier, `reuseUnchanged`) ; `:534` retire les nœuds de test : ne plus les retirer (barres de test toujours rendues).
- `frontend/src/store/slices/persistenceSlice.ts:82-114,471,609-621` -- `normalizeGraphForLoad`, `toTextCardsWorkingLayout`, premier `putLayout` `nodesLR`.
- `frontend/src/utils/syncDocLayout.ts:41-72` -- marqueur `textCardsPrototype:true`, `nodesTB` en mémoire, `toPersistedLayout` ; garder les clés persistées `nodes` / `nodesLR`.
- `frontend/src/store/slices/layoutSlice.ts:27-63,119` -- `applyAutoLayout` (`LR` forcé en cartes) ; ajouter la disposition `TB` aux hauteurs des cartes, frères ordonnés par leur x dans `nodesTB`.
- `frontend/src/components/graph/GraphToolbarLayoutDropdown.tsx` -- « Disposer ▾ » : en scène, entrées « De gauche à droite » et « De haut en bas (ordre d'avant) » (espacement gardé ; TB/BT/RL retirés en scène).
- `frontend/src/components/graph/nodes/TextCardNode.tsx` -- carte : fondu, ▲, pied `pending`, port « ? », `dragHandle` sur l'en-tête, grip ; retirer `CardTextEditor` (clic = sélection).
- `frontend/src/components/graph/nodes/DialogueNode.tsx:582-640,889` -- boutons `pending` et `RegenerateNodeModal` à réutiliser. `generationSlice.ts:712,788,916` -- `acceptNode`, `regenerateNode`, `rejectNode`.
- `frontend/src/components/graph/textCardCanvas.tsx:43-49` -- fin d'écriture à la sélection / ouverture d'inspecteur.
- `frontend/src/utils/textCardLayout.ts` -- hauteurs et liens ; la hauteur du pied `pending` entre dans l'estimation.
- `frontend/src/store/slices/nodeSlice.ts:669`, `undoSlice.ts:36`, `hooks/useReactFlowHandlers.ts:72-77` -- voies courtes sous le marqueur : à garder.
- Tests à migrer (le défaut change) : `textCards.layout.test.ts:85`, `GraphCanvas.textCards.test.tsx`, `TextCardNode.test.tsx`, `textCards.fluidity.test.tsx` ; tests du canvas `TB` (`GraphCanvas.virtualization`, `paneContextMenu`…) inchangés, hors scène. Vérifier `GraphEditor.sceneMode.test.tsx`, `SceneShell.test.tsx`, `e2e/scene-script.spec.ts`.
- Environnement : `.venv` et `node_modules` réels (jonctions retirées) ; tout serveur avec `OPENAI_API_KEY` vide.

## Tasks & Acceptance

**Execution:**
- [x] `uiLayoutStore.ts`, `GraphEditor.tsx`, `GraphCanvas.tsx`, `persistenceSlice.ts` (+ tests) -- mode cartes posé par `GraphEditor`, drapeaux retirés, barres de test rendues.
- [x] `layoutSlice.ts`, `syncDocLayout.ts`, `GraphToolbarLayoutDropdown.tsx` (+ tests) -- « Disposer ▾ » de la scène, « De haut en bas (ordre d'avant) ».
- [x] `TextCardNode.tsx`, `textCardLayout.ts` (+ tests) -- fondu, ▲, pied `pending`, port « ? », en-tête seul glissable, défilement en vue.
- [x] `.claude/rules/graph_editor.md` -- écart ADR-007 confirmé ; `CLAUDE.md` -- cartes de texte en scène.
- [x] `e2e/scene-graph.spec.ts` (nouveau) -- scène ouverte en Graphe : carte de 360 px, accepter une carte `pending`, « De haut en bas (ordre d'avant) ».
- [x] `deferred-work.md` -- entrées 20.2 (prototype, ADR-007) closes ; `sprint-status.yaml` → `in-progress`, lot B noté.

**Acceptance Criteria:**
- Given une scène, when on passe en Graphe, then les cartes sont des cartes de texte et les liens partent vers la droite sans étiquette.
- Given une carte, when on tire sur son texte ou ses réponses, then elle ne bouge pas ; when on tire sur l'en-tête, then elle bouge et l'enregistrement suit.
- Given `/graph-editor/{id}` du même dialogue, then le graphe actuel s'affiche, positions `nodes`.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/__tests__/TextCardNode.test.tsx src/__tests__/textCards.layout.test.ts src/components/graph --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; golden Vitest et pytest de 20.1 -- verts sans régénération

**Manual checks:**
- Captures Playwright headless (sans LLM) d'une scène en Graphe aux trois paliers, carte `pending` et port « ? », comparées aux boards `Carte` et `Paliers`.

## Spec Change Log

- **2026-12-09, revue 1 (bad_spec, sans retour arrière)**
  - **Déclencheurs** : (a) un nœud créé dans une vue n'a pas de position dans l'autre clé (`nodesLR` ou `nodes`) et tombe en `{x: 0, y: index × 150}` sous les cartes ; (b) après « De haut en bas (ordre d'avant) », une génération redispose la scène de gauche à droite et place l'enfant à droite ; (c) `textCardChildPosition` empile les frères à 240 px fixes, et les cartes plus hautes se chevauchent.
  - **Amendé** : Tasks (lot de revue ci-dessous). Nœud sans position dans la clé de la vue, alors que d'autres en ont : il se place près de son parent (règle des cartes en scène, règle historique ailleurs), jamais à x = 0. La direction choisie en scène s'enregistre avec les positions des cartes (clé `nodesLRDirection`, `LR` par défaut), et génération, placement d'un enfant, « Disposer » du menu contextuel et option cochée de « Disposer ▾ » la suivent. Écart entre frères calculé sur la hauteur estimée des cartes.
  - **État évité** : des cartes empilées en colonne à x = 0, une disposition choisie défaite par la génération suivante, des cartes sœurs qui se chevauchent.
  - **KEEP** : tout le code du lot A tel qu'il est (mode cartes posé par `GraphEditor`, `setTextCardsMode`, `persistFirstTextCardsLayout`, `TextCardNode`, « Disposer ▾ » de la scène, superposition du glisser, tests migrés, e2e `scene-graph`). Les correctifs s'ajoutent, sans réécriture.

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind, edge | Nœud sans position dans la clé de la vue (`nodesLR` partiel, ou `nodes` pour un nœud créé en scène) | medium | `documentToGraph.getPosition` renvoie `{x:0, y:index*150}` ; `normalizeGraphForLoad` et `setTextCardsMode` ne recalculent que si aucune position n'existe | bad_spec → change log, patch |
| 2 | blind, edge | Direction « De haut en bas » perdue : génération, enfant, menu contextuel, option cochée | medium | `generationSlice.ts:639` appelle `calculateTextCardLayout` sans direction ; `textCardChildPosition` toujours à droite ; `useGraphToolbar(…, 'LR')` | bad_spec → change log, patch |
| 3 | blind | `textCardChildPosition` : pas fixe de 240 px, chevauchement des cartes hautes | medium | `rowGap = 240 * scale` ; une carte à 12 lignes dépasse 300 px | bad_spec → change log, patch |
| 4 | blind, edge | Événements de la modale de régénération (portail) remontent jusqu'au nœud React Flow | medium | les portails React propagent les événements synthétiques dans l'arbre React ; le wrapper de nœud a `onClick`/`onDoubleClick` | patch |
| 5 | blind | `aria-label` du port « ? » sur un `div` sans rôle | low | `Handle` rendu en `div` générique ; correction directe (`role="img"`) | patch |
| 6 | blind | Réponse faite d'espaces ou de `**` : « Réponse vide » sans « ▲ » | low | `!choice.text` contre le texte affiché ; correction directe | patch |
| 7 | edge | `canWrite` vrai quand `user` est nul (amorçage) | low | `TextCardNode.tsx:535` `s.user?.role !== 'guest'` ; correction directe | patch |
| 8 | gap | Placement d'enfant en mode cartes non testé (génération, panneau) | — | gap pré-vérifié | patch (tests) |
| 9 | gap | Branchement de « Disposer ▾ » en scène non testé hors e2e | — | gap pré-vérifié | patch (test `GraphEditor.sceneMode`) |
| 10 | gap | `canEditDocument === false` (pied, `putLayout`) non testé | — | gap pré-vérifié | patch (tests) |
| 11 | blind | Glisser sur une réponse non couvert par l'e2e | low | critère du spec « texte ou réponses » ; ajout d'un pas e2e | patch (test) |
| 12 | gap | Nouvelle barre de test placée sous la carte avec la hauteur d'un `DialogueNode` | medium | `testNodeSync.ts:264-277` ; les barres disparaissent du canevas des cartes en 20.8 | defer |
| 13 | blind, edge | `persistFirstTextCardsLayout` hors de `saveQueue` : course 409 possible, échec seulement journalisé | maybe-false (medium si vrai) | repris tel quel du prototype 20.2 (pré-existant) ; à trancher en provoquant un autosave pendant le premier PUT | defer |
| 14 | blind, gap | Effet « carte haute en vue » : intégration non testée, possible course avec `focusNode` | maybe-false (low) | l'état final visé (haut de carte visible) est celui de l'effet ; aucun cas de conflit montré | rejeté |
| 15 | edge | Hauteur du pied `pending` comptée pour un invité | low | 45 px d'espace, cosmétique ; correctif = paramètre en plus | rejeté |
| 16 | blind, edge | Fondu « LIRE TOUT » non remesuré après chargement de police | low | rare (police chargée au démarrage), correctif = `ResizeObserver` | rejeté |
| 17 | blind | Historique d'annulation vidé à chaque démontage de la scène | low | la scène recharge le dialogue à son retour ; aucun préjudice nommé | rejeté |
| 18 | blind, gap | `e2e/scene-graph.spec.ts` dans aucune gate CI | false | choix de CI pré-existant (seuls auth et PWA en CI) ; le spec est lancé en vérification | rejeté |
| 19 | blind, edge | `loadDialogueFromRawJson` n'enregistre pas la disposition | false | repli sur 404 : le document n'existe pas côté API, un `PUT layout` n'a pas de cible | rejeté |
| 20 | blind | « Ordre d'avant » sans `nodes` | false | tri stable, ordre d'insertion conservé, conforme à la ligne « nœud sans position d'avant » | rejeté |
| 21 | edge | BT/RL remplacés par LR | false | la scène ne propose que LR et TB | rejeté |
| 22 | edge | Direction initiale de `useGraphToolbar` non resynchronisée | false | le `mode` de `GraphEditor` est fixe pour un montage (couvert par #2 pour la direction enregistrée) | rejeté |
| 23 | edge | Graphe remplacé par `loadDialogue` / `resetGraph` en scène sans layout de cartes | maybe-false (low) | la scène charge par `loadDialogueByDocumentId`, qui applique le mode ; aucun chemin montré | rejeté |
| 24 | blind | `PendingFooter` recopie `DialogueNode`, échec seulement en console | low | comportement identique à `DialogueNode` (pré-existant), aucun préjudice nouveau | rejeté |
| 25 | gap | Harnais de perf pose encore les anciennes clés | low | déjà noté au lot B dans `deferred-work.md` | rejeté (déjà différé) |
