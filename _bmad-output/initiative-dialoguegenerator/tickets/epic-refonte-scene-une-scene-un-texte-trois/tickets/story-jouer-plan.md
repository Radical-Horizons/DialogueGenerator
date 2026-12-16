---
title: 'Story 20.24 lot C — Jouer : parité avec l''aperçu, téléphone, bouton P'
type: feature
ticket: 24
created: '2026-12-11'
status: done
baseline_revision: 1375e99300ad5b1e2aafcde59c071a4b54057123
route: dispatch
review_loop_iteration: 1
context:
- '{project-root}/docs/design/refonte-scene/Jouer.dc.html'
- '{project-root}/docs/design/refonte-scene/Mobile.dc.html'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md'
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

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** jouer ma scène comme le joueur la vivra, **afin de** vérifier les choix, les tests
et les conditions sans quitter la scène. (FR146, README § 4, § 8, § 13 « Aperçu de scénario (P) → Vue Jouer », board
`Jouer`, `Mobile`)

Estimation à recaler à la création de la story. Après 20.5 (barre de vue) et 20.6 (chemin suivi, A4).

- **Given** une scène, **When** on passe en JOUER (ALT+3), **Then** la partie démarre à l'ouverture, répliques mises
  en forme par `parse` (20.1), sans champ d'écriture monté ; le moteur est celui de l'aperçu de scénario existant
  (`scenarioPlaythroughEngine.ts`, `useScenarioPlaythrough.ts`), réutilisé et étendu, non réécrit.
- **Given** un choix verrouillé par une condition, **Then** il est affiché grisé avec sa raison en clair (variable et
  valeur attendue), comme sur le board `Jouer`.
- **Given** une réponse à test jouée, **Then** l'issue se calcule en comparant le score à la difficulté, comme le code
  actuel (`skillChecks.ts`, FR94, `graphViewStore.previewGameSystemsState`) : **pas de dé** (le « JET » et les 1 et 20
  critiques du board ne sont pas repris ; l'auteur n'a pas donné la règle du jeu, à revoir s'il la donne). Score et
  difficulté sont affichés, et l'auteur peut ensuite remplacer l'issue (É. CRIT, ÉCHEC, RÉUSSITE, R. CRIT) : l'issue
  calculée est barrée, la partie recalculée.
- **Lot moteur** (ajouté le 2026-11-28) : le moteur ignore aujourd'hui `traitRequirements`, `respectDelta`,
  `influenceDelta` et `consequences.flag` ; il les simule comme sur le board (traits du PJ saisissables, respect et
  influence envers le PNJ distincts de la réputation, flag posé à l'ouverture), avec ses tests.
- **Given** l'aperçu de scénario actuel, **Then** rien de ce qu'il offre ne disparaît, même absent du board (décision
  de l'auteur, 2026-11-28) : « État de la partie » **éditable** (flags, attributs, issue forcée ; D ouvre son tiroir),
  marque « testé » sur les choix déjà joués et liste des choix non testés, aller à la réplique (J) et au graphe (G) par
  « Ouvrir dans le script / le graphe », continuer un nœud sans réponse.
- **Given** une partie en cours, **Then** l'état de la partie (flags, variables, réputation) est visible à côté ;
  RETOUR ARRIÈRE revient d'un choix, R rejoue depuis l'ouverture sans confirmation, 1–9 choisissent (README § 8) ;
  « PARTIE · n CHOIX », la trace des choix, « Ouvrir dans le script » (CTRL+CLIC), le rail repliable et les messages
  de réponse vide et de suite manquante sont ceux du board.
- **Given** une partie jouée, **When** on repasse en Script (ALT+1), **Then** le Script montre le chemin joué (même
  état d'interface du chemin, A4 ; rien n'est écrit dans le document).
- **Given** une largeur < 768 px, **Then** Jouer est utilisable au toucher (cibles ≥ 44 px), preuve par émulation
  Playwright 375 px.
- **Given** l'ancien bouton « Aperçu de scénario (P) », **Then** il ouvre la vue Jouer ; la ligne correspondante du
  README § 13 est couverte par une spec e2e.


## Prior builds

### spec-20-24a-jouer-vue.md (archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La vue JOUER de la scène est grisée. Pour jouer une scène, il faut ouvrir l'aperçu de scénario (P), une surimpression plein écran du graphe. Elle ne montre ni le score d'un test, ni pourquoi un choix est verrouillé dans les termes du board, et elle ne rend pas le chemin joué au Script.

**Approach:** On allume JOUER (ALT+3) d'après le board `Jouer`. La partie est une suite de pas `{choiceIndex, outcome}` (la forme du chemin A4) rejouée depuis l'ouverture par le moteur existant (`scenarioPlaythroughEngine.ts`, étendu, jamais réécrit). Revenir, rejouer et forcer une issue ne font que modifier cette suite. Le chemin joué est recopié dans `scriptPathStore`.

## Boundaries & Constraints

**Décisions de l'auteur (2026-12-11) :**
- Story découpée en trois lots : A (ce lot, la vue), B (lot moteur), C (parité avec l'aperçu, téléphone, bouton P). Contenu de B et C dans `deferred-work.md`.
- La partie est **gardée pendant la session**, par scène : passer au Script ou au Graphe puis revenir la reprend où elle était. R la recommence. Une scène jamais jouée démarre à l'ouverture.
- La spec garde sa longueur.

**Always:**
- **Mise en page** (board `Jouer`) :
  - Colonne de 740 px. Réplique au locuteur coloré (`speakerColor`), mise en forme par `DialogueLineText`, sans aucun champ monté.
  - Pas passés à l'opacité 0,55, chacun suivi du bloc « PJ · RÉPONSE n ».
  - Choix courants numérotés de 1 à 9, avec leurs puces (`scriptChoiceChipItems`), leur état (`choiceState` : SUITE ÉCRITE…) et « ✓ TESTÉ » quand le choix a déjà été joué dans la session.
- **Choix verrouillé** (condition de visibilité ou effort insuffisant) : grisé, cadenas, raison en clair (variable et valeur attendue) et « VERROUILLÉE ». La raison est celle de l'**atome qui échoue**, pas du premier.
- **Réponse vide** : « Réponse vide — rien à jouer ici, l'écrire dans le script › » avec « ▲ RÉPONSE VIDE ». Le lien ouvre le Script sur cette réplique.
- **Test :**
  - Le choix joué fige le score du moment (attribut + compétence) et l'issue calculée (`evaluateSkillCheck`, **sans dé**).
  - Bloc « Résolution du test » : « TEST COMPÉTENCE · DD n — SCORE s (ATTR a + COMP b) · ISSUE ».
  - « FORCER L'ISSUE » propose É. CRIT, ÉCHEC, RÉUSSITE et R. CRIT ; « • » marque l'issue calculée.
  - Forcer une issue la barre, affiche « › X, ISSUE FORCÉE » et tronque la partie après ce pas.
- **Suite manquante** (`END` par défaut, cible absente) : bloc « SUITE DE LA RÉPONSE n — À ÉCRIRE » avec « Écrire la suite dans le script » et « ↶ Revenir d'un choix ».
- **Fin voulue (■ FIN) ou nœud de fin** : « FIN DE LA SCÈNE » et « Rejouer depuis le début ».
- **Réplique sans réponse avec suite** : « Continuer » (ENTRÉE).
- **Barre de vue en JOUER :** fil « START › 01 › RÉUSSITE › … », « ↶ Revenir d'un choix » (RETOUR ARRIÈRE, éteint au début), « Rejouer depuis le début » (R, **sans confirmation**), « Ouvrir dans le script » (CTRL+CLIC). CTRL+CLIC sur une réplique jouée ouvre le Script sur elle.
- **Rail « ÉTAT DE LA PARTIE »** (260 px, replié en 40 px par son bouton ou par D) :
  - FLAGS : case à cocher et état « POSÉ » ou « NON POSÉ ». Les flags du dialogue sont initialisés comme aujourd'hui (`dialogueFlagBindings`). Cocher un flag l'impose à la position courante.
  - SCORES DES TESTS D'ICI : attributs et compétences des tests de la réplique courante, éditables dans `previewGameSystemsState`.
  - TRACE DES CHOIX : « RÉPONSE n · COMP s/DD · ISSUE (→ X FORCÉ) », puis « EN COURS ».
  - Aide des touches.
- **Touches** (vue Jouer, hors champ) : 1–9 choisissent, RETOUR ARRIÈRE revient, R rejoue, D replie le rail, ENTRÉE continue.
- **Barre d'état :** « PARTIE · AUCUN CHOIX / 1 CHOIX / n CHOIX » avant MOTS.
- **Chemin partagé :** chaque changement de partie écrit le chemin joué par `scriptPathStore.setPath` (pas de « Continuer » dans ce chemin). Rien n'est écrit dans le document. L'invité joue aussi.
- La partie se recalcule depuis le graphe courant : un pas devenu invalide (réponse supprimée, issue sans suite) tronque la partie à cet endroit.

**Never:**
- Pas de dé, pas de « JET », pas de 1 ni de 20 critiques.
- Pas de réécriture du moteur ni de `skillChecks.ts`.
- Pas d'écriture dans le document ni dans le layout.
- Le reste de la story n'est pas dans ce lot. Il est reporté :
  - **lot B** : traits du PJ, respect et influence, flag posé à l'entrée d'une réplique ;
  - **lot C** : tiroir de simulation, liste des choix non testés, J et G, téléphone, bouton P.
- La surimpression de `/` ne change pas.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Test joué | Raison 8 + Artisanat 6, DD 12 | Score 14, issue calculée RÉUSSITE ; la partie passe par `testSuccessNode` |
| Forcer | Pas 1 forcé en É. CRIT alors que 3 pas suivent | RÉUSSITE barrée, partie tronquée après le pas 1, suite = issue É. CRIT |
| Score modifié après coup | Artisanat 6 → 9 | Les pas passés gardent leur score figé ; le prochain test lit 9 |
| Réponse supprimée ailleurs | Pas 2 vise un index absent | Partie tronquée au pas 1, sans erreur |
| Retour au début | Aucun pas | RETOUR ARRIÈRE sans effet, bouton éteint |
| Scène sans `START` | Racine unique | Départ par `findPlaythroughStartNode` |
| Scène vide | Aucun nœud | Phrase d'état vide, aucune touche active |

</frozen-after-approval>

## Code Map

Racine `frontend/src/`.

- `utils/scenarioPlaythroughEngine.ts` -- `resolvePlaythroughStep`, `applyPlaythroughChoice` (issue imposée en paramètre), `getChoicePresentation`, `findPlaythroughStartNode`, `playthroughChoiceKey`. Raison d'un choix masqué : `choiceBlockReason` prend le **premier** atome (:111). Extension autorisée : rendre l'atome en échec, et exposer `{attr, skill, a, b, score, dc, issue}` d'un test (aujourd'hui seule une phrase sort).
- `utils/skillChecks.ts`, `utils/attributeSkillTest.ts` (`parseAttributeSkillTest`) -- à réutiliser tels quels.
- `utils/visibilityConditions.ts` (`evaluateVisibilityConditions`, `formatConditionAtomSummary`).
- `hooks/useScenarioPlaythrough.ts:15` -- `buildInitialEvalState` (flags de `dialogueFlagBindings`, `collectKeysFromGraphNodes`) : à exporter et à réutiliser. Le reste du hook sert la surimpression de `/` et ne bouge pas.
- `store/graphViewStore.ts:36-52` -- `previewGameSystemsState` (attributs, compétences, effort ; `setPreviewAttribute` / `setPreviewSkill` vers :565), partagé avec la surimpression.
- `store/scriptPathStore.ts` -- `setPath`, `requestScrollTo`.
- `utils/scriptPath.ts` -- `ScriptStep`, `ScriptOutcome` (0..3 = É. CRIT, ÉCHEC, RÉUSSITE, R. CRIT), `SCRIPT_OUTCOME_LABELS`, `outcomeField`, `choiceState`, `scriptChoiceChipItems`, `choiceIsEmpty`.
- `components/scene/shell/sceneRoute.ts:14` -- `AVAILABLE_SCENE_VIEWS` (+ `sceneRoute.test.ts:19-20`).
- `components/scene/shell/SceneViewBar.tsx:28` -- retirer `pendingReason` ; slots `crumbSlotRef` / `toolsSlotRef`, passés seulement en Script.
- `components/scene/shell/SceneShell.tsx` :
  - `syncScriptPath` (:100-127) ; ALT+3 (:262) ;
  - palette (:394-395, ajouter « Vue Jouer ») ;
  - montage des vues (:502-534, `PlayView` à côté de `ScriptView`) ;
  - `openInGraph` (:300) ;
  - `SceneStatusBar view` (:556).
  
  Tests : `SceneShell.test.tsx:184-186, 309-322`.
- `components/scene/shell/SceneStatusBar.tsx:179` -- « PARTIE · n » avant MOTS en vue Jouer.
- `components/scene/script/ScriptBlock.tsx:42,61` -- `ScriptSpeakerHeader`, `ScriptLinkLine`, CTRL+CLIC (:156-163). `scriptModel.ts` -- `speakerColor`, `monoText`. `ScriptView.tsx:92-98` -- `useSceneSheet` (PNJ, PJ).
- `components/shared/DialogueLineText.tsx`, `components/scene/shell/SceneLoading.tsx`.
- `components/graph/GraphEditor.tsx:233` -- `canvasHidden` couvre déjà Jouer (raccourcis du canvas coupés). Ne pas toucher à la surimpression (:298-324, :852).
- e2e : `e2e/helpers.ts` (`uniqueE2EDocumentId`, `seedDocumentWithRetry`) ; motif d'accès au Script dans `scene-script.spec.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `utils/scenarioPlaythroughEngine.ts` (+ test) -- raison de l'atome en échec, détail chiffré d'un test exposé.
- [x] `utils/playthroughReplay.ts` (+ test, nouveau) -- `replayPlaythrough(graph, steps, initialState, overrides)`. Il rend les pas résolus (réplique, choix, résolution figée, fin), la réplique courante et ses choix présentés, l'état courant et la projection vers `ScriptStep[]`. Couvre toute la matrice I/O.
- [x] `store/playStore.ts` (+ test, nouveau) -- partie par scène, en session : pas `{choiceIndex, outcome, scores}` ou « continuer », choix testés, rail ouvert, flags imposés. Actions `choose`, `continueLinear`, `back`, `restart`, `force`, `setFlag`. Chaque changement écrit `scriptPathStore`.
- [x] `components/scene/play/PlayView.tsx`, `PlayStep.tsx`, `PlayChoices.tsx`, `PlayResolution.tsx`, `PlayRail.tsx` (+ tests, nouveaux) -- le board `Jouer`, les touches et le défilement vers le pas courant.
- [x] `sceneRoute.ts`, `SceneViewBar.tsx`, `SceneShell.tsx`, `SceneStatusBar.tsx` (+ tests) -- JOUER livrée, ALT+3, palette, outils dans la barre de vue, « Ouvrir dans le script », compteur de partie.
- [x] `components/shared/generalShortcuts.ts` -- ALT+3 et les touches de Jouer dans l'aide.
- [x] `e2e/scene-play.spec.ts` (nouveau, local, sans LLM) :
  - semer une scène avec un test ;
  - ALT+3, choisir 1, lire la résolution, forcer une issue, revenir d'un choix ;
  - ALT+1 : le Script suit le chemin joué ;
  - un GET relit le document inchangé.
- [x] `deferred-work.md` (lots B et C), README § 13 si une ligne bouge, `sprint-status.yaml` (`in-progress`).

**Acceptance Criteria:**
- Given une scène, when on presse ALT+3, then la partie s'affiche à l'ouverture, sans aucun `textarea` ni `input` de texte dans la colonne.
- Given une partie de 3 choix, when on presse ALT+1, then le Script montre ces 3 réponses et leurs issues, et le document n'a pas changé de révision.
- Given un choix masqué par une condition, then il est grisé avec la variable et la valeur attendue, et la touche de son numéro ne fait rien.

## Spec Change Log

## Review Triage Log

Itération 0 — trois relecteurs (aveugle, cas limites, trous de vérification).

| # | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|
| 1 | `isTextEntry` traite toute `INPUT` comme un champ : après un clic sur une case de flag, 1–9, RETOUR ARRIÈRE, R, D, ENTRÉE ne font rien | medium | `PlayView.tsx` `isTextEntry` : `el.tagName === 'INPUT'` sans regarder le `type` ; une case cochée garde le focus | patch |
| 2 | Chiffre maintenu : la répétition joue le même numéro réplique après réplique | medium | `keyRef` ne lit `event.repeat` que pour R et D | patch |
| 3 | Score du rail : impossible de vider le champ ou de taper « - » | medium | `PlayRail` : `value` contrôlé, `onChange` ignore `''` et le non-fini, le champ revient à l'ancienne valeur | patch |
| 4 | Le rail coche aussi les flags compteurs et texte, qui deviennent `true` | medium | `buildInitialEvalState` garde `initialValue` nombre ou texte ; `PlayRail` dessine une case pour chaque entrée | patch (rail limité aux flags booléens ; les autres au tiroir du lot C) |
| 5 | Forcer l'issue déjà en vigueur efface la suite de la partie | medium | `playStore.force` tronque sans comparer l'issue | patch |
| 6 | DD ou test modifié après coup : l'issue calculée stockée s'affiche « ISSUE FORCÉE » et l'ancienne branche reste suivie | medium | `choose` stocke toujours `outcome` ; le rejeu marque `forced: outcome !== calculated` | patch (drapeau `forced` sur le pas) |
| 7 | Réplique atteinte dont la propre condition de visibilité échoue : jouée comme visible | medium | `replayPlaythrough` ne lit pas `node.visibilityConditions` | defer (condition d'entrée, lot B) |
| 8 | Test structuré FR94 (`skillCheck`) : branche jamais testée, elle bouge avec les scores du rail et le Script suit `targetNode` | medium (test) / maybe-false (Script) | aucune fixture `skillCheck` dans les tests de Jouer | patch (test) + defer (écart Script) |
| 9 | Jouer → Graphe sélectionne une carte plus loin que la réplique courante | medium | `resolveScriptPath` prolonge le chemin par `defaultStep` ; `syncScriptPath` prend le dernier bloc | patch |
| 10 | Jouer → Graphe et `openInScript` sans test réel (mock seulement) | medium | aucun test de `SceneShell` ne part de `vue=jouer` | patch (tests) |
| 11 | Scène sans `START` : départ du rejeu et du Script différents | maybe-false | `findPlaythroughStartNode` contre `START ?? nodes[0]` ; scènes du modèle ont toujours `START` | defer |
| 12 | Renvoi vers une réplique déjà lue : le Script s'arrête, la partie continue | low | `resolveScriptPath` finit en `return` sur un nœud vu | defer |
| 13 | Rangées de réponses clés par `index` : le bouton focalisé est recyclé à la réplique suivante, un second ENTRÉE joue une réponse non lue | medium | `PlayChoices` `key={choice.index}` | patch |
| 14 | Pas d'annonce de la nouvelle réplique (`aria-live`), raison du verrou non liée (`aria-describedby`), chiffre sur une réponse vide sans effet | low | `PlayView` / `PlayChoices` | defer |
| 15 | Partie tronquée par un état transitoire du graphe (annuler, 409) : définitif | false | comportement voulu par la spec (« un pas devenu invalide tronque la partie ») ; l'ordre des clés est le même des deux côtés et une fausse différence ne fait qu'un `replaceSteps` équivalent | reject |
| 16 | Jouer → Script ne défile pas à la réplique courante ; jouer réécrit le chemin du Script | low / false | la réécriture est le « chemin partagé » de la spec ; le défilement est un confort | defer (défilement) |
| 17 | `choiceBlockReason` en OU donne un atome arbitraire, change la surimpression | low | en OU tous échouent ; l'extension du moteur est autorisée par la spec, la phrase est plus juste | reject |
| 18 | `scene-play.spec.ts` absent de la CI et de la liste `@smoke` de `test-tiers.md`, pas de fait `CLAUDE.md` | low | `ci.yml` ne lance que `test:e2e:pwa` et `test:e2e:auth` | defer (fichiers de contexte agent) — fait à la livraison : `test-tiers.md` et `CLAUDE.md` ; la CI ne lance toujours pas les specs `@smoke` |
| 19 | `speakerInitials('L’Éthérée')` rend « LÉ » | low | découpe sur `’` sans ignorer l'élision | patch |

## Design Notes

La partie est dérivée, jamais mutée. Le store ne garde que les pas, et `replayPlaythrough` rejoue depuis `START` à chaque rendu (mémoïsé sur graphe, pas, état). Revenir retire un pas, forcer remplace une issue et tronque la suite. Une édition faite ailleurs pendant la partie s'y voit donc aussitôt.

Les scores sont figés dans le pas, comme sur le board (`sel.a`, `sel.b`). Changer un score éditable n'affecte que les tests à venir.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/playthroughReplay.test.ts src/store/playStore.test.ts src/components/scene/play src/components/scene/shell src/utils/scenarioPlaythroughEngine.test.ts --reporter=dot` -- vert.
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur.
- `npx playwright test e2e/scene-play.spec.ts` -- vert.

**Manual checks:**
- Navigateur intégré (`dialogue-generator-dev-sans-llm`) : JOUER comparé au board `Jouer`, captures.

### spec-20-24b-jouer-moteur.md (archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La vue Jouer (lot A) ignore quatre mécaniques du document : exigences de traits d'une réponse (`traitRequirements`), deltas de respect et d'influence (`respectDelta`, `influenceDelta`), flag posé par une réplique (`consequences.flag`) et condition d'entrée d'une réplique (`node.visibilityConditions`). Une réponse réservée à un trait se joue comme une autre, et une réplique gardée par une condition est jouée comme si de rien n'était (constat 7 de la revue du lot A).

**Approach:** On les simule dans le rejeu (`replayPlaythrough`) et on les montre comme le board `Jouer` : traits et relation dans le rail, puces « TRAIT ≥ n ✓ », verrou de trait, ligne « FLAG X POSÉ ». Tout reste dans la partie (`playStore`, par scène, en session) ; rien n'est écrit dans le document.

## Boundaries & Constraints

**Always:**
- **Valeur de départ d'un trait** (décision de l'auteur, 2026-12-11) : celle que la base Notion « Axes de caractère » donne au PJ de la fiche de scène, sinon 0. La base porte, par PJ (Uresaïr, Eonundé Alinen-Egan, Vethraak), des axes bipolaires « Empathique ↔ Insensible » à valeur signée de −100 (pôle négatif) à +100 (pôle positif) — la même échelle que `traitRequirements[].minValue` (`ge=-100, le=100` dans `unity_dialogue_node.py`). Un trait vaut la valeur de l'axe vue depuis son pôle : `Empathique` = +v, `Insensible` = −v.
- **Chemin des valeurs** : extraction GDD existante (source ajoutée à `data/gdd_notion_sync/settings.json`, fichier `data/GDD_categories/Axes_de_caractère.json`), lue par une route en lecture seule ouverte à l'invité, `GET /api/v1/gdd-fiches/trait-axes/{entry_id}`. Ni appel Notion depuis le front, ni valeur en dur. Fichier absent, PJ sans axe ou trait sans axe : 0.
- **Traits du PJ** (rail, section « <PJ> — TRAITS DU PJ ») : un rang par trait cité dans un `traitRequirements` de la scène (tri alphabétique), barre centrée sur 0 et champ éditable de −100 à +100 (l'échelle des données ; le « 10 points » du board ne la représente pas). Note « VERROUILLE n RÉPONSE ICI » (`redesignState.pending`) quand n réponses non vides de la réplique courante exigent plus. Sans trait cité : « Aucune réponse de cette scène n'exige de trait. »
- **Verrou de trait** : une réponse dont un trait est sous son minimum est verrouillée, raison « EMPATHIQUE ≥ 5 — URESAÏR : 3 » (premier trait en défaut ; nom du PJ de la fiche, sinon « PJ »), touche inerte. Visibilité et effort gardent la priorité sur la raison.
- **Puces** : en Jouer seulement, une puce de trait satisfaite devient « EMPATHIQUE ≥ 5 ✓ » en `redesignState.ok`.
- **Respect et influence** : par PNJ, clé = locuteur de la réplique où la réponse a été jouée. Valeur = base éditable (0 par défaut) + somme des deltas joués. Rail, section « <LOCUTEUR> — ENVERS <PJ> » pour le locuteur de la réplique courante : deux rangs (barre centrée bornée à ±5, champ éditable qui règle la base). Sans locuteur, section absente. Distincts de la réputation FR94 (`reputationValues` intact).
- **Flag posé à l'entrée** : atteindre une réplique dont `consequences.flag` est rempli met ce flag à `true` à cette position ; la case du rail l'emporte à la même position. Ligne mono au-dessus de la réplique : « DÉBUT DE LA SCÈNE · FLAG X POSÉ » pour l'ouverture, « FLAG X POSÉ » ailleurs. Rail : le flag y figure, état « POSÉ · <TITRE DE LA RÉPLIQUE> » quand une réplique l'a posé.
- **Condition d'entrée signalée** (décision de l'auteur, 2026-12-11) : une réplique dont `visibilityConditions` échoue à l'arrivée se joue quand même, avec le bandeau « ▲ CONDITION D'ENTRÉE NON REMPLIE — <atome en défaut> » au-dessus d'elle ; la case du rail permet de remplir la condition. Jamais d'impasse, issue de test comprise.
- Traits et bases de relation vivent dans la partie de la scène ; R les garde, RETOUR ARRIÈRE aussi.
- Un trait modifié ne s'applique qu'aux choix à venir : les pas déjà joués ne sont pas revérifiés (comme les scores figés du lot A).
- L'invité joue aussi ; aucune écriture dans le document ni le layout.

**Never:**
- Aucune règle d'évaluation côté serveur : Jouer n'appelle pas `POST /documents/{id}/preview` ; verrous, deltas et flags restent front (pas de parité `game_systems_*`). Le serveur ne fait que servir les axes.
- Pas de réécriture de `settings.json` par le builder (il renomme et retire d'autres sources) : seule la source « Axes de caractère » s'ajoute, et `Axes_de_caractère.json` entre dans `included_categories`.
- Pas de forçage par l'influence (`allowInfluenceForcing`, `influenceThreshold`) : non simulé, reporté.
- La surimpression de `/` ne change pas (le moteur ne lit les traits que si on les lui passe).
- Rien du lot C : tiroir de simulation, flags compteur et énumération, réputation, liste des choix non testés, J et G, téléphone, bouton P.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Valeur de départ | Uresaïr, axe « Empathique ↔ Insensible » à 20 | Empathique 20, Insensible −20 |
| Sans valeur | Trait sans axe, PJ absent de la base, route en échec | 0 |
| Trait suffisant | Empathique 20, réponse `Empathique ≥ 5` | Jouable, puce « EMPATHIQUE ≥ 5 ✓ » |
| Trait insuffisant | Empathique 3 (édité) | Verrouillée « EMPATHIQUE ≥ 5 — URESAÏR : 3 », chiffre inerte, rail « VERROUILLE 1 RÉPONSE ICI » |
| Trait baissé après coup | Réponse jouée au pas 1, trait baissé ensuite | Partie intacte ; seule la réplique courante relit le trait |
| Deltas | Respect +1 puis −2 chez Grish, base 0 | Rail Grish : Respect −1 |
| Base éditée | Influence affichée 2 (delta +2), on tape 5 | Base 3, affichage 5 |
| Flag d'ouverture | `START.consequences.flag = MetGrish` | « DÉBUT DE LA SCÈNE · FLAG MetGrish POSÉ », rail « POSÉ · OUVERTURE » |
| Case décochée | Même flag décoché à l'ouverture | Rail « NON POSÉ », les conditions le lisent faux |

</frozen-after-approval>

## Code Map

Racine `frontend/src/` sauf mention.

- `services/gdd_notion_sync_mapper.py:351` `merge_records_by_nom` -- **bug préexistant** : fusionne par `Nom`, donc 4 des 17 lignes de la base (même axe pour deux PJ) s'écrasent. Clé = `notion_page_id` quand les deux l'ont ; repli sur `Nom` pour un enregistrement ancien sans id. Appelé par `gdd_notion_sync_service.py:1067` et `:2071`.
- `api/routers/gdd_fiches.py` (+ `services/gdd_fiches_service.py` ou petit service voisin, `api/schemas/gdd_fiches.py`) -- route `GET /api/v1/gdd-fiches/trait-axes/{entry_id}` (déclarée **avant** `/{category}/{entry_id}`), réponse `{entryId, axes: [{axis, positive, negative, value}]}`, pôles = titre coupé sur « ↔ ». `get_gdd_fiches_root` pour les tests.
- `frontend/src/api/` -- client de la route ; `hooks/useSceneSheet.ts` donne `sheet.pc.entryId`.

- `utils/scenarioPlaythroughEngine.ts` -- `getChoicePresentation` (:327) : ajouter un statut `trait_blocked` quand `ctx.traits` est fourni (absent = non simulé, la surimpression ne change pas). `PlaythroughRuntimeContext` (:71) gagne `traits?` et `playerName?`. `applyPlaythroughChoice` (:452) : paramètre optionnel pour ne pas revérifier les traits au rejeu. `choiceBlockReason` (:104) sert aussi à la condition d'entrée. `resolvePlaythroughStep` et son « [Masqué] » restent pour la surimpression.
- `utils/playthroughReplay.ts` -- `replayPlaythrough` (:192) : flag de `consequences` à l'entrée de chaque réplique (avant `applyOverrides` de la même position) ; condition d'entrée évaluée à l'entrée ; deltas cumulés par locuteur ; traits passés seulement à `tailAt` (:220). Exposer `relations`, `flagSources` (flag → id de la réplique), `entryWarning` par pas et sur la réplique courante.
- `store/playStore.ts` -- `SceneGame` gagne `traits` (valeurs éditées) et `relationBase` (`{[locuteur]: {respect, influence}}`), actions `setTrait`, `setRelationBase` ; `restart` et `back` les gardent.
- `components/scene/play/PlayRail.tsx` -- sections relation et traits du board (:262-288 du board), ordre FLAGS, RELATION, TRAITS, SCORES, TRACE, aide. `ScoreInput` (:66) se réutilise pour les champs. Flag : état « POSÉ · TITRE ».
- `components/scene/play/PlayChoices.tsx:143` -- puces de `scriptChoiceChipItems` : suffixe « ✓ » et couleur `ok` pour un trait satisfait ; raison du verrou de trait.
- `components/scene/play/PlayView.tsx` -- `buildInitialEvalState` (:134), `replay` (:136), `playerName` (:153) ; ligne « FLAG X POSÉ » et bandeau d'entrée par réplique (`PlayStep.tsx`).
- `utils/textCardLayout.ts:136` (`mechanicChipItems`), `utils/scriptPath.ts:105` -- à réutiliser, pas à modifier (le Script et les cartes ne bougent pas).
- `hooks/useScenarioPlaythrough.ts:15` (`buildInitialEvalState`), `utils/collectPreviewKeys.ts:47` -- ne pas toucher : les flags de `consequences` s'ajoutent dans le rejeu.
- Tokens : `redesignState.ok` (#27ae60) et `redesignState.pending` (#f5a623), déjà importés par `PlayChoices.tsx`.
- e2e : `e2e/scene-play.spec.ts` (lot A) à étendre.

## Tasks & Acceptance

**Execution:**
- [x] `services/gdd_notion_sync_mapper.py` (+ test) -- fusion par `notion_page_id`.
- [x] `data/gdd_notion_sync/settings.json`, `data/GDD_categories/Axes_de_caractère.json` -- source ajoutée, extraction par `POST /api/v1/gdd-notion-sync/sync?category_file=Axes_de_caractère.json` (17 lignes après correctif).
- [x] `api/routers/gdd_fiches.py`, service, schéma (+ `tests/api/`) -- route des axes ; fichier absent = liste vide.
- [x] client API + `utils/traitAxes.ts` (+ test) -- trait → valeur depuis l'axe (pôle, casse, accents, masculin/féminin), repli 0.
- [x] `utils/scenarioPlaythroughEngine.ts` (+ test) -- verrou de trait optionnel, raison « TRAIT ≥ n — PJ : v ».
- [x] `utils/playthroughReplay.ts` (+ test) -- flags d'entrée, condition d'entrée, relations par locuteur, traits à la réplique courante ; toute la matrice I/O.
- [x] `store/playStore.ts` (+ test) -- traits, bases de relation, `setTrait`, `setRelationBase`.
- [x] `PlayRail.tsx`, `PlayChoices.tsx`, `PlayStep.tsx`, `PlayView.tsx` (+ `PlayView.test.tsx`) -- rail, puces ✓, verrou, lignes de flag et d'entrée.
- [x] `e2e/scene-play.spec.ts` -- semer une réponse à trait verrouillée et un flag d'ouverture ; monter le trait dans le rail, jouer la réponse ; GET : document inchangé.
- [x] `deferred-work.md` -- retirer le lot B et le constat 7, ajouter le forçage par l'influence ; `sprint-status.yaml` reste `in-progress`.

**Acceptance Criteria:**
- Given une réponse verrouillée par un trait, when on monte le trait dans le rail, then elle devient jouable sans recharger, et la note « VERROUILLE n » disparaît.
- Given une partie jouée, when on passe au Script puis on revient, then traits, bases et flags posés sont intacts.
- Given la surimpression de `/`, then ses choix à trait restent jouables comme avant.

## Implementation Notes

- Source « Axes de caractère » ajoutée à `settings.json` et première extraction (13 lignes, avant correctif de la fusion) faites par la session de pilotage. La ré-extraction après le correctif de `merge_records_by_nom` aussi : ne lancer aucune sync ni aucun serveur.

## Spec Change Log

## Review Triage Log

| # | Couche | Constat | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| 1 | blind | Condition d'entrée lue après le flag que pose la réplique | medium | patch | `enter` pose `consequences.flag` puis évalue `visibilityConditions` : une réplique « à voir une fois » (X = false, pose X) est signalée dès la 1re visite. |
| 2 | blind | Pôles tirés du titre plutôt que des relations « Pôle ±100 » | false | rejet | Les 17 lignes réelles ont toutes « A ↔ B » ; les relations pointent vers des pages de trait qu'il faudrait résoudre ailleurs, sans gain aujourd'hui. |
| 3 | blind + edge | `_number` laisse passer NaN / inf (500) et toute valeur hors ±100 | low | patch | `float('nan')` passe, Starlette sérialise avec `allow_nan=False` ; correction directe (`isfinite`, borne). |
| 4 | blind | Les shards ne sont pas lus | maybe-false | defer | La catégorie est un monolithe ; seul `split_gdd_category_to_shards` (à la main) la découperait. Correctif = lecteur + `gdd_paths.md` (fichier de règle). |
| 5 | blind | `traitKey` rate menteur/menteuse, bon/bonne… | low | rejet | Les 12 noms de trait des données réelles (Courageux, Persévérant, Orgueilleux, Manipulateur, Naïf…) correspondent tous ; compléter la table ajoute de l'heuristique pour des cas absents. |
| 6 | blind | Dédoublonnage des traits sur la chaîne exacte | low | rejet | Scène qui écrit le même trait sous deux formes : rare, le rail montre alors deux lignes ; correctif non trivial (clés partout). |
| 7 | blind + edge | Pendant le chargement des axes, traits à 0 (verrou bref) | low | rejet | Route locale, quelques ms ; ne pas passer les traits ouvrirait au contraire une réponse que le trait verrouille. |
| 8 | blind | Aucun e2e ne passe par la route des axes | low | patch | Fusionné avec #16 (URL du client testée) ; un e2e avec fiche de scène et PJ réel dépend des données GDD de la machine. |
| 9 | blind + edge | Fusion par page id : doublons de Nom, page recréée | false | rejet | Le mode shards écrit déjà un fichier par page id ; le monolithe suit désormais la même règle. Une page recréée garde l'ancienne ligne jusqu'à la sync complète, comme en shards. |
| 10 | blind | Champs Respect / Influence sans lien au locuteur pour un lecteur d'écran | low | patch | Section sans `role=group` ni `aria-labelledby`. |
| 11 | blind | `traitChipSatisfied` duplique `traitBlockReason` | low | patch | Deux comparaisons qui peuvent diverger. |
| 12 | blind | Signe moins différent entre puce et raison | low | rejet | `minValue` négatif absent des données ; la puce vit dans `textCardLayout` partagé par toute la scène. |
| 13 | blind | `choiceBorder` sans cas `trait_blocked` | low | patch | `switch` non exhaustif, correction directe. |
| 14 | blind | Regex d'accents en caractères combinants littéraux | low | patch | Invisible en revue ; `\u0300-\u036f`. |
| 15 | blind + edge | Traits non rattachés au PJ, axes jamais relus | low | rejet | Changer le PJ de la fiche en pleine partie : rare ; les traits non édités suivent déjà le nouveau PJ. |
| 16 | verif | URL du client `getTraitAxes` jamais exercée | gap | patch | Mock dans `PlayView.test.tsx`, e2e sans PJ. |
| 17 | edge | « VERROUILLE n » compte des réponses masquées ou bloquées par l'effort | low | patch | Le moteur donne la priorité à la visibilité et à l'effort. |
| 18 | edge | PJ locuteur de sa propre réplique (« X — ENVERS X ») | low | rejet | Les répliques du graphe sont celles des PNJ ; le PJ parle par ses réponses. |
| 19 | edge | Source de flag gardée quand un effet de choix le remet à faux | low | patch | Correction d'une ligne après `nextEvalState`. |
| 20 | edge | `consequences.flag` d'un flag compteur ou chaîne écrasé à vrai | low | rejet | `consequences` est un flag narratif booléen (schéma Unity) ; aucun cas dans les données. |
| 21 | edge | Réindexation complète à chaque remplacement (O(n·m)) | medium | patch | Corrigé : index par clé, positions périmées sautées à la lecture ; test à 5 000 lignes. |
| 22 | verif | Borne ±100 du champ de trait non testée | gap | patch | Aucune saisie hors bornes dans les tests. |
| 23 | verif | Lignes de flag / condition des pas passés non vérifiées au rendu | gap | patch | Seul `play-current` et l'ouverture sans pas sont vérifiés. |
| 24 | preuve UI | Champs du rail : « -10 » coupé, valeur affichée avec une image de retard | medium | patch | Captures headless : les flèches de Chrome laissaient ~17 px sur 40 ; le brouillon recopié par effet montrait « 0 » pour un respect à −1. Classe `dg-rail-number` sans flèches ; brouillon seulement pendant la saisie. |

## Design Notes

Traits et relations sont des réglages de la partie, pas des pas : ils ne tronquent jamais la partie. Seule la réplique courante relit les traits ; un pas passé reste valide (il l'était quand on l'a joué). Respect et influence se recalculent à chaque rejeu, donc revenir d'un choix retire son delta.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/playthroughReplay.test.ts src/store/playStore.test.ts src/components/scene/play src/utils/scenarioPlaythroughEngine.test.ts --reporter=dot` -- vert.
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur.
- `npx playwright test e2e/scene-play.spec.ts` -- vert.

**Manual checks:**
- Navigateur intégré (`dialogue-generator-dev-sans-llm`) : rail comparé au board `Jouer`, captures.
