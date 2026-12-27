---
description: Erreurs de validation API explicites — jamais de 422 opaque pour un réglage UI valide ; enregistrement refusé par le schéma Unity → réplique en faute.
paths:
  - "api/schemas/**/*.py"
  - "services/opening_request.py"
  - "services/unity_schema_validator.py"
  - "services/unity_export_validation_service.py"
  - "frontend/src/utils/documentValidationFieldErrors.ts"
  - "frontend/src/store/persistence/saveErrors.ts"
  - "frontend/src/utils/sceneGenerationSettings.ts"
  - "frontend/src/components/settings/SceneGenerationSettings.tsx"
---
# Validation API explicite

- Les plafonds Pydantic (`Field(ge/le)`) doivent rester **≥ toute valeur que le frontend peut envoyer** pour ce champ, ou le frontend doit normaliser **avant** l'appel (voir `utils/sceneGenerationSettings.ts`).
- Garder alignés : `constants.py` `Defaults`, `services/opening_request.py`, `api/schemas/graph_generation_settings.py`, `frontend/src/utils/sceneGenerationSettings.ts` (`MAX_COMPLETION_TOKENS`, `MAX_CHOICES_CAP`).
- Les handlers FastAPI (`api/main.py` `validation_exception_handler`) renvoient déjà `error.details` par champ : le frontend doit les afficher en prod (`getErrorMessage`), pas seulement en dev.
- Un nombre hors bornes dans Réglages › Modèles et budget : la raison s'écrit sous le champ et la valeur n'est pas enregistrée (`SceneGenerationSettings`), jamais un échec silencieux à la génération.

## Save dialogue Unity (PUT /documents) → réplique en faute

- **Source** : `validate_unity_export_document` → `error.details.structured_errors[]` (`code`, `message`, `path`, `node_id`). Ne pas compter sur les seules chaînes de `validation_errors`.
- **Mapper frontend** : `frontend/src/utils/documentValidationFieldErrors.ts` — `path` `nodes.N.choices` → champ `choices` ; `nodes.N.choices.I.test` → `choices.I.test`. Fallback si message legacy `champ 'choices' … is too long`.
- **Application** : `reportSaveError` (`store/persistence/saveErrors.ts`) → `setDocumentFieldErrors` + `setSelectedNode` + `focusNode`. La barre d'état dit « ÉCHEC D'ENREGISTREMENT » ; le champ en faute n'est pas nommé à l'écran.
- **Messages backend** : `services/unity_schema_validator._error_to_structured` — jamais dumper l'instance JSON dans le message (`maxItems` choices → texte actionnable). Enrichissement FR : `unity_export_validation_service._enrich_structured_errors`.
- **Nouvelle erreur schéma** : si elle désigne un champ d'une réplique, ajouter le mapping + test Vitest dans `documentValidationFieldErrors.test.ts` ; message FR côté `_error_to_structured` si validator jsonschema brut.
