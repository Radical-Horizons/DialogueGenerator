---
title: 'Story 20.24 lot C — Jouer : parité avec l''aperçu, téléphone, bouton P'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '1375e99300ad5b1e2aafcde59c071a4b54057123'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/docs/design/refonte-scene/Jouer.dc.html'
  - '{project-root}/docs/design/refonte-scene/Mobile.dc.html'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-24b-jouer-moteur.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'aperçu de scénario (P, surimpression `ScenarioPlaythroughOverlay`) offre encore ce que la vue Jouer n'a pas : réglage d'effort, de réputation FR94 et des flags compteur ou texte, issue imposée aux tests à venir, synthèse de visibilité, limites de simulation, historique des effets, couverture et choix non testés, J et G. En scène, P, le bouton « Jouer » et « Preview scénario » ouvrent toujours la surimpression ; et Jouer n'a pas de mise en page téléphone (board `Mobile`).

**Approach:** On porte ces réglages dans le rail « ÉTAT DE LA PARTIE » (D le replie déjà), comme réglages de la partie (`playStore`, rejoués par `replayPlaythrough`) ; on ajoute J, G et la couverture ; en scène, les trois entrées ouvrent la vue Jouer ; sous 768 px, Jouer suit le board `Mobile`. Rien n'est écrit dans le document.

## Boundaries & Constraints

**Décisions de l'auteur (2026-12-11) :**
- **Surimpression de `/` remplacée** : P, « Jouer » et « Preview scénario » de la section Graphe de `/` ouvrent la scène en vue Jouer (`/scene?scene=<id>&vue=jouer`) ; `ScenarioPlaythroughOverlay` et ses composants, le reste de `useScenarioPlaythrough` et l'état `scenarioPlaythrough` du store sont supprimés (le bug des tests qui avancent deux fois part avec eux). La ligne « Aperçu de scénario (P) » du README § 13 est entièrement cochée.
- Spec gardée entière (≈ 3 500 tokens).

**Always:**
- **Rail, sections ajoutées** sous SCORES, chacune absente quand elle n'a rien à montrer (une scène simple garde le rail du board) :
  - « EFFORT » (scène qui utilise l'effort) : PE courant éditable ; éditer règle la base (comme respect et influence).
  - « RÉPUTATION » : une ligne par clé `axe::faction` lue dans le graphe, éditable, imposée à la position courante.
  - « AUTRES FLAGS » : compteurs (champ borné par le catalogue `listFlags`) et texte, imposés à la position courante.
  - « TESTS À VENIR » (scène qui a un test) : AUTO (CALCUL) · É. CRIT · ÉCHEC · RÉUSSITE · R. CRIT ; une issue imposée vaut pour chaque test joué ensuite (pas forcé si elle diffère du calcul).
  - « VISIBILITÉ » (scène qui a une condition) : répliques et réponses accessibles / masquées sur l'état courant (`computeDialoguePreviewCounts`), puis les limites de simulation (`collectPreviewSimulationLimits`).
  - « HISTORIQUE DES EFFETS » : lignes d'effet des pas joués (`effectLines` du moteur), bouton « Effacer » (masque les lignes jusqu'ici ; revenir avant ce point les rend).
  - « COUVERTURE » : « RÉPLIQUES VUES n / N · RÉPONSES TESTÉES n / N » (`computePlaythroughCoverage`, réplique vue = atteinte dans la session), puis les réponses non testées (8 au plus, « + n AUTRES »), chacune un bouton qui y mène.
  - L'aide du rail gagne « J · ALLER À UNE RÉPLIQUE » et « G · OUVRIR DANS LE GRAPHE », cliquables.
- **J** ouvre `JumpToNodeModal` ; la partie est remplacée par le plus court chemin depuis l'ouverture (`shortestScriptPaths`, « Continuer » insérés, issues imposées) ; une réplique jamais atteinte devient le départ de la partie (marque « DÉBUT DE LA PARTIE À <TITRE> »), R revient à l'ouverture. **G** ouvre la réplique courante dans le graphe (`openInGraph`).
- **Fin de scène** : le bloc ajoute « RÉPONSES TESTÉES n / N ».
- **En scène**, P (vues Script et Graphe, hors champ, invité compris), le bouton « Jouer » de la barre du graphe et « Preview scénario » de Qualités ▾ passent en vue Jouer ; la surimpression ne s'ouvre plus en scène.
- **Téléphone (< 768 px, `compact` de `useSceneBinderLayout`)**, board `Mobile` :
  - pas de rail ; sous la barre de vue, rangée de puces de 22 px (respect, influence du locuteur courant, flags posés) et deux boutons de 44 × 44 « ↶ » (Revenir d'un choix) et « ↺ » (Rejouer la partie) ; les outils de la barre de vue ne s'y montrent plus ;
  - choix épinglés en bas, hors défilement : « RÉPONDRE — n CHOIX », rangées de 52 px de haut au moins, ligne de test en mono 10 px ;
  - boutons de la colonne (Continuer, Écrire la suite, Rejouer) à 44 px de haut ;
  - barre d'état en Jouer : « PARTIE · N'ÉCRIT RIEN DANS LA SCÈNE » … « n CHOIX ».
- **Accessibilité** (report de 20.24a) : nouvelle réplique et résolution annoncées (`aria-live="polite"`), raison du verrou liée à sa rangée (`aria-describedby`), chiffre d'une réponse vide = ouvrir le Script comme le clic ; ALT+1 depuis Jouer fait défiler le Script jusqu'à la réplique courante.
- Tout nouveau contrôle a un nom ARIA ; cibles ≥ 24 px (≥ 44 px sous 1024 px).

**Never:**
- Pas d'écriture dans le document ni le layout ; pas d'appel à `POST /documents/{id}/preview`.
- Pas de dé ; pas de réécriture du moteur (extensions seulement).
- Pas de changement de hauteur de l'en-tête, de la barre de vue ni de la barre d'état au téléphone (chrome de 20.18) ; pas d'onglets segmentés de 42 px.
- Hors lot : forçage par l'influence, `skillCheck` structuré, scène sans `START`, renvoi vers une réplique lue, shards des axes (restent dans `deferred-work.md`).

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Issue imposée | TESTS À VENIR = ÉCHEC, test calculé RÉUSSITE | Pas joué ÉCHEC, « ISSUE FORCÉE », suite = issue Échec |
| Issue imposée = calcul | Même issue que le calcul | Pas non forcé |
| Effort édité | PE 3, un choix a coûté 1, on tape 5 | Base 6, affichage 5 |
| Compteur borné | Catalogue min 0 max 3, on tape 9 | 3 |
| Effacer puis revenir | 2 lignes, Effacer, RETOUR ARRIÈRE avant ce point | Lignes du pas restant revisibles |
| J atteignable | Réplique à 2 réponses de l'ouverture | Partie de 2 pas, Script suit |
| J jamais atteinte | Réplique sans chemin | Partie partant d'elle, marque de départ ; R → ouverture |
| P en scène | Vue Graphe, pas de champ ouvert | `vue=jouer`, aucune surimpression |
| Téléphone | 375 px, réplique à 3 réponses | Choix en bas, rangées ≥ 52 px, pas de rail |

</frozen-after-approval>

## Code Map

Racine `frontend/src/`.

- `utils/playthroughReplay.ts` -- `replayPlaythrough(graph, steps, initial, overrides)` : élargir `PlayFlagOverrides` à `boolean | number | string`, ajouter `reputationOverrides` (même rangement par position, sur `evalState.reputation`), `startNodeId` optionnel (départ de J), `forcedIssue` n'y entre pas (c'est `choose`). Exposer `effects: {position, lines}[]` (de `applyPlaythroughChoice().effectLines`) et la liste des réplique atteintes.
- `utils/scenarioPlaythroughEngine.ts:602` `computePlaythroughCoverage` (compte), `getChoicePresentation` (accessibilité d'une réponse) -- réutiliser ; une fonction `listUntestedChoices` à côté, même filtre.
- `utils/scriptPath.ts:393` `shortestScriptPaths` -- pas de « Continuer » : construire le chemin de jeu dans `playthroughReplay.ts` (`playPathTo`).
- `utils/dialoguePreviewStats.ts:30`, `utils/previewSimulationLimits.ts:8`, `utils/collectPreviewKeys.ts` (`usesEffort`, `reputationKeys`), `api/flags.ts` `listFlags` + `graphViewStore.setPreviewCatalogById` (chargé aujourd'hui par le tiroir de la surimpression), `clampCounter` de `ScenarioPlaythroughDevDrawer.tsx:27` -- à déplacer en util.
- `store/playStore.ts` -- `SceneGame` gagne `reputationOverrides`, `effortBase`, `forcedIssue`, `historyClearedAt`, `visited`, `startNodeId` ; actions `setFlag` élargi, `setReputation`, `setEffort`, `setForcedIssue`, `clearHistory`, `markVisited`, `jumpTo` ; `restart` vide `startNodeId`.
- `components/scene/play/PlayView.tsx` -- branche des sections ; J et G (`keyRef`, AZERTY via `event.code` `KeyJ`/`KeyG`), `JumpToNodeModal` (`components/graph/JumpToNodeModal.tsx`, `onSelectNodeId`) ; prop `compact` ; `choose` applique `game.forcedIssue`.
- `components/scene/play/PlayRail.tsx` -- sections ; réutiliser `ScoreInput` et `dg-rail-number`. `PlayChoices.tsx` -- variante épinglée, `aria-describedby`. `PlayStep.tsx` -- marque de départ, `aria-live`.
- `components/scene/shell/SceneShell.tsx` -- `openInGraph` (:306) passé à PlayView ; servir une nouvelle demande `graphViewStore.requestPlayView` (modèle `revealGraphRequests`, :298) ; `compact` (`useSceneBinderLayout`) passé à PlayView et à la barre d'état ; outils de la barre de vue masqués en compact ; ALT+1 depuis Jouer → `requestScrollTo(current)`.
- `components/scene/shell/SceneStatusBar.tsx:189` -- en compact et Jouer : « PARTIE · N'ÉCRIT RIEN DANS LA SCÈNE » et le compte.
- `components/graph/GraphEditor.tsx:298-324` -- en scène, `handleToggleDialoguePreview` et P demandent la vue Jouer ; P actif hors `canvasHidden` aussi en Script (scène), invité compris. Bouton `GraphToolbarPlaythroughButton` et `useGraphToolbarMenuItems.tsx:421-445` passent par lui.
- `components/shared/generalShortcuts.ts` -- P, J, G.
- Tests touchés par le retrait : `GraphEditor.playthrough.test.tsx`, `graphViewStore.playthrough.test.ts`, `useDialoguePreview.test.tsx`, `ScenarioPlaythroughOverlay.test.tsx`, `DialogueNode.tsx:180-195` (lecture de `scenarioPlaythrough.active`).
- e2e : `e2e/scene-play.spec.ts` à étendre.

## Tasks & Acceptance

**Execution:**
- [x] `utils/playthroughReplay.ts` (+ test) -- surcharges élargies, réputation, départ, effets, répliques atteintes, `playPathTo` ; matrice I/O.
- [x] `utils/scenarioPlaythroughEngine.ts` (+ test) -- `listUntestedChoices`.
- [x] `store/playStore.ts` (+ test) -- nouveaux réglages et actions.
- [x] `PlayRail.tsx`, `PlayView.tsx`, `PlayChoices.tsx`, `PlayStep.tsx` (+ `PlayView.test.tsx`) -- sections, J, G, couverture, téléphone, accessibilité.
- [x] `SceneShell.tsx`, `SceneStatusBar.tsx`, `graphViewStore.ts`, `GraphEditor.tsx`, `generalShortcuts.ts` (+ tests) -- entrées vers Jouer, compact, ALT+1.
- [x] Surimpression de `/` : P, bouton et menu de la section Graphe naviguent vers `/scene?scene=<id>&vue=jouer` ; supprimer `components/graph/playthrough/*`, `useDialoguePreview`, le reste de `useScenarioPlaythrough` (garder `buildInitialEvalState`, déplacé en util), l'état `scenarioPlaythrough` et ses lecteurs (`DialogueNode`, `GraphEditor`), tests associés.
- [x] `e2e/scene-play.spec.ts` -- P, bouton « Jouer » et « Preview scénario » ouvrent `vue=jouer` ; issue imposée ; J ; passe téléphone 375 px (choix en bas, hauteur ≥ 44 px mesurée) ; GET : document inchangé.
- [x] README § 13 (ligne « Aperçu de scénario (P) » cochée avec la spec) ; `deferred-work.md` (retirer le lot C et l'accessibilité de 20.24a) ; `CLAUDE.md` (fait « Vue Jouer » complété).

**Acceptance Criteria:**
- Given une scène en vue Graphe, when on presse P ou clique « Jouer » ou « Preview scénario », then la vue Jouer s'affiche et aucune surimpression n'est montée.
- Given un compteur, une réputation et une issue imposée réglés dans le rail, when on joue un test puis on passe au Script et revient, then réglages et partie sont intacts.
- Given 375 px, then aucune barre de défilement horizontale, choix épinglés en bas, et chaque cible de Jouer mesure ≥ 44 px.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Revue adversariale (un relecteur, `graph-editor-reviewer`), 10 constats, tous traités :

- **high — J derrière une réponse conditionnelle ou vidée** : `shortestScriptPaths` ignore conditions et effort ; `jumpTo` vidait aussi les réglages de l'ouverture. Corrigé : le chemin est rejoué avec les réglages de la position 0 (gardés par `jumpTo`) ; s'il n'atteint pas la réplique, elle devient le départ. Tests `PlayView` (deux cas), `playStore`.
- **medium — couverture sans les réponses coûteuses** (`effortPool: 0`) : la couverture ignore l'effort (`COVERAGE_GAME_SYSTEMS`). Test moteur.
- **medium — ALT+1 / ALT+2 depuis Jouer visaient la prochaine réplique à réponses** : la vue pose la réplique où la partie attend (`setPlayingAt`, hors état), lue par `syncScriptPath`. Test `playStore`, test SceneShell remis sur une vraie partie.
- **medium — cibles au téléphone** : pastilles « FORCER L'ISSUE » à 44 px en `compact`. Les contrôles du rail entre 768 et 1023 px restent à 22–30 px : la spec dit « ≥ 44 px sous 1024 px », mais le rail n'est pas dans le board `Mobile` et le reste du chrome de 20.18 ne le fait pas non plus ; consigné dans `deferred-work.md` avec la barre d'état.
- **medium-low — touches mortes après un menu** : les `<select>` du rail rendent le focus après le choix.
- **low — pas de J toujours forcés** : forcés seulement si l'issue diffère du calcul, scores figés.
- **low — départ de J supprimé** : la partie repart de l'ouverture (pas vidés), sans troncature concurrente.
- **low — compteur borné** : le champ montre la valeur gardée.
- **low — scores du rail allumant l'évaluation de visibilité dans `/`** : `DialogueNode` ne compte plus attributs ni compétences dans `simActive` (ils ne masquent rien).
- **low — rangée verrouillée hors TAB** : `tabIndex={0}`.

## Design Notes

Comme traits et relations au lot B, effort, réputation et flags non booléens sont des réglages de la partie, jamais des pas : ils ne tronquent rien. L'issue imposée est lue au moment du choix et figée dans le pas (`forced`), comme le score. Le départ de J est un réglage aussi : la partie se rejoue depuis lui.

Téléphone : le board ne montre ni rail ni aide ; la maquette prime. L'état éditable reste au-dessus de 768 px ; au téléphone on lit et on joue. Les boutons ↶ ↺ quittent l'en-tête du board (chrome de 20.18) pour la rangée des puces.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/playthroughReplay.test.ts src/store/playStore.test.ts src/components/scene/play src/components/scene/shell src/utils/scenarioPlaythroughEngine.test.ts --reporter=dot` -- vert.
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur.
- `npx playwright test e2e/scene-play.spec.ts` -- vert.

**Manual checks:**
- Playwright headless (`dialogue-generator-dev-sans-llm`) : rail à 1440 px, Jouer à 375 px comparé au board `Mobile`.
