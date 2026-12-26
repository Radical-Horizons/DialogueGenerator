# Checklist PR – Éditeur de graphe

À vérifier avant de merger des changements touchant le graphe (store, projection doc→graph, TestNode, edges, autosave).

## Invariants

- [ ] **Pas de double edge dialogue→test** : un seul edge par (dialogue, choice) vers le TestNode ; ID canonique `e:{nodeId}:choice:{choiceId}:test` (voir `graphEdgeBuilders.ts`, `testNodeSync.ts`, `documentToGraph.ts`).
- [ ] **IDs legacy + stable** : les deux formats d’ID TestNode sont gérés (`test:choiceId` et `test-node-{nodeId}-choice-{index}`) ; le layout peut stocker la position sous l’un ou l’autre.
- [ ] **Drag + autosave** : déplacer un nœud dialogue ou test ne déclenche pas de boucle d’erreurs : après un refus 4xx, l’enregistrement attend la prochaine modification (`isTransientSaveError`, `useDialogueLoader.ts`).

## Tests

- [ ] Tests unitaires : `frontend/src/__tests__/documentToGraph.test.ts`, `testNodeSync.test.ts` (invariants « no duplicate edges », « position from layout »).
- [ ] Liens et cibles : `frontend/src/components/scene/links/responseLinks.test.tsx`, `frontend/src/__tests__/graphConnectionFields.test.ts`, `targetPickerOptions.test.ts` si le PR touche une connexion.
- [ ] E2E smoke : `e2e/graph-load-display-nodes.spec.ts` (chargement + drag, pas d’erreurs console en boucle).
- [ ] E2E liens (si le PR touche une connexion ou l'autosave au chargement) : `e2e/graph-suite-link.spec.ts`, `e2e/scene-links.spec.ts`.

## Format du document

- [ ] Si le PR modifie le schéma ou l’API documents : la version et la forme canonique ne changent que dans `services/unity_document_format.py` et `frontend/src/utils/unitySchemaVersion.ts` (`tests/services/test_unity_document_format.py`).
