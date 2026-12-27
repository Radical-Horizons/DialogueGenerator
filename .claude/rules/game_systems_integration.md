---
description: FR94 game systems — skill checks, Effort, Réputation, preview, diagnostics
paths:
  - "services/game_systems_*.py"
  - "frontend/src/utils/skillChecks.ts"
  - "frontend/src/utils/effortPreview.ts"
  - "frontend/src/utils/visibilityConditions.ts"
  - "frontend/src/utils/socialDiagnostics.ts"
  - "frontend/src/components/**/GameSystemsIntegrationPanel.tsx"
---
- **Source de vérité** : l'évaluation (skill check, effort, réputation, titres) vit dans `frontend/src/utils/*` seul ; le serveur porte le catalogue (`game_systems_integration_service.py`), les limites de simulation (`dialogue_preview_service.py`) et les diagnostics de sauvegarde (`game_systems_{reputation,social_diagnostics}.py`). Pas le LLM, pas de heuristique non testée.
- **Parité BE/FE** : ne concerne que les diagnostics sociaux (`game_systems_social_diagnostics.py` ↔ `socialDiagnostics.ts`) et les limites de simulation (`previewSimulationLimits.ts`) ; tests des deux côtés.
- **Clés réputation FR94** : `fr94::{heroineId}::{targetKind}::{targetId}::{axis}::{readMode}` — écrites par `utils/visibilityConditions.ts` et `utils/collectPreviewKeys.ts`.
- **Legacy** : `axisId::factionId` reste supporté via `reputation_states` (Story 9.2/9.4).
- **Interdits** : ne pas stocker `RepPalier*` dans `dialogueFlags` ; `Influence`/`Respect` ne sont pas des axes Réputation (diagnostic `social_system_confusion`).
- **Skill checks** : choix toujours visibles en preview ; 4 issues (`succès_critique`, `succès`, `échec`, `échec_critique`) ; routage via `branches[issue]`.
- **Effort** : `effortCost` grise le choix si pool preview insuffisant (défaut 10 PE).
- **Preview ≠ runtime Unity** : `runtime_source.status` est `disconnected` en local ; `simulation_limits` signale ce que la preview ne reproduit pas (agrégat communautaire, témoins).
- **Tests ciblés** : `pytest tests/api/test_mechanics_systems_integration.py tests/api/test_documents_preview_game_systems.py tests/services/test_game_systems_*.py` ; Vitest panel + utils FR94.
- **Doc** : [`docs/guides/game-systems-integration.md`](../../docs/guides/game-systems-integration.md), contrats [`docs/api/api-contracts-api.md`](../../docs/api/api-contracts-api.md).

- **Game systems FR94** : l'évaluation (tests, effort, réputation, titres) vit dans le front seul, `frontend/src/utils/{skillChecks,effortPreview,visibilityConditions,socialDiagnostics,previewSimulationLimits}.ts` ; le serveur garde le catalogue (`services/game_systems_integration_service.py`), le refus d'un palier de réputation rangé en flag (`game_systems_reputation.py`) et les diagnostics sociaux (`game_systems_social_diagnostics.py`) ; UI `GameSystemsIntegrationPanel`, preview via `graphViewStore.previewGameSystemsState` ; aucun écran n'appelle `POST /documents/{id}/preview`. Doc : `docs/guides/game-systems-integration.md`. **Reste à faire** : connexion runtime Unity live (`runtime_source.connected`).
