---
description: FR94 game systems — tests, Effort, Réputation, vue Jouer, diagnostics
paths:
  - "services/game_systems_*.py"
  - "frontend/src/utils/skillChecks.ts"
  - "frontend/src/utils/effortPreview.ts"
  - "frontend/src/utils/visibilityConditions.ts"
  - "frontend/src/utils/choiceEffects.ts"
  - "frontend/src/components/**/GameSystemsIntegrationPanel.tsx"
---
- **Source de vérité** : l'évaluation (test, effort, réputation) vit dans le front seul, `frontend/src/utils/{skillChecks,effortPreview,visibilityConditions,choiceEffects}.ts`, pour la vue Jouer ; le serveur porte le catalogue (`game_systems_integration_service.py`) et les diagnostics de sauvegarde (`game_systems_{reputation,social_diagnostics}.py`). Pas le LLM, pas de heuristique non testée.
- **Formats que l'app ne lit pas** : le schéma Unity décrit encore `skillCheck`, `reputation_fr94`, `reputation_delta_fr94` et `faction_title`. Rien ne les écrit et aucun document connu n'en porte : leur lecture a été retirée le 2026-12-26, le schéma partagé avec Unity n'a pas bougé. Un document qui en porterait les garde tels quels (`test_fields_the_app_does_not_read_survive_saving_and_export`). En écrire un, c'est d'abord en rendre la lecture : évaluation, Script, comparaison, renommage.
- **Réputation** : clé `axisId::factionId` (`VisibilityEvalState.reputation`).
- **Interdits** : ne pas stocker `RepPalier*` dans `dialogueFlags` ; `Influence`/`Respect` ne sont pas des axes Réputation (diagnostic `social_system_confusion`).
- **Test d'une réponse** : champ `test` (`Caractéristique+Compétence:DD`), réponse toujours visible ; 4 issues (`succès_critique`, `succès`, `échec`, `échec_critique`), routées par les champs `test*Node`.
- **Effort** : `effortCost` grise le choix si le pool simulé est insuffisant (défaut 10 PE).
- **Vue Jouer ≠ runtime Unity** : `runtime_source.status` est `disconnected` en local. État simulé dans `graphViewStore.previewGameSystemsState` ; la simulation côté serveur (`POST /documents/{id}/preview`) a été retirée le 2026-12-26.
- **Tests ciblés** : `pytest tests/api/test_mechanics_systems_integration.py tests/api/test_documents_social_diagnostics.py tests/services/test_game_systems_*.py` ; Vitest du panneau et des utilitaires.
- **Doc** : [`docs/guides/game-systems-integration.md`](../../docs/guides/game-systems-integration.md), contrats [`docs/api/api-contracts-api.md`](../../docs/api/api-contracts-api.md). **Reste à faire** : connexion runtime Unity live (`runtime_source.connected`).
