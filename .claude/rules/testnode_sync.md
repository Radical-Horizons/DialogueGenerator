---
description: Synchronisation bidirectionnelle TestNode ↔ choix parent
paths:
  - "frontend/src/utils/testNodeSync.ts"
  - "frontend/src/utils/{textCardGraph,graphEdgeBuilders,graphLinks,documentToGraph}.ts"
  - "frontend/src/store/slices/{edgeSlice,nodeMechanicsSlice}.ts"
  - "services/{graph_choice_slots,graph_conversion_service}.py"
  - "frontend/src/types/testNode.ts"
---
- **Source of Truth** : Le choix parent (JSON Unity) est la source de vérité. Un TestNode est un nœud du store (`type: 'testNode'`), dérivé du choix : aucun composant ne le dessine.
- **Synchronisation bidirectionnelle** : toute modification TestNode → choix parent, toute modification choix → TestNode. Utiliser `testNodeSync.ts` pour toute logique de sync.
- **Module utilitaire** : `frontend/src/utils/testNodeSync.ts` (SRP) avec `parseTestNodeId()`, `getParentChoiceForTestNode()`, `syncTestNodeFromChoice()`, `syncChoiceFromTestNode()`, `syncTestNodeResultEdges()`.
- **graphStore.ts** : `updateNode()`, `deleteNode()`, `connectNodes()`, `disconnectNodes()` détectent TestNode et synchronisent automatiquement avec choix parent.
- **Anti-récursion** : TestNode → choix → TestNode en une seule passe. Le TestNode est toujours resynchronisé depuis le choix (choix a le dernier mot).
- **Mapping handles** : `TEST_HANDLE_TO_CHOICE_FIELD` donne le champ de la réponse que relie chaque sortie d'une barre.
- **Format ID TestNode** : `test-node-{dialogueNodeId}-choice-{choiceIndex}`. Parser avec `parseTestNodeId()` (front) ou `split_test_node_id` (`services/graph_choice_slots.py`), qui coupent sur le dernier `-choice-` : l'id de la réplique peut en contenir un.
- **À l'écran** : les TestNodes restent dans le store mais le canvas des cartes n'en rend aucun (story 20.8) : `projectTextCardGraph` (`utils/textCardGraph.ts`) fait partir leurs liens de la réponse (`choice:<clé>:<issue>`), et `linkTestOutcome` relie une issue depuis la carte.
- **Enregistrement** : `graphToDocument` lit les `test*Node` dans la réponse, jamais sur les arêtes d'un TestNode (une issue à `END` n'a pas d'arête et s'y perdait). Toute mutation d'arête de TestNode doit donc mettre la réponse à jour. Côté serveur, `GraphConversionService.graph_to_unity_json` (juge de qualité) fait de même : l'interface n'envoie pas le `sourceHandle` des liens.
- **Export Unity** : TestNodes ne sont pas exportés. Seuls les champs `test`, `test*Node` dans les choix sont exportés.
- **Références** : `docs/architecture/test-node-sync.md` pour détails complets.
