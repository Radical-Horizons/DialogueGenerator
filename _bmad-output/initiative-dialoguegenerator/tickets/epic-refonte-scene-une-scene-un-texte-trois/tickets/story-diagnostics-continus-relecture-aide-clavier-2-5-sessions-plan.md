---
title: 'Diagnostics continus, relecture, aide clavier'
type: feature
ticket: '14'
created: '2026-12-16'
status: in-progress
baseline_revision: 'e09f1b1d35dedce7cb1835250f738cfde74fafa3'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Problemes.dc.html
  - docs/design/refonte-scene/Gestes.dc.html
  - docs/design/refonte-scene/README.md
  - docs/architecture/refonte-scene-architecture.md
  - .claude/rules/graph_editor.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R17

**Problem:** Le popover PROBLÈMES ne montre que la validation serveur (orphelins, cycles, flags), lancée à l'enregistrement : une réponse vide reliée, une suite introuvable ou une réplique vide ne se voient ni dans le popover ni à leur place, et une réponse vide ou une réplique jamais atteinte n'y figure pas. Il n'existe ni relecture LLM ancrée sur le texte, ni aide clavier fiable : quatre listes de raccourcis divergentes, aucune touche « ? », dédoublonnage par touche qui mélange J de Jouer et J de la revue, quatre gardes « champ de saisie » recopiées.

**Approach:** Des diagnostics purs calculés dans le front sur `document.nodes`, recalculés 300 ms après la dernière modification par un abonné unique du store, lus par le popover « Santé de la scène » et par des marques dans le bloc du Script et la carte ; « Vérifier l'export Unity » appelle `validate-schema` sans exporter. Une relecture à la demande (`POST …/graph/scene-review`, estimation sans appel) renvoie des notes ancrées sur réplique + passage, le slop heuristique joint sans coût, affichées en marge du Script et dans le groupe RELECTURE. Une seule table de raccourcis par contexte génère l'aide « ? » cherchable, Réglages › Raccourcis et la palette ; une garde partagée et un test d'inventaire couvrent chaque touche seule.

## Boundaries & Constraints

**Always:**
- Diagnostics : aucun appel réseau ; délai 300 ms après la dernière modification du document ; une seule source (`utils/sceneDiagnostics.ts`) pour le popover, la barre d'état et les marques. Suites et issues à écrire restent des compteurs, jamais des problèmes.
- ERREURS = réponse vide mais reliée, réponse ou issue reliée à une réplique introuvable, réplique vide. AVERTISSEMENTS = réponse vide (non reliée), réplique jamais atteinte. Barre d'état : « n ERREURS », sinon « n AVERTISSEMENTS », sinon « AUCUN PROBLÈME ».
- Correctifs en place par les écrivains du store (`runGraphTransaction`, une étape d'undo) : « Écrire la réponse » ouvre le champ, « Délier » vide la cible (la réponse redevient SUITE À ÉCRIRE).
- Seul `validate-schema` bloque l'export ; l'export Unity et ses golden ne changent pas. Cycles, flags, lore, contexte tronqué, note globale de qualité : fenêtres actuelles, ouvertes depuis le popover.
- Relecture : un seul appel LLM par passe, estimé avant (euros convertis par le serveur), budget 429, `capture_llm_calls` + `annotate_call`, 502 générique ; invité 403, sans droit d'édition 403 `dialogue_access_denied`. Notes dont le passage est introuvable écartées par le serveur. « ignorer » en mémoire de session (jusqu'à 20.17). Jamais en avertissement permanent.
- Raccourcis en CTRL ; une touche seule (L, J, K, G, R, D, P, 1–9, ?) ne tire jamais depuis un champ de saisie ; libellés techniques usuels (liste en Design Notes).

**Never:**
- Pas de jugement simulé par heuristique hors relecture ; pas de persistance des notes ni des « ignorer » (20.17) ; pas de geste tactile (20.18) ; pas de retrait du panneau de droite (20.15).
- Ne pas toucher à `validateGraph` / `GraphHealthBadge` de la section Graphe de `/`, ni au calcul des emplacements (`isOpenTarget`, `scene_slots.py`).
- Pas de nouvelle dépendance npm.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R17 | Frappe continue | modifications espacées < 300 ms | un seul recalcul, 300 ms après la dernière | — |
| R17 | Réponse vide reliée | `text` vide, `targetNode` vers une réplique | ERREUR ; marque « VIDE MAIS RELIÉE » + « Écrire la réponse / Délier » | — |
| R17 | Suite introuvable | `targetNode`, issue ou `nextNode` vers un id absent | ERREUR « SUITE INTROUVABLE » ; « Délier » | — |
| R17 | Réplique vide | `line` vide | ERREUR ; « écrire » ouvre la réplique | — |
| R17 | Avertissements | réponses vides non reliées, répliques sans chemin | une ligne par sorte, compte + « suivante » qui parcourt | — |
| R17 | Export | « Vérifier l'export Unity » | `validate-schema`, « EXPORT : VALIDATION STRICTE · VALIDE · hh:mm » ou erreurs listées | réseau : message, rien d'autre |
| R17 | Relecture | « Relire la scène · ≈ x € » | notes en marge du Script + groupe « RELECTURE · n — PASSE DE hh:mm » ; passage souligné | 429/502 : message dans le popover |
| R17 | Aide | « ? » hors champ, ou « ? RACCOURCIS » | feuille cherchable, groupée par contexte | « ? » dans un champ : caractère tapé |
| R17 | Touche seule dans un champ | L, J, K, G, R, D, P, 1, ? depuis un `<textarea>` | aucun effet de raccourci | — |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/shell/SceneHealthPopover.tsx`, `sceneHealth.ts` -- popover et résumé actuels (validation serveur) : à rebrancher sur les diagnostics ; garder `StatusBarPopover`, `popoverLinkStyle`, `statusColors`.
- `frontend/src/components/scene/shell/SceneStatusBar.tsx` -- état local `openPopover` (l.36, 87) : à remonter dans un petit store pour que « ? » l'ouvre.
- `frontend/src/components/scene/shell/SceneShortcutsPopover.tsx` -- ne lit que `getAllShortcuts()` : à remplacer par la feuille générée.
- `frontend/src/components/shared/generalShortcuts.ts` -- table `GENERAL_SHORTCUTS` sans contexte, `collectHelpShortcuts` dédoublonne par touche ; lue par `KeyboardShortcutsHelp`, `SettingsShortcutsSection`, `paletteCommands.ts` (test `ScenePalette.test:425`).
- `frontend/src/hooks/useKeyboardShortcuts.ts` -- registre global, garde inline l.131 (sans SELECT) ; `allowedInInputs` l.139.
- Gardes recopiées : `SceneShell.tsx` `focusIsInField` l.100, `PlayView.tsx` `isTextEntry` l.190, `SceneLotReview.tsx` `focusIsInTextField` l.64.
- `frontend/src/utils/scriptPath.ts` -- `choiceState` l.94 (libellés de réponse), `shortestScriptPaths`, `readNodes` ; `utils/unreachedGroups.ts` `findUnreachedGroups` ; `utils/graphChoiceLabels.ts` `isOpenTarget` (ne pas changer) ; `utils/textCardGraph.ts` `absentTargets` l.53.
- Marques : `components/scene/script/ScriptResponses.tsx` (l.152, 172), `components/graph/nodes/TextCardNode.tsx` (réponses l.725, réplique vide l.473).
- `store/slices/edgeSlice.ts` -- `disconnectNodes` par arête : une cible absente n'a pas d'arête ⇒ nouvelle action `unlinkChoiceTarget` (transaction).
- `api/graph.ts` `validateSchema` + `utils/buildGraphApiPayload.ts` `buildGraphSchemaApiPayload` ; `hooks/useGraphToolbar.ts` l.476 ouvre `SchemaValidationPanel`.
- Fenêtres liées : `useGraphToolbarMenuItems.tsx` `renderQualityMenuItems` l.339 (Qualité LLM, Anti-slop, Context dropping, Validation schéma), `GraphValidationPanel` (cycles), `SceneFlagsWindow` (`SceneSheetMenu.tsx:296`), `validateLoreExplicit` (`uiSlice.ts`).
- Relecture, modèle à suivre : `api/routers/graph_rewrite.py` (estimate sans LLM, budget, `capture_llm_calls`, `annotate_call`, 502, `_to_eur`), `api/schemas/graph_rewrite.py` (UTF-16), `api/middleware/cost_governance.py` `GENERATION_ENDPOINTS` l.20, `core/llm/llm_client.py` `_dummy_variant` l.160 (branche par `response_model`), `services/ai_slop_detector.py` `AISlopDetector.detect` (occurrences `node_id`, `field`, `matched_span` texte). Tests modèles : `tests/api/test_graph_rewrite_span.py`.
- Marge du Script : `ScriptView.tsx` colonne 680 px l.78, `ScriptThreadAside` (220 px dès 1280 px) ; `components/shared/DialogueLineText` (dessine déjà le diff de réécriture) ; `rewriteStore` pour « réécrire CTRL+K ».

## Tasks & Acceptance

**Execution — lot A (diagnostics, export, aide clavier) :**
- [x] `frontend/src/utils/sceneDiagnostics.ts` (+ test) -- `computeSceneDiagnostics(nodes)` pur : erreurs et avertissements avec nœud, clé de réponse (`choiceKeyOf`), champ, libellé, chemin court -- une source pour tout.
- [x] `frontend/src/store/sceneDiagnosticsStore.ts` (+ test) -- abonnement unique à `document`, recalcul 300 ms après la dernière modification, `selectChoiceDiagnostic(nodeId, key)` -- marques et popover lisent la même chose.
- [x] `frontend/src/store/slices/edgeSlice.ts` -- `unlinkChoiceTarget(nodeId, choiceKey, field)` en transaction -- « Délier » d'une cible absente.
- [x] `SceneHealthPopover.tsx`, `sceneHealth.ts` -- groupes du board, « aller à » / « suivante », correctifs, résumé, pied « Vérifier l'export Unity » + ligne d'état, liens vers Cycles, Flags, Lore, Contexte tronqué, Qualité ; « Relire la scène » réservé au lot B.
- [x] `ScriptResponses.tsx`, `TextCardNode.tsx` -- marques d'erreur (point rouge, méta, sous-ligne, « Écrire la réponse / Délier ») depuis le store.
- [x] `frontend/src/utils/keyboardTargets.ts` -- `isTextEntryElement` partagée ; brancher `SceneShell`, `PlayView`, `SceneLotReview`, registre (SELECT compris).
- [x] `generalShortcuts.ts` -- table par contexte (`Partout`, `Scène`, `Script`, `Graphe`, `Jouer`, `Revue en série`, `Réécriture`), `keys` multiples ; `collectHelpShortcuts` dédoublonne par touche + contexte ; consommateurs adaptés.
- [x] `SceneShortcutsPopover.tsx`, `KeyboardShortcutsHelp.tsx` -- feuille générée, champ de recherche (casse et accents ignorés), groupes ; `store/sceneStatusPopoverStore.ts` + touche « ? » (scène, `/`).
- [x] `frontend/src/__tests__/singleKeyShortcuts.textarea.test.tsx` -- inventaire : chaque touche seule de la table est tirée depuis un `<textarea>` contre l'écran qui l'écoute, sans effet ; une touche seule ajoutée sans cas fait échouer le test.
- [x] `e2e/scene-health.spec.ts` -- erreur posée, marque et popover, Délier, aide « ? » cherchée ; lancé en Chromium et Edge headless.
- [x] `docs/design/refonte-scene/raccourcis-navigateurs.md` -- tableau README § 8 × Chrome / Edge / Firefox / PWA, automatique là où possible, cases manuelles pour le reste.

**Execution — lot B (relecture) :**
- [ ] `api/schemas/scene_review.py`, `services/scene_review.py`, `api/routers/graph_scene_review.py` (+ middleware, Dummy, tests) -- estimate + review : notes `{node_id, field, choice_id, start, end, excerpt, kind: quality|language|slop, title, comment, related}` en UTF-16, slop joint.
- [ ] `frontend/src/api/sceneReview.ts`, `store/sceneReviewStore.ts` -- estimation, passe, notes, `reviewedAt`, ignorées en session.
- [ ] Popover (groupe RELECTURE, « Relire la scène · ≈ x € »), `ScriptView` (notes de marge, passage souligné), carte (passage souligné) ; « réécrire CTRL+K » par `rewriteStore`.

**Acceptance Criteria:**
- R17: WHEN le document change, the system shall recalculer les diagnostics une fois, 300 ms après la dernière modification, sans requête réseau.
- R17: WHEN l'auteur clique « Délier » ou « Écrire la réponse », the system shall corriger en une étape d'undo et retirer l'erreur au recalcul suivant.
- R17: WHEN l'aide « ? » est ouverte, the system shall lister chaque entrée de la table, filtrée par la recherche.
- R17: WHILE le focus est dans un champ de saisie, the system shall ignorer toute touche seule de la table.

## Design Notes

Libellés changés par rapport au board `Problemes` (avant → après) :
- « Réplique ajoutée à la main, encore vide » → « Réplique vide » (rien ne dit qu'elle a été ajoutée à la main).
- « corriger » → « écrire » (réponse vide reliée, réplique vide) / « délier » (suite introuvable).
- « → MÈNE À UNE RÉPLIQUE AJOUTÉE À LA MAIN » → « → MÈNE À « titre » ».
- Résumé : « 3 erreurs, toutes sur la même branche ; … » → « n erreurs ; seule la validation du schéma bloque l'export Unity. … » (la branche commune n'est pas calculée).
- Pied : ajout « AUTRES VÉRIFICATIONS : Cycles · Flags · Lore · Contexte tronqué · Note de qualité » (story : fenêtres liées) ; « Context dropping » → « Contexte tronqué ».
- Aide : champ « Chercher un raccourci » ajouté (story : cherchable) ; groupes par contexte.

Délier une cible absente : pas d'arête à supprimer ; l'action vide le champ (`targetNode` → `END` pour une réponse, issue → `null`) dans une transaction.

Vérification navigateurs : Playwright peut lancer Chromium et Edge (installé) en headless, pas Firefox ni une PWA installée ; un raccourci capté par l'interface du navigateur ne se voit qu'en fenêtre. Le tableau dit pour chaque raccourci ce qui est prouvé automatiquement et ce qui reste à cocher à la main.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/sceneDiagnostics.test.ts src/store/sceneDiagnosticsStore.test.ts src/__tests__/singleKeyShortcuts.textarea.test.tsx src/components/scene/shell --reporter=dot` -- expected: vert
- `node scripts/getPythonPath.js -m pytest tests/api/test_graph_scene_review.py -q` (lot B) -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur
- `npm run test:premerge` -- expected: vert

## Implementation Notes

- Décision de l'auteur (approbation du 2026-12-16) : **cette session ne livre que le lot A** ; le lot B (relecture) part dans une session suivante, noté dans `deferred-work.md`. Ne coder aucune tâche du lot B.
- Poste : aucun appel LLM facturé (tout serveur lancé avec `OPENAI_API_KEY` vidée, le worktree hérite du `.env` principal) ; jamais de fenêtre de navigateur (Playwright headless seulement) ; ne tuer aucun processus qui n'est pas à soi ; Vitest ciblé, jamais la suite complète sans filtre.

- Lot A livré (2026-12-16). Écarts et ajouts : `editChoiceList` exporté de `nodeSlice` pour `unlinkChoiceTarget` (cible `targetNode` → `END`, champs `test*Node` effacés, `nextNode` si pas de réponse) ; « Contexte tronqué » remplace le libellé « Context dropping » (menu et fenêtre) ; les liens AUTRES VÉRIFICATIONS passent par `graphViewStore.requestSceneCheck`, servi par `GraphEditor` ; « ? » aussi sur `/` (`Dashboard`) ; les trois filtres « / » (`ContextList`, `ContextSelector`, `UnityDialogueList`) lisent `isTextEntryElement` ; projet Playwright `msedge` derrière `PW_EDGE=1`.
- Après revue : la carte ne porte que le point et l'état (hauteur estimée inchangée), sous-ligne et corrections restent au Script et au popover ; erreurs de la réplique (vide, suite introuvable) marquées sous la réplique du Script et dans « ▲ RÉPLIQUE VIDE » de la carte ; « écrire » / « délier » masqués en lecture seule ; aide « ? » ouverte aux invités ; vérification d'export « À REVÉRIFIER » après une modification.
- Reste ouvert : colonnes Firefox et PWA de `raccourcis-navigateurs.md` à cocher à la main.

## Plan Change Log

## Review Triage Log

Passe 1 (lentille quick) — high 0 · medium 6 · low 4 · false 1 · maybe-false 0.

| Verdict | Route | Constat | Preuve / action |
|---|---|---|---|
| medium | patch | Erreurs de réplique (réplique vide, `nextNode` introuvable) sans marque en place | `selectNodeDiagnostic` lu seulement par son test ; marque ajoutée à la carte et au bloc du Script |
| medium | patch | Popover : « écrire » / « délier » ouverts à un compte sans droit d'édition | `SceneStatusBar` ne teste que l'invité ; actions cachées en lecture seule |
| medium | patch | « Flags » du popover ouvre la fenêtre en écriture | `readOnly={false}` codé en dur ; vraie valeur passée |
| medium | patch | Test d'inventaire : `?` et `L` tirés contre un écouteur synthétique | cas rebranchés sur `SceneShell` monté |
| medium | patch | Marque de réponse sur la carte plus haute que l'estimation de dagre ⇒ chevauchement | carte : point + état seuls, correctifs dans le Script et le popover |
| medium | patch | Résultat « EXPORT … VALIDE » gardé après une modification | marqué « À REVÉRIFIER » au changement du document |
| low | patch | « ? » refusé à l'invité alors que Réglages l'annonce | aide ouverte à l'invité (lecture seule) |
| low | patch | Réponse vide reliée à un nœud absent comptée erreur **et** avertissement | `empty-choice` exclu dès qu'un lien existe |
| low | patch | Commentaire et doc disent ZQSD, la table W/A/S/D | corrigés |
| low | patch | Doc navigateurs : Edge « auto » pour ALT+2/3 jamais pressées | colonne corrigée |
| false | reject | « Délier » supprime le champ d'issue au lieu de `null` (Design Notes) | effet identique pour `isOpenTarget` et l'export ; écart de rédaction du plan, aucun défaut de code |
