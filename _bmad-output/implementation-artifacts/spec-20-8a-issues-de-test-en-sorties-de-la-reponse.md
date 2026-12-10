---
title: 'Story 20.8 lot A — Les 4 issues d''un test en sorties de la réponse, liens lointains par la gouttière'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '2494f89e91e16cbd3bf5f4dbdab25c9ca0bfd76a'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Graphe.dc.html'
  - '{project-root}/docs/design/refonte-scene/Paliers.dc.html'
  - '{project-root}/.claude/rules/graph_editor.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans le graphe d'une scène, chaque réponse à test passe par une barre de test intermédiaire, qui éloigne la réponse de ses suites. Une issue qui vaut `END` est en plus perdue dès que le front relit et réécrit le dialogue.

**Approach:** Faire partir les 4 issues de la réponse elle-même, retirer les barres du canvas des cartes, lire les issues dans la réponse à l'enregistrement, et sortir les liens lointains par la gouttière droite de la carte.

## Boundaries & Constraints

**Always:**
- Valeurs du board `Graphe` : É. CRIT, ÉCHEC, RÉUSSITE, R. CRIT, une ligne et un port coloré par issue ; port plein si l'issue est écrite, pointillé et « À ÉCRIRE » sinon. `END`, vide ou cible absente = à écrire.
- Test sans aucune suite : une seule ligne « 4 ISSUES · À ÉCRIRE » et un port.
- « À ÉCRIRE » est un bouton (clavier compris) qui ouvre le panneau de génération actuel, réponse déjà choisie. Le panneau annonce combien d'issues il va écrire, et le coût : jusqu'au lot B, le serveur écrit toutes les issues encore vides. Invité ou sans droit : texte seul.
- Tirer un lien d'un port d'issue relie cette issue ; dans le vide, le menu actuel (nœud vide, générer). Depuis le port unique « 4 ISSUES », relier ou créer demande d'abord quelle issue.
- Palier « lire » : les 4 liens partent de la ligne de la réponse, et la carte d'arrivée dit son issue en couleur dans l'en-tête (board `Paliers`). Aux trois paliers, aucun lien ne disparaît.
- Lien lointain (cible hors de la colonne suivante : renvoi, boucle, carte déjà atteinte plus haut ; critère de structure) : **bout court**, décision de l'auteur du 2026-12-10. Le fil s'arrête dans la gouttière droite sur « → TITRE DE LA CARTE », bouton qui centre la cible ; aucun long fil ne traverse le graphe. Board `Graphe` corrigé.
- Les barres restent dans le store, dérivées de la réponse : `testNodeSync.ts`, génération, Script et lecture inchangés. Le canvas des cartes ne les rend, ne les sélectionne et ne les compte nulle part ; une demande de centrage sur une barre vise sa carte.
- Disposition et hauteur des cartes sans barres. Aucune carte déjà placée ne bouge à l'ouverture.
- Export : attendus golden existants inchangés au caractère près.

**Never:** écrire une seule issue, « ■ FIN » (lot B) ; changer la section Graphe de `/`, qui garde `DialogueNode` et ses barres ; popover Mécaniques, libellé des puces (20.9) ; toucher au serveur.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Test entièrement écrit | 4 cibles | 4 lignes, 4 ports pleins, 4 liens colorés, aucune barre |
| Test en partie écrit | réussite seule | 4 lignes, 3 « À ÉCRIRE » |
| Issue à `END` | enregistrée puis exportée | `END` conservé, affichée « À ÉCRIRE » |
| Carte d'arrivée supprimée | issue vers elle | l'issue redevient « À ÉCRIRE » ; CTRL+Z rétablit |
| Lien d'issue supprimé | confirmé | seule cette issue se vide |
| Test retiré de la réponse | inspecteur | un seul port, aucune issue à l'enregistrement |
| Deux issues vers la même carte | même cible | deux liens distincts |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `components/graph/nodes/TextCardNode.tsx` -- `ChoiceRow` (port unique à remplacer), `CompactRow` (mêmes ids aux autres paliers), `portStyle`, `isWritten`.
- `components/graph/GraphCanvas.tsx:~443-900` -- `visibleStoreNodes`, `canvasEdges`, menu au lâcher, centrage, `unreachedFrameNodes`. Projeter ici les liens `barre/issue` vers `carte/choice:<clé>:<issue>` en gardant leur `id` de store (suppression inchangée) et la réutilisation d'identité de 20.2.
- `hooks/useReactFlowHandlers.ts` -- `onConnect`, `onConnectStart`, `onConnectEnd` : retraduire le port d'issue vers `connectNodes(barre, cible, undefined, 'test-<issue>', <issue>)`.
- `utils/choiceHandleIndex.ts` -- lecture des ids de port ; y écrire et lire la forme à issue (suffixe connu).
- `utils/graphEdgeBuilders.ts` `TEST_RESULT_EDGE_CONFIG` -- champs, ports, couleurs d'arête.
- `utils/textCardLayout.ts` -- `estimateTextCardHeight`, `calculateTextCardLayout`, `toTextCardEdges`.
- `utils/dagreLayout.ts` -- `breadthFirstDepths`, `findReturnEdges` ; `components/graph/edges/` -- nouvelle arête de gouttière.
- `utils/documentToGraph.ts` `graphToDocument` -- efface les `test*Node` puis les relit sur les arêtes des barres : c'est la perte de `END`. `edgeSlice` et `deleteNode` tiennent déjà ces champs à jour dans la réponse.
- `components/graph/AIGenerationPanel.tsx`, `GraphEditor.tsx:~730`, `store/graphViewStore.ts` `openAIGeneration` -- ouvrir sur une réponse donnée ; `countOpenTestOutcomes`.
- `components/graph/ChoiceEditor.tsx:211` -- « Destinations du test » : reste le chemin de l'inspecteur.

## Tasks & Acceptance

**Execution:**
- [x] `tests/fixtures/unity_dialogues/inputs/` -- fixture au modèle actuel (réponses uniques, 4 issues) avec une issue à `END`, attendus générés, README -- d'abord, pour voir la perte avant de la corriger.
- [x] `utils/documentToGraph.ts` -- issues lues dans la réponse, jamais sur une réponse sans test.
- [x] `utils/choiceHandleIndex.ts`, `textCardLayout.ts` -- ports d'issue, projection des liens, hauteur, disposition sans barres.
- [x] `TextCardNode.tsx`, `GraphCanvas.tsx`, `useReactFlowHandlers.ts`, arête de gouttière -- affichage et gestes.
- [x] `AIGenerationPanel.tsx`, `graphViewStore.ts` -- réponse présélectionnée, nombre d'issues annoncé.
- [x] Vitest -- matrice ci-dessus, trois paliers, invité, gestes de liaison.
- [x] `e2e/graph-4-test-results.spec.ts`, `e2e/graph-test-node-generation-4results.spec.ts` -- migrées vers la scène et les ports d'issue, mêmes assertions de persistance.
- [x] `epic-20.md`, README du design § 13, boards, `graph_editor.md`, `testnode_sync.md`, `CLAUDE.md`, `deferred-work.md` -- texte aligné, lot B noté.

**Acceptance Criteria:**
- Given la lecture des issues retirée de `graphToDocument`, when le golden Vitest tourne, then il échoue (contrôle fait une fois, consigné).
- Given 500 répliques sans barres, when le protocole de 20.2 est rejoué, then p95 glisser < 200 ms et p95 frappe < 100 ms ; sinon l'écart est mesuré, expliqué et remonté.

## Implementation Notes

**Enregistrement.** Avant correction, le golden de `passeur-du-gue.json` perdait `testCriticalFailureNode: "END"`.
`graphToDocument` lit maintenant les issues dans la réponse. Aucun attendu existant n'a changé. Contrôle par mutation
(lecture retirée, fichier restauré ensuite) : golden Vitest à 8 échecs sur 30, sur 4 fixtures.

**Canvas.** `projectTextCardGraph` (`utils/textCardGraph.ts`, `useTextCardGraph`) retire les barres et fait partir leurs
liens de `choice:<clé>:<issue>` ; le store garde tout. `linkTestOutcome` relie une issue en une étape d'undo.

**Performance** (protocole de 20.2, 500 répliques, 1 234 tests ; médiane des p95 sur 5 passages [min – max], en ms).
« Avant » = `2494f89e9`, passages alternés.

| Série | Charge pendant le glisser | Frappe (< 100) | Glisser à 100 % (< 200) | Glisser, vue ajustée (< 200) |
|---|---|---|---|---|
| Poste calme, après | 2 cœurs | 75,1 [65 – 88] | **185,7** [185 – 198] | **193,8** [186 – 207] |
| Poste calme, avant | 2 cœurs | 54,5 [52 – 71] | 214 [209 – 224] | 356,7 [252 – 407] |
| Poste chargé, code final, après | 15 cœurs | 66,4 [53 – 97] | **226,6** [205 – 264] | **299,9** [262 – 421] |
| Poste chargé, avant | 17 cœurs | 85 [77 – 112] | 357,3 [253 – 442] | 455,4 [423 – 768] |
| Toutes étapes, code final, après | 11 cœurs, GPU 67 % | 58,7 [42 – 127] | **208,2** [202 – 305] | **316,6** [202 – 378] |

- Seuils tenus poste calme (`PERF_STRICT=1` vert), **dépassés pour le glisser poste chargé** (`PERF_STRICT=1` rouge),
  toujours mieux qu'avant dans la même série. Témoin de 2 répliques : 184 à 190, soit 10 à 16 ms de marge au plus.
- La série calme précède un dernier changement, le compte de mots gardé par carte : le code final exact n'a pas été
  mesuré poste calme.
- Ouvertures (2 877 et 2 204) et zoom tenus dans la série « toutes étapes ». Une ouverture a échoué une fois
  (« Graphe non affiché en 90 s »), échec déjà vu en 20.2 sur le build de référence, cause inconnue.
- Causes trouvées au profil, hors du canvas : fiche de scène et compte de mots recalculés au lâcher et au retour de
  l'enregistrement. Corrigé par `selectContentNodes` (`useSceneSheet.ts`) et un compte gardé par carte.
- Harnais : à 10 %, le geste visait le corps de la carte au lieu de l'en-tête (échec aussi sur « avant ») ; corrigé.

**Écarts mineurs.** Au palier « lire », l'en-tête garde « n RÉP. » à côté de l'issue. Au palier « situer », le titre du
bout de gouttière est très tronqué ; le titre entier est dans l'infobulle et le nom accessible.

**Vérifications, après les correctifs de revue.** `npm run test:premerge` vert (pytest 2 992, Vitest 3 195), typecheck et
lint sans erreur. E2e headless, clés LLM vidées : specs migrées, `scene-graph`, `scene-script`, `scene-palette` et
`scene-context-drawer` vertes. `graph-authoring-journey` est instable : 2 échecs sur 7 passages (une API injoignable un
instant, un zoom repris par l'ajustement automatique) ; le second échoue aussi sur `2494f89e9`, 1 fois sur 4. Captures aux
trois paliers refaites sur le code final et comparées aux boards. Performance non remesurée après la revue.

## Spec Change Log

## Review Triage Log

Passage 1 (2026-12-10) : A = relecture aveugle, C = cas limites, V = trous de vérification.

- A1, C10 · medium · patch — un invité ou un compte sans droit peut tirer un lien d'un port : `Handle` vaut `isConnectable = true` par défaut et `TextCardNode` ne le passe pas.
- A2 · low · defer — le graphe de mesure (500 répliques) est un arbre strict : aucun lien lointain n'y est dessiné.
- A3 · medium · defer — cartes déjà placées et hauteur de 88 px en plus par test : chevauchement possible à l'ouverture. Conséquence de l'intention figée (aucune carte ne bouge) ; « Disposer » le règle.
- A4, C1, C12 · low · defer — id de carte contenant `-choice-` : `parseTestNodeId` le refuse. 0 cas dans 63 documents, et `testNodeSync.ts` est figé.
- A5, C2, C8 · medium · patch — « cible absente = à écrire » manque au lot de plusieurs cartes et à la réponse sans test.
- A6, C9 · low · rejeté — 63 px réservés en trop si toutes les cibles sont absentes : un vide, aucun chevauchement.
- A7 · low · patch (nom accessible) — au palier « lire », le bouton d'un test vide annonce « la suite » au lieu des 4 issues. Le test en partie écrit garde un port plein : la spec ne demande rien d'autre à ce palier.
- A8, C3, C13 · low · patch — deux définitions de « porte un test » (`"  "`).
- A9 · medium · patch — glisser une carte entraîne la cible de ses liens lointains, sans fil visible qui l'explique.
- A10, A14 · medium · patch — SUPPR pressé sur le bouton « → TITRE » ou dans la fenêtre des issues atteint la carte sélectionnée derrière.
- A11, V11 · medium · patch — les barres de `/` n'ont plus de test de « Connexions de test » ni de « Générer ».
- A12, V1 · medium · patch — l'assertion « carte d'arrivée supprimée » passe aussi avec un id orphelin, désormais enregistré.
- A13, C6 · low · rejeté — `choiceId` importé finissant par `:success` : 0 cas réel, effet de couleur seulement.
- A15 · low · patch — le message de succès annonce le nombre prévu d'issues, pas le nombre écrit.
- C4, C5 · low · patch — problème porté par une barre : id ancien non résolu, compteurs de la sélection à zéro.
- C7 · false — issue reliée à `END` affichée « À ÉCRIRE » : c'est la spec, « ■ FIN » est au lot B.
- C11 · low · rejeté — ports non remesurés si deux paliers ont exactement la même hauteur : déjà vrai avant, position seule touchée.
- V2 à V9 · medium · patch — comportements justes mais gardés par aucun test des gates (17 régressions injectées, aucune vue).
- V10 · low · patch — vérifier en e2e que le premier lien d'une issue est dessiné.
- V12 · medium · patch — vider dans l'inspecteur une issue à `END` ou vers une carte absente ne fait rien, et la valeur est désormais conservée.

## Design Notes

La story demande à la fois `testNodeSync.ts` inchangé, donc des barres dans le store, et une lecture « depuis les handles de la réponse ». Les deux tiennent si le port n'est qu'un affichage et si l'enregistrement lit les champs `test*Node` de la réponse, déjà source de vérité (`testnode_sync.md`).

## Verification

**Contraintes du poste :** Playwright headless seulement, jamais `preview_start` ni fenêtre de navigateur. Tout serveur lancé a `OPENAI_API_KEY` vidée dans son environnement (le `.env` hérité porte la vraie clé) ; aucun appel LLM facturé. N'arrêter que ses propres processus. Pas de `git stash`, ni commit ni push. Commandes longues au premier plan.

**Commands:**
- `npm run test:premerge` et `npm --prefix frontend run typecheck` -- verts.
- `npx playwright test e2e/graph-4-test-results.spec.ts e2e/graph-test-node-generation-4results.spec.ts` -- verts, API lancée avec `OPENAI_API_KEY` vide.
- `PERF_STRICT=1 npm run test:perf:graph` -- seuils tenus.

**Manual checks:**
- Captures headless aux trois paliers, comparées aux boards `Graphe` et `Paliers`.
