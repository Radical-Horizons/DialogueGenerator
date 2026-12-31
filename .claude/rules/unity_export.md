---
description: "Export Unity d'un dialogue — un seul rendu serveur, verdict du schéma, champs d'éditeur, forme canonique"
paths:
  - "services/unity_{export_rendering,export_normalizer,export_validation_service,dialogue_download_service}.py"
  - "services/unity_document_format.py"
  - "services/batch_{export,validation}_service.py"
  - "api/schemas/unity_export.py"
  - "api/routers/{dialogue_exports,dialogue_batch_validation}.py"
  - "frontend/src/hooks/{useUnityExport,useBatchExportPreview,useBatchUnityExport,useSchemaValidationPanel}*.ts"
  - "frontend/src/store/utils/savedDialogueRender.ts"
  - "frontend/src/utils/unity{Export*,SchemaVersion}.ts"
  - "tests/fixtures/unity_dialogues/**"
  - "e2e/graph-small-dialogue-unity-export.spec.ts"
  - "services/json_renderer/**"
  - "services/unity_schema_validator.py"
  - "services/graph_choice_slots.py"
  - "services/unity_export_integrity.py"
---
# Export Unity

- **Un seul rendu** : `render_persisted_export` (`services/unity_export_rendering.py`), sur le document enregistré. Valider, montrer, exporter par lot, télécharger et archiver passent tous par lui ; aucune route ne rend ni ne valide le graphe affiché. Nouveau besoin d'export : l'appeler, jamais `graph_to_unity_json` ni `graphToDocument`, qui n'est que la projection graphe → document.
- **Un document refusé par le schéma ne se livre pas** : `render_deliverable_export` lève `UnityExportRefusedError`, traduite en `422` avec `details.validation_errors` (téléchargement, archive : une seule scène refusée refuse tout, chaque erreur nomme la sienne). L'aperçu le montre avec ses erreurs. La validation n'a pas d'option pour la sauter.
- **Cohérence de la scène** : ce que le schéma ne voit pas est dans `services/unity_export_integrity.py`, joué par `render_persisted_export` seul, sur le document enregistré avant sa mise au format (une réponse garde le numéro de l'écran). Erreurs : lien vers une réplique absente, identifiant en double, caractéristique ou compétence de test absente de Notion. Avertissements, la scène part quand même : réplique ou réponse reliée sans texte, pas de `START`, flags réécrits au format du jeu. Jamais dans `validate_unity_export_document`, que joue aussi `expand-tree` : un arbre déjà payé serait perdu. La vérification par lot rend le même verdict (`_JUDGED_BY_EXPORT` ôte du graphe ce que l'export juge).
- **Dans l'app** : `store/utils/savedDialogueRender.ts` enregistre ce qui attend, puis demande le rendu ou le verdict (« Export Unity », « Aperçu de l'export », « Vérifier l'export Unity » de Qualités ▾, de l'Accueil et de la Santé). « Exporter » de l'aperçu livre le texte montré, sans second rendu. Un rendu conforme se télécharge aussitôt (`useUnityExportDownload.deliverExport`) : « Scène exportée » n'est dit qu'une fois le fichier parti, le bandeau sert à le télécharger à nouveau, et le panneau de validation ne s'ouvre que sur une erreur, un avertissement ou une panne. Lecture seule : même rendu, rien n'est écrit ; invité : ni export, ni validation. À l'Accueil, le dialogue ouvert est enregistré d'abord s'il est du lot, sans avertissement.
- **Champs d'éditeur** : `EDITOR_ONLY_DOCUMENT_FIELDS`, `EDITOR_ONLY_NODE_FIELDS`, `EDITOR_ONLY_CHOICE_FIELDS` (`services/unity_export_normalizer.py`), seule liste de ce qui reste dans le document enregistré et ne part jamais au jeu. Un nouveau champ qui n'est pas pour Unity s'y ajoute ; un test vérifie que le schéma n'en exige aucun.
- **Réponses où rien n'est écrit** (`choice_is_unwritten`, `services/graph_choice_slots.py` : ni texte, ni suite, ni issue de test ; `END` n'est pas une suite, l'éditeur le pose partout) : ôtées de la copie livrée, quel que soit leur `choiceId`. Sans texte mais reliée, une réponse part : la retirer couperait ce qui est écrit derrière ; l'export le signale. L'enregistrement et la génération gardent tout (`keep_author_input`).
- **Version du format** : `UNITY_SCHEMA_VERSION`, une constante par langage (`services/unity_document_format.py`, `frontend/src/utils/unitySchemaVersion.ts`), qu'un test compare. Un ancien document est amené à la forme canonique **à la lecture** ; le stock n'est jamais réécrit d'un coup. Le journal local garde des entrées de l'ancienne version : `readJournalEntry` les rend à la version courante, sinon chaque montée ouvrirait de faux conflits.
- Golden : `tests/fixtures/unity_dialogues/README.md`. Ids `NODE_…` de l'ancien générateur acceptés par le schéma, jamais réécrits.
