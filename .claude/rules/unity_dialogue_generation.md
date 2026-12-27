---
description: Génération dialogues Unity — modèles Pydantic, champs techniques, structured output
paths:
  - "models/dialogue_structure/**"
  - "services/unity_dialogue_generation_service.py"
  - "services/graph_node_orchestrator.py"
---
- **Modèles Pydantic** (`models/dialogue_structure/unity_dialogue_node.py`) : Ne jamais exposer les champs techniques à l'IA. L'IA génère uniquement le contenu créatif (displayName, text, speaker, line, test, traitRequirements, etc.). `choice.condition` (ancien format libre) n’est plus demandé au modèle : la scène ne sait que le lire et le retirer.
- **displayName** : champ créatif obligatoire côté produit ; le LLM doit le fournir. `enrich_with_ids()` / `resolve_generated_display_name()` complètent en secours (title → première ligne de `line` → id).
- **title = libellé de l'IA** (story 18.7) : `enrich_with_ids()` écrit aussi le `displayName` rendu par l'IA (3 à 5 mots, de quoi parle la réplique) dans `title`, que la scène affiche et que l'auteur corrige. Sans libellé (absent ou blanc), `enrich_with_ids()` ne pose pas de clé `title` : jamais de repli pour une suite (titre du dialogue, première phrase, « Échec critique »). Seule exception, voulue : la première réplique d'une scène, à qui `generate_opening` (`services/graph_node_orchestrator.py`) donne alors le titre du dialogue rendu par l'IA, START d'`expand-tree` et des essais A/B compris. Une issue de test garde donc `displayName` = l'issue et `title` = son sujet. Ouverture, suite, issues, lot et régénération passent tous par là, sans appel LLM de plus.
- **Champs techniques exclus** : `targetNode`, `nextNode`, `successNode`, `failureNode`, `testSuccessNode`, `testFailureNode` ne doivent PAS être dans les modèles Pydantic exposés à l'IA.
- **Gestion automatique** : `enrich_with_ids()` ajoute toujours `targetNode: "END"` pour chaque choix (champ technique géré par l'application, pas par l'IA).
- **"END" comme placeholder temporaire** : Le nœud "END" est un placeholder temporaire utilisé par défaut car on génère un fragment de dialogue sans savoir ce qui suivra. Si on génère la suite plus tard, les `targetNode` seront mis à jour pour pointer vers les vrais nœuds suivants. Le nœud "END" peut aussi être la fin définitive (scène d'au revoir), mais c'est l'auteur qui décide, pas le logiciel.
- **Prompt** : Ne jamais mentionner ces champs techniques dans les instructions à l'IA. Le prompt doit indiquer que ces champs sont gérés automatiquement.
- **Structured Output** : Utiliser `UnityDialogueGenerationResponse` comme `response_model` pour garantir que l'IA ne génère que le contenu créatif.
