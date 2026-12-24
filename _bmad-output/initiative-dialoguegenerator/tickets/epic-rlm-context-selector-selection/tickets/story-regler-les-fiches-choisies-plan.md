---
title: 'Régler les fiches choisies'
type: feature
ticket: '5'
created: '2026-12-24'
status: built
baseline_revision: '2b3769e633bd2e8cedef8010ea70620046538355'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Contexte.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
  - _bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-regler-les-fiches-choisies.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/field_classification.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R1

**Problem:** L'auteur subit le choix de la recherche : il ne peut ni envoyer une fiche entière, ni protéger une bonne fiche d'une relance, ni refuser une mauvaise. De plus, l'extrait habituel de 29 personnages sur 87 oublie leur registre de langage, rangé sous un nom de section que le code ne connaît pas.

**Approach:** Corriger d'abord l'extrait (commit séparé). Puis garder dans la fiche de scène trois choix de l'auteur : fiches en COMPLET, gardées, écartées. Ils s'appliquent à l'envoi et à la relance, sans appel au modèle.

**Décisions**

- **COMPLET** se règle sous une recherche ou sur une fiche gardée. Les sections de la recherche restent en mémoire pour le retour. Un flag, toujours entier, n'a pas de bouton. La région du lieu a le sien.
- **Fiche liée affichée COMPLET depuis la première recherche** (ajoutée à la main comprise) : reste COMPLET après une relance.
- **Garder** fige les sections et la raison. Cliquer « GARDÉE » ne garde plus : la fiche reste jusqu'à la recherche suivante ; sans recherche, elle part aussitôt.
- **Écarter** retire aussi « garder » et COMPLET. L'action s'appelle « écarter » ; « retirer » reste pour les fiches de l'auteur.
- **Effacer** oublie COMPLET, sauf sur les fiches gardées.
- **Bilan** : fiches ajoutées et parties depuis la recherche précédente, hors fiches gardées, écartées ou devenues fiches de l'auteur. Pas de bilan après un effacement.
- **Fiches gardées sans recherche** : le reste du contexte suit les règles d'une scène sans recherche (personnage tiré au hasard et dialogue précédent compris). Une fiche seulement écartée ne change donc rien à ce contexte, tirage compris.

## Boundaries & Constraints

**Always:** Une scène sans recherche ni fiche gardée envoie le même contexte qu'avant l'epic, **à la correction du registre de langage près**. PNJ, PJ, lieu et région ne s'écartent pas. Une fiche n'est jamais gardée et écartée à la fois. Régler, garder, écarter, remettre n'appellent jamais le modèle. Ces choix valent pour une scène, s'enregistrent avec sa fiche et n'entrent jamais dans l'export. « Effacer » rend le contexte d'une scène sans recherche, plus les fiches gardées. Écran conforme au board `Contexte` (`relance`, `efface`).

**Never:** Péremption de la recherche et fiches introuvables (15.6). Ajout à la main d'un flag ou d'une règle jamais proposés. Exemples de dialogues dans l'extrait, ou autre section oubliée : signaler, ne pas corriger. Appel LLM facturé.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R1 | Registre | 29 fiches en `registre_de_langage` | Même libellé, troncature et condition que l'autre nom ; 58 autres fiches et autres types identiques | — |
| R1 | Fiche entière | PNJ, PJ, lieu, région, fiche choisie en COMPLET ; relance ; retour | Entière ; toujours entière ; sections de la dernière recherche | — |
| R1 | Garder | Fiche gardée, le modèle ne la choisit plus | Présente, mêmes sections, même raison, « GARDÉE » | Retirée du GDD : omise |
| R1 | Garder une règle | Règle du jeu gardée, recherche effacée | Toujours dans le prompt | — |
| R1 | Écarter | Fiche que le modèle citerait encore | Absente de la sélection et du prompt, sous « ÉCARTÉES · n » | Écartée pendant une recherche : retirée à la pose |
| R1 | Remettre | Fiche écartée | Gardée, avec ses sections, sans appel | — |
| R1 | Conflit | Écartée ajoutée à la main ou devenue PNJ, PJ, lieu ; relance | Quitte ÉCARTÉES ; recherche acceptée, sans 422 | — |
| R1 | Différence | Deux fiches en plus, une en moins | Les trois noms affichés | Aucun écart : « Aucune fiche ajoutée ni partie. » |
| R1 | Effacer | Une gardée, une écartée | Contexte sans recherche plus la gardée ; ÉCARTÉES reste | — |
| R1 | Persistance | Garder, écarter, recharger | Mêmes choix | — |
| R1 | Droits | Invité, lecteur | Aucun geste ; listes en lecture | `updateScene` refuse |

</frozen-after-approval>

## Code Map

**Registre**
- `context_config.json:26`, `services/context_organizer.py:71` -- ne connaissent que `registre_de_langage_du_personnage` ; ajouter une entrée jumelle. `fallback_path` ne suffit pas : l'extrait JSON (`ContextFieldManager.get_field_config_for_mode`) l'ignore
- `services/gdd_context_precompile.py:31` -- `SCHEMA_VERSION` 4 → 5
- `_bmad-output/initiative-dialoguegenerator/deferred-work.md` -- entrée « L'extrait habituel d'un personnage oublie son registre » à retirer

**Serveur**
- `api/schemas/context_selection.py` -- `GddSearch`, `SelectedElement`
- `services/scene_search_context.py` -- `merge_scene_search`, `build_scene_context` : seul endroit de la fusion
- Lecteurs de `gdd_search is None` -- `services/scene_dramatis.py:271`, `services/dialogue_tree_expansion_service.py:257`, `services/lore_contradiction_validator.py:449`, `api/routers/graph_cost.py:189,513`
- `services/graph_prompt_preview.py:219` -- `fiche_id` seulement sur les fiches choisies
- `services/selected_context_service.py` (`_settle_excerpts`) -- où nommer chaque fiche
- `api/routers/context_select.py` -- accepte déjà `hints` et `exclude` par id, flags compris : contrat inchangé

**Front**
- `utils/sceneSheet.ts` (`buildSceneGeneration`, `addMentionedEntry`), `utils/sceneSearch.ts`, `utils/sceneSearchRequest.ts`, `types/sceneSearch.ts`
- `store/slices/sceneSlice.ts` (`updateScene`) -- seul écrivain de la fiche, refuse déjà invité et lecteur
- `store/sceneSearchStore.ts` -- `start`, `poseReceived`, `erase`
- `components/scene/shell/SceneContextSections.tsx`, `SceneContextSearch.tsx`, `SceneContextTools.tsx`, `ChosenFicheReason.tsx`, `sceneContextSources.ts` ; `SceneContextLine.tsx:31`, `hooks/useSceneReplyEstimate.ts:42` -- comptes

**Tests à étendre** -- `tests/api/test_scene_search_inventory.py`, `test_select_context.py`, `tests/services/test_scene_search_context.py`, `tests/fixtures/scene_search.py`, `graphGeneration.contextInventory.test.ts`, `sceneSearch.test.ts`, `SceneContextSearch.test.tsx`, `SceneContextDrawer.test.tsx`, `e2e/scene-context-search.spec.ts`

## Tasks & Acceptance

**Execution:**
- [x] Hors dépôt -- relever extraits du vrai GDD et prompts de vraies scènes avant tout code, sans modèle -- base de comparaison
- [x] Registre : les quatre fichiers ci-dessus et `tests/services/test_character_language_register.py` -- deux noms couverts ; preuve sur le vrai GDD (29 changées, reste identique, hausse en tokens) ; **commit séparé**
- [x] `context_selection.py`, `scene_search_context.py`, lecteurs de `gdd_search is None` -- fiches entières par id, gardées sans recherche
- [x] `selected_context_service.py`, `graph_prompt_preview.py` -- nom affichable, `fiche_id` sur toute ligne sous recherche
- [x] `test_scene_search_inventory.py` -- chaque route avec fiche gardée (avec et sans recherche), écartée, COMPLET ; puis comparer les prompts sans recherche avant l'interface
- [x] `types/sceneSearch.ts`, `utils/sceneFicheChoices.ts` (nouveau, fonctions pures), `sceneSlice.ts`, `sceneSheet.ts`, `sceneSearchRequest.ts`, `sceneSearchStore.ts` -- choix, nettoyage, relance, bilan
- [x] Tiroir -- boutons de mode, garder, écarter, ÉCARTÉES, bilan, droits ; suggestions sans les écartées
- [x] Vitest par ligne de la matrice ; `e2e/scene-context-search.spec.ts` : COMPLET, garder, écarter, relancer, recharger, effacer, remettre
- [x] `docs/api/api-contracts-api.md`, `CLAUDE.md`, `.claude/rules/field_classification.md`

**Acceptance Criteria:**
- R1: WHILE une fiche est gardée ou en COMPLET, « Voir le prompt complet » shall montrer le contexte de la génération suivante.
- R1: WHILE des fiches sont gardées sans recherche, le tiroir shall les titrer « GARDÉES · n » et laisser OPTIMISER actif.

## Implementation Notes

- **Registre fait** (commit `95b691137`) : sur le vrai GDD, 29 extraits de personnages changés (47 à 303 tokens de plus, 108 en moyenne pour 707), 58 personnages et 246 fiches des autres types identiques. Ne plus y toucher.
- **Comparer les prompts sans recherche** (14 routes et le contrôle du lore, 4 vraies scènes, sans modèle, ~1 min 30) : `bash tmp/snap.sh <dossier de sortie>`, puis `.venv/Scripts/python.exe tmp/compare.py C:/Users/ecali/AppData/Local/Temp/claude/s/147335326866/scratchpad/registre <dossier de sortie>`. Attendu après la partie serveur, avant l'interface : 60 / 60 identiques. Ne jamais écrire dans `registre`.
- Dépendances installées dans le worktree (`.venv`, `node_modules`). Ni commit, ni push, ni changement de statut du plan pendant l'implémentation.

## Plan Change Log

## Review Triage Log

| # | Constat (relecture `quick`, 2026-12-24) | Verdict | Suite | Preuve |
|---|---|---|---|---|
| 1 | « Ne plus garder » pendant une recherche : la fiche disparaît quoi que rende le modèle | medium | patch | `_hints` rend toujours `hint_explicit` pour un id gardé au lancement ; `withNewSearch` ne le filtre plus et `merge_scene_search` n'envoie pas une imposée absente de la scène |
| 2 | COMPLET reste dans `gddFull` après le retrait ou l'ajout à la main d'une fiche | medium | patch | Sans recherche l'aperçu n'a pas de `fiche_id` : `linkedMode` ne nettoie rien ; `removeLinkedEntry` non plus, et l'id repart à la recherche suivante |
| 3 | Fiche gardée ou écartée devenue la région du lieu | medium | patch | `heldByAuthor` ignore la région ; la branche `added_region` force l'extrait et la boucle `full_ids` est sautée sans recherche ; ÉCARTÉES nomme une fiche envoyée |
| 4 | Contrôle du lore : garder une fiche fait lire les autres en extrait | medium | patch | Sans la clé, `element_modes=None` vaut fiches entières ; avec des gardées seules, les modes de la scène s'appliquent |
| 5 | OPTIMISER ne compte pas les fiches gardées | medium | patch | `compute_context_selection_token_metrics` lit `to_service_dict()`, sans `gdd_search` : « budget respecté » peut être faux |
| 6 | `CLAUDE.md` décrit encore le registre manquant et la région toujours en extrait | medium | patch | Phrases rendues fausses par cette story ; `CLAUDE.md` est dans ses tâches |
| 7 | Le bilan peut nommer la région tant que l'aperçu n'est pas arrivé | low | rejeté | Seulement le temps du premier aperçu ou s'il échoue ; masquer le bilan dans ce cas cacherait plus qu'il ne corrige |

## Design Notes

Dans la fiche de scène, à côté de `gddSearch` ; une fiche vit à un seul endroit, `gddSearch.elements`, `gddKept` ou `gddDropped` :

```ts
gddKept?: ElementsByType<SelectedElement & { reasonLabel: string }>
gddDropped?: ElementsByType<SelectedElement & { reasonLabel: string }>
gddFull?: string[]            // ids de page
gddSearch.changes?: { added: string[]; removed: string[] }
```

Envoi : `gdd_search = { selected_elements: recherche + gardées, full_ids, searched }`. `searched: false` (défaut `true`) = gardées seules ; clé absente s'il n'y a ni recherche ni gardée.

- **Raison figée en texte** : `chosenReason` dépend du brief et des autres fiches, qui changent.
- **Relance** : `hints` = fiches de l'auteur + ids gardés ; `exclude` = ids écartés. À la pose, les gardées revenues imposées et les écartées sortent du résultat.
- **Nettoyage** dans `updateScene` : une fiche devenue PNJ, PJ, lieu ou liée quitte `gddKept` et `gddDropped` (par id, sinon type et nom). Un seul endroit couvre tous les gestes, relectures comprises.
- **`full_ids` plutôt que `mode: full`** : `merge_scene_search` force la région en extrait et ne saurait distinguer le choix du modèle de celui de l'auteur.
- **Expansion** : ses enfants perdent les fiches sans recherche (défaut connu) ; avec une fiche gardée, ils prennent le chemin de la recherche.

**Exécution** : clés `OPENAI_API_KEY` et `MISTRAL_API_KEY` vidées pour tout serveur ; `.env` jamais lu ; aucune fenêtre de navigateur ; pas de jonction, de `git stash` ni d'arrêt d'un processus étranger ; e2e sur 4343 et 3300.

## Verification

**Commands:**
- `npm run test:premerge` -- expected: vert
- `npm --prefix frontend run typecheck` -- expected: zéro erreur
- `npm run test:e2e:scene -- e2e/scene-context-search.spec.ts e2e/scene-context-drawer.spec.ts` -- expected: vert

**Manual checks (if no CLI):**
- App sans LLM, Playwright headless : tiroir après relance et après effacement, comparés au board.
