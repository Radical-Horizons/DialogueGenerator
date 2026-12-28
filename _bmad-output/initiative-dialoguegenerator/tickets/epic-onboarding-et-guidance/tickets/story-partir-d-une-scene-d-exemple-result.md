---
title: "Partir d'une scène d'exemple"
ticket: 4
status: done
interactive: false
review: "medium"
baseline_revision: "dc2cd975f76222c85bb6fb7a746e11cb3529c48d"
---

# Partir d'une scène d'exemple : résultat

Un compte neuf trouve à l'Accueil « Le passeur du gué » : 11 répliques, 24 réponses, un test à quatre issues, 17 fins. Il l'ouvre, le joue, le copie. « Dupliquer la scène » fait la même copie sur toute scène que l'auteur peut modifier. Texte et approche approuvés par l'auteur le 2026-12-28, avec deux corrections (deltas de respect et d'influence, « scène » partout dans le menu), appliquées.

## Verification & AC Proof

| ID | Implémentation | Test exécuté | Résultat |
|----|----------------|--------------|----------|
| R4 Présence | `api/routers/unity_dialogues.py:84` (`sample`, hors de `dialogues` et `total`), `frontend/src/components/scene/shell/SceneHome.tsx:163` | `test_the_sample_is_beside_the_scenes` ; `SceneHome.sample.test.tsx` ; e2e auth « compte neuf », « invité » | Vert |
| R4 Première ouverture | `frontend/src/components/scene/shell/home/SampleScene.tsx` (`SampleHero`) | `SceneHome.sample.test.tsx` « aucune scène » ; e2e auth « compte neuf » | Vert |
| R4 Lecture seule | `services/dialogue_access.py:119` (`capabilities`, avant tout rôle), `refuse_sample_scene:38` | `test_the_sample_scene_refuses_every_write`, `test_everyone_reads_the_sample_and_none_may_write_it` ; `sampleSceneReadOnly.test.tsx`, `sampleSceneStore.test.ts` | Vert, administrateur et `DISABLE_AUTH=true` compris |
| R4 Jouable | `services/sample_scene/passeur-du-gue.json` | e2e scène « Jouer atteint chacune des fins ; chaque réponse a été testée » ; `test_the_sample_is_a_tree_with_a_four_way_test` | Vert, 17 fins sur 17 |
| R4 Copier | `services/scene_copy_service.py:153`, `POST /api/v1/documents/{id}/copy`, `frontend/src/hooks/useCopyScene.ts:24` | `test_the_sample_is_copied_written_and_exported` ; e2e auth « compte neuf » | Vert |
| R4 Dupliquer | mêmes fichiers ; `SceneSheetMenu.tsx`, menu de l'Accueil | `test_copy_title`, `test_copy_of_an_untitled_scene_takes_the_shown_name` ; e2e scène « Dupliquer la scène » avec une phrase encore non enregistrée | Vert |
| R4 Contenu de la copie | `services/scene_copy_service.py` | `test_copy_takes_dialogue_sheet_and_layouts` | Vert : dialogue, fiche, `nodes`, `nodesLR`, direction |
| R4 Histoire de la copie | idem | `test_copy_leaves_history_shares_and_visibility`, `test_usage_of_the_original_stays_with_it` | Vert |
| R4 Masquer, R4 Remettre | `frontend/src/store/sampleSceneStore.ts`, `SettingsAppearanceSection.tsx:720` | `sampleSceneStore.test.ts` ; `tests/api/test_user_settings.py` ; e2e scène « masqué : absent après rechargement… » | Vert, préférence du compte |
| R4 Invité | `useSampleSceneShown.ts`, `SampleScene.tsx`, `api/authz.py:122` | `test_copy_needs_an_account_and_the_right_to_write`, `test_a_guest_still_reads_no_closed_scene` ; e2e auth « invité » | Vert |
| Invariant : exclusions | `services/dialogue_listing_service.py:137`, `services/scene_files.py`, `can_list` | `test_batch_validation_denies_the_sample`, `test_routes_without_effect_leave_nothing`, `test_an_archive_cannot_create_the_sample` | Vert |
| Invariant : original intact | copie dans un fichier neuf | `test_writing_the_copy_leaves_the_original` ; e2e auth « l'exemple ne bouge pas » | Vert |
| Échec sans reste | `restored_on_failure` | `test_a_failure_leaves_no_half_scene`, `test_copies_launched_together_differ` | Vert |
| Garde : route nouvelle | `tests/api/test_sample_scene_inventory.py` | `test_every_route_that_carries_a_scene_is_listed`, `test_every_other_write_is_listed` | Vert, sous-dépendances comprises |

Suites complètes, après les correctifs de relecture :

| Commande | Résultat |
|---|---|
| `npm run test:premerge` | Vert : 5207 tests pytest (1 ignoré), 5405 tests Vitest (1 ignoré), ruff, mypy et ESLint à zéro |
| `npm --prefix frontend run typecheck` | 0 erreur |
| `npm run test:e2e:auth` | 14 sur 14 |
| `npm run test:e2e:scene` | 231 sur 232. Raté : `scene-help.spec.ts:219` (« Premiers pas », avec l'IA), bouton « Garder » encore affiché après 5 s. Rejoué 16 fois, dont 8 avec le processeur chargé : 16 verts. Cause non établie ; la scène du test est modifiable, donc aucune garde de lecture seule de cette story ne s'y applique |
| `npm run build` puis `npm run check:bundle` | Premier écran 338,1 Ko gzip, plafond 360 Ko |

Vue réelle (Playwright headless, vrai serveur au modèle factice) : Accueil vide et avec scènes, Couvertures et Liste, Script, Graphe, Jouer, menus, Réglages, tiroirs, téléphone à 375 px.

## Ce que la copie ne mélange pas

La copie garde les identifiants de répliques de l'original. Tout ce qui s'y rattache est rangé par scène : usage et coûts, discussions, options et textes sans place (clé scène + réplique), journal local (clé compte + scène). Vérifié par `test_usage_of_the_original_stays_with_it` et par la relecture des stores.

## Deltas de respect et d'influence

Respect et influence sont les jauges du PJ possédé envers l'Éthérée (GDD), pas la relation avec Orvan. Aucune réplique ni réponse n'a changé de texte.

| Réponse | Delta | Raison |
|---|---|---|
| *[Vous détachez sa barque sans rien demander.]* | respect −1 | Prendre le bien d'un tiers sans demander : le tiers est traité en moyen. Gardé. |
| *[Vous mettez la corde dans sa main et vous entrez dans l'eau.]* | respect +1 | L'Éthérée laisse Orvan libre et prend le risque elle-même. Ajouté. |
| « Alors j'attends l'aube. Et tu attends avec moi. » | influence −1 | Recul au dernier moment après avoir annoncé « Je passe ce soir ». Ajouté. |

Retirés, car ils ne disaient que la relation avec Orvan : respect +1 (« Qui as-tu perdu là-bas ? »), influence +1 (« Alors suis-moi, cette fois. »), influence +1 (« Garde l'argent. Tiens l'autre bout. »).

## Rulings

- Ruling: identifiant réservé `exemple-passeur-du-gue-7c1f4e2a`, à suffixe aléatoire ; un fichier du même nom dans le dossier des scènes est ignoré du listing et l'exemple est servi à sa place - aucune vraie scène ne peut porter ce nom par hasard - coût si faux : cette scène-là serait invisible.
- Ruling: la copie garde statuts, étiquettes et `contextGdd*` (repère « GDD modifié »), et retire consigne, historique de génération et coût de recherche - le premier groupe décrit le texte, le second l'appel payé - coût si faux : une ligne dans `_GENERATION_NODE_FIELDS`.
- Ruling: le droit de copier est le droit d'écrire l'original (sauf l'exemple, ouvert à tout compte) - le ticket dit « une scène qu'il peut modifier » - coût si faux : une condition à élargir.
- Ruling: le numéro d'une copie ne tient compte que des scènes visibles par le compte - il ne révèle pas les titres des autres - coût si faux : deux scènes de même titre.
- Ruling: l'extrait de la carte est la première parole de la scène, sans guillemets ni didascalie - une seule source, le texte de la scène - coût si faux : un champ à ajouter.
- Ruling: en lecture seule, Valider, Comparer et Versions restent actifs - ce sont des lectures - coût si faux : trois raisons d'inactivité à ajouter.

## Review

Niveau `medium` : deux relecteurs neufs (serveur et contrats ; interface et guides), couverture complète des deux lots, aucun défaut bloquant. Corrigés :

1. Texte payé d'un lot perdu si la session passe en invité pendant l'appel : la pose refuse maintenant en lecture seule, le texte est gardé sans place et le lot s'arrête (test ajouté).
2. « Masquer » laissait le focus sur la page, où ENTRÉE ouvrait une scène : il passe à la scène voisine, sinon à « Nouvelle scène » (deux tests).
3. Copie d'une scène sans titre : elle reprend le nom affiché, pas le nom de fichier (test ajouté).
4. L'inventaire ne voyait pas un identifiant reçu par une sous-dépendance (`GET …/graph/prompt`) : il les parcourt.
5. `docs/api/api-contracts-api.md` : route de copie, champ `sample`, droit de l'invité, action `dialogue.copied`.

Aussi corrigé en regardant l'app : « Pourquoi ? » et « Versions de la scène » parlaient d'une scène partagée ou d'une prochaine modification.

Écarté : `evaluate-dialogue-quality` reçoit des répliques sans nom de scène, le serveur ne peut donc pas y reconnaître l'exemple ; l'écran la rend inactive et l'inventaire le dit. Non traité, préexistant : la case « Marquer comme intentionnel » d'un cycle reste active en lecture seule (rien ne part au serveur, l'exemple n'a pas de cycle) ; noté dans `deferred-work.md`.
