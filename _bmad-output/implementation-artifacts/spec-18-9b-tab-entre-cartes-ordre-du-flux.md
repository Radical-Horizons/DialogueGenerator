---
title: 'Story 18.9 lot B — TAB entre cartes dans l’ordre du flux, carte amenée en vue, entrée et sortie du canvas'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: 'a4845e3b3f57cde2ce931709340730017e0ff15c'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-18.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-18-9-clavier-composite-focus-visible-curseur-a-la-creation.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans le graphe de la scène, TAB entre cartes suit l’ordre du DOM de React Flow, sans rapport avec le dialogue ; une carte hors de la vue n’est pas dans le DOM (`onlyRenderVisibleElements`), donc inatteignable ; les liens (`<g tabIndex=0>`) et les boutons « → TITRE » de la gouttière sont des arrêts de TAB parasites ; rien ne règle où l’on entre dans les cartes ni où l’on en sort.

**Approach:** Les cartes forment un seul bloc dans l’ordre de TAB de la page. Dedans, TAB / MAJ+TAB suivent l’ordre du flux (rang depuis l’ouverture, puis ordre perpendiculaire) ; une carte atteinte hors de la vue y est d’abord amenée, zoom inchangé ; après la dernière carte (avant la première), le focus sort vers l’élément suivant (précédent) de la page. Liens et gouttière sortent de l’ordre de TAB. Lot B, dernier lot de 18.9.

## Boundaries & Constraints

**Always:**
- Ordre du flux : rang = distance la plus courte depuis l’ouverture `START` sur le graphe dessiné (`breadthFirstDepths`, comme `findFarEdgeIds` et la disposition) ; à rang égal, position verticale (disposition « De gauche à droite ») ou horizontale (« De haut en bas », `textCardsDirection`), puis identifiant. Seules les cartes (`dg-text-card`) dessinées comptent (filtres appliqués).
- TAB sur une carte focalisée → carte suivante ; TAB après le dernier arrêt de la chaîne d’une carte (« + Réponse ») → même carte suivante (remplace l’ordre du DOM du lot A). MAJ+TAB symétrique sur la carte ; MAJ+TAB avant le locuteur revient toujours à la carte (lot A, inchangé).
- Carte atteinte par TAB (ou par l’entrée) pas entière dans la vue : vue centrée sur elle, **zoom inchangé**, avant le focus (elle n’est dans le DOM qu’une fois dans la vue). Entière : la vue ne bouge pas.
- Recevoir le focus ne sélectionne ni n’ouvre rien (WCAG 3.2.1, lot A).
- Sortie : TAB sur la dernière carte → premier élément focalisable de la page après le bloc des cartes ; MAJ+TAB sur la première → dernier élément avant. Jamais de piège.
- Entrée : un focus clavier venu d’hors du bloc des cartes est redirigé sur la carte d’entrée : la dernière carte qui a eu le focus ; à défaut la carte sélectionnée ; à défaut l’ouverture (en avançant) ou la dernière carte du flux (en reculant). Elle est amenée en vue si besoin. Un clic ne redirige jamais. (Décision utilisateur : option A.)
- En scène, liens non focalisables (`edgesFocusable` faux) et boutons « → TITRE » en `tabIndex=-1`, toujours cliquables. Hors scène (section Graphe de `/`), rien ne change.
- Aide clavier (`generalShortcuts.ts`) : TAB et MAJ+TAB de la vue Graphe disent l’ordre du flux.

**Never:** TAB qui sélectionne ou change de palier ; flèches entre cartes ; toucher à `onlyRenderVisibleElements` ou au rendu des cartes ; TAB de la vue Script ; section Graphe de `/`.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| TAB sur `START` | 3 cartes au rang 1 | carte du rang 1 la plus haute |
| TAB vers une carte hors de la vue | zoom 50 % | vue centrée sur elle à 50 %, focus dessus, rien de sélectionné |
| TAB sur « + Réponse » de la carte A | chaîne ouverte | focus sur la carte qui suit A dans le flux, A reste sélectionnée |
| TAB sur la dernière carte | — | focus sur l’élément suivant de la page, hors des cartes |
| MAJ+TAB depuis l’élément qui suit le canvas | — | focus sur la carte d’entrée (dernière focalisée, sinon sélectionnée, sinon dernière du flux), jamais sur un lien |
| Carte détachée (jamais atteinte) | rang compté depuis sa propre racine | rangée avec les cartes de même rang, par position |
| Disposition « De haut en bas » | — | à rang égal, de gauche à droite |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `utils/dagreLayout.ts:113` `breadthFirstDepths(nodes, edges, openingId)` -- rangs ; réutiliser tel quel.
- `utils/textCardGraph.ts:17,121` -- `OPENING_CARD_ID` (non exporté), `findFarEdgeIds` : même appel des rangs.
- `utils/textCardLayout.ts:22,57` -- `TEXT_CARD_NODE_CLASS`, `textCardsDirection(layout)`.
- `components/graph/enterTextCard.ts` -- `cardBox`, `bringCardToWriteTier` (centrer si pas entière, `VIEW_MARGIN_PX`) : en extraire « centrer sans changer de zoom » sans changer le comportement d’ENTRÉE.
- `components/graph/GraphCanvas.tsx:1057-1090` -- `onCardKeyDownCapture` sur le conteneur (ajouter TAB / MAJ+TAB sur la carte, `onFocusCapture` pour l’entrée et la dernière carte focalisée) ; `<ReactFlow>` `:1095` (ajouter `edgesFocusable={!textCards}`).
- `components/graph/nodes/TextCardNode.tsx:1203-1233` -- `onBoundary` de la chaîne : en avant, aller à la carte suivante du flux.
- `components/graph/edges/GutterEdge.tsx:62` -- bouton « → TITRE » : `tabIndex={-1}`.
- `utils/inputModality.ts` -- `lastInteractionWasKeyboard()` : distinguer clic et clavier à l’entrée.
- `store/graphViewStore.ts` -- `reactFlowInstance` (`getNodes`, `getEdges`, `getViewport`, `setCenter`), `canvasElement`.
- `components/shared/generalShortcuts.ts:39-44` -- libellés TAB / MAJ+TAB.
- Tests : `__tests__/GraphCanvas.textCards.test.tsx:601+` (harnais clavier 18.9 : `wrapper()`, `spyCenter`, `zoomTo`) ; `e2e/scene-keyboard.spec.ts:184` (« pas de piège » : attend aujourd’hui l’ordre du DOM).

## Tasks & Acceptance

**Execution:**
- [x] `utils/cardFlowOrder.ts` (+ test) -- fonction pure : cartes (id, position), liens, direction → ids dans l’ordre du flux -- testable sans DOM.
- [x] `components/graph/cardTabOrder.ts` (+ test) -- carte voisine, amener en vue sans zoom, focus réessayé quelques images tant que la carte n’est pas rendue, sortie vers l’élément voisin de la page, carte d’entrée -- partagé par le canvas et la carte.
- [x] `enterTextCard.ts` -- extraire le recentrage sans zoom ; ENTRÉE inchangée.
- [x] `GraphCanvas.tsx` (+ tests) -- TAB / MAJ+TAB sur la carte, entrée, `edgesFocusable`.
- [x] `TextCardNode.tsx` (+ test) -- bout de chaîne en avant → carte suivante du flux.
- [x] `GutterEdge.tsx` (+ test) -- hors de l’ordre de TAB.
- [x] `generalShortcuts.ts` (+ test), `e2e/scene-keyboard.spec.ts` -- aide ; parcours TAB dans l’ordre du flux, carte hors champ, sortie et entrée.
- [x] `deferred-work.md` (lot B fait), `epic-18.md` (découpage : lot B livré), README § 8 (TAB en Graphe), `CLAUDE.md` (« Clavier de la scène »), `sprint-status.yaml` (`done`).

**Acceptance Criteria:**
- Given un dialogue de plusieurs rangs, when je fais TAB depuis la barre de vue jusqu’à la sortie du canvas, then chaque carte est atteinte une fois, dans l’ordre du flux, sans lien ni bouton de gouttière entre elles, puis le focus quitte le canvas.
- Given le parcours e2e du lot A, then il reste vert.

## Implementation Notes

- **Ordre** : `utils/cardFlowOrder.ts` (pur) — l'ouverture toujours en premier (une racine détachée posée plus haut ne la devance pas), puis rang `breadthFirstDepths` depuis `OPENING_CARD_ID` (désormais exporté de `textCardGraph.ts`) sur les liens entre cartes dessinées, puis `position.y` (`LR`) ou `position.x` (`TB`), puis id. `cardTabOrder.flowOrderedCardIds` le calcule à la touche sur `reactFlowInstance.getNodes()` (cartes = classe `dg-text-card`, non masquées ; les cadres « jamais atteintes » sont exclus) et `getEdges()` (liens dessinés, gouttière comprise), direction `textCardsDirection(layout)`.
- **Navigation** : `components/graph/cardTabOrder.ts` — `moveFocusFromCard(id, backwards)` (carte voisine, sinon élément voisin de la page, sinon faux : TAB natif), `focusCardInFlow` (`bringCardIntoView` puis focus réessayé 10 images tant que le focus n'est pas allé ailleurs), `pageNeighbourOfCards` (sélecteur usuel, `tabIndex ≥ 0`, non désactivé, hors `[hidden]`/`[inert]`, `checkVisibility` si disponible, hors des trois couches du canvas et de leurs ancêtres), `entryCardId`. Un drapeau de module (`isPlacingCardFocus`) marque les focus posés par ce module.
- **`enterTextCard.ts`** : `bringCardIntoView` (zoom inchangé, vrai si la vue a bougé) et `centerOn` extraits ; `bringCardToWriteTier` les réutilise, comportement d'ENTRÉE inchangé (tests 18.9 verts).
- **Canvas** : TAB / MAJ+TAB ajoutés à `onCardKeyDownCapture` (cible = le nœud lui-même) ; `onFocusCapture` sur le conteneur mémorise la dernière carte focalisée (`lastFocusedCardRef`, remis à zéro au changement de document : les ids se répètent) et redirige vers la carte d'entrée un focus de carte venu d'hors du bloc (`relatedTarget` hors de `.react-flow__nodes`, ou nul : focus sur le document après une carte démontée, ou navigateur), au clavier (`lastInteractionWasKeyboard`), non posé par le code (`placeCardFocus`, aussi utilisé par `focusCard` de `TextCardNode`). Sens : `relatedTarget` nul ou avant la couche des nœuds = en avançant. Carte d'entrée déjà focalisée nativement mais pas entière dans la vue : `bringCardIntoView`. Un champ focalisé par programme (création au clavier depuis la palette) n'est jamais redirigé : seule la classe `dg-text-card` est prise. `edgesFocusable={!textCards}`.
- **Carte** : `onBoundary` en avant → `moveFocusFromCard(id, false)` ; à reculons inchangé.
- **Limites** : sans aucune carte dans la vue, TAB passe le canvas (Design Notes). Si la page n'a aucun élément focalisable après les cartes, TAB sur la dernière garde le TAB natif (ordre du DOM) — n'arrive pas dans la scène (la barrette de zoom suit toujours).
- **Vérification** : Vitest ciblé — `cardFlowOrder` (6), `cardTabOrder` (7), `GraphCanvas.textCards` et `TextCardNode` (157 tests, dont 8 et 1 nouveaux), `GutterEdge` (3), `KeyboardShortcutsHelp` (6), `graphViewStore.nodeEdit`, `ScenePalette`, `useGraphToolbarMenuItems.palette`, `SceneShell` : verts. Typecheck frontend et lint : zéro erreur (le `tsconfig.json` racine des e2e n'est pas une gate : 113 erreurs préexistantes, sans `lib: dom`). E2E `scene-keyboard` (5) et `scene-graph` (12) verts (ports 3019 / 4259, `OPENAI_API_KEY` vide, config temporaire sous `tmp/`). `npm run test:premerge` non lancé : il exécute la suite Vitest complète, exclue par les consignes du poste. Captures headless : `tmp/18-9b-1-carte-hors-champ-focalisee.png` (carte du rang 2 atteinte par TAB, vue déplacée à 80 %, anneau), `tmp/18-9b-2-sortie-du-canvas.png` (focus sur « − » de la barrette de zoom).

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Suite |
|---|---|---|---|---|
| 1 | blind, edge | Carte détachée de rang 0 au-dessus de `START` triée avant lui alors que l’entrée en avançant va sur `START` : jamais atteinte en avançant | medium — `cardFlowOrder` ne trie que rang/position/id | patch : ouverture épinglée en tête |
| 2 | blind, edge | Parent filtré : son sous-arbre remonte au rang 0 | false — c’est la règle de la spec (graphe dessiné, carte détachée comptée depuis sa racine) | rejeté |
| 3 | blind, edge | Focus réessayé qui échoue (10 images) : TAB avalé, risque de piège | low — exige un canvas non mesuré ou une carte sans boîte, hors de l’usage ; le repli ajoute des branches | rejeté |
| 4 | blind, edge | `relatedTarget` nul (focus sur `body` après démontage d’une carte, chrome du navigateur) : entrée non redirigée | medium — retombe dans l’ordre du DOM | patch |
| 5 | edge | Carte d’entrée = carte focalisée nativement mais partiellement visible : pas amenée en vue | low — contredit « amenée en vue si besoin », correctif d’une ligne | patch |
| 6 | edge | `START` filtré : repli sur la première carte, rangs par position | low — repli voulu, filtre rare | rejeté |
| 7 | edge | `lastFocusedCardRef` posé avant que le focus n’arrive | false — le focus suivant le repose ; la cible reste la carte d’entrée voulue | rejeté |
| 8 | edge | e2e : lecture synchrone du focus après TAB vers une carte hors champ (focus posé dans une image suivante) | medium — test instable | patch : `expect.poll` |
| 9 | edge, blind | `tabindex` positifs, portails, coût de `querySelectorAll`, `focus()` sans `preventScroll` à la sortie | false/low — aucun `tabindex` positif dans l’app ; défiler vers l’élément suivant hors canvas est voulu | rejeté |
| 10 | blind | Liens et « → TITRE » plus atteignables au clavier | false — décision de l’intention figée (liens hors de l’ordre de TAB) ; la carte visée reste atteinte par TAB | rejeté |
| 11 | blind | Annonce anglaise de React Flow et flèches qui déplacent la carte sélectionnée | medium — préexistant (cartes focalisables depuis le lot A) | defer |
| 12 | blind | Aide de TAB fausse en disposition « De haut en bas » | low — libellé, correctif direct | patch |
| 13 | blind | T2 non lancé | false — lancé à la validation (étape 2 du brief) | rejeté |
| 14 | blind | Statuts de la spec incohérents | rejeté — correctif = éditer la spec | rejeté |
| 15 | blind | Paragraphe « Clavier de la scène » de `CLAUDE.md` à déplacer | low — fichier de contexte agent | defer (entrée existante) |
| 16 | blind | `positionAbsolute`, TB hors fonction pure, `checkVisibility` non testés | low — aucun nœud parenté en scène ; ajout de tests sans défaut démontré | rejeté |
| 17 | blind | `type DocNode ={` | low — mise en forme | patch |
| 18 | verification-gap | e2e `scene-keyboard` hors CI : seule preuve du focus réel d’une carte hors champ | medium — politique CI du dépôt (auth + PWA seulement) | defer |
| 19 | verification-gap | Remise à zéro de la dernière carte focalisée au changement de dialogue non testée | low | patch : test |
| 20 | verification-gap | `entryCardId` avec une barre de test sélectionnée (`cardIdOf`) non testé | low | patch : test |

## Design Notes

- **Ordre calculé à la touche** (`getNodes`/`getEdges` de l’instance, positions `positionAbsolute`) : aucun calcul au rendu, aucun effet sur la perf des cartes (20.2).
- **Bloc des cartes dans la page** : voisins = éléments focalisables (sélecteur usuel, `tabIndex ≥ 0`, visibles, non désactivés) hors de `.react-flow__nodes`, `.react-flow__edges` et `.react-flow__edgelabel-renderer`, avant ou après la couche des nœuds dans l’ordre du document.
- **Limite connue** : si aucune carte ne touche la vue, aucune n’est dans le DOM et TAB passe le canvas ; AJUSTER ou ALT+2 y ramène. Pas de sentinelle (elle ajouterait un arrêt de TAB permanent).

## Verification

**Commands:**
- `npm run test:premerge` -- vert
- `npm --prefix frontend run typecheck` -- zéro erreur
- `npx playwright test e2e/scene-keyboard.spec.ts e2e/scene-graph.spec.ts`, `OPENAI_API_KEY` vide -- vert

**Manual checks:**
- Captures headless : focus sur une carte atteinte par TAB hors champ (vue déplacée, anneau), sortie du canvas.
