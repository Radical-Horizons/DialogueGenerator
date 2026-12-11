---
title: 'Story 20.24 lot B — Moteur de Jouer'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'c4fe601b4d5e421e8ae5078f15e62e893fdbe1d9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Jouer.dc.html'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-24a-jouer-vue.md'
---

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
