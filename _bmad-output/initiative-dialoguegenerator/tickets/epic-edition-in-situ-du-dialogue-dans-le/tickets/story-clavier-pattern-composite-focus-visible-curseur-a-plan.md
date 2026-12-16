---
title: Story 18.9 lot B — TAB entre cartes dans l’ordre du flux, carte amenée en vue, entrée et sortie du canvas
type: feature
ticket: 9
created: '2026-12-10'
status: done
baseline_revision: a4845e3b3f57cde2ce931709340730017e0ff15c
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-18.md'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-18-9-clavier-composite-focus-visible-curseur-a-la-creation.md'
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

## Critères de l'épic (epics v6, epic-18.md)

As a **auteur de dialogues au clavier**,
I want **entrer dans un nœud, enchaîner ses champs, en sortir, et commencer à écrire dès qu'un nœud est créé**,
So that **écrire un nœud complet reste une séquence de frappe continue**.

**Objectif US (référence Articy):** Articy:draft X place le curseur **avant même le premier clic** et enchaîne les champs au `Tab`. C'est le gain de friction le plus élevé et le moins cher de l'epic. Mais `Tab` est chez nous une ressource partagée avec Epic 14 — d'où D5.

> **Découpage (2026-12-10) :** **lot A livré** (spec `spec-18-9-clavier-composite-focus-visible-curseur-a-la-creation.md`) — carte et bloc en widget composite, chaîne de champs, ÉCHAP, palier tenu par la carte en écriture, zoom à 100 % à l'entrée sous 75 %, curseur à la création, ESPACE (reliquat 18.7), token `focus`, aide clavier. **Lot B livré** (spec `spec-18-9b-tab-entre-cartes-ordre-du-flux.md`) — ordre de `Tab` entre cartes selon le flux (rang depuis l'ouverture, puis ordre vertical, ou horizontal en disposition « De haut en bas »), carte amenée en vue au focus sans changer de zoom, sortie du canvas vers l'élément voisin de la page et entrée sur la dernière carte focalisée (sinon la sélectionnée, sinon l'ouverture ou la dernière du flux), liens et « → TITRE » hors des arrêts de tabulation. `Tab` après « + Réponse » va à la carte suivante du flux.
>
> **Tranche 2 d'Epic 20, après 18.5b–18.7 et 20.8 ; révisée le 2026-11-20 (constats B1, C4).** « Nœud » se lit « carte » (20.7) ; « déplié » se lit « au palier écrire ». **Epic 14 n'est plus attendue** : cette story livre elle-même `Tab` entre cartes (14.1) et les tokens de focus (14.2) pour le graphe et la vue Script ; 14.1 et 14.2 sont absorbées pour ce périmètre. Aucun traitement de `Tab` entre nœuds n'existe aujourd'hui dans `frontend/src/components/graph` (vérifié par le contrôle de readiness).

**Acceptance Criteria:**

**Given** le focus sur le canvas
**When** je presse `Tab` ou `Shift+Tab`
**Then** le focus navigue **entre cartes** — **une carte = un seul arrêt de tabulation** — dans un ordre stable, documenté et testé (rang du flux gauche → droite, puis ordre vertical) ; cette story implémente ce comportement (absorbe 14.1)
**And** une carte hors du champ visible est amenée en vue quand elle reçoit le focus
**And** les champs in-situ **ne sont pas** dans l'ordre de tabulation global : ils ne piègent jamais le focus

**Given** les tokens de focus
**When** une carte, un champ ou une puce reçoit le focus
**Then** l'anneau utilise des tokens de focus ajoutés à `theme/tokenValues.ts` et lus par `redesignTokens.ts` (absorbe 14.2), visibles en Nuit comme en Papier (contraste ≥ 3:1 sur le fond adjacent), et uniquement en `:focus-visible`

**Given** la vue Script
**When** je presse `Tab` hors champ
**Then** le focus va à la suite vide suivante (20.6) ; ce sens de `Tab` n'existe qu'en Script

**Given** le focus sur un nœud (wrapper), seul sélectionné
**When** je presse `Enter`
**Then** j'entre dans la chaîne de champs, curseur en fin de réplique (D5)

**Given** le focus dans la chaîne de champs
**When** je presse `Tab` ou `Shift+Tab`
**Then** le focus circule dans l'ordre visuel de la carte (maquette : locuteur puis titre, corrigé le 2026-12-10) : **Locuteur → Titre → Réplique → Réponse 1 (et ses boutons ×, ■ FIN) → … → Réponse N → « + Réponse »** ; un champ atteint s'ouvre curseur en fin, un bouton prend le focus
**And** `Tab` depuis la réplique atteint le champ suivant — un `<textarea>` ne capture pas `Tab`, donc **aucun `Ctrl+Tab` n'est requis** (D5)
**And** `Enter` dans la réplique insère un retour à la ligne ; dans le locuteur et le titre, `Enter` sort vers la carte
**And** jamais de piège : `Tab` après « + Réponse » quitte la chaîne vers la carte suivante, `Shift+Tab` avant le locuteur revient sur la carte (décision Q2, 2026-12-10)

**Given** le focus dans la chaîne
**When** je presse `Échap`
**Then** je sors de la chaîne et le focus revient au **nœud**, pas au document
**And** l'événement est `stopPropagation` (D2)

**Given** un champ focalisé
**When** il reçoit le focus
**Then** l'indicateur de focus est **visible** et utilise les tokens de focus posés par cette story (UX-DR6)

**Given** le focus qui arrive sur une carte au palier « lire » ou « situer »
**When** j'entre dans la chaîne (`Enter`)
**Then** la carte passe au palier « écrire » **à l'entrée explicite dans la chaîne**, pas à la réception du focus sur le wrapper
**And** ce choix satisfait **WCAG 3.2.1 *On Focus* (niveau A)** : recevoir le focus ne change pas le contexte
**And** sous 75 %, l'entrée (ou la création) zoome la vue à 100 % centrée sur la carte ; ensuite, une carte qui a un champ ouvert ou une demande d'édition reste au palier « écrire » quel que soit le zoom (décision Q1, 2026-12-10, board `Paliers`)

**Given** que je crée un nœud manuellement ou par drag depuis un handle de réponse
**When** la carte apparaît
**Then** elle est seule sélectionnée, au palier « écrire », et le **curseur est déjà dans la réplique** — je peux écrire sans aucun clic
**And** `requestNodeEdit` (routé vers l'in-situ depuis 18.5b) le reste : le panneau ne s'ouvre pas en édition
**And** les tests existants de ce comportement (`graphViewStore.nodeEdit.test.ts`, `GraphEditor.combobox-17_7.test.tsx`) sont mis à jour, pas supprimés

> **Déjà livré** (commit `20e30714c`) : l'entrée « Éditer » appelle `requestNodeEdit` et l'effet de `GraphEditor` honore la demande sur le nœud déjà sélectionné. Le critère ci-dessous reste pour mémoire ; en scène, la demande va au champ de la carte, jamais au panneau.

**Given** l'entrée « Éditer » du menu contextuel d'un nœud
**When** je la clique
**Then** elle ouvre réellement l'édition, via `requestNodeEdit(id)` — aujourd'hui `NodeContextMenu.handleEdit` (`:98-101`) ne fait que `setSelectedNode(id)`, donc un menu nommé « Éditer » qui n'édite pas
**And** l'effet de `GraphEditor.tsx:129-133` est restructuré pour que la requête soit honorée **même quand le nœud est déjà sélectionné** : il ne dépend que de `[selectedNodeId]` et vide la requête lui-même, donc un clic droit sur le nœud courant est aujourd'hui un no-op
**And** `__tests__/NodeContextMenu.test.tsx` AC #2 reçoit l'assertion `requestNodeEdit` (les deux existantes restent valables)
**And** l'AC correspondante de la story 2.12 d'Epic 2 est mise à jour, pas contournée

> Pourquoi ici et pas dans la story 1.5 d'Epic 1, où le bug a été trouvé : le correctif exige de restructurer l'effet que **cette** story restructure déjà pour router `requestNodeEdit` vers l'in-situ. Le corriger en amont serait le corriger deux fois, et un simple renommage de l'entrée de menu serait défait par cette story.

**Given** l'aide clavier de la story 12.3
**When** la chaîne de champs est livrée
**Then** la dépendance est déclarée auprès d'Epic 12 et le contenu de l'aide est amendé — pas modifié en effet de bord (lot A : `generalShortcuts.ts` décrit `Tab`, `Shift+Tab`, `Enter` et `Échap` de la scène, une entrée par touche pour les deux vues)

**Dimensionnement :** 2 sessions. Le non-piégeage du focus dans un canvas React Flow est un chantier a11y à part entière, et la restructuration de l'effet `nodeEditRequest` s'y ajoute. ⚠️ L'absorption de 14.1 et 14.2 peut porter la story au-delà ; à recaler à sa création.

**References:** FR128, FR122, NFR-A1, UX-DR6, D5, Epic 14 (stories 14.1, 14.2, absorbées pour ce périmètre), Epic 12 (story 12.3), stories 18.5a, 18.5b, 20.6, 20.7

---


## Prior builds

### spec-18-9-clavier-composite-focus-visible-curseur-a-la-creation.md (archive-v6/implementation-artifacts/spec-18-9-clavier-composite-focus-visible-curseur-a-la-creation.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Au clavier, une carte de la scène n'est pas un widget : chaque lecture de champ et chaque bouton de la carte est un arrêt de TAB, ÉCHAP sur une carte perd le focus, ESPACE n'ouvre aucun champ, une carte créée attend un clic, et une carte sous 75 % ne peut pas être écrite. Aucun anneau de focus n'est visible sur les cartes (la feuille de React Flow le retire).

**Approach:** Faire de la carte (et du bloc du Script) un widget composite (D5) : un seul arrêt de TAB, ENTRÉE entre dans la chaîne de ses champs, TAB y circule, ÉCHAP rend le focus à la carte. La carte en écriture ne change plus de palier (board `Paliers`). Toute carte créée s'ouvre curseur dans la réplique. Anneau de focus par un token `focus`, en `:focus-visible` seulement. Lot A de la story ; le lot B (TAB entre cartes dans l'ordre du flux) suit dans une autre PR.

## Boundaries & Constraints

**Always:**
- Chaîne dans l'ordre visuel de la carte (maquette : locuteur puis titre, écart avec la story corrigé dans son texte) : Locuteur → Titre → Réplique → Réponse 1 (et ses boutons ×, ■ FIN) → … → Réponse N → « + Réponse ». Un champ atteint par TAB s'ouvre, curseur en fin ; un bouton se focalise. ENTRÉE dans la réplique = retour à la ligne ; dans locuteur et titre, ENTRÉE sort (18.7) vers la carte.
- **Décision (Q2, validée 2026-12-10)** : jamais de piège. TAB après le dernier arrêt sort de la chaîne vers la carte suivante (ordre du DOM dans ce lot, ordre du flux au lot B) ; MAJ+TAB avant le locuteur revient sur la carte.
- ÉCHAP dans la chaîne (champ ou bouton) : sort, focus sur la carte, `stopPropagation` ; la carte reste sélectionnée. ÉCHAP sur la carte elle-même : désélectionne, le focus reste sur la carte.
- ENTRÉE (ou ESPACE) sur la carte focalisée : la sélectionne seule et ouvre la réplique, curseur en fin. Recevoir le focus ne change rien d'autre (WCAG 3.2.1).
- **Décision (Q1, validée 2026-12-10)** : entrer dans une carte (ENTRÉE, création) sous 75 % zoome la vue à 100 % centrée sur la carte ; ensuite une carte qui a un champ ouvert ou une demande d'édition en attente reste au palier « écrire » quel que soit le zoom, sans bouger (A10, board `Paliers`).
- ESPACE ouvre aussi un champ en lecture focalisé (report 18.7), partout : carte et Script.
- Hors chaîne, ni les lectures de champ ni les boutons d'une carte ne sont des arrêts de TAB (`tabIndex=-1`) ; ils restent cliquables.
- Création manuelle (barre d'outils, menu du fond, glisser depuis un port de réponse, « Nœud vide » du panneau) : carte seule sélectionnée, curseur dans la réplique, panneau jamais en édition en scène.
- Token `focus` (`theme/tokenValues.ts`, exporté par `redesignTokens.ts`), contraste ≥ 3:1 sur le fond voisin en Nuit, valeur Papier consignée au README § 10 pour 20.16 ; anneau `outline` 2 px, décalage 2 px (boards), en `:focus-visible` seulement, sur carte, lecture de champ, champ ouvert, boutons et puces de la carte et du bloc.
- Bloc du Script : même chaîne (TAB dans un champ ouvre le suivant du bloc) ; aux bouts et hors champ, TAB garde son sens Script (suite vide suivante).
- Aide clavier (`generalShortcuts.ts`) amendée : TAB, MAJ+TAB, ENTRÉE, ÉCHAP de la scène.

**Never:** CTRL+TAB ; flèches qui déplacent une carte (React Flow v11 le fait déjà, inchangé) ; toucher à la section Graphe de `/` (`DialogueNode`) hors création ; aide de la barre d'état (20.14) ; thème Papier (20.16) ; ordre de TAB entre cartes, carte amenée en vue au focus, entrée et sortie du canvas, liens hors des arrêts de TAB (lot B).

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| ENTRÉE sur une carte | zoom 50 % | vue à 100 % centrée, carte seule sélectionnée, curseur en fin de réplique |
| TAB sur « + Réponse » | dernier arrêt | focus sur la carte suivante, chaîne quittée |
| MAJ+TAB dans le locuteur ouvert | premier arrêt | focus sur la carte |
| ÉCHAP dans le titre ouvert | — | focus sur la carte, titre conservé, carte toujours sélectionnée |
| Glisser d'un port de réponse vers le vide, « Nœud vide » | — | nouvelle carte, curseur dans la réplique, aucune frappe perdue |
| Dézoom à 30 % pendant l'écriture | champ ouvert | la carte reste au palier « écrire » ; les autres passent à « situer » |
| Invité | lecture seule | ENTRÉE sélectionne, n'ouvre rien |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `components/scene/InSituTextField.tsx:279`, `InSituLineField.tsx:305` -- `onReadKeyDown` (ajouter ESPACE), `tabIndex` de la lecture ; `onKeyDown` ÉCHAP (rend le focus à la lecture) ; textarea `outline:none` + ombre accent. `InSituLineField` n'a pas d'`editRequested`.
- `store/graphViewStore.ts:121,127,338` -- `nodeEditRequest`, `choiceEditRequest`.
- `components/graph/nodes/TextCardNode.tsx:1108-1122` -- palier global, `resetEditingFields` hors `write` (test inverse `__tests__/TextCardNode.test.tsx:642` à réécrire) ; en-tête `:759-812`, `ChoiceRow :602-690`, « + Réponse » `:882`.
- `components/scene/script/ScriptBlock.tsx`, `ScriptResponses.tsx:179`, `ScriptView.tsx:186-197` (TAB Script ; `isControlFocused` de `scriptKeyboard.ts`).
- `components/graph/GraphCanvas.tsx:1046-1097` -- `<ReactFlow>` (`reactflow` 11.11.4 ; wrapper focusable, ENTRÉE/ESPACE/ÉCHAP `index.mjs:2928`, arrêtés par `isInputDOMNode` et `.nokey`) ; création : menu du fond `:1219`, `handleDropChoiceCreateEmpty :670-693` ; `NodeEditorPanel.tsx:562-621`.
- `components/graph/GraphEditor.tsx:201-227` -- routage de `nodeEditRequest` (« Éditer » sur nœud sélectionné déjà livré : commit `20e30714c`).
- `theme/tokenValues.ts`, `redesignTokens.ts`, `publishTokens.ts` ; `index.css:140-178` (bleu en dur) ; `reactflow/dist/style.css:226` retire l'anneau.
- `components/shared/generalShortcuts.ts` -- dédoublonné par touche : décrire TAB pour les deux vues.

## Tasks & Acceptance

**Execution:**
- [x] `components/scene/` (+ tests) -- ESPACE, chaîne (TAB / MAJ+TAB, ÉCHAP), `editRequested` d'`InSituLineField` si utile, `tabIndex=-1` hors chaîne.
- [x] `TextCardNode.tsx`, `GraphCanvas.tsx` (+ tests) -- ENTRÉE / ESPACE / ÉCHAP sur la carte, palier de la carte en écriture, zoom à 100 %.
- [x] `ScriptBlock.tsx`, `ScriptView.tsx` (+ tests) -- chaîne du bloc, TAB Script intact.
- [x] Création : `GraphCanvas.tsx`, `NodeEditorPanel.tsx` ; tests `graphViewStore.nodeEdit.test.ts`, `GraphEditor.combobox-17_7.test.tsx` mis à jour.
- [x] Tokens, `index.css`, CSS des cartes ; test de contraste.
- [x] `generalShortcuts.ts` (+ test) ; `epic-18.md` (ordre, « Éditer » déjà livré, lots), `epic-12.md` (dépendance 12.3), README § 8 et § 10, `CLAUDE.md`, `deferred-work.md` (report ESPACE fait, lot B).
- [x] `e2e/` -- parcours clavier : ENTRÉE, TAB, ÉCHAP, création par glisser.

**Acceptance Criteria:**
- Given une carte focalisée au clavier, when j'écris locuteur, titre, réplique et deux réponses sans souris, then tout est enregistré et rechargé à l'identique.
- Given un anneau de focus, then il n'apparaît qu'au clavier, jamais au clic.

## Implementation Notes

- **Chaîne** : `components/scene/fieldChain.ts` — `data-field-chain` sur l'hôte (`<article>` de la carte et du bloc), `data-chain-stop` sur chaque enveloppe de champ et bouton (ordre du DOM), ouverture d'un champ par l'événement DOM `dg-chain-open` (`useChainOpen`), curseur en fin, focus réessayé sur quelques images tant qu'il n'est pas allé ailleurs (`focusOpenedField` : une carte créée est masquée tant que React Flow ne l'a pas mesurée). Avant de passer à l'arrêt suivant, la chaîne envoie `dg-chain-leave` à l'arrêt quitté : le locuteur y prend sa suggestion surlignée. « À ÉCRIRE », « Garder », « Régénérer », « Rejeter » sont des arrêts de la chaîne. Contexte `FieldChainContext` : la carte (`tabbable: false`, `onExit` = focus de la carte) met lectures et boutons en `tabIndex=-1` ; le bloc du Script garde ses lectures en `tabIndex=0` et ne chaîne que les champs ouverts et les boutons (TAB natif ailleurs), ses bouts appellent `jumpToSlot` (renvoie désormais un booléen).
- **Carte focalisée** : `GraphCanvas` traite ENTRÉE / ESPACE / ÉCHAP en capture quand la cible est le nœud React Flow lui-même (classe `dg-text-card`, posée par `enrichCard`). ENTRÉE / ESPACE : `enterTextCard` (`components/graph/enterTextCard.ts`) — sélection seule, vue à 100 % sous 0,75, ou carte recentrée si elle n'est pas entière dans la vue (plus haute que la vue : son haut en haut), puis `requestNodeEdit` (invité : sélection seule). ESPACE seulement si le nœud a le focus clavier (`:focus-visible`) : après un clic, ESPACE reste la touche de panoramique. ÉCHAP : `clearSelection`, focus gardé ; rien de sélectionné, la touche continue vers les gestionnaires globaux. Invité : sélection seule, la vue ne bouge pas. Dans la carte, ENTRÉE / ESPACE et, sur un bouton, RETOUR ARRIÈRE / SUPPR ne remontent plus au nœud (React Flow sélectionnerait ou supprimerait la carte).
- **Palier** : `TextCardNode` rend `write` si un champ est ouvert, si une demande d'édition la vise, ou pendant `heldForEdit` — posé **pendant le rendu** : le champ efface la demande dans un effet enfant, ce qui rend la carte avant l'effet parent ; sans ça le champ se démontait (vécu en Vitest). Le maintien se lâche dès que le champ est ouvert, sinon au bout d'1 s, **une fois par demande** (`EDIT_REQUEST_HOLD_MS` ; une demande qu'aucun champ ne sert ne fige pas la carte ; une seule image ne suffisait pas dans Chromium, mesuré en e2e : l'ouverture du champ arrive ~110 ms après l'effacement de la demande).
- **Création** : toute création manuelle en scène passe par `enterCreatedTextCard` (menu du fond, « Nœud vide » du glisser, « Nouveau nœud » de la barre et de la palette, « Nœud vide » du panneau) ; hors scène, comportement inchangé.
- **Anneau** : token `focus.ring` (`#8fb0ff` Nuit, `#2f5bd3` Papier, README § 10 ; contrastes testés par `theme/focusToken.test.ts`), tous les bleus en dur d'`index.css` remplacés. Nœud et arrêts : `:focus-visible`. Champ : un texte est toujours `:focus-visible`, d'où `data-focus-ring` posé seulement s'il a été ouvert au clavier (`utils/inputModality.ts`).
- **Écarts** : ÉCHAP dans le bloc du Script garde son comportement (focus sur la lecture du champ) — le Script n'a pas de « carte » à qui rendre le focus. Le lot B (ordre du flux entre cartes) reste dans `deferred-work.md`.
- **Vérification** : Vitest ciblé (TextCardNode 100, GraphCanvas.textCards 43, ScriptView, InSitu/DialogueLine 66, nodeEdit 6, combobox, palette, NodeEditorPanel.textCards, KeyboardShortcutsHelp, focusToken) ; typecheck et lint à zéro ; `npm run test:premerge` vert (Vitest 417 fichiers, 3 266 tests) ; e2e `scene-keyboard` (5), `scene-graph` (12), `scene-script` (7) verts sur ports 3019 / 4259, clé vide ; captures `tmp/18-9-carte-focus-clavier.png`, `tmp/18-9-chaine-ouverte.png`, `tmp/18-9-carte-creee-curseur.png` (la troisième a révélé la carte créée à demi hors de la vue : corrigé et gardé par l'e2e).

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| 1 | Blind, Edge, Gap | « À ÉCRIRE », « Garder », « Régénérer », « Rejeter » en `tabIndex=-1` sans `data-chain-stop` | high | patch | Ni TAB ni la chaîne ne les atteignent : plus moyen de garder ou rejeter une carte générée au clavier ; le test « un seul arrêt » le fige. |
| 2 | Blind | ESPACE sur la carte contre `panActivationKeyCode: 'Space'` | medium | patch | Après un clic sur une carte, le wrapper a le focus ; ESPACE + glisser ouvre la réplique et le pan ne voit plus la touche (`stopPropagation`). Prise seulement en `:focus-visible`. |
| 3 | Blind | ÉCHAP sur le wrapper toujours avalé | medium | patch | Sans sélection à effacer, les fermetures globales (tiroir, popover) ne la reçoivent plus tant qu'une carte a le focus. |
| 4 | Blind | SUPPR sur une lecture `role=button` de la carte | low | rejeté | Une lecture de carte n'a le focus que par programme (ÉCHAP et ENTRÉE rendent le focus à la carte) ; cas improbable, correctif = gardes en plus. |
| 5 | Blind | Ordre ×/■ FIN différent entre carte et Script | low | rejeté | Cosmétique : chaque hôte suit son propre ordre du DOM ; aucun texte ne dépend de l'ordre de ces deux boutons. |
| 6 | Blind, Edge | `enterChainStop` sans retour si le champ refuse (multi-sélection) | low | rejeté | Exige d'être dans la chaîne d'une carte pendant une multi-sélection, qui ne se pose pas au clavier depuis un champ ouvert ; correctif = branche en plus. |
| 7 | Blind, Edge | Création depuis la vue Script : `setCenter` sur le canvas masqué, demande servie au passage en Graphe | low | rejeté | La demande en attente existait déjà pour « Nouveau nœud » (`useGraphToolbarMenuItems.tsx:193` avant 18.9) ; déplacer la vue masquée est sans effet visible. |
| 8 | Blind | JSDoc d'`atMostOneCardSelected` rattachée à `EDIT_REQUEST_HOLD_MS` | low | patch | Correction directe. |
| 9 | Blind | `document` masqué dans `e2e/scene-keyboard.spec.ts` | low | patch | Renommage direct. |
| 10 | Blind | Paragraphe ajouté à `CLAUDE.md` au lieu de `graph_editor.md` | low | defer | Correctif = fichier de contexte d'agent ; rejoint l'entrée d'allègement de `CLAUDE.md` déjà ouverte. |
| 11 | Blind | Statuts spec / sprint / epic incohérents | false | rejeté | États intermédiaires du workflow : la spec passe à `done` et le sprint reste `in-progress` (lot B) à la livraison, comme le veut le découpage. |
| 12 | Blind | `focusToken.test.ts` dépend de `process.cwd()` | low | patch | `import.meta.url`, correction directe. |
| 13 | Blind | TAB avec une suggestion surlignée dans le locuteur la perd | medium | patch | La capture de la chaîne passe avant l'`onKeyDown` du champ ; le `blur` garde le brouillon tapé, l'option choisie aux flèches disparaît sans avertir. |
| 14 | Blind | `useChainOpen` se réabonne à chaque rendu | low | patch | Effet sans dépendances ; ajout direct de `[ref, enabled]`. |
| 15 | Blind | Deux sorties pour ÉCHAP, branche `onExit` morte dans `InSituTextField` | low | patch | La capture de la chaîne passe avant ; le Script n'a pas d'`onExit`. Suppression. |
| 16 | Blind, Edge | `focusOpenedField` reprend le focus après un clic ailleurs | low | patch | Retente 10 images sans vérifier qu'on a quitté le champ ; garde sur `activeElement`. |
| 17 | Blind | État de module d'`inputModality` entre tests | maybe-false | rejeté | Aucun test instable observé (premerge vert) ; se trancherait par des passages répétés en ordre aléatoire ; gravité basse. |
| 18 | Blind | Tests absents des cas ci-dessus | low | patch | Couverts par les tests demandés avec 1, 2, 5, 13, 19, 20, 22. |
| 19 | Edge | Demande d'édition jamais servie : carte bloquée au palier « écrire », maintien réarmé chaque seconde | medium | patch | `servesEditRequest` reste vrai tant que la demande traîne (réponse retirée par un undo avant montage). |
| 20 | Edge | ESPACE maintenue sur une lecture de réplique ou réponse | low | patch | Pas de garde `repeat` contrairement à `InSituLineField` : les répétitions tapent des espaces. Correction directe. |
| 21 | Edge | Invité : ENTRÉE zoome et recentre | low | patch | La matrice dit « sélectionne, n'ouvre rien » ; un appel conditionné. |
| 22 | Gap | Garde `repeat` d'ENTRÉE sur la carte non testée | medium | patch | Depuis que la sortie du locuteur rend le focus à la carte, une ENTRÉE maintenue y arrive ; aucun test n'envoie `repeat`. |
| 23 | Gap | Délai d'1 s du maintien non testé | medium | patch | Seul le chemin servi est testé ; couvert avec 19. |

## Design Notes

- **Chaîne sans store** (piste, pas une obligation) : un conteneur par hôte (`<article>` de la carte, du bloc) porte `data-field-chain` ; chaque arrêt (enveloppe de champ, bouton) porte `data-chain-stop`, dans l'ordre du DOM = ordre visuel. Un `onKeyDownCapture` du conteneur gère TAB / MAJ+TAB / ÉCHAP pour toute cible interne : le champ courant se ferme au `blur`, le suivant s'ouvre par un événement DOM local (ou une demande de store, comme `nodeEditRequest`), curseur en fin. ÉCHAP en capture sur le conteneur s'arrête là : le wrapper React Flow ne le voit pas (sinon il désélectionne et fait `blur`).
- **Bouts de chaîne (lot A)** : MAJ+TAB au premier arrêt → `focus()` du wrapper `.react-flow__node` ; TAB au dernier arrêt → ne pas `preventDefault` : les arrêts internes étant en `tabIndex=-1`, le TAB natif atteint le wrapper suivant du DOM. Le lot B remplacera par l'ordre du flux. Dans le Script, aux bouts, laisser le TAB du Script.
- **Carte focalisée** : ENTRÉE / ESPACE / ÉCHAP ciblant le wrapper lui-même (`event.target` = `.react-flow__node`) se traitent en capture sur le conteneur du canvas, avant le gestionnaire de React Flow.
- **Palier** : palier rendu = `write` si la carte a un champ ouvert ou une demande d'édition (réplique, réponse) en attente, sinon le palier global. Le zoom à 100 % (`setCenter` sur la carte, `zoom: 1`) se joue à l'entrée explicite (ENTRÉE, création) si le zoom est < 0,75.
- **Environnement** : worktree dont le `.env` hérité porte une vraie clé. Tout serveur lancé reçoit `OPENAI_API_KEY` vide ; ports dédiés (ex. 3019 / 4259) ; Playwright headless seulement, jamais `preview_start` ; ne tuer aucun processus étranger ; ni commit, ni push, ni `git stash`. Tests au premier plan ; Vitest ciblé seulement (jamais la suite complète).

## Verification

**Commands:**
- `npm run test:premerge` -- vert
- `npm --prefix frontend run typecheck` -- zéro erreur
- `npx playwright test e2e/scene-graph.spec.ts e2e/scene-script.spec.ts` (+ spec clavier), `OPENAI_API_KEY` vide -- vert

**Manual checks:**
- Captures headless : carte focalisée (anneau), chaîne ouverte, carte créée curseur dans la réplique.
