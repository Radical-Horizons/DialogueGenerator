---
title: "Story 20.27 lot C — réglages de génération dans Réglages, lus par les générations de la scène"
type: 'feature'
created: '2026-12-12'
status: 'done'
baseline_commit: '3f72cf192aea6d22d75be270c785e33eea6e100a'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Reglages.dc.html'
  - '{project-root}/.claude/rules/guest_first_auth.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Règles du jeu, prompt système, nombre de réponses et longueur maximale ne se règlent que sur la page Générer (que 20.11 retire), et aucune génération de la scène ne les lit : le graphe n'envoie ni `game_rules` ni `max_completion_tokens`, le prompt système n'y est jamais passé, et le nombre de réponses n'est qu'un champ local du panneau IA. Le lieu de la fiche part seul (`{lieu}`), jamais en région + sous-lieu. Enfin « réglages du budget » quitte la scène et perd les instructions tapées dans le panneau IA.

**Approach:** Un bloc « GÉNÉRATION DES SCÈNES » dans Réglages › Modèles et budget, qui s'enregistre seul, lu par la fonction unique des réglages du graphe (`graphGenerationSettings`, front) et le schéma commun `GraphGenerationSettings` (serveur) : generate-node, régénération, lot, estimate-cost/prompt-preview et expand-tree. Le serveur range le lieu de la fiche en région + sous-lieu. Le panneau IA garde son brouillon (instructions, cible, ouvert) à la sortie de scène.

## Boundaries & Constraints

**Always:**
- Quatre réglages : **règles du jeu** (texte), **prompt système** (texte ; vide = celui du serveur, `GET` du défaut affiché en aide), **nombre de réponses** (Libre, ou Plafonné à N, 0–8 ; 0 = réplique sans réponse), **longueur maximale** (tokens de la réponse : AUTO, ou 100 à `Defaults.MAX_COMPLETION_TOKENS`). « Rétablir » par champ texte.
- Enregistrement seul (modèle `BudgetSettings`) : texte 800 ms après la dernière frappe et au blur, choix au changement ; valeur invalide dite en place, sans envoi ; barre d'état ENREGISTREMENT… / ENREGISTRÉ · HH:MM / NON ENREGISTRÉ + raison. Stockage : préférence du compte (`/users/me/settings/generation`, clé `scene_generation`, file `queueUserSettingUpdate`) avec copie `localStorage`, comme `slop_detection`. Invité : rien de cela (écran déjà fermé).
- Une valeur passée par l'appel (champ « Nombre maximum de choix » du panneau IA) prime ; le champ du panneau part de la valeur des Réglages. Les `choices_mode: 'capped'` codés en dur de `NodeEditorPanel` et du lot sont retirés.
- Serveur : `game_rules`, `max_completion_tokens` et `system_prompt_override` rejoignent `GraphGenerationSettings` (`ExpandTreeRequest` en hérite). `game_rules` entre au prompt par `PromptInput` dans `GraphPromptContext.render_built` ; `system_prompt_override` remplace `default_system_prompt()` partout, estimate-cost compris ; `max_completion_tokens` fixe `llm_client.max_tokens` comme `unity_dialogue_orchestrator.py:302` et sert de réponse estimée dans le coût.
- Lieu : `resolve_and_enrich_graph_context` transforme `{lieu: X}` sans `sous_lieu` en `{lieu: région, sous_lieu: X}` quand X est un sous-lieu d'une région de scène (`get_scene_region_names` / `get_scene_sub_location_names`, première région trouvée) ; région ou lieu inconnu : inchangé. La fiche garde un seul lieu.
- Test d'inventaire comme 20.4 : Vitest (chaque requête de génération du graphe passe par `graphGenerationSettings`/`currentGraphGenerationSettings`) et pytest (les quatre réglages atteignent le prompt ou le client pour generate-node, régénération, lot, estimate-cost, expand-tree), sans appel LLM.
- Panneau IA : brouillon de session par dialogue (cible, issue, instructions, plafond, ouvert) ; quitter la scène panneau ouvert le rouvre au retour sur la même scène, avec le texte ; une génération réussie l'efface. Test rouge avant correctif.
- **Décision (2026-12-12) : la page Générer ne partage pas ces réglages** jusqu'à son retrait (20.11) : Réglages vaut pour les scènes, Générer garde ses propres contrôles.
- **Décision (2026-12-12) : règles du jeu par défaut = les quatre règles de la page Générer** (`defaultGameRules`), envoyées tant que l'auteur ne les change pas.
- Spec gardée entière (≈ 3 000 tokens, décision de l'auteur, 2026-12-12).

**Never:**
- Retirer ou modifier la page Générer et son tiroir (20.11). Changer les templates (ce qu'ils stockent ou appliquent).
- Région et sous-lieu en deux champs dans la fiche ; aucun champ de fiche ajouté.
- Aucun nouvel endpoint ; aucun `temperature` / `top_p`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Règles modifiées | frappe, pause 800 ms | préférence écrite une fois ; « + Réponse générée » : `game_rules` dans le prompt | échec → NON ENREGISTRÉ, saisie gardée |
| Plafond 3 | Plafonné, 3 | generate-node `max_choices: 3`, `choices_mode: capped` | N hors 0–8 → dit en place, aucun envoi |
| Longueur | 2000 | `max_tokens` du client = 2000, estimation sur 2000 | < 100 → dit en place |
| Prompt système vidé | champ vide | aucune surcharge envoyée (défaut serveur) | — |
| Lieu sous-lieu | fiche « La Forge », région « Les Fonderies » | `scene_location = {lieu: Les Fonderies, sous_lieu: La Forge}` | lieu inconnu → `{lieu: La Forge}` |
| Budget atteint | instructions tapées, clic « réglages du budget », retour | panneau rouvert, instructions intactes | — |

</frozen-after-approval>

## Code Map

- `frontend/src/utils/graphGenerationSettings.ts` -- point unique des réglages du graphe ; y ajouter `game_rules`, `system_prompt_override`, `max_choices`/`choices_mode`, `max_completion_tokens` lus dans le nouveau store. Appelants : `generationSlice.ts:309` (generate-node) et `:897` (régénération), `useBatchGenerateFromNodes.ts:431` (lot ; `:307` et `:430` `capped` à retirer), `AIGenerationPanel.tsx:323` (estimation), `NodeEditorPanel.tsx:752` (estimation ; `:546/642/668/709` `capped` à retirer), `useSceneReplyEstimate.ts:86`.
- `frontend/src/types/graph.ts:81-130` -- `GraphGenerationSettings`, `GenerateNodeRequest`, `EstimateCostRequest` ; `api/batchNodeGeneration.ts:71`.
- `frontend/src/utils/slopDetectionSettings.ts`, `hooks/useUserSettingsSync.ts` (`SettingKey`, `readLocalSetting`, `cacheServerSettings`, `migrateMissingSettings`, `clearForeignAccountLocalCaches`) -- modèle de persistance ; ajouter la clé `scene_generation`.
- `frontend/src/store/generationStore.ts:178` -- `defaultGameRules` à exporter (partagé, pas dupliqué) ; `hooks/useSystemPrompt.ts:26` -- défaut serveur (`configAPI.getDefaultSystemPrompt`).
- `frontend/src/components/settings/SettingsModelsSection.tsx` (+ `BudgetSettings.tsx` pour le motif, `SettingsBlock`, `settingsModel.ts` `settingsSaveLabel`, `SettingsPage.tsx` état remonté) -- nouveau bloc.
- `frontend/src/components/graph/AIGenerationPanel.tsx:68, 94, 202, 505, 726` -- instructions et plafond locaux ; `hooks/useGraphToolbar.ts:176-183` -- `showAIGenerationPanel` local, perdu au démontage ; `GraphEditor.tsx:730-768` -- montage du panneau.
- `frontend/src/__tests__/graphGeneration.contextInventory.test.ts` -- test d'inventaire 20.4 (lecture des sources par regex) : modèle du nouveau test.
- `api/schemas/graph_generation_settings.py` -- mixin ; `api/schemas/graph.py:76, 172, 501, 722` (retirer les `system_prompt_override` dupliqués) ; `api/schemas/batch_node_generation.py:31`.
- `services/graph_prompt_context.py:34-89, 122` -- `GraphPromptContext` + `build` : ajouter `game_rules` ; `MemoizedPromptContextFactory` (clé = kwargs, inchangé).
- `services/graph_node_orchestrator.py:248, 279, 355` -- renderer et choix du system prompt ; `services/dialogue_tree_expansion_service.py:246, 300` -- expand-tree (aucun appelant front).
- `api/routers/graph_cost.py:98-182, 230-264` -- prompt estimé, ignore aujourd'hui la surcharge (:165) ; `graph_generation.py:292`, `graph_node_history.py:300, 315` -- `apply_reasoning_effort` : poser `max_tokens` à côté ; `graph_expansion.py`.
- `api/routers/graph_router_helpers.py:24-60` -- `resolve_and_enrich_graph_context` : rangement région / sous-lieu.
- `tests/api/test_graph_scene_tone_profile.py` -- test d'inventaire serveur de 20.4 (prompt réel, LLM simulé, `estimate_tokens` capturé) : à copier.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/__tests__/AIGenerationPanel.draft.test.tsx` -- instructions tapées, démontage du graphe, remontage : rouge avant correctif.
- [x] `frontend/src/store/aiPanelDraftStore.ts` + `AIGenerationPanel.tsx`, `useGraphToolbar.ts` -- brouillon de session par dialogue.
- [x] `frontend/src/utils/sceneGenerationSettings.ts` (+ store) -- valeurs, validation, persistance, hydratation compte.
- [x] `useUserSettingsSync.ts` -- clé `scene_generation`.
- [x] `frontend/src/components/settings/SceneGenerationSettings.tsx` + `SettingsModelsSection.tsx` -- bloc, enregistrement seul, état remonté.
- [x] `graphGenerationSettings.ts`, `types/graph.ts`, appelants de la Code Map -- envoi des quatre réglages, `capped` codés en dur retirés, plafond du panneau initialisé.
- [x] `frontend/src/__tests__/graphGeneration.settingsInventory.test.ts` -- inventaire front.
- [x] Serveur : mixin, `graph_prompt_context.py`, `graph_node_orchestrator.py`, `dialogue_tree_expansion_service.py`, routers (`graph_cost`, `graph_generation`, `graph_node_history`, `graph_expansion`), `graph_router_helpers.py`.
- [x] `tests/api/test_graph_generation_settings.py` -- inventaire serveur (4 réglages × 5 voies) et lieu région/sous-lieu (sous-lieu, région, inconnu).
- [x] Tests : `SettingsPage.test.tsx` (matrice du bloc), `graphGenerationSettings` unitaire.
- [x] `e2e/settings.spec.ts` -- règles modifiées, relues par `GET /users/me/settings/generation`, restaurées en `finally`.
- [x] README § 13 (ligne page Générer : réglages LLM), `CLAUDE.md` (une ligne), `deferred-work.md` (retirer lot C et `userInstructions`), `sprint-status.yaml` → `done`.

**Acceptance Criteria:**
- Given des règles du jeu écrites dans Réglages, when l'auteur génère une suite dans une scène, then le prompt de l'estimation et celui de l'appel les contiennent.
- Given Réglages modifié dans un autre navigateur du même compte, when l'auteur se reconnecte, then les valeurs reviennent.

## Design Notes

Le lieu se range côté serveur pour qu'estimation, aperçu et génération voient la même chose sans appel de plus au front (la fiche garde un lieu ; `locateGeneratorPlace` fait déjà ce rangement pour les templates). Le brouillon du panneau vit en mémoire de session, pas dans le document : ce n'est pas du texte de la scène.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/__tests__/graphGeneration src/__tests__/AIGenerationPanel.draft.test.tsx src/components/settings src/components/graph/AIGenerationPanel src/utils/graphGenerationSettings --reporter=dot` -- vert
- `node scripts/getPythonPath.js -m pytest tests/api/test_graph_generation_settings.py tests/api/test_graph_scene_tone_profile.py tests/services/test_graph_prompt_context.py -q` -- vert
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur
- `npm run test:premerge` -- vert

**Manual checks (if no CLI):**
- Captures headless de `/reglages?section=modeles` (bloc GÉNÉRATION DES SCÈNES) à 1440 et 375 px.

## Implementation Notes

- Implémenté directement par la session (pas de sous-agent de step-03) : la story touchait serveur, store et UI d'un seul tenant, le contexte était déjà chargé.
- Région du lieu : ajoutée en extrait (`<nom_extrait>`) à `locations_excerpt`, à côté du sous-lieu, par `resolve_and_enrich_graph_context` ; aucun appel de plus côté front.
- Expand-tree n'a pas d'appelant front aujourd'hui : couvert côté serveur seulement (route + service).
- `max_completion_tokens` est la complétion estimée par `estimate-cost` (au lieu du forfait de 50 tokens) quand il est réglé.
- La régénération gagne `max_choices` / `choices_mode` (elle ignorait le plafond).
- Écart trouvé en route : les issues de test étaient toujours générées en mode libre ; `generate_nodes_for_choice_with_test` reçoit désormais le plafond (`_prompt_max_choices` dans l'orchestrateur).
- Enregistrement des réglages : `putUserSettingsNamespace` direct plutôt que `queueUserSettingUpdate`, pour que l'échec remonte en « NON ENREGISTRÉ » ; la copie locale est écrite avant l'envoi (saisie jamais perdue).
- `scene_generation` ajouté à `ALLOWED_USER_SETTING_KEYS` (sinon 422).
- Brouillon du panneau IA : store de session par dialogue (`openDialogueId`), restauré par `useGraphToolbar` au retour dans la scène, effacé à la génération réussie ; preuve rouge avant correctif (2 échecs) puis vert.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| 1 | blind, edge (×2) | Longueur maximale ignorée derrière `FallbackLLMClient` | high | patch | `apply_max_completion_tokens` sautait les clients sans `max_tokens` ; `FallbackLLMClient` n'en avait pas. Propriété ajoutée (clients créés et à venir), test sur un vrai `FallbackLLMClient`. |
| 2 | blind, edge, verif | Changement de compte : les réglages du compte précédent restent en mémoire | medium | patch | L'écouteur sortait sur `undefined`. Il relit la copie locale (vidée pour un autre compte) ; test `useUserSettingsSync`. |
| 3 | blind, edge | Formulaire figé à l'ouverture, la frappe suivante écrase la préférence arrivée ensuite | medium | patch | `useState` initial seulement. Effet qui suit le store sans frappe en attente ; test SettingsPage. |
| 4 | blind, edge | Un nombre invalide bloque l'enregistrement des textes | medium | patch | `settingsOf` rendait `{errors}` seul. Le champ invalide garde la valeur enregistrée, les textes partent ; test SettingsPage. |
| 5 | blind, edge | PUT concurrents arrivant dans le désordre | medium | patch | Rien ne chaînait les envois. `save` sérialisé par une promesse dans le store. |
| 6 | blind | Un brouillon par dialogue : ouvrir le panneau ailleurs efface le texte non envoyé de la première cible | low | defer | Comportement d'avant (le texte était perdu à toute fermeture) ; le lot couvre la sortie de scène. |
| 7 | blind | Brouillon sur une réplique supprimée jamais résolu | low | patch | Le retour anticipé ne marquait pas la restauration. Le brouillon se ferme ; test toolbar. |
| 8 | blind, edge, verif | Estimation et aperçu du tiroir non relancés quand les Réglages changent | medium | patch | Clé `useSceneRequestKey` sans réglages. Réglages ajoutés à la clé et passés à `graphGenerationSettings`. |
| 9 | blind | Expand-tree ne range pas le lieu en région + sous-lieu | medium | patch | `enrich_context_selections_for_scene` appelé directement. Helper partagé `place_scene_selections` ; test service. |
| 10 | blind | Longueur maximale prise pour réponse estimée : refus de budget sur grand plafond × lot | medium | defer | Même règle que la page Générer (`dialogues.py`) ; changer la règle d'estimation est un choix produit. |
| 11 | blind | Bornes dupliquées front/serveur, pas de `max_length` sur les textes | low | rejet | Aucun appelant ne diverge aujourd'hui ; le texte est celui de l'auteur. |
| 12 | blind, edge | Le nettoyage e2e laisse un objet `scene_generation` | low | rejet | L'API ne supprime pas de clé ; un objet par défaut est relu comme les défauts. |
| 13 | blind, verif | Critère « autre navigateur » et bascule de compte non testés | medium | patch | Deux tests `useUserSettingsSync` ajoutés. |
| 14 | blind | Suivi : `done` avant la revue | false | rejet | La revue a lieu avant tout commit ; le statut final suit step-05. |
| 15 | edge | Plafond du brouillon figé : au retour des Réglages, l'ancien plafond reste | medium | patch | `maxChoices` toujours stocké. Stocké seulement s'il est touché ; test panneau. |
| 16 | edge | Au montage, la scène quittée encore dans le store rouvre son panneau sur une autre | medium | patch | Aucun contrôle du dialogue demandé. Garde `sameDialogue(activeDialogueFilename, …)` ; test toolbar. |
| 17 | edge | Effet de suivi sans `dialogueKey` dans ses dépendances | low | rejet | Le panneau ne survit pas à un changement de dialogue sans démontage ; le garde 16 couvre la réouverture. |
| 18 | edge | Hydratation en vol écrase un enregistrement plus récent | low | rejet | Fenêtre de connexion seulement ; la parade ajouterait un séquencement. |
| 19 | edge | Prompt système blanc envoyé au START d'expand-tree | low | patch | `or None` ne voyait pas les blancs ; `strip()` ; test service. |
| 20 | edge | START d'expand-tree sans `reasoning_effort` | low | patch | Paramètre transmis au START ; tests route et service. |
| 21 | edge | Sélections vides : règles comptées à l'estimation, absentes de l'appel | low | rejet | Une scène a toujours ses PJ/PNJ en sélection ; chemin hérité. |
| 22 | edge | Région déjà rangée avec une autre casse : doublon | low | rejet | Doublon d'une fiche en extrait, sans effet visible. |
| 23 | verif | Plafond des issues d'une réponse testée non vérifié | medium | patch | Corps `choix-teste` ajouté à l'inventaire serveur. |
| 24 | verif | Requête de `generationSlice` (réglages, plafond d'appel) non vérifiée | medium | patch | `generationSlice.sceneSettings.test.ts`. |
| 25 | verif | Plafond initial du panneau et requête d'estimation non vérifiés | medium | patch | Test panneau (champ, badge, génération). |
| 26 | verif | `prompt-preview` : réponse estimée non vérifiée | medium | patch | Inventaire d'estimation paramétré sur `prompt-preview`. |
| 27 | verif | Dry-run d'expand-tree : coût avec longueur maximale non vérifié | low | defer | Disposition déposée : pas d'appelant front d'expand-tree. |
| 28 | blind | `_estimate_tree_cost_usd` répète la règle de `estimated_completion_tokens` | low | rejet | Types de requête différents ; aucune divergence nommée. |
