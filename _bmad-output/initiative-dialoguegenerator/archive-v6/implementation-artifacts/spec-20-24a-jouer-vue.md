---
title: 'Story 20.24 lot A — Vue Jouer'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '99a827f04c474d945f85d208ba2c9520fc7a5fae'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Jouer.dc.html'
---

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
