---
description: Synchronisation bidirectionnelle TestNode ↔ choix parent
paths:
  - "frontend/src/utils/testNodeSync.ts"
  - "frontend/src/components/graph/**"
---
- **Source of Truth** : Le choix parent (JSON Unity) est la source de vérité. Les TestNodes sont des vues dérivées (artefacts de visualisation ReactFlow).
- **Synchronisation bidirectionnelle** : Toute modification TestNode → choix parent, toute modification choix → TestNode. Utiliser `testNodeSync.ts` pour toute logique de sync.
- **Module utilitaire** : `frontend/src/utils/testNodeSync.ts` (SRP) avec `parseTestNodeId()`, `getParentChoiceForTestNode()`, `syncTestNodeFromChoice()`, `syncChoiceFromTestNode()`, `syncTestNodeResultEdges()`.
- **graphStore.ts** : `updateNode()`, `deleteNode()`, `connectNodes()`, `disconnectNodes()` détectent TestNode et synchronisent automatiquement avec choix parent.
- **Anti-récursion** : TestNode → choix → TestNode en une seule passe. Le TestNode est toujours resynchronisé depuis le choix (choix a le dernier mot).
- **Mapping handles** : `TEST_HANDLE_TO_CHOICE_FIELD` et `CHOICE_FIELD_TO_HANDLE` pour convertir handles TestNode ↔ champs choice.
- **Format ID TestNode** : `test-node-{dialogueNodeId}-choice-{choiceIndex}`. Parser avec `parseTestNodeId()`.
- **À l'écran** : seulement dans la section Graphe de `/`. Sur les cartes de la scène (story 20.8), les TestNodes restent dans le store mais le canvas n'en rend aucun : `projectTextCardGraph` (`utils/textCardGraph.ts`) fait partir leurs liens de la réponse (`choice:<clé>:<issue>`), et `linkTestOutcome` relie une issue depuis la carte.
- **Enregistrement** : `graphToDocument` lit les `test*Node` dans la réponse, jamais sur les arêtes d'un TestNode (une issue à `END` n'a pas d'arête et s'y perdait). Toute mutation d'arête de TestNode doit donc mettre la réponse à jour.
- **Export Unity** : TestNodes ne sont pas exportés. Seuls les champs `test`, `test*Node` dans les choix sont exportés.
- **Références** : `docs/architecture/test-node-sync.md` pour détails complets.
