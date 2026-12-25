# Suivi livraison — Cibles de connexion (graphe) & cohérence formulaire

**Usage :** suivi produit / technique (pas de spec fonctionnelle détaillée).  
**ADR canonique :** [`../../_bmad-output/initiative-dialoguegenerator/architecture/v10-architectural-decisions-adrs.md`](../../_bmad-output/initiative-dialoguegenerator/architecture/v10-architectural-decisions-adrs.md) — **ADR-009**.  
**Artifact implémentation :** [`../../_bmad-output/initiative-dialoguegenerator/tickets/epic-editeur-de-graphe-de-dialogues/graph-connection-targets-ui-dashboard-vs-standalone-2026-03.md`](../../_bmad-output/initiative-dialoguegenerator/tickets/epic-editeur-de-graphe-de-dialogues/graph-connection-targets-ui-dashboard-vs-standalone-2026-03.md).  
**Détail technique (`docs/`) :** [`../architecture/adr-graph-connection-targets-ui-shell.md`](../architecture/adr-graph-connection-targets-ui-shell.md)

Le formulaire de nœud et ses sélecteurs, décrits ci-dessous, n'existent plus : un lien se pose dans la scène (« Relier à… », port tiré vers une carte).

## Livré (2026-03)

| Thème | Description |
|--------|-------------|
| Sélecteurs de cibles | Combobox (`ConnectionTargetSelect`) pour choix, `nextNode`, 4 sorties TestNode ; appels `connectNodes` / `disconnectNodes`. |
| Libellés | `nodeTargetLabel` / `formatTargetOptionLabel` ; liste `targetPickerOptions` (+ `Fin (END)`). |
| Carte dialogue | Titre affiché en en-tête quand renseigné (sinon aperçu speaker + line). |
| Merge pur | `mergeNodeEditorForm.ts` — évite que le flush RHF écrase les champs edge-owned. |
| Resync | `NodeEditorPanel` — empreinte des connexions quand le même nœud reste sélectionné. |
| Autosave | Comparaison UI/store des ids de dialogue normalisée (`.json` / casse). |
| Tests | Vitest (merge, labels, `ConnectionTargetSelect`, jump-to, virtualization orphan testNode, autosave mock documents, etc.). |
| E2E | `e2e/graph-suite-link.spec.ts` (suite d'une réplique reliée depuis son port, relue par GET). |

## Hors périmètre / plus tard

- Vue mobile dédiée pour le panel.
- Refactor « connexions 100 % hors formulaire » (réduction surface form/edges).
- Doc utilisateur grand public (README utilisateur) — à traiter séparément.

## Vérification rapide

- `npx vitest run` (frontend) ; `npx playwright test e2e/graph-suite-link.spec.ts --project=chromium`.
