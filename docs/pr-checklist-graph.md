# Checklist PR – Éditeur de graphe

À vérifier avant de merger des changements touchant le graphe (store, projection doc→graph, TestNode, edges, autosave).

## Invariants

- [ ] **Pas de double edge dialogue→test** : un seul edge par (dialogue, choice) vers le TestNode ; ID canonique `e:{nodeId}:choice:{choiceId}:test` (voir `graphEdgeBuilders.ts`, `testNodeSync.ts`, `documentToGraph.ts`).
- [ ] **IDs legacy + stable** : les deux formats d’ID TestNode sont gérés (`test:choiceId` et `test-node-{nodeId}-choice-{index}`) ; le layout peut stocker la position sous l’un ou l’autre.
- [ ] **Drag + autosave** : déplacer un nœud dialogue ou test ne déclenche pas de boucle d’erreurs 4xx ; le circuit breaker (backoff 10 s sur 4xx) reste en place dans `GraphEditor.tsx`.

## Tests

- [ ] Tests unitaires : `frontend/src/__tests__/documentToGraph.test.ts`, `testNodeSync.test.ts` (invariants « no duplicate edges », « position from layout »).
- [ ] Merge / cibles UI : `frontend/src/__tests__/mergeNodeEditorForm.test.ts`, `ConnectionTargetSelect.test.tsx`, `nodeTargetLabel.test.ts` si le PR touche panel ou connexions.
- [ ] E2E smoke : `e2e/graph-load-display-nodes.spec.ts` (chargement + drag, pas d’erreurs console en boucle).
- [ ] E2E combobox cible (optionnel mais recommandé si changement sur `ConnectionTargetSelect` / autosave chargement) : `e2e/graph-connection-target-dropdown.spec.ts` — **Dashboard** requis (`/graph-editor(/:id)` redirige désormais vers la vue Graphe de la scène (`/scene?scene=<id>&vue=graphe`, story 20.7) ; voir `docs/architecture/adr-graph-connection-targets-ui-shell.md`).

## Migration choiceId

- [ ] Si le PR modifie le schéma ou l’API documents : `npm run check:migration` (ou GET `/api/v1/documents/check-migration`) ne doit pas lister de documents à migrer, ou la migration est prévue.
