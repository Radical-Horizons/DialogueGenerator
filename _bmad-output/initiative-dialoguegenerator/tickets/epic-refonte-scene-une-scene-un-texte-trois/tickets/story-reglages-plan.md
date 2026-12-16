---
title: Story 20.27 lot C — réglages de génération dans Réglages, lus par les générations de la scène
type: feature
ticket: 27
created: '2026-12-12'
status: done
baseline_revision: 3f72cf192aea6d22d75be270c785e33eea6e100a
route: dispatch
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

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** retrouver chaque réglage à une place, **afin que** le retrait de la page Générer
et de la modale Options ne me fasse rien perdre. (README § 13, boards `Reglages`, `Etats`)

Ajoutée le 2026-11-28 (décision de l'auteur). Après 20.5 et 20.25 ; avant 20.11.

- **Given** Réglages (CTRL+, ou le classeur), **Then** les sections du board sont là — Apparence, Modèles et budget,
  Notion et GDD, Raccourcis, Compte —, chaque réglage s'applique et s'enregistre seul, sans bouton Enregistrer ;
  Apparence n'apparaît qu'avec 20.16 ; l'Administration reste inchangée, liée depuis Compte.
- **Given** les onglets actuels de la modale Options, **Then** chacun a sa place et la modale est retirée : Général
  (budget, organisation du prompt), Prompts, Usage IA et Logs → Modèles et budget ; Notion, Contexte, Métadonnées et
  Vocabulaire & Guides → Notion et GDD ; Raccourcis → Raccourcis (table unique `generalShortcuts.ts`) ; mot de passe et
  Déconnexion → Compte. Un test couvre chaque fonction déplacée.
- **Given** un « réglages du budget » (boards `Etats`, `Discussion`), **Then** il ouvre Modèles et budget, qui porte
  aussi le modèle par défaut.
- **Given** l'entrée « Profils d'auteur » du classeur, **Then** un écran dans la même coque gère les **voix**
  d'écriture (créer, modifier, supprimer, partagée ou privée) et les **templates** (renommer, modifier, partager,
  supprimer, versions et restauration, suggestions, essai A/B), avec les composants existants ; invité en lecture.
- **Given** les réglages de la page Générer sans autre destination, **Then** règles du jeu, prompt système, nombre de
  réponses (libre ou plafonné) et longueur maximale vont à Modèles et budget, et les générations de la scène les
  lisent (aujourd'hui celles du graphe ne les connaissent pas ; test d'inventaire comme en 20.4) ; région et sous-lieu
  vont au lieu de la fiche de scène.
- **Given** le README § 13, **Then** les lignes « Options, Admin » et « Profils d'auteur » sont couvertes, avec leur
  spec e2e.

### Tranche 3 — l’IA dans le texte (≈ 20 sessions)


## Prior builds

### spec-20-27a-reglages.md (archive-v6/implementation-artifacts/spec-20-27a-reglages.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Les réglages vivent dans la modale Options (9 onglets, bouton « Appliquer »), hors de la coque Scène et contraire au principe « tout s'enregistre seul ». 20.11 ne peut retirer la page Générer que si chaque réglage a sa place.

**Approach:** Un écran `/reglages?section=…` dans la coque du board `Reglages` (en-tête 48 px, colonne de 252 px, barre d'état 28 px), avec quatre sections : Modèles et budget, Notion et GDD, Raccourcis, Compte. Apparence arrive avec 20.16. Les composants des onglets y sont réutilisés, le quota s'enregistre seul, et la modale est retirée. Lots B (Profils d'auteur) et C (réglages de la page Générer) sont reportés (`deferred-work.md`).

## Boundaries & Constraints

**Always:**
- Répartition (README § 13) :
  - **Modèles et budget** : modèle par défaut (`llmStore`, celui de MODÈLE), budget, organisation du prompt et prévisualisation, Prompts, Usage IA, Logs.
  - **Notion et GDD** : Notion avec sa bannière de reprise, Contexte, Métadonnées, Vocabulaire & Guides, « Réinitialiser » (`resetToDefault`).
  - **Raccourcis** : la table `GENERAL_SHORTCUTS`.
  - **Compte** : identifiant, « Changer mon mot de passe », Déconnexion, et lien Administration pour l'admin actif.
- Aucun bouton Enregistrer ni Appliquer. Le quota s'enregistre 800 ms après la dernière frappe valide et au blur. Un quota invalide est dit en place, sans envoi. La barre d'état affiche « ENREGISTREMENT… », puis « ENREGISTRÉ · HH:MM » (mono), ou « NON ENREGISTRÉ » avec la raison.
- Entrées : CTRL+, (scène, page `/`, Fiches), lien « Réglages CTRL+, » du classeur et de la colonne Fiches, commande « Réglages » de la palette, bouton « Réglages » de l'en-tête de `/`. « réglages du budget » ouvre `section=modeles`.
- La section se lit dans l'URL ; une section absente ou inconnue renvoie à Modèles et budget. Fil d'Ariane « RÉGLAGES / Section ». Colonne gauche selon le board, sous-titres mono : le nom du modèle ; « n FICHES », ou « REPRISE » quand une sync Notion est reprenable.
- Sous 1024 px, les colonnes s'empilent comme Fiches. Cibles ≥ 24 px, ≥ 44 px sous 1024 px. Raccourcis en CTRL. Charte de la refonte : un seul bouton plein au plus, chiffres en mono.
- Invité : ni entrée, ni CTRL+, (comme aujourd'hui). Par l'URL, l'écran dit « Les réglages demandent un compte » avec Connexion ; Raccourcis reste lisible.

**Never:**
- Ni Apparence, ni Profils d'auteur, ni règles du jeu, prompt système, nombre de réponses ou longueur maximale (lots B et C, 20.16).
- Ne pas réécrire les panneaux réutilisés. Aucune fonction des 9 onglets ne disparaît.
- L'Administration ne change pas.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Quota valide | frappe `25`, pause 800 ms | `PUT` budget une fois, « ENREGISTRÉ · HH:MM » | échec API → « NON ENREGISTRÉ » + message, valeur gardée |
| Quota invalide | `-3` ou `0.001` | message en place, aucun envoi | — |
| Quota inchangé | blur sans modification | aucun envoi | — |
| Section inconnue | `/reglages?section=zz` | Modèles et budget | — |
| Budget atteint | clic « réglages du budget » | `/reglages?section=modeles` | — |

</frozen-after-approval>

## Code Map

- `frontend/src/components/generation/GenerationOptionsModal.tsx` -- source des onglets (`ContextTab`, `GeneralTab`, `ShortcutsTab`, `UsageTab`, `LogsTab`, bannière de reprise Notion, `handlePreview`, `handleDetectAll`) : à éclater dans les sections, puis à supprimer avec son test.
- `frontend/src/components/settings/BudgetSettings.tsx` -- `apply()` par ref : à remplacer par l'enregistrement seul, avec un callback d'état (`saving`/`saved`/`error`) remonté à l'écran.
- `frontend/src/components/fiches/GddFichesPage.tsx`, `FichesCategoryColumn.tsx`, `fichesStyles.ts` -- modèle de coque (en-tête, `SceneSearchButton`, `AccountMenu`, `ScenePalette`, empilement < 1024 px) ; ajouter le lien Réglages et CTRL+,.
- `frontend/src/components/layout/AccountMenu.tsx` -- logique de compte à reprendre (`ChangePasswordModal`, `logout`, Admin si `role === 'admin' && is_active`).
- `frontend/src/components/generation/ModelSelector.tsx` / `store/llmStore.ts` -- modèle par défaut (localStorage `llm-model`).
- `frontend/src/components/shared/generalShortcuts.ts` -- `ctrl+,` : « Ouvrir les réglages ».
- `frontend/src/components/scene/shell/SceneShell.tsx` -- état `settingsOpen` (:256), `openSettings` (:258, ferme d'abord le tiroir), palette (:504) et modale (:687) → `navigate`.
- `frontend/src/components/scene/shell/SceneBinder.tsx` -- bouton Réglages (:246) → `Link`.
- `frontend/src/components/layout/Header.tsx` (:75–126, :378–392, :481–486), `Dashboard.tsx` (:491, gestionnaire vide) -- modale et CTRL+, de la page `/`.
- `frontend/src/components/graph/AIGenerationPanel.tsx` (:72, :797, :863–874) -- « réglages du budget ».
- `frontend/src/components/generation/GddNotionSyncSection.tsx:276` -- texte « rouvrez Options ».
- `frontend/src/index.css:200` -- règle des onglets de la modale, à retirer si elle ne sert plus.
- `frontend/src/App.tsx` -- routes, sur le modèle de `/fiches`.
- Tests touchés : `SceneShell.test.tsx` (:92, :586, :617, :967, :1025, :1048), `AIGenerationPanel.budget.test.tsx` (:19, :86, :150), `GddFichesPage.test.tsx:270`, mocks nuls dans `Header.admin.test.tsx`, `Header.section-nav.test.tsx`, `disclosureArrow.test.tsx`. Aucune spec e2e n'ouvre Options.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/components/settings/settingsModel.ts` -- sections (id, libellé, slug d'URL), `settingsHref(section)`, `resolveSettingsSection` -- source unique des liens.
- [x] `frontend/src/components/settings/SettingsPage.tsx` (+ `SettingsSectionsColumn.tsx`, `SettingsModelsSection.tsx`, `SettingsNotionSection.tsx`, `SettingsShortcutsSection.tsx`, `SettingsAccountSection.tsx`) -- écran et sections à partir des composants de la modale ; CTRL+K et palette comme Fiches.
- [x] `frontend/src/components/settings/BudgetSettings.tsx` -- enregistrement seul, tests à jour.
- [x] `frontend/src/App.tsx` -- route `/reglages` sous `ProtectedRoute`.
- [x] `SceneShell.tsx`, `SceneBinder.tsx`, `Header.tsx`, `Dashboard.tsx`, `AIGenerationPanel.tsx`, `GddFichesPage.tsx`, `FichesCategoryColumn.tsx`, `generalShortcuts.ts`, `GddNotionSyncSection.tsx` -- entrées vers `/reglages`, modale retirée.
- [x] Supprimer `GenerationOptionsModal.tsx` et `GenerationOptionsModal.test.tsx` après avoir porté leurs 12 cas.
- [x] `frontend/src/components/settings/SettingsPage.test.tsx` -- un test par fonction déplacée : modèle, quota (les cas de la matrice), organisation, prévisualisation, Prompts, Usage, Logs, Notion et reprise, Contexte, Métadonnées, Vocabulaire, Réinitialiser, Raccourcis, mot de passe, Déconnexion, Admin seulement pour l'admin, section par URL, invité.
- [x] Mettre à jour les tests existants de la Code Map.
- [x] `e2e/settings.spec.ts` -- CTRL+, depuis une scène ouvre Réglages ; les quatre sections ; quota modifié, relu par `GET` et restauré dans `finally` ; « réglages du budget » n'est pas joué en e2e (Vitest).
- [x] `docs/design/refonte-scene/README.md` § 13 -- cocher « Options, Admin » avec `settings.spec.ts` ; `CLAUDE.md` -- une ligne sur `/reglages`.

**Acceptance Criteria:**
- Étant donné une scène ouverte, quand l'auteur presse CTRL+, ou clique Réglages dans le classeur, alors `/reglages` s'ouvre sur Modèles et budget, et « ‹ Toutes les scènes » revient à l'Accueil.
- Étant donné l'écran Réglages, quand l'auteur change le modèle par défaut, alors MODÈLE de la barre d'état de la scène affiche ce modèle.
- Étant donné le dépôt, quand on cherche `GenerationOptionsModal`, alors il n'apparaît plus nulle part.

## Design Notes

Notion et GDD et Modèles et budget empilent des blocs, chacun sous un titre mono séparé par un filet. Une grille 240 px plus contenu, comme le board Apparence, serrerait le sélecteur de champs. Le choix de section passe par l'URL (`setSearchParams`), sans état local, pour que F5 et le retour arrière fonctionnent.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/settings src/components/scene/shell src/components/graph/AIGenerationPanel.budget.test.tsx src/components/fiches src/components/layout --reporter=dot` -- expected : vert
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- expected : zéro erreur
- `npx playwright test e2e/settings.spec.ts` -- expected : vert
- `npm run test:premerge` -- expected : vert

**Manual checks (if no CLI):**
- Captures headless de `/reglages`, une par section, à 1440 et à 375 px, comparées au board `Reglages`.

## Review Triage Log

Revue du 2026-12-12 : trois couches (blind-hunter, edge-case-hunter, verification-gap), aucune boucle.

| # | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|
| 1 | Quitter la scène pour `/reglages` (CTRL+,, palette, classeur, « réglages du budget ») démonte `GraphEditor` sans enregistrer | high | `SceneShell.openSettings` = `navigate` seul ; aucun enregistrement au démontage en navigation interne (`useDialogueLoader` n'enregistre qu'au `pagehide`/`visibilitychange`) ; la modale gardait le graphe monté | patch |
| 2 | Pendant les 800 ms d'attente, la barre d'état dit ENREGISTRÉ | medium | `check()` n'émet rien pour une valeur valide modifiée ; `handleChange` arme le minuteur sans état | patch |
| 3 | Le flush au démontage et un PUT en vol après changement de section ne remontent jamais leur issue | medium | `.catch(() => {})` et garde `mountedRef` avant `onSaveStateChange` ; `SettingsPage` reste monté entre sections | patch |
| 4 | Deux PUT en vol peuvent se terminer dans le désordre | medium | `save()` ne garde que l'égalité de valeur ; la réponse la plus ancienne réécrit `savedQuotaRef` et l'état | patch |
| 5 | Un succès efface une erreur plus récente et dit ENREGISTRÉ pour une valeur qui n'est plus affichée | low | `setFieldError(null)` et `saved` sans comparer à la saisie courante | patch |
| 6 | Aucun test du renvoi au blur après échec | medium | gap filé (verification-gap) ; les tests d'échec passent par la seconde branche de `handleBlur` | patch |
| 7 | Aucun test de CTRL+, sur `/` (Header) | medium | gap filé ; `Header.admin.test` mocke `useKeyboardShortcuts` | patch |
| 8 | « plafond relevé » d'`AIGenerationPanel.budget.test` passe sans relecture du budget | medium | `reachedBudget` vaut `null` avant la résolution de `getBudget` | patch |
| 9 | Lien Réglages de l'en-tête de `/` conditionné à `handleGenerate`, CTRL+, non | low | `Header.tsx` : deux conditions pour la même entrée | patch |
| 10 | Deux liens `aria-current="page"` dans la colonne | low | lien du bas toujours `aria-current` | patch |
| 11 | Table des raccourcis en noms anglais bruts (ESCAPE, SHIFT+TAB) | low | `key.toUpperCase()` alors que l'ancien onglet formatait | patch |
| 12 | Restauration du quota de l'e2e non vérifiée | low | `request.put` sans `expect` dans `finally` | patch |
| 13 | `GenerationOptionsModal` encore cité comme composant vivant dans deux docs | low | `docs/design/refonte-ui-2026/README.md`, `docs/ui-refactoring-header-2025-01.md` ; l'historique `_bmad-output` reste tel quel | patch |
| 14 | Inventaire UI : nouveaux composants et flush au démontage absents | low | `ui-component-inventory-frontend.md` | patch |
| 15 | « réglages du budget » quitte la scène et perd les instructions tapées dans le panneau IA | medium | `userInstructions` est un état local d'`AIGenerationPanel` ; l'intention gelée fait naviguer ce lien | defer (lot C, qui reprend les réglages de génération) |
| 16 | Quitter la scène vers Fiches, Usage, Générer ou Éditer n'enregistre pas non plus avant de partir | maybe-false (high si vrai) | préexistant (`SceneShell` palette et liens) ; à établir : un brouillon modifié dans la fenêtre d'autosave survit-il à l'aller-retour ? | defer |
| 17 | Le serveur peut renvoyer un quota arrondi différent de la saisie | low | rien ne montre d'arrondi côté `/costs/budget` | rejeté |
| 18 | Course de deux « Détecter » (contexte et métadonnées) | low | double clic volontaire ; garde à ajouter, peu probable | rejeté |
| 19 | Table des raccourcis réduite à `GENERAL_SHORTCUTS` | false | sur `/reglages`, les raccourcis enregistrés sont ceux de l'écran lui-même ; la spec retient la table générale | rejeté |
| 20 | Charge de Prompts, Usage et Logs à chaque CTRL+, | low | choix tranché et accepté (Usage IA dans Modèles et budget) | rejeté |
| 21 | Pas de retour direct à la scène d'origine ni ÉCHAP | low | le board ne porte que « ‹ Toutes les scènes » | rejeté |
| 22 | Connexion depuis `/reglages` ne ramène pas aux réglages | low | invité arrivé par URL, rare ; `LoginForm` ne gère pas `from` | rejeté |
| 23 | Réinitialiser sans annulation ; message jamais effacé | low | comportement repris tel quel de la modale | rejeté |
| 24 | État d'erreur de validation resté dans la barre après changement de section | low | rare ; correction non directe | rejeté |
| 25 | Minuteurs réels dans `SettingsPage.test` (~3 s) | low | coût de temps seulement | rejeté |
| 26 | Quota de base > 9 998,63 dans l'e2e | low | base locale par défaut très inférieure | rejeté |
| 27 | Palette de `/reglages` sans saut de section | low | colonne et URL suffisent | rejeté |
| 28 | `settings.spec.ts` hors du chemin CI | low | choix CI préexistant (seuls auth et PWA y tournent) | rejeté |
| 29 | Avis de budget périmé si le panneau reste monté | false | la navigation démonte le panneau, qui relit le budget au montage | rejeté |

### spec-20-27b-profils-auteur.md (archive-v6/implementation-artifacts/spec-20-27b-profils-auteur.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Voix d'écriture et templates ne se gèrent que dans la page Générer (tiroir de réglages, onglet Templates), que 20.11 doit retirer ; modifier le texte ou le nom d'une voix enregistrée n'existe nulle part. Et quitter une scène autrement que par Réglages n'enregistre rien : prouvé par `useDialogueLoader.leaveScene.test.ts` (2 échecs avant correctif), une frappe dans la fenêtre d'autosave ou pendant un PUT en vol ne part jamais au serveur, et fermer l'onglet hors de la scène la perd (plus d'écouteur `pagehide`).

**Approach:** Un écran `/profils?section=voix|templates` dans la coque de Réglages (en-tête 48 px, colonne 252 px, barre d'état 28 px ; aucun board, README § 13 « non redessiné »). Voix : liste et éditeur qui s'enregistre seul. Templates : le catalogue de `PresetSelector` en mode gestion, avec ses fenêtres existantes. Quitter la scène : `useDialogueLoader` appelle au démontage `saveGraphBeforeLeaving`, qui attend d'abord le PUT en vol ; toute sortie (palette, liens, retour arrière) passe par là.

## Boundaries & Constraints

**Always:**
- Entrées : « Profils d'auteur » du classeur (entre Fiches du GDD et Usage et coûts, README § 4), commande de palette (scène, Fiches, Réglages, Profils), lien de la colonne « Autour des scènes » de Réglages et de Fiches. Section dans l'URL ; absente ou inconnue → Voix.
- **Voix** : trois groupes mono, MES VOIX, ÉQUIPE, VOIX FOURNIES. « Nouvelle voix » crée et ouvre l'éditeur : nom, texte de la voix, Partagée / Privée, Supprimer avec confirmation. Une voix fournie se lit et se duplique (« Dupliquer en voix »), sans s'éditer. Droits = serveur : qui voit une voix peut la modifier (`can_write == can_read`). Texte et nom s'enregistrent 800 ms après la dernière frappe et au blur (modèle `BudgetSettings`) ; barre d'état « ENREGISTREMENT… », « ENREGISTRÉ · HH:MM », « NON ENREGISTRÉ » avec la raison. Après chaque écriture, `useSceneProfileStore.getState().load()`.
- **Templates** : catalogue, filtres, statut partagé/privé, suppression confirmée, Suggestions, Essai A/B, édition (`TemplateEditorModal` : nom = renommer, instructions, configuration, versions et Restaurer). Ni « Appliquer », ni création (elle reste « fiche de scène ▾ › Enregistrer comme template »), ni « Remplacer par la config actuelle ».
- Invité : listes lisibles, aucun champ, aucun bouton d'écriture ni « Lancer » de l'essai A/B ; barre d'état « LECTURE SEULE · INVITÉ ».
- Sous 1024 px, colonnes empilées et cibles de 44 px ; charte de la refonte (un bouton plein au plus, chiffres en mono, raccourcis en CTRL).
- Quitter la scène : une seule voie, l'enregistrement au démontage du graphe ; une erreur reste dite par l'indicateur, on part quand même.
- **Décision (2026-12-12) : `TemplateEditorModal` s'enregistre seul** dès ce lot, aussi sur la page Générer : plus de bouton Enregistrer ni d'Annuler (seul « Fermer », qui enregistre ce qui reste). Nom et instructions 800 ms après la dernière frappe et au blur ; configuration, règles et Restaurer au changement. L'état s'affiche en mono dans la fenêtre (ENREGISTREMENT… / ENREGISTRÉ · HH:MM / NON ENREGISTRÉ + raison). Invité : la fenêtre le dit et n'a aucun champ éditable. Un nom vide est dit en place, sans envoi.
- Spec gardée entière (≈ 2 800 tokens) avec le correctif de départ de scène (décision de l'auteur, 2026-12-12).

**Never:**
- Lot C (règles du jeu, prompt système, nombre de réponses, longueur maximale, région, sous-lieu) ; retirer la page Générer ou son tiroir (20.11).
- Aucune taxonomie de templates nouvelle : la visibilité est un statut. Aucun changement serveur.
- Pas de garde d'enregistrement ajoutée lien par lien.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Voix modifiée | frappe dans le texte, pause 800 ms | `PUT` une fois, ENREGISTRÉ · HH:MM | échec → NON ENREGISTRÉ + message, saisie gardée, renvoi au blur |
| Nom vide | nom effacé | dit en place, aucun envoi | — |
| Voix fournie | clic « Dupliquer en voix » | `POST` d'une copie à moi, éditeur ouvert dessus | échec → message en place |
| Sortie pendant l'autosave | frappe puis CTRL+K › Fiches dans les 50 ms | `saveDialogue` appelé une fois au démontage | échec → indicateur, navigation faite |
| Sortie pendant un PUT | frappe pendant un PUT en vol, puis sortie | second `saveDialogue` après la fin du premier | délai d'attente dépassé → on enregistre quand même |

</frozen-after-approval>

## Code Map

- `frontend/src/hooks/useDialogueLoader.ts` -- autosave à 50 ms (:680), `pagehide`/`visibilitychange` (:500–529) ; ajouter l'effet de démontage.
- `frontend/src/store/utils/saveGraphBeforeLeaving.ts` -- attendre `isSaving` faux (même borne que `handleSave` :760, `API_TIMEOUTS.DOCUMENT_IO + 15 s`) avant la boucle.
- `frontend/src/hooks/useOpenSettings.ts` -- son `await` devient inutile : le garder comme simple navigation (une seule voie).
- `frontend/src/components/settings/` -- modèle de coque : `SettingsPage.tsx` (en-tête, palette, barre d'état), `SettingsSectionsColumn.tsx`, `settingsModel.ts` (`settingsSaveLabel`), `settingsStyles.ts`, `BudgetSettings.tsx` (enregistrement seul).
- `frontend/src/api/authorProfiles.ts` -- list / prebuilt / create / update (nom, contenu, visibilité) / delete. `relation` sur chaque voix.
- `frontend/src/store/sceneProfileStore.ts` -- `load()` à rappeler après écriture.
- `frontend/src/components/generation/AuthorProfilePanel.tsx` -- reste sur la page Générer (applique un texte, pas d'édition) ; s'en inspirer pour la liste et la migration localStorage (`migrateLocalAuthorProfiles`).
- `frontend/src/components/generation/PresetSelector.tsx` -- `readOnly` (:124), catalogue (:619), modales (:462–506), `buildSuggestionRequest` (:59, stores globaux, gardé) ; ajouter un mode gestion (sans Appliquer ni création, `getCurrentConfiguration` absent).
- `frontend/src/components/generation/TemplateEditorModal.tsx` -- `captureSnapshot` → `() => null` et bouton « Remplacer… » masqué (:425).
- `frontend/src/components/generation/TemplateABTestingModal.tsx` -- « ouvrir l'arbre » (:240) suppose le Dashboard : naviguer vers `/?section=graph` après chargement ; masquer le lancement pour l'invité.
- `frontend/src/components/scene/shell/SceneBinder.tsx` (:243), `SceneShell.tsx` (palette), `fiches/GddFichesPage.tsx` / `FichesCategoryColumn.tsx`, `App.tsx` -- entrées et route.
- Tests à étendre : `__tests__/PresetSelector.test.tsx`, `TemplateABTestingModal.test.tsx`, `SceneBinder`/`SceneShell` tests, `SettingsPage.test.tsx` (lien). E2E existants `e2e/templates-*.spec.ts` (page Générer, inchangés).

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/__tests__/useDialogueLoader.leaveScene.test.ts` -- preuve écrite, rouge avant correctif.
- [x] `saveGraphBeforeLeaving.ts`, `useDialogueLoader.ts`, `useOpenSettings.ts` -- attente du PUT en vol, enregistrement au démontage.
- [x] `frontend/src/components/profiles/profilesModel.ts` -- sections, `profilesHref`, `resolveProfilesSection`.
- [x] `frontend/src/components/profiles/ProfilesPage.tsx` (+ `ProfilesSectionsColumn.tsx`, `VoicesSection.tsx`, `VoiceEditor.tsx`, `TemplatesSection.tsx`) -- écran.
- [x] `TemplateEditorModal.tsx` (+ `__tests__/TemplateEditorModal.test.tsx`) -- enregistrement seul, état mono, invité ; le reste du modal inchangé.
- [x] `PresetSelector.tsx`, `TemplateABTestingModal.tsx` -- mode gestion, invité.
- [x] `App.tsx`, `SceneBinder.tsx`, `SceneShell.tsx`, `SettingsPage.tsx`, `SettingsSectionsColumn.tsx`, `GddFichesPage.tsx`, `FichesCategoryColumn.tsx` -- route et entrées.
- [x] `frontend/src/components/profiles/ProfilesPage.test.tsx`, `VoiceEditor.test.tsx` -- matrice voix, groupes, dupliquer, supprimer, statut, invité, section par URL, mode gestion des templates.
- [x] `e2e/author-profiles.spec.ts` -- classeur › Profils d'auteur ; voix créée, texte modifié relu par `GET`, passée privée, supprimée ; template renommé relu par `GET` puis restauré ; invité en lecture. Nettoyage en `finally`.
- [x] README § 13 (ligne « `/usage`, Profils d'auteur » : cocher la partie Profils), `CLAUDE.md` (une ligne), `docs/guides/templates-et-profils-auteur.md`, `deferred-work.md` (retirer le lot B et la perte au départ de scène).

**Acceptance Criteria:**
- Given une scène ouverte, when l'auteur clique « Profils d'auteur » du classeur, then `/profils` s'ouvre sur Voix et « ‹ Toutes les scènes » revient à l'Accueil.
- Given une voix modifiée sur l'écran, when l'auteur rouvre la fiche de scène, then le sélecteur de voix montre le nouveau nom.
- Given le texte d'une carte modifié, when l'auteur quitte la scène par CTRL+K › Fiches puis ferme l'onglet, then le fichier sur disque contient ce texte.

## Design Notes

Pourquoi au démontage et pas par lien : le store survit à la navigation, donc un aller-retour vers la même scène finit par enregistrer au remontage ; la perte vient d'une session qui se termine hors de la scène, ou d'un chargement d'une autre scène depuis un écran sans écouteur. Le démontage de `GraphEditor` est le seul point par lequel passent toutes les sorties.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/__tests__/useDialogueLoader src/components/profiles src/__tests__/PresetSelector.test.tsx src/components/generation src/components/scene/shell src/components/settings --reporter=dot` -- expected : vert
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- expected : zéro erreur
- `npx playwright test e2e/author-profiles.spec.ts e2e/settings.spec.ts` -- expected : vert
- `npm run test:premerge` -- expected : vert

**Manual checks (if no CLI):**
- Captures headless de `/profils` (Voix, Templates, invité) à 1440 et 375 px.

## Implementation Notes

- Poste partagé et chargé : le sous-agent d'implémentation n'a joué que des Vitest ciblés, lint et typecheck ; la session qui dispatche a joué l'e2e (`author-profiles`, `settings`, `templates-edit`, `templates-apply`, 8/8), le premerge et la preuve UI headless. Aucune fenêtre de navigateur, aucun processus tué.
- `e2e/templates-edit.spec.ts` et `templates-apply.spec.ts` cliquaient « Enregistrer comme template » (`template-save-as-btn`), retiré en 41755c2a9 : ils créent désormais le template par l'API. `templates-create.spec.ts`, qui ne teste que ce bouton, est reporté (`deferred-work.md`).

## Spec Change Log

- **2026-12-12 — aucune frappe perdue, onglet fermé compris** (demande de l'auteur, relayée par la session de boucle : « je n'ai jamais vu une perte d'info sur Notion parce que j'aurais fermé un onglet »). Constat prouvé par `frontend/src/__tests__/journalBeforeNetwork.test.ts`, rouge avant correctif : une frappe faite pendant un PUT en vol n'entrait au journal local (20.28) qu'au `saveDialogue` suivant, et une frappe dans la fenêtre d'autosave n'y entrait pas du tout ; onglet fermé ou navigateur tué, elle était perdue. Correctif : `frontend/src/store/graphJournalWriter.ts`, abonnement au store installé une fois dans `graphStore.ts`, copie au journal toute saisie non acquittée au plus `JOURNAL_WRITE_DELAY_MS` (150 ms) après la frappe, et aussitôt à `visibilitychange: hidden` / `pagehide` (écouteurs de module : valent aussi hors scène). Reprise inchangée : `JournalRecoveryBanner`. L'invariant « rien dans `markDirty` » tient (l'écrivain vit hors du store) ; celui d'« une écriture par `saveDialogue` » devient « une écriture coalescée par délai, plus celle du départ de PUT, jamais deux fois le même instantané » (`isJournaled` dans `utils/graphJournal.ts`). Le test d'inventaire `journalRecovery.test.ts` reste vert sans modification. Rejeté : un PUT `keepalive` de plus au `pagehide` (64 Ko, non garanti), déjà tenté par `useDialogueLoader` et qui ne couvre ni le navigateur tué ni le PUT en vol. Reste hors de portée : un navigateur tué moins de 150 ms après la dernière frappe.
- **2026-12-12 — versions d'un template regroupées par séance** (triage n° 2, `intent_gap` resté sans réponse ; tranché ici parce que l'enregistrement automatique, décidé par l'auteur, rendait l'historique inutilisable). Lève pour ce seul point « Aucun changement serveur » : `TemplateService._archive_version` n'archive plus si la dernière version a moins de `VERSION_COALESCE_SECONDS` (10 min) ; une restauration s'archive toujours. Test : `tests/api/test_templates_crud.py::test_template_versions_one_per_writing_session`.

## Review Triage Log

Revue du 2026-12-12 : trois couches (blind-hunter, edge-case-hunter, verification-gap), plus l'e2e joué localement. Itération 1.

| # | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|
| 1 | La liste des versions (et l'historique) de `TemplateEditorModal` n'est relue qu'à l'ouverture : après un enregistrement automatique, pas de « Restaurer » | high | `useEffect` d'ouverture seul appelle `listTemplateVersionsApi` ; e2e `author-profiles.spec.ts:124` en échec (aucun `template-version-restore-*`) | patch |
| 2 | Chaque PUT automatique archive une version (plafond 10) : quelques pauses de frappe évincent les versions utiles | medium | `TemplateService.update_template` appelle `_archive_version` à chaque mise à jour ; la correction (regrouper côté serveur) touche le serveur, exclu par « Aucun changement serveur » | intent_gap → résolu (Spec Change Log) |
| 3 | `handleRestore` ignore un PUT en vol ou en file : le serveur peut garder la saisie, `savedKeyRef` est réécrit avec l'ancien brouillon | medium | minuteur seul coupé ; `finally` de l'envoi en vol réécrit la clé enregistrée | patch |
| 4 | « Fermer » / ÉCHAP / fond avec un nom vide referme et jette description et instructions ; un échec après fermeture n'est dit nulle part | medium | `handleClose` ferme sans attendre ; `saveState` démonté ; l'ancien `handleSubmit` affichait un toast | patch |
| 5 | Démontage du graphe : la voie de sortie ne partage pas les gardes de l'autosave (génération en cours, suppression en cours, graphe vide non modifié) ; des nœuds générés après la sortie restent non enregistrés | medium | `saveGraphOnUnmount` ne lit que `hasUnsavedChanges`/`isSaving` ; `isGenerating` continue dans `generationSlice` après démontage | patch |
| 6 | Un échec de l'enregistrement de sortie n'est dit que dans la console | medium | `.catch` → `console.warn` ; l'indicateur de la scène est démonté | patch |
| 7 | Contrôle d'entrée de `saveGraphOnUnmount` avant la microtâche : un formulaire enfant qui se vide à son démontage arrive trop tard | low | React démonte les effets passifs du parent avant l'enfant ; correction = déplacer le contrôle après la microtâche | patch |
| 8 | Preuve de sortie mince : un seul appel après le PUT en vol non vérifié, `pagehide` inutile ; pas de cas store propre, scène changée, délai dépassé | medium | `useDialogueLoader.leaveScene.test.ts` ; aucun test de `IN_FLIGHT_SAVE_WAIT_MS` | patch |
| 9 | `VoiceEditor` : supprimer pendant un PUT en vol/en file renvoie un PUT sur la voix supprimée ; double clic = deux DELETE | medium | `handleDelete` coupe le minuteur seulement ; pas de garde « en cours » | patch |
| 10 | Statut Partagée/Privée affiché avant la réponse, jamais rétabli en cas d'échec | medium | `changeVisibility` pose la radio, le `catch` de `save` ne la remet pas | patch |
| 11 | `VoiceEditor` au démontage n'enregistre que si le minuteur court : après un échec, changer de voix perd la saisie | medium | effet de démontage conditionné à `timerRef` | patch |
| 12 | Trois façons de reconnaître l'invité (écran vs fenêtres) ; `user` nul → fenêtres modifiables, écran en lecture | low | `ProfilesPage` vs `role === 'guest'` dans `TemplateEditorModal`/`TemplateABTestingModal` | patch |
| 13 | Barre d'état de Templates : garde l'état de la dernière voix | low | seul `VoicesSection` remonte `onSaveStateChange` ; rien ne remet à zéro au changement de section | patch |
| 14 | Sous-titre « n TEMPLATES » absent tant que Templates n'a pas été visité ; « 0 VOIX » après un chargement en échec | low | `templateStore` chargé par `PresetSelector` seul ; `status === 'error'` non lu | patch |
| 15 | Texte de voix > 20 000 caractères : 422 à chaque envoi | low | `AUTHOR_PROFILE_CONTENT_MAX_LENGTH = 20000` ; correction directe `maxLength` | patch |
| 16 | `justCreatedId` jamais remis à nul : resélectionner la voix sélectionne tout son nom | low | `VoicesSection` ; correction directe | patch |
| 17 | « Ouvrir dans le graphe » depuis `/profils`, sauvegarde au démontage de `TemplateEditorModal`, commande de palette Profils des Réglages : non testés | medium | aucun test ne passe `onAbGraphOpened` ni `AB_TREE_HREF` ; aucun `unmount` dans `TemplateEditorModal.test.tsx` ; `SettingsPage.test` ne lit pas la palette | patch |
| 18 | e2e : relecture d'une voix privée par la liste (filtrée par relation pour l'admin fictif) ; Restaurer par `.first()` ; `afterEach` supprime un document jamais créé | low | `list_visible` filtre ; `GET /author-profiles/{id}` lit pour l'admin | patch |
| 19 | Commentaire faux : « `saveDialogue` refuse de partir pendant un autre » | low | `persistenceSlice` met les envois en file (`saveQueue`) | patch |
| 20 | Entrée `deferred-work.md` sur `userInstructions` : « le graphe est enregistré avant de partir » n'est plus exact | low | la sortie enregistre au démontage | patch |
| 21 | `test-tiers.md` ne liste pas `author-profiles.spec.ts` (@smoke) ; fait « Autosave du graphe » de `CLAUDE.md` muet sur le démontage | low | fichiers de contexte agent | defer → corrigé ensuite (liste @smoke complétée, fait CLAUDE.md ajouté) |
| 22 | Logique d'enregistrement seul écrite deux fois (`VoiceEditor`, `TemplateEditorModal`) | low | dette de conception ; refactor en hook non trivial | rejeté |
| 23 | « Ouvrir dans le graphe » remplace le store sans enregistrer une sortie encore en attente | low | fenêtre de quelques secondes, comportement préexistant de `loadDialogueFromRawJson` | rejeté |
| 24 | Scène remplacée pendant l'attente du PUT en vol : la sortie abandonne | low | le chargement suivant passe par `saveBeforeLeaving` ; seul `loadDialogueFromRawJson` y échappe (#23) | rejeté |
| 25 | Fermer l'onglet pendant l'attente du PUT en vol perd la frappe | low | même limite que dans la scène (`keepalive` ne part qu'au `pagehide`, en file derrière le PUT) ; fenêtre = durée d'un PUT | rejeté |
| 26 | Suggestions en mode gestion lisent l'état global de génération et de contexte | false | ce contexte est global à l'app (tiroir Contexte, CLAUDE.md « panneau de contexte global »), pas propre à la page Générer | rejeté |
| 27 | Nom d'une voix fournie > 112 caractères : la copie dépasse 120 | low | noms fournis courts (`config/author_profile_templates.json`) | rejeté |
| 28 | Rechargement des voix sans numéro de séquence | low | bascule invité pendant un chargement : improbable ; correction = garde supplémentaire | rejeté |
| 29 | « génèrera » | false | orthographe rectifiée de 1990, admise | rejeté |
| 30 | La spec nomme `saveGraphBeforeLeaving` au démontage, le code `saveGraphOnUnmount` | low | correction = éditer la spec | rejeté |
