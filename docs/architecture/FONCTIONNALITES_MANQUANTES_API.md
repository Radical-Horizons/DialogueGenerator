# Fonctionnalités manquantes dans l'API REST

Ce que l'ancienne interface desktop savait faire, ou que les premières spécifications prévoyaient, face aux routes d'aujourd'hui. Vérifié sur la table des routes de l'application le 2026-12-25. Détail des routes : [`docs/api/api-contracts-api.md`](../api/api-contracts-api.md) ; le code et `/api/docs` font foi.

## Couvert par l'API

| Fonctionnalité | Routes |
|---|---|
| Fiches par catégorie : personnages, lieux, objets, espèces, communautés | `GET /api/v1/context/characters`, `/locations`, `/items`, `/species`, `/communities`, et `/{name}` pour chacune ; écran Fiches : `GET /api/v1/gdd-fiches` |
| Fiches liées à une fiche | `POST /api/v1/context/suggestions` (relations du GDD, filtrées par les règles de contexte) |
| Régions et sous-lieux | `GET /api/v1/context/locations/scene/regions`, `GET /api/v1/context/locations/scene/sub-locations/{name}` |
| Dossier des dialogues Unity | `GET` et `PUT /api/v1/config/unity-dialogues-path` |
| Prompt système modifiable | `system_prompt_override` dans les requêtes de génération ; défaut : `GET /api/v1/config/default-system-prompt` |
| Protagonistes d'une scène | `context_selections.scene_protagonists`, `npc_speaker_id`, `player_character_id` |
| Réglages de génération | `narrative_tags`, `author_profile`, `max_choices`, `choices_mode`, `vocabulary_config`, `llm_model_identifier`, `reasoning_effort`, `max_completion_tokens` |
| Sortie structurée | Modèles Pydantic de `models/dialogue_structure/` ; voir [`STRUCTURED_OUTPUT_EXPLANATION.md`](../prompts/STRUCTURED_OUTPUT_EXPLANATION.md) |
| JSON Unity normalisé et validé | `services/json_renderer/unity_json_renderer.py`, `POST /api/v1/unity-dialogues/graph/validate-schema`, `GET /api/v1/dialogues/{document_id}/preview-export` |
| Systèmes de jeu : flags, conditions, effets (FR89 à FR94) | `GET /api/v1/mechanics/flags`, `GET /api/v1/mechanics/systems/integration`, `POST /api/v1/unity-dialogues/graph/validate` ; la partie simulée se calcule dans le front |

`temperature` n'est pas exposée : les modèles GPT-6 la refusent.

## Absent de l'API

| Fonctionnalité | État |
|---|---|
| Reprendre un autre dialogue comme contexte d'une génération | Retiré le 2026-12-24. `previous_dialogue_preview` reste accepté des vieux onglets et ignoré. La continuité d'une scène vient du chemin du graphe (`services/dialogue_path_context.py`) |
| Commit et push Git des dialogues générés | Prévu par [`Spécification technique.md`](../specifications/Spécification%20technique.md), jamais codé. Les scènes ont leurs versions et leurs sauvegardes (`/api/v1/documents/{document_id}/versions`, `/api/v1/scene-backups`) |
| Événements notables : une variante par combinaison d'états narratifs | Jamais codé ; l'idée est décrite plus bas |
| Statistiques lues dans le jeu Unity en cours (FR94) | `runtime_source.status` vaut toujours `disconnected` ; voir [`game-systems-integration.md`](../guides/game-systems-integration.md) |

## L'idée des « événements notables »

Pour qu'une scène réagisse à ce que le joueur a fait avant, chaque point de bascule du récit
(`decision_guilde_voleurs`, `issue_bataille_fort_dragon`) aurait plusieurs états. Chaque état porterait
une valeur courte pour le jeu et une description écrite pour le modèle : « Lors de l'assaut de la garde
sur le repaire, le joueur, pourtant membre de la guilde, a livré ses compagnons contre une promesse de
clémence. »

L'auteur choisirait les événements qui comptent pour la scène, et l'outil générerait une variante par
combinaison d'états, un appel au modèle chacune : trois états et deux états, six variantes.

À résoudre avant de s'y mettre : l'explosion du nombre de combinaisons, donc du coût ; la cohérence de
descriptions assemblées ; les événements qui dépendent les uns des autres.
