---
title: 'Story 18.9 lot A — Clavier : carte widget composite, focus visible, curseur à la création'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '8820a32ae498ae81888cbddc193ace1b56eb738d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-18.md'
  - '{project-root}/docs/design/refonte-scene/Paliers.dc.html'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-18-7-locuteur-et-titre-dans-la-carte-et-le-bloc.md'
---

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
