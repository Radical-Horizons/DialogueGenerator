---
title: 'Story 20.25, lot A — Le tiroir Contexte, l''aperçu du prompt et les réglages de génération'
type: 'feature'
created: '2026-12-03'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'fa6b417a52627f0962592fc615e29eb680f172bf'
context:
  - '{project-root}/docs/design/refonte-scene/Contexte.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sur `/scene`, CONTEXTE n'est qu'un texte : on ne voit ni ce que le modèle saura pour la prochaine suite ni son coût ; budget de contexte et raisonnement ne se règlent pas pour le graphe (40 000 tokens et défaut du modèle, toujours) ; les fonctions de la colonne Contexte GDD (suggestions, pertinence, usage, comparaison, optimisation, complet/extrait), les contrôles lore et context dropping lisent encore les sélections globales.

**Approach:** CONTEXTE ouvre un tiroir de 380 px (board `Contexte`) nourri par un endpoint d'aperçu qui construit le prompt exactement comme la génération ; budget et raisonnement y deviennent de vrais réglages, envoyés par toutes les générations du graphe ; les fonctions de la colonne Contexte y sont reprises sur la fiche de scène. Premier des trois lots de 20.25 (B : écran Fiches, C : palette). Décision de l'auteur (2026-12-03) : options complètes, pas de version réduite.

## Boundaries & Constraints

**Always:**
- **Aperçu** `POST /api/v1/unity-dialogues/graph/prompt-preview` : requête = `EstimateCostRequest` (+ budget, raisonnement) ; une seule fonction de construction partagée avec `estimate-cost` (`resolve_and_enrich_graph_context`, figurant, `GraphPromptContextFactory`, corps de `_build_representative_prompt_for_estimate`). Réponse : `sections` dans l'ordre du board — FICHE DE SCÈNE, FICHES LIÉES (une ligne par fiche : nom, rôle PNJ/PJ/LIEU/LIÉE/FIGURANT, mode, tokens), CHEMIN PARCOURU, PROFIL D'AUTEUR, INSTRUCTIONS TECHNIQUES (system prompt et reste) — Σ = `prompt_tokens` ; `structured_prompt`, `raw_prompt`, `completion_tokens`, `estimated_cost_eur`, `model_id`, `max_context_tokens`, `reasoning_effort`. Aucun appel LLM ; invité refusé comme `estimate-cost`.
- **Budget** : `scene.contextBudget` = `"auto"` (défaut, plafond serveur `Defaults.CONTEXT_TOKENS`) ou un entier parmi 10 000, 20 000, 80 000, 150 000 ; sélecteur BUDGET du tiroir (écrit la fiche) ; envoyé en `max_context_tokens` par generate-node, régénération, lot et estimation ; le serveur le passe à `GraphPromptContextFactory.build`. Phrase sous la barre : « AUTO : tout passe tel quel » ou « Plafond N tokens : les fiches les moins utiles sont abrégées ».
- **Raisonnement** : niveau de session dans `llmStore` (persisté comme le modèle), `"default"` = défaut du modèle ; options `reasoningEffortOptionsFor(model)` ; sélecteur absent pour un modèle hors `REASONING_EFFORT_MODELS` ; envoyé en `reasoning_effort` par les mêmes quatre voies, appliqué au client LLM (`llm_client.reasoning_effort`) comme `unity_dialogue_orchestrator` ; `none` refusé par 6.2 jamais proposé.
- **Tiroir** : `aside role="dialog" aria-modal` « Contexte de génération », 380 px à droite, ÉCHAP (sans propager) ou « ÉCHAP × » ferme et rend le focus au bouton ; TAB piégé ; le reste de l'enveloppe `inert` pendant qu'il est ouvert (même règle appliquée au tiroir du classeur) ; un seul tiroir/popover de la barre à la fois ; libellés et valeurs de style du board.
- **Cible** : suite du nœud sélectionné (`graphStore.selectedNodeId`), sinon de l'ouverture, nommée dans l'en-tête ; debounce 400 ms ; relancé au changement de cible, fiche, modèle, budget ou raisonnement, jamais à la frappe.
- **Fiches** : « retirer » (fiche liée), bascule COMPLET / EXTRAIT (`linkedEntries[].mode`, catégories qui ont un mode), « + Ajouter une fiche @ » (recherche dans `mentionCatalogs`, `addMentionedEntry`) ; PNJ, PJ, lieu en verrou ; figurant sans action.
- **Fonctions de la colonne Contexte**, dans le tiroir, sur la fiche de scène : SUGGESTIONS (`ContextSuggestionsPanel`, déjà sélectionné = fiche, accepter = ajouter à la fiche) ; OPTIMISER (`ContextOptimizeModal`, appliquer = modes et retraits dans la fiche) ; pour un nœud généré sélectionné, PERTINENCE, USAGE DES SECTIONS et COMPARAISON (`ContextRelevancePanel`, `ContextUsagePanel`, `ContextComparisonView`, inchangés) ; « Règles de contexte » ouvre `ContextRulesEditor` en modale ; « Voir le prompt complet › » ouvre l'aperçu dans `StructuredPromptView`. Les composants restent compatibles avec la page Générer (sélections globales par défaut).
- Context dropping et validation lore envoient `openSceneGeneration(...).contextSelections` et le brief, comme la génération.
- Invité et lecture seule : CONTEXTE en texte, pas de tiroir, aucun appel.
- Spec au-delà de 1 600 tokens : accepté par l'auteur.

**Never:** écran Fiches (lot B), palette (lot C) ; changer le prompt de la génération hors budget et raisonnement ; recalculer des tokens dans le front ; appel LLM facturé ; toucher l'export ou le golden ; retirer la colonne Contexte de la page Générer ; modifier « Voir le prompt » d'un nœud généré.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu | Erreur |
|---|---|---|---|
| Ouvrir CONTEXTE | écrivain, rien de sélectionné | tiroir, suite de l'ouverture, sections, € | — |
| Budget 20 000 | sélecteur | fiche écrite, aperçu et génération avec `max_context_tokens=20000` | — |
| Raisonnement « élevé » | GPT-6.2 Sol | aperçu et génération avec `reasoning_effort=high` | — |
| Modèle sans raisonnement | Mistral | pas de sélecteur, rien envoyé | — |
| Retirer / passer en extrait | fiche liée | fiche modifiée, aperçu relancé | — |
| Accepter une suggestion | panneau | fiche ajoutée à la scène, pas au contexte global | — |
| Aperçu en échec | 4xx/5xx | « APERÇU INDISPONIBLE », aucun chiffre | aucun chiffre périmé |
| ÉCHAP | focus dans le tiroir | fermé, focus sur CONTEXTE, enveloppe plus `inert` | — |
| Invité | guest | texte, aucun appel | — |

</frozen-after-approval>

## Code Map

- `api/routers/graph_cost.py` -- `_build_representative_prompt_for_estimate` (l.74, renvoie une chaîne), `estimate_tokens_per_node` (l.174), `_resolve_model_and_provider` (l.142), `_USD_TO_EUR_RATE`, `TokenEstimationService`, `LLMPricingService` ; nouvel endpoint ici.
- `services/graph_prompt_context.py` -- `render` (l.50) jette `structured_prompt` → `render_built` ; `build(max_context_tokens=…)` (l.111) ; `MemoizedPromptContextFactory` (l.178). `core/prompt/prompt_engine.py` (`BuiltPrompt`, `tokenCount` par section et `ContextItem`), `models/prompt_structure.py`.
- `api/schemas/graph.py` (`EstimateCostRequest` l.71, réponse l.103, `GenerateNodeRequest` l.124, champ `max_context_tokens` modèle l.696), `api/schemas/batch_node_generation.py` ; `api/routers/graph_generation.py` (client l.285, 506), `graph_node_history.py` (régénération, l.293), `services/graph_node_orchestrator.py`, `services/batch_node_generation_service.py` ; `api/routers/graph_router_helpers.py` (`resolve_and_enrich_graph_context` l.24, `create_llm_client_for_router` l.62) ; `services/unity_dialogue_orchestrator.py:309` (application du raisonnement) ; `constants.py:185` (`CONTEXT_TOKENS`, bornes).
- Front, envoi : `store/slices/sceneSlice.ts` (`openSceneGeneration`, `updateScene`), `utils/sceneSheet.ts` (`buildSceneGeneration` l.452, `contextBudget` l.49, `addMentionedEntry` l.542, `newLinkedEntries` l.565), `generationSlice.ts`, `useBatchGenerateFromNodes.ts`, régénération, `hooks/useSceneReplyEstimate.ts` ; `store/llmStore.ts` ; `constants.ts` (`REASONING_EFFORT_MODELS`, `reasoningEffortOptionsFor`, `CONTEXT_TOKENS_LIMITS`).
- Front, tiroir : `components/scene/shell/SceneStatusBar.tsx` (l.105, `openPopover`), `StatusBarPopover.tsx`, `SceneModelPopover.tsx`, `SceneBinderDrawer.tsx` (piège de TAB), `SceneShell.tsx` (l.364) ; `components/scene/SceneBriefField.tsx` (`findMentionQuery`, `mentionCatalogs`), `SceneSheetBar.tsx:340` (`removeLinked` à mutualiser).
- `components/context/` : `ContextSuggestionsPanel`, `ContextOptimizeModal` (lisent `contextStore` : ajouter une source injectable), `ContextRelevancePanel`, `ContextUsagePanel`, `ContextComparisonView`, `ContextRulesEditor` ; `utils/buildContextOptimizeRequest.ts` ; `components/generation/StructuredPromptView.tsx:270`.
- `components/graph/GraphContextDroppingPanel.tsx:28`, `store/slices/uiSlice.ts:105`.

## Tasks & Acceptance

**Execution:**
- [ ] Serveur : `render_built`, fonction de prompt partagée, sections du board, endpoint `prompt-preview` ; `max_context_tokens` et `reasoning_effort` dans les requêtes de generate-node, régénération, lot, estimation, appliqués à la fabrique et au client.
- [ ] `tests/api/test_graph_prompt_preview.py` (+ tests des voies de génération) -- Σ sections, même texte que l'estimation, rôles, figurant, budget transmis, raisonnement appliqué, invité refusé.
- [ ] `api/graph.ts`, `types/graph.ts`, `llmStore.ts`, `sceneSheet.ts` -- client, réglages, envoi par les quatre voies.
- [ ] `hooks/useScenePromptPreview.ts` ; `components/scene/shell/SceneContextDrawer.tsx` (+ sous-composants) ; `SceneStatusBar.tsx` ; `inert` des tiroirs.
- [ ] `components/context/` -- source injectable pour suggestions et optimisation, défaut inchangé pour Générer.
- [ ] `GraphContextDroppingPanel.tsx`, `uiSlice.ts` -- fiche de scène.
- [ ] Vitest : matrice, chaque fonction reprise, compatibilité de la page Générer.
- [ ] `e2e/` -- tiroir ouvert depuis la barre, sections et réglage du budget.
- [ ] README § 13 (lignes « Colonne Contexte GDD », « Colonne droite » et « Colonne Contexte (suggestions…) », part du tiroir), `sprint-status.yaml` (`in-progress`).

**Acceptance Criteria:**
- Given le tiroir ouvert, when on génère la suite affichée, then le prompt envoyé est celui de l'aperçu.
- Given la page Générer, when on utilise suggestions ou optimisation, then elles agissent comme avant sur le contexte global.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_graph_prompt_preview.py -q` et tests des routeurs du graphe -- vert
- `cd frontend && npx vitest run src/components/scene src/components/context --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px : tiroir, sections, budget, raisonnement, suggestions, ÉCHAP.
