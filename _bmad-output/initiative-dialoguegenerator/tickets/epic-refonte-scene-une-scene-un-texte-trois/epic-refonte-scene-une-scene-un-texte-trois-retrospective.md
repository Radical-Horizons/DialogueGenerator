---
epic: epic-refonte-scene-une-scene-un-texte-trois
date: 2026-12-23
verdict: accepted-with-open-items
criteria: declared
headless: false
---

# Rétrospective — Epic 20, refonte « Scène »

## Epic summary

- **Tickets :** 28 sur 28 `done`, aucun `built`, aucun en attente. L'epic reste `in-progress`.
- **Code :** de `b0162637e` (2026-11-26) à `8a8b0ff61` (2026-12-23), 156 commits hors fusions, 128 fusions. Hors tests, `frontend/src`, `api`, `services`, `core`, `models` passent de 178 052 à 229 325 lignes et de 835 à 1 091 fichiers.
- **Plages :** chaque plan a une `baseline_revision` dans l'historique de `HEAD`, toutes ordonnées. Une plage va d'une baseline à la suivante : 20.1, 20.2, 20.3, 20.4, 20.5, 20.28, 20.25, 20.6, 20.7, 20.8, 20.9, 20.10, 20.24, 20.26, 20.27, 20.11, 20.12, 20.13, 20.14, 20.21, 20.22, 20.16, 20.17, 20.15, 20.18, 20.19, 20.20, 20.23. La dernière s'arrête à `HEAD` (inférée). Les stories 18.x construites entre-temps tombent dans ces plages.
- **Trace :** 25 exigences déclarées, aucun OKR ni invariant. R1 à R9 sont « non couvertes » dans l'epic parce que leurs stories sont ailleurs : R1 à R7 dans l'epic 18 (`done`) ; R8 et R9 viennent de l'epic 19 (`dropped`), repris de fait par 20.15.
- **Preuves lues :** epic, plans (décisions et revues, par recherche), `deferred-work.md`, commits, code. **Limites :** les plans n'ont pas été relus en entier, les journaux de session n'ont pas été dépouillés (aucune leçon tirée d'eux), et le diff (environ 87 000 lignes) a été relu par sondage, aux frontières entre stories.

## Findings

« Vérifié » : relu dans le code ou reproduit pendant la rétrospective. « Rapporté » : constat d'un relecteur, tracé par lui, non revérifié.

### Bloquant

| # | Constat | Source | Suite |
|---|---|---|---|
| F1 | **Un lot de scène ne pose aucune réplique** quand les réponses ont un `choiceId` (cas de tout document enregistré). Le front n'envoie pas l'id, le serveur rend `__idx_n`, le front ne retrouve pas la réponse, puis acquitte le résultat payé. Présent depuis la v1.14.0. **Reproduit** : « 2 / 2 », « 0 À VALIDER », document inchangé. | `frontend/src/utils/sceneLotRequest.ts:79`, `services/scene_slots.py` `choice_key_of`, `writeSlotStore.ts` `resolveTargetIndex` ; introduit par la revue `d9ad7285c` | fix now : corrigé sur `fix/lot-scene-pose` (`362a8b864`) |

### Perte ou mauvais placement d'un texte payé (frontières entre stories)

| # | Constat | Source | Suite |
|---|---|---|---|
| F2 | Reprise d'un lot après suppression d'une réponse : emplacements appariés par index, résultat posé par l'ancienne clé, donc sous une autre réponse. Vérifié. | `api/routers/scene_lots.py:576` | fix now |
| F3 | Lot et emplacement s'ignorent : la même suite peut être payée deux fois, l'un des textes disparaît. Vérifié. | `writeSlotStore.ts:825`, `:1852` | fix now |
| F4 | Génération finie scène fermée : retirée de `sessionStorage`, perdue au rechargement. Vérifié. | `writeSlotStore.ts:602` | fix now |
| F5 | « Réessayer » fini scène fermée : la nouvelle option est ensuite recouverte par l'ancien texte. Vérifié. | `writeSlotStore.ts:878`, `:1358` | fix now |
| F6 | CTRL+Z après une variante : l'option affichée n'est plus celle du nœud, puis écrasée. L'annulation ne touche pas `replies` : vérifié ; séquence complète : rapportée. | `undoSlice.ts:81` | fix now |
| F7 | Changer de scène pendant le lancement d'un lot installe le lot de A dans B ; pendant « 4 ISSUES », les jobs suivants partent du graphe de B. Vérifié. | `sceneLotStore.ts:252`, `writeSlotStore.ts:1435` | fix now |
| F8 | « Rejeter » puis CTRL+Z : la réplique revient détachée. Vérifié. | `generationSlice.ts:1083` | fix now |
| F9 | Journal d'édition illisible à l'ouverture : versions et options de la séance perdues au changement de scène. Vérifié. | `editJournalStore.ts:281`, `:306` | fix now |

### Droits, réglages, cohérence

| # | Constat | Source | Suite |
|---|---|---|---|
| F10 | Lancer un lot ou un job diffusé ne vérifie pas le droit d'édition du dialogue ; `rewrite-span` et `scene-review` le font. Vérifié. | `scene_lots.py:525`, `graph_generation_stream.py` | fix now |
| F11 | Le lot d'un auteur bloque les co-auteurs (409), qui ne peuvent pas le voir (404). Vérifié. | `scene_lots.py:313`, `:347` | defer |
| F12 | La case « Notes d'intention » n'a pas d'effet dans un lot. Vérifié. | `scene_lots.py:165` | fix now |
| F13 | Après « SUITE », la génération perd l'historique : le chemin ancêtre ignore `nextNode`. **Reproduit** en Python : A → B rend seulement B. | `services/dialogue_path_context.py:76` et miroir TypeScript | fix now |
| F14 | Renommer une mécanique oublie les options masquées, qui la réécrivent ensuite. Vérifié. | `renameMechanic.ts:59`, `writeSlotStore.ts:1336` | fix now |
| F15 | Clavier et fenêtres : pas de sortie du mode Focus sous 768 px ; palette ouverte sur un tiroir, ÉCHAP ferme le tiroir ; « aller à » de Santé sans effet visible en revue ; TAB inactif si le fil est ouvert en Focus ; erreur d'une discussion posée sur une autre. Vérifié. | `SceneShell.tsx:232`, `useModalDrawer.ts:59`, `SceneHealthPopover.tsx:201`, `ScriptView.tsx:326`, `discussionStore.ts:235` | defer |
| F16 | Reprise avec un autre modèle : le journal cite l'ancien, et la dépense affichée peut baisser. Rapporté. | `scene_lots.py:664` | defer |

### Vues d'ensemble

| # | Constat | Source | Suite |
|---|---|---|---|
| F17 | Fichiers de plus de 800 lignes : 27 → 38. `writeSlotStore.ts` (1 987 lignes) porte flux, jobs, options et arrivées ; F3 à F6 et F14 y passent. | mesure sur les deux révisions | defer, avant toute nouvelle fonction de génération |
| F18 | Imports de `store`/`utils` vers `components` : 4 → 13 ; un cycle de 4 fichiers ajouté (`OptionsBar`, `ScriptBlock`, `WriteSlot`, `ScriptSlot`). | graphe d'imports | defer |
| F19 | Miroirs Python/TypeScript : les attendus partagés n'ont ni `nextNode`, ni fin voulue, ni cible absente ; le chemin ancêtre n'en a pas. Rapporté. | `tests/fixtures/scene_slot_scopes.json`, `scene_list_aggregates.json` | fix now, avec F13 |
| F20 | `deferred-work.md` garde une soixantaine d'entrées ouvertes de l'epic, dont certaines périmées. | `deferred-work.md` | tri à faire |

### Vérification

| # | Constat | Source | Suite |
|---|---|---|---|
| F21 | La CI ne lance que les e2e auth et PWA : aucun parcours de la scène. | `.github/workflows/ci.yml:211`, `:274` | fix now |
| F22 | Trois parcours échouent à chaque essai (3 sur 3). Deux cliquent au centre de l'en-tête d'une carte, qui ouvre maintenant le titre ; le troisième attend l'ordre de TAB d'avant « Pourquoi ? ». Tests à mettre à jour, d'après lecture. | `scene-graph.spec.ts:375`, `:959`, `scene-keyboard.spec.ts:228` | fix now |
| F23 | Les tests du lot écrivent la `choice_key` à la main à chaque couche, client e2e compris : tous verts avec F1. | `sceneLotStore.test.ts`, `e2e/helpers/sceneLot.ts` | fix now : premier garde ajouté avec F1 |
| F24 | Quatre specs au moins visent le port 4243 en dur et échouent sur un autre port. | `author-profiles`, `gdd-fiches`, `settings`, `scene-context-drawer` | fix now |

### Écarts au texte de l'epic

| # | Constat | Suite |
|---|---|---|
| F25 | R2 dit « 2 lignes » et « titre seul » ; le produit montre plus de texte, sur décision du 2026-12-09 (README du design, § 15). | accept, texte à mettre à jour |
| F26 | R16 : tokens par réplique, mots et temps de lecture n'ouvrent aucun détail (`SceneStatusBar.tsx:256`, `:283`). Rapporté. | à trancher par l'auteur |

## Behavior verification

- App lancée depuis ce worktree, sans clé LLM (modèle factice, coût nul). Parcours scène, réglages, profils, fiches et emplacement : 73 tests, 63 verts au premier passage. Sept échecs venaient du port (F24) ; rejoués sur 4243, ces fichiers sont verts. Restent les trois de F22.
- Lot sans client factice : F1 reproduit. Avec le correctif, 2 répliques posées, reliées et À VALIDER, dans trois essais. Plusieurs autres essais, avec et sans correctif, n'ont pas pu lancer le lot (tiroir pas ouvert dans les premiers essais après démarrage), et la page a planté une fois : cause non établie.
- **Non exercé :** génération par un vrai modèle, vrai téléphone, production, et chacun de F2 à F12 dans l'app.

## Previous-retro follow-through

Rien à suivre : l'epic précédent (19) est abandonné, et ni lui ni l'epic 18 n'ont de rétrospective.

## Action items

Proposés, à exécuter par la boucle de développement normale.

| # | Action | Responsable |
|---|---|---|
| A1 | Livrer le correctif du lot (F1), puis relancer un lot en production | Amelia (dev), Marc pour la mise en production |
| A2 | Story « aucun texte payé perdu » : F2 à F9, un test par scénario | Amelia |
| A3 | Corriger l'historique après « SUITE » et compléter les attendus partagés (F13, F19) — **corrigé le 2026-12-23** | Amelia |
| A4 | Droits d'édition, notes d'intention du lot, renommage des options (F10, F12, F14) — **corrigé le 2026-12-23** | Amelia |
| A5 | Parcours de la scène en CI, trois tests remis à jour, port configurable (F21, F22, F24) — **fait le 2026-12-23** | Amelia |
| A6 | Un parcours de lot sur le vrai serveur avec le modèle factice (F23) — **fait** (`e2e/scene-paid-text.spec.ts`, joué par la CI) | Amelia |
| A7 | Mettre R2 à jour, trancher R16, trier `deferred-work.md` (F20, F25, F26) — **R2 et tri faits le 2026-12-23**  ; R16 alignée sur la maquette | Sofia, avec Marc |

**Leçon de processus :** quand une donnée traverse front et serveur, au moins un test doit parcourir les deux sans client factice. F1 est né dans un correctif de revue et tous les tests sont restés verts.

## Decision records

Proposé, non écrit, en attente de l'accord de Marc : « Le serveur n'écrit jamais le document d'un lot ; le front pose les résultats » (plan de 20.12, `3bc958490`).

## Acceptance verdict

**Accepted-with-open-items** le 2026-12-23, sur confirmation de Marc : A1 à A7 livrées (v1.14.4 à v1.14.6, PR #230, #232, #234, #236). Points ouverts : vrai téléphone, génération réelle sur le serveur de production, F11, F15 à F18, reports de `deferred-work.md`.

Verdict initial, le même jour : **rejected**, critères déclarés (« Done when », dérivé à la migration et jamais confirmé). Toutes les stories sont finies, mais R20 (remplir en lot puis revoir en série) ne fonctionne pas dans la version en production (F1). Les autres exigences ont une story terminée ; R2 et R16 s'écartent de leur texte.

Une fois A1 livré et vérifié, le verdict proposé est **accepted-with-open-items**, avec A2 à A7 suivis. Marc peut passer outre ce verdict.

## Open questions

- (tranché le 2026-12-23 : exigence corrigée) R16 : faut-il un détail pour les tokens, les mots et le temps de lecture, ou corriger l'exigence ?
- Des lots payés ont-ils été perdus en production depuis la v1.14.0 ? Les résultats restent sept jours dans le fichier des lots du serveur.
