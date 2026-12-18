---
title: 'Retrait du panneau de droite (masqué par défaut, réglage on/off)'
type: feature
ticket: '15'
created: '2026-12-18'
status: built
baseline_revision: 'f107d004bb064bdf472518ec11b168ab7ae372ff'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/architecture/refonte-scene-architecture.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/graph_editor.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R6 (R127), R9 (R130) ; A2, A14

**Problem:** L'ancien panneau de droite (`GraphInspector` + `NodeEditorPanel`) et l'onglet Éditer (`UnityDialogueEditor`) restent la surface par défaut de `/` alors que tout s'écrit désormais dans la scène. Le ticket attendait « un mois d'usage et compteur à zéro » avant de les retirer.

**Approach:** Décision de l'auteur (2026-12-18) : la condition est levée ; le panneau est **retiré visuellement par défaut** et un réglage on/off dans Réglages › Apparence le réaffiche. Le code des composants reste, derrière ce réglage ; ne part que ce qui n'a plus d'usage (le compteur d'ouvertures).

## Boundaries & Constraints

**Always:**
- Un seul réglage, « Ancien éditeur » (Masqué / Affiché), dans Réglages › Apparence ; il s'enregistre seul au clic, sans bouton ni avertissement, **sur ce poste** (`localStorage` `ui.legacyInspector`, clé existante : qui l'avait à `'1'` le garde affiché).
- Masqué (défaut) : aucun inspecteur nulle part ; `/?section=edition[&dialogue=X]` redirige (replace) vers le Script de la scène X (sinon l'Accueil) ; `/?section=graph[&dialogue=X]` vers la vue Graphe de X (sinon l'Accueil) ; barre « Éditer · Graphe » de l'en-tête et lien « ÉDITER » de la barre de vue de la scène absents.
- Affiché : comportement d'aujourd'hui partout (sections de `/`, inspecteur de la section Graphe), plus l'inspecteur dans la scène (ce que faisait `ui.legacyInspector = '1'`).
- Basculer le réglage prend effet sans rechargement.
- « Actions ▾ » ouvre les trois fenêtres ponctuelles : Simulation flow, Systèmes de jeu (existants) et **Règles de contexte** (nouvelle entrée, même `ContextRulesEditor` que le tiroir Contexte).
- Specs e2e qui dépendaient du panneau ou des sections de `/` : migrées (atterrissage sur `/scene`, ou réglage posé avant la navigation quand la spec éprouve la surface historique), aucune supprimée. Seuls partent les tests unitaires du compteur retiré.
- README § 13 : lignes « Section Éditer » et « Graphe : inspecteur » mises à jour et cochées avec leurs specs ; `legacyRoutes.ts` à jour.

**Never:**
- Supprimer `GraphInspector`, `NodeEditorPanel`, `UnityDialogueEditor`, le protocole flush ou leurs tests unitaires.
- Ranger le réglage dans la préférence de compte `interface.appearance` (synchronisée : un e2e qui l'allume contaminerait le compte partagé des autres specs).
- Toucher aux lignes de § 13 qui ne dépendent ni du panneau ni de l'onglet Éditer (Page Générer, colonne Contexte, lasso 18.11) ; ni Versions (20.17) ni Papier (20.16).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R9-1 | Défaut | rien en stockage, `/?section=edition&dialogue=forgeron.json` | `/scene?scene=forgeron&vue=script` (replace) | — |
| R9-2 | Défaut, section Graphe | `/?section=graph` sans dialogue | Accueil `/scene` | — |
| R9-3 | Réglage affiché | clic « Affiché » dans Apparence | `ui.legacyInspector='1'` ; `/?section=graph` reste sur `/` avec inspecteur ; scène avec inspecteur | stockage refusé : vaut pour la session |
| R9-4 | Retour à masqué | clic « Masqué » | clé retirée ; en-tête sans sections ; scène sans inspecteur, sans rechargement | — |
| R6-1 | Ancienne valeur | `ui.legacyInspector='0'` ou autre | traité comme masqué | — |

</frozen-after-approval>

## Code Map

- `frontend/src/store/uiLayoutStore.ts` -- `legacyInspector` / `setLegacyInspector` (clé `ui.legacyInspector`) deviennent le réglage ; retirer `LEGACY_INSPECTOR_OPENS_STORAGE_KEY`, `readLegacyInspectorOpens`, `recordLegacyInspectorOpen`.
- `frontend/src/components/graph/GraphEditor.tsx:125,190-205,251` -- `inspectorShown = !narrow && legacyInspector` (plus `!isScene ||`) ; retirer `countedEditNodeRef` / `inspectorShownRef` ; état + modale « Règles de contexte » à côté de `GameSystemsIntegrationPanel` (l.720, hors de la branche de chargement).
- `frontend/src/components/graph/useGraphToolbarMenuItems.tsx:173-259` -- entrée `context-rules` (`btn-context-rules`) après `game-systems`.
- `frontend/src/components/scene/shell/SceneDrawerModal.tsx`, `components/context/ContextRulesEditor.tsx` -- réutilisés tels quels pour la modale.
- `frontend/src/components/layout/DashboardRoute.tsx` -- redirection des deux sections quand `!legacyInspector` (`legacySceneHref(dialogue, 'script'|'graphe')`).
- `frontend/src/components/layout/Header.tsx:198` -- nav des sections seulement si `legacyInspector`.
- `frontend/src/components/scene/shell/SceneViewBar.tsx:239` + `SceneShell.tsx:578-584,767` -- lien ÉDITER seulement si `legacyInspector`.
- `frontend/src/components/scene/shell/legacyRoutes.ts` -- `/?section=edition` actif (20.15) ; ligne `/?section=graph` ajoutée ; commentaire « sauf ancien éditeur affiché ».
- `frontend/src/components/settings/SettingsAppearanceSection.tsx` -- rangée « Ancien éditeur » (`Segmented`, `appearance-legacy-editor`), après la grille, avant l'aperçu.
- `e2e/helpers.ts:110-140` -- `openApp` atterrit sur `/scene` ; nouvel `enableLegacyEditor(page)` (`addInitScript`) appelé par `openGraphSection`/`openNodeEditor` et les specs de la surface historique.
- Vitest à adapter (liste du sous-agent) : `GraphEditor.inspectorTools`, `GraphEditor.sceneMode`, `GraphEditor.combobox-17_7`, `GraphEditorHeader.toolMenus`, `fr119-touch.chrome`, `Header.section-nav`, `Dashboard.test`, `Dashboard.combobox-17_7`, `DashboardRoute.test`, `App.scene-route.test`, `SceneShell.test`, `uiLayoutStore.test`, `uiLayoutStore.legacyInspector.test`, `legacyRoutes.test`.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/store/uiLayoutStore.ts` -- retirer le compteur ; doc du drapeau = réglage Apparence -- plus d'usage.
- [x] `frontend/src/components/graph/GraphEditor.tsx` -- `inspectorShown` sur le réglage partout ; modale Règles de contexte ; retrait du comptage -- R9.
- [x] `frontend/src/components/graph/useGraphToolbarMenuItems.tsx` -- entrée « Règles de contexte » -- fenêtres ponctuelles depuis Actions ▾.
- [x] `frontend/src/components/layout/DashboardRoute.tsx`, `Header.tsx`, `scene/shell/SceneViewBar.tsx`, `SceneShell.tsx`, `legacyRoutes.ts` -- redirections et entrées masquées.
- [x] `frontend/src/components/settings/SettingsAppearanceSection.tsx` -- rangée « Ancien éditeur ».
- [x] Vitest : adapter les suites listées (réglage posé là où elles éprouvent la surface historique) ; nouveaux cas : matrice R9-1…R6-1 (`DashboardRoute.test`, `uiLayoutStore.legacyInspector.test`, `SettingsAppearanceSection.test`), entrée Règles de contexte (`GraphEditorHeader.toolMenus` ou `GraphEditor.inspectorTools`).
- [x] `e2e/helpers.ts` + specs dépendantes (documents-layout-adr008, graph-connection-target-dropdown, graph-node-generation, graph-authoring-journey, graph-cycle-validation, context-selector, cost-governance, graph-load-display-nodes, graph-small-dialogue-unity-export, perf-document-load, scene-graph l.190) -- migration.
- [x] `e2e/legacy-editor-setting.spec.ts` (nouveau) -- défaut redirigé, réglage affiché depuis Réglages › Apparence, inspecteur visible, retour à masqué ; Actions ▾ en scène ouvre Simulation flow, Systèmes de jeu, Règles de contexte.
- [x] `docs/design/refonte-scene/README.md` § 13–14, `CLAUDE.md` (fait « Scène sans inspecteur »), `.claude/rules/graph_editor.md` -- état après 20.15.

**Acceptance Criteria:**
- R9: WHEN l'auteur n'a rien réglé, the system shall n'afficher ni inspecteur ni onglet Éditer, et toute adresse de section de `/` mène à la scène.
- R9: WHEN l'auteur choisit « Affiché » dans Réglages › Apparence, the system shall rendre l'inspecteur et les sections de `/` sans rechargement, et l'état survit au rechargement.
- R6: WHILE l'ancien éditeur est affiché, the system shall garder `line`, `speaker`, `title` et `choices[].text` en lecture seule dans le panneau (comportement A14 inchangé).
- WHEN l'auteur ouvre « Actions ▾ » dans une scène, the system shall proposer Simulation flow, Systèmes de jeu et Règles de contexte, chacun ouvrant sa fenêtre.

## Implementation Notes

- `DashboardRoute` : masqué, une section ne mène qu'au dialogue **nommé** dans son adresse (`dialogue=`), jamais au document chargé dans le graphe (un arbre d'essai A/B chargé depuis son JSON, `ab-…`, n'est pas une scène) ; `/` sans section garde son repli sur le dialogue chargé (20.11 lot D).
- « Règles de contexte » : `SceneDrawerModal` en portail dans `body` (le volet du graphe est en `display: none` hors de la vue Graphe d'une scène) ; l'entrée est exemptée du `revealCanvas` d'Actions ▾ en Script, comme l'export Unity.
- E2E : `enableLegacyEditor` / `disableLegacyEditor` / `openLegacyDashboard` dans `e2e/helpers.ts` ; `openGraphSection` ouvre `/?section=edition` réglage posé si la barre des sections n'est pas là. `graph-authoring-journey` crée son dialogue (titre choisi) dans la section Graphe, puis remet le réglage à masqué pour la suite en scène. `graph-small-dialogue-unity-export` passe par la vue Graphe de la scène.
- Corrigé à la relecture d'implémentation : « Ouvrir dans le graphe » d'un essai A/B (Profils › Templates) tombait sur l'Accueil, réglage masqué. `AB_TREE_HREF = '/?section=graph&ab=1'` ; `DashboardRoute` garde la section Graphe pour `ab=1` (Éditer redirige toujours), testé dans `DashboardRoute.test`.

## Plan Change Log

## Review Triage Log

| # | Finding (lens quick) | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | « Règles de contexte » d'Actions ▾ ouvrable et modifiable par l'invité | medium | `enabled: true` sans `canEditGraph` ; « Actions ▾ » est ouvert à l'invité (`canOpenGraphActions`) ; le tiroir Contexte lui est fermé | patch : `enabled: canEditGraph`, test invité dans `GraphEditorHeader.toolMenus` |
| 2 | `ab=1` garde la section Graphe pour toute adresse, et survit au choix d'un vrai dialogue | medium | `useDashboardUrlMirror` recopie tous les paramètres ; la seule condition était `ab=1` | patch : `ab=1` ne vaut que si le document chargé est un arbre A/B (`isAbTreeDocument`, préfixe `ab-` partagé avec `TemplateABTestingModal`) ; tests `DashboardRoute` (vrai dialogue → scène). Écart à la lettre de R9 assumé : l'arbre A/B n'est pas une adresse de scène, le rediriger cassait « Ouvrir dans le graphe » (régression) |
| 3 | `enableLegacyEditor` / `disableLegacyEditor` : deux scripts d'init dont l'ordre n'est pas garanti | medium | doc Playwright : ordre des `addInitScript` non défini ; `graph-authoring-journey` en dépend | patch : un seul script d'init par page qui lit un cookie posé par le helper |
| 4 | Modale Règles de contexte : focus rendu à `body` à la fermeture, pas d'`inert` | low | l'élément de menu est démonté au même rendu ; raccourcis de scène actifs sous la modale | rejeté : cas clavier rare, correctif = nouvelle surface (cible de retour, racine inerte) |
| 5 | README § 13 « Section Éditer » coché ☑ au-delà de ce que prouve la spec citée | low | la spec ne prouve que la redirection et le réglage | patch : cellule réduite à ce que 20.15 retire, avec ses preuves |
| 6 | Code Map / Verification ≠ diff (suites non touchées, specs absentes de la commande, inspecteur monté dans la scène pour un test de `graph-node-generation`) | false | les 3 suites non touchées passent sans modification (248 tests verts) ; `graph-cycle-validation` et `perf-document-load` ont été lancés ; avec le réglage affiché, l'inspecteur dans la scène est le comportement voulu (R9-3) | — |
| 7 | Clé `ui.legacyInspectorOpens` jamais effacée | low | quelques octets inertes dans `localStorage` | rejeté : sans effet visible, le retrait ajouterait du code |

## Design Notes

- **Section Graphe aussi redirigée** (confirmée par l'auteur le 2026-12-18) : sans inspecteur, la section Graphe de `/` ne permet plus d'écrire un nœud (ses `DialogueNode` n'ont pas de champ in-situ). La laisser ouverte en lecture serait un écran mort ; elle suit donc l'onglet Éditer, comme `/graph-editor` depuis 20.7.
- **Local, pas compte** : le drapeau existant est déjà par poste ; c'est un repli historique, pas une préférence d'écriture. Il évite aussi la contamination du compte admin partagé par les e2e.
- La redirection se lit sur le store au premier rendu (`DashboardRoute`), qui lit déjà `localStorage` à sa création : aucun aller-retour visible.

## Verification

**Commands:**
- `cd frontend && npx vitest run <suites listées> --reporter=dot` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: 0 erreur
- `npx playwright test e2e/legacy-editor-setting.spec.ts e2e/documents-layout-adr008.spec.ts e2e/graph-connection-target-dropdown.spec.ts e2e/graph-authoring-journey.spec.ts e2e/context-selector.spec.ts e2e/graph-node-generation.spec.ts e2e/graph-load-display-nodes.spec.ts e2e/graph-small-dialogue-unity-export.spec.ts e2e/cost-governance.spec.ts e2e/scene-graph.spec.ts` (sans clé LLM) -- expected: vert
- `npm run test:premerge` -- expected: vert

**Manual checks:**
- Navigateur intégré (`dialogue-generator-dev-sans-llm`) : Réglages › Apparence montre la rangée ; scène sans panneau ; `/?section=edition` arrive au Script.
