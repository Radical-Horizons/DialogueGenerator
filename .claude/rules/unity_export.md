---
description: "Export Unity d'un dialogue — validation, rendu serveur, normalisation"
paths:
  - "services/unity_{export_normalizer,export_preview_service,export_validation_service,graph_export_serialization,dialogue_export_service,dialogue_download_service}.py"
  - "services/batch_export_service.py"
  - "frontend/src/hooks/useUnityExport*.ts"
  - "frontend/src/utils/unityExport*.ts"
  - "tests/fixtures/unity_dialogues/**"
  - "e2e/graph-small-dialogue-unity-export.spec.ts"
---
# Export Unity

- **Export Unity** (bouton dans `GraphEditorHeader`, `useUnityExport`) : `validate-schema` bloquant, puis un dialogue enregistré se sauvegarde par révision et le fichier servi est le rendu serveur `GET /dialogues/{id}/preview-export` (`exportPersistedUnityDocument`, aussi pour « Exporter » de l'aperçu) — même normalisation que l'export par lot ; un graphe neuf passe par `save-and-write`. `graphToDocument` n'est que la projection graphe → document, sans normalisation : ne pas la télécharger. Golden des chemins : `tests/fixtures/unity_dialogues/README.md` ; ids `NODE_…` de l'ancien générateur acceptés par le schéma, jamais réécrits.
