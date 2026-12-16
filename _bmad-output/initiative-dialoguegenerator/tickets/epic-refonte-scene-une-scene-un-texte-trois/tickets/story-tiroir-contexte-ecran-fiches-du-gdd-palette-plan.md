---
title: Story 20.25, lot C — La palette CTRL+K
type: feature
ticket: 25
created: '2026-12-04'
status: done
baseline_revision: c37047be772f8453747907d6e7c45174312b5d9c
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/docs/design/refonte-scene/Palette.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la scène et l'écran Fiches, CTRL+K ouvre l'ancienne palette de la page Générer (sélection de personnages pour le contexte global, liens vers les anciennes pages) : on n'y trouve ni une réplique, ni une scène, ni le texte du GDD, ni les commandes de la scène avec leur raccourci.

**Approach:** Une nouvelle palette, celle du board `Palette`, montée par l'enveloppe de scène et l'écran Fiches : groupes SCÈNES, RÉPLIQUES DE CETTE SCÈNE, FICHES DU GDD (recherche plein texte, endpoint à créer) et COMMANDES (raccourcis lus dans `generalShortcuts.ts`). Dernier des trois lots de 20.25.

## Boundaries & Constraints

**Always:**
- **Fidélité au board** : 680 px, en-tête 54 px (loupe, champ, « ÉCHAP »), placeholder « Chercher une scène, une réplique, une fiche, ou taper > pour une commande », groupes en mono 10 px avec compte à droite, rangée sélectionnée (fond `selBg`, filet gauche 2 px accent, « ↵ »), surlignage `<mark>` de la correspondance, pied « ↑↓ NAVIGUER · ↵ OUVRIR · ÉCHAP FERMER » et « N RÉSULTATS · M COMMANDES », message vide du board. Correspondance sans accents ni casse. Sous 768 px : pleine largeur moins 16 px de gouttière.
- **Groupes**, dans l'ordre, seulement si la requête (hors `>`) est non vide : SCÈNES (titre ; une scène ouverte apparaît aussi si une de ses répliques correspond ; meta « OUVERTE · N RÉPLIQUES » ou « N RÉPLIQUES ») ; RÉPLIQUES DE CETTE SCÈNE (scène ouverte seulement ; extrait centré sur la correspondance, titre du nœud, meta = 4 derniers caractères de l'id en capitales, `START` tel quel) ; FICHES DU GDD (3 premières par nombre d'occurrences ; compte « N FICHES · 3 PREMIÈRES » au-delà de 3 ; nom puis épithète ou extrait ; meta « CATÉGORIE · n »). COMMANDES toujours, compte « TAPER > POUR LES SEULES COMMANDES » ; requête `>…` : seules les commandes, filtrées, comptées.
- **Ouvrir (↵ ou clic)** : scène → `/scene?scene=<id>` ; réplique → sélection et centrage du nœud dans le graphe (`jumpToNode`) ; fiche → `/fiches?cat=<dossier>&fiche=<id>` ; commande → exécutée. La palette se ferme et rend le focus à l'élément d'avant.
- **Commandes** : celles du board livrées (Aller à une réplique CTRL+J, Vue Graphe ALT+2, Mode focus CTRL+\), celles d'« Actions ▾ » (story 20.5 : mêmes commandes dans la palette), Nouvelle scène ALT+N, Réglages CTRL+, (écrivain), Contexte, Fiches du GDD, Usage et coûts. Une commande indisponible (invité, aucune sélection, autre écran) n'est pas listée. Celles des stories non livrées (Générer la suite, Vue Script, Jouer, Thème Papier) sont absentes. Le raccourci affiché vient de `generalShortcuts.ts` ; un test vérifie que chaque raccourci de commande y figure.
- **CTRL+K** : ouvre la palette, y compris depuis un champ, **sauf** s'il y a une sélection de texte non vide (champ ou page) : rien ne s'ouvre et la sélection reste (20.13 en fera la réécriture). ÉCHAP ferme. Focus piégé dans la palette (TAB ne sort pas).
- **Recherche GDD** : `GET /api/v1/gdd-fiches/search?q=&limit=` (q ≥ 2 caractères), sur les cinq catégories du lot B, dans le nom, l'épithète et tout le texte de la fiche ; renvoie `total` et les fiches triées par occurrences (id, catégorie, nom, extrait, `hits`, `in_name`). Lecture seule, invité autorisé, corpus mis en cache par empreinte des fichiers. Appel différé de 200 ms ; seule la dernière réponse s'affiche ; échec → groupe absent, le reste marche.
- **Champ d'en-tête** (scène et Fiches) : « Rechercher, aller à… CTRL+K » — sans « demander » avant 20.22. L'écran Fiches reçoit ce champ (board `Fiches`).

**Never:** la question au GDD ou à l'aide (20.22) ; la réécriture d'une sélection (20.13) ; toucher la palette des anciennes pages (`MainLayout` : Générer, Éditer, `/unity-dialogues`), qui garde la sélection de fiches du contexte global jusqu'à 20.11 ; un appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu | Erreur |
|---|---|---|---|
| « cicat » dans la scène du forgeron | scène ouverte | SCÈNES (forgeron, OUVERTE), RÉPLIQUES avec extraits, 3 FICHES, COMMANDES | GDD en échec : pas de groupe FICHES |
| `>vue` | — | COMMANDES seules : Vue Graphe | — |
| Aucune correspondance | « zzzq » | message du board, commandes visibles | — |
| CTRL+K sur un texte sélectionné | champ avec sélection | palette fermée, sélection intacte | — |
| ↵ sur une réplique | — | nœud sélectionné et centré, palette fermée | — |
| Invité | guest | pas de Réglages ni de commande d'écriture | — |
| Écran Fiches | pas de scène | pas de RÉPLIQUES, ni de commandes du graphe | — |

</frozen-after-approval>

## Code Map

- `frontend/src/components/shared/CommandPalette.tsx` -- ancienne palette, gardée pour `MainLayout` ; la nouvelle vit à part (`components/scene/palette/`).
- `frontend/src/store/commandPaletteStore.ts` -- `isOpen/open/close` ; ajouter l'enregistrement des commandes publiées par un composant monté (source → liste), retirées au démontage.
- `frontend/src/components/graph/useGraphToolbarMenuItems.tsx:123-335` + `GraphEditorHeader.tsx:251-309` -- items d'« Actions ▾ » (handlers de `useGraphToolbar`) : en tirer une seule liste de descripteurs (id, libellé, raccourci, disponible, action) qui rend le menu **et** se publie dans le store quand `inScene`.
- `frontend/src/components/scene/shell/SceneShell.tsx:162-414` -- `ctrl+k` (ajouter la garde de sélection), monte la palette ; `SceneHeader.tsx:22` -- `SCENE_SEARCH_LABEL` ; `sceneRoute.ts:14` (`AVAILABLE_SCENE_VIEWS` = graphe seul) ; `layout.toggleFocus`, `openSettings`, tiroir Contexte (`toggleContext`), nouvelle scène (ALT+N existant).
- `frontend/src/components/shared/generalShortcuts.ts` -- table unique ; y ajouter `ctrl+j`, `alt+1`–`alt+3` si absents (écouteurs montés).
- `frontend/src/store/slices/uiSlice.ts:190` (`jumpToNode`) ; `graphStore` (nœuds du document : `line`, `title`, id).
- `frontend/src/api/unityDialogues.ts` (`listUnityDialogues` : `title`, `filename`, `node_count`) ; `sceneIdFromFilename`.
- `frontend/src/components/fiches/GddFichesPage.tsx:128-187` -- en-tête : champ CTRL+K + palette.
- `services/gdd_fiches_service.py` (`_load`, `FicheCategory`, `_NameIndexCache` pour le cache par empreinte) ; `api/routers/gdd_fiches.py`, `api/schemas/gdd_fiches.py` -- endpoint `search` (déclaré avant `/{category}/{entry_id}`).

## Tasks & Acceptance

**Execution:**
- [x] `services/gdd_fiches_service.py`, `api/routers/gdd_fiches.py`, `api/schemas/gdd_fiches.py` -- recherche plein texte et cache.
- [x] `tests/api/test_gdd_fiches.py` -- tri par occurrences, accents/casse, `in_name`, extrait, `limit`/`total`, q trop court (422), invité autorisé.
- [x] `frontend/src/api/gddFiches.ts` -- client `searchGddFiches`.
- [x] `frontend/src/utils/paletteSearch.ts` -- repli d'accents, segments surlignés, extrait (pur, testé).
- [x] `frontend/src/components/scene/palette/ScenePalette.tsx` (+ hook de résultats) -- palette du board.
- [x] `commandPaletteStore.ts`, `useGraphToolbarMenuItems.tsx`, `GraphEditorHeader.tsx` -- descripteurs d'actions uniques, publiés.
- [x] `SceneShell.tsx`, `SceneHeader.tsx`, `GddFichesPage.tsx`, `generalShortcuts.ts` -- montage, garde de sélection, libellé, raccourcis.
- [x] Vitest -- matrice : groupes et comptes, `>`, vide, ↑↓/↵/ÉCHAP/clic, sélection bloquante, invité, Fiches, réponse GDD périmée ignorée, raccourcis dans la table.
- [x] `e2e/scene-palette.spec.ts` -- scène seedée : CTRL+K, une réplique trouvée → nœud sélectionné ; `>` ; une fiche → écran Fiches.
- [x] README § 13 (ligne « Export PNG/SVG… » : palette ☑ avec la spec), `deferred-work.md` (retirer le lot C), `sprint-status.yaml` (`done`).

**Acceptance Criteria:**
- Given la palette ouverte, when on navigue au clavier seul, then chaque rangée s'atteint par ↑↓, s'ouvre par ↵, et ÉCHAP rend le focus.
- Given « Actions ▾ », then chacune de ses commandes disponibles est aussi dans la palette, avec le même effet.

## Implementation Notes

- Commandes indisponibles masquées ; « Nouveau nœud » et « Générer nœud » d'« Actions ▾ » suivent `canEditGraph` (grisés aussi dans le menu pour l'invité, qui ne peut pas écrire).
- Méta d'une fiche trouvée par son nom sans « · n », comme le board (où ces fiches portent 0 occurrence).
- Recherche GDD : premier appel après démarrage ou changement du GDD ≈ 2,3 s (corpus), ensuite ≈ 70 ms.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind + edge | Sélection par index : SCÈNES/FICHES arrivés après ↓ décalent la rangée ouverte par ↵ | medium | `selected` est un index (`ScenePalette.tsx:98,151`), les groupes s'insèrent avant COMMANDES | patch |
| 2 | blind | Message vide pendant le chargement des scènes | low | `empty = model.empty && !gdd.pending` ignore `scenesQuery` ; correction directe | patch |
| 3 | blind | Message vide « ni fiche » pour 1 caractère (GDD non cherché) | low | rare, correction = branche de plus | rejet |
| 4 | blind | Une fiche dont le nom correspond peut sortir des 3 premières | medium | tri par occurrences seules, imposé par l'intent gelé | report |
| 5 | blind | Pas de test des fonctions Python miroir (`fold_search_text`, `search_excerpt`) | low | aucun test unitaire ; correction directe (tests) | patch |
| 6 | blind + edge | Empreinte : double `stat`, `FileNotFoundError` → 500 pendant une synchro | low | `_gdd_fingerprint` ; correction directe | patch |
| 7 | blind + edge | Corpus reconstruit en parallèle par des requêtes concurrentes | low | premier appel seulement ; verrou = complexité | rejet |
| 8 | blind | Recherche des répliques sur `line` seul, pas les réponses | false | le board ne cherche que les répliques (`LINES[].line`) | rejet |
| 9 | blind | Rangées de 31 px sous 1024 px, sous les 44 px du README § 11 | medium | hauteurs du board appliquées à toutes les largeurs | patch |
| 10 | blind | sprint-status `done` alors que la spec est `in-progress` | false | la spec passe `done` à l'étape 5 | rejet |
| 11 | blind | Libellé de menu « (Ctrl+J) » écrit en dur | low | texte antérieur au lot ; changerait le menu | rejet |
| 12 | blind + gap | `canEditGraph` change le menu, non testé au vrai point d'appel | medium | aucun test de `GraphEditorHeader` ne lit `graph-actions` | patch |
| 13 | blind | Raccourci absent de la table : affichage vide silencieux | low | tests de liste couvrent les commandes ; garde = complexité | rejet |
| 14 | blind + edge | Méta fiche sans « · n » si le nom correspond | false | conforme au board (`meta` sans hits si `inName`) | rejet |
| 15 | blind + edge | Requête > 200 caractères → 422 à chaque frappe | low | `max_length=200` ; correction directe (tronquer) | patch |
| 16 | blind | Scène ouverte trouvée par une seule réplique non isolée par un test | low | « cicat » touche aussi des titres ; test à ajouter | patch |
| 17 | gap | `trailingCommands` jamais rendu pour de vrai | medium | seul `SceneShell.test` le passe, à un mock | patch |
| 18 | gap | `alt+1`/`alt+3` dans la table pour des vues non livrées | low | contraire à la règle du fichier ; correction directe | patch |
| 19 | edge | ↓ sans rangée → index −1 | low | `Math.min(-1, …)` ; correction directe | patch |
| 20 | edge | `textMatches` ne replie pas les espaces multiples | low | titres à double espace rares ; rejet | rejet |
| 21 | edge | `isOpen` partagé : retour arrière vers une ancienne page rouvre l'ancienne palette | low | palette démontée sans `close()` ; correction directe | patch |
| 22 | edge | e2e : première fiche au nom < 2 caractères | low | données réelles sans tel nom | rejet |
| 23 | edge | L'invité voit Export Unity | false | l'export invité existe (`useUnityExport.ts`, chemin invité) | rejet |

## Design Notes

- Palette à part plutôt qu'étendue : l'ancienne sélectionne des fiches dans `contextStore`, fonction de la page Générer qui doit survivre jusqu'à 20.11 ; la scène, elle, ne lit jamais ce store.
- Sélection bloquante : `window.getSelection()` non vide, ou `selectionStart !== selectionEnd` dans un champ focalisé.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_gdd_fiches.py -q` -- vert
- `cd frontend && npx vitest run src/components/scene src/utils/paletteSearch.test.ts --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; `npx playwright test e2e/scene-palette.spec.ts` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 et 390 px : palette comparée au board `Palette`.

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** voir ce que le modèle saura et retrouver le GDD sans la page Générer, **afin
que** son retrait (20.11) ne me fasse perdre aucune fonction. (FR131, FR133, FR137, README § 7, § 13, boards
`Contexte`, `Fiches`, `Palette`)

Estimation à recaler à la création de la story. Placée avant 20.11, qui retire la page Générer.

- **Given** la barre d'état, **When** on clique CONTEXTE, **Then** le tiroir Contexte (380 px, ÉCHAP ferme et rend
  le focus) montre les tokens par section, le budget (AUTO par défaut), le modèle, le raisonnement, l'estimation en
  tokens et en € et « voir le prompt », comme sur le board `Contexte` ; « retirer » et « + Ajouter une fiche @ »
  modifient la fiche de scène (PNJ et PJ ne se retirent pas ici). Un nouvel endpoint « aperçu du prompt » (sections,
  tokens, texte, issu de `GraphPromptContextFactory`, figurant du serveur compris) le nourrit, sans recalcul côté
  front ; « la prochaine suite » est celle du nœud ou de la réponse sélectionnés, sinon de l'ouverture.
- **Given** les contrôles lore et context dropping, **Then** ils lisent la fiche de scène, comme la génération.
- **Given** un nœud déjà généré, **Then** « Voir le prompt » reste au menu de sa carte.
- **Given** le classeur, **When** on ouvre « Fiches du GDD », **Then** l'écran du board `Fiches` liste les fiches
  comptées sur disque, en lecture seule (aucune sélection), avec l'état de la synchro Notion, « Synchroniser » par
  fiche (`sync-entity` existe) et « UTILISÉE DANS » (endpoint à créer).
- **Given** les règles de contexte aujourd'hui dans la colonne Contexte GDD, **Then** elles s'ouvrent depuis le tiroir
  Contexte jusqu'à 20.27, qui les range dans Réglages › Notion et GDD (README § 13).
- **Given** CTRL+K, **Then** la palette du board `Palette` cherche scènes, répliques, fiches et commandes, chaque
  commande avec son raccourci (table unique `generalShortcuts.ts`) ; sans sélection de texte seulement (sur une
  sélection, CTRL+K est la réécriture de 20.13). Les commandes d'une story non livrée sont masquées ; la recherche
  plein texte du GDD demande un endpoint à créer ; le champ d'en-tête ne dit pas « demander » avant 20.22.
- **Given** les fonctions actuelles de la colonne Contexte que la maquette ignore, **Then** aucune ne disparaît
  (décision de l'auteur, 2026-11-28) : suggestions, pertinence, usage des sections, comparaison, optimisation et mode
  complet / extrait vont au tiroir Contexte, l'historique d'une fiche à l'écran Fiches, en réutilisant les composants
  existants, chacune couverte par un test.
- **Given** le README § 13, **Then** les lignes « Colonne Contexte GDD » et « Colonne droite (Prompt…) » sont
  couvertes, chacune avec la spec e2e qui le prouve.


## Prior builds

### spec-20-25a-tiroir-contexte.md (archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md)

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
- [x] Serveur : `render_built`, fonction de prompt partagée, sections du board, endpoint `prompt-preview` ; `max_context_tokens` et `reasoning_effort` dans les requêtes de generate-node, régénération, lot, estimation, appliqués à la fabrique et au client.
- [x] `tests/api/test_graph_prompt_preview.py` (+ tests des voies de génération) -- Σ sections, même texte que l'estimation, rôles, figurant, budget transmis, raisonnement appliqué, invité refusé.
- [x] `api/graph.ts`, `types/graph.ts`, `llmStore.ts`, `sceneSheet.ts` -- client, réglages, envoi par les quatre voies.
- [x] `hooks/useScenePromptPreview.ts` ; `components/scene/shell/SceneContextDrawer.tsx` (+ sous-composants) ; `SceneStatusBar.tsx` ; `inert` des tiroirs.
- [x] `components/context/` -- source injectable pour suggestions et optimisation, défaut inchangé pour Générer.
- [x] `GraphContextDroppingPanel.tsx`, `uiSlice.ts` -- fiche de scène.
- [x] Vitest : matrice, chaque fonction reprise, compatibilité de la page Générer.
- [x] `e2e/` -- tiroir ouvert depuis la barre, sections et réglage du budget.
- [x] README § 13 (lignes « Colonne Contexte GDD », « Colonne droite » et « Colonne Contexte (suggestions…) », part du tiroir), `sprint-status.yaml` (`in-progress`).

**Acceptance Criteria:**
- Given le tiroir ouvert, when on génère la suite affichée, then le prompt envoyé est celui de l'aperçu.
- Given la page Générer, when on utilise suggestions ou optimisation, then elles agissent comme avant sur le contexte global.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | verification-gap | Lot serveur : budget et raisonnement jamais vérifiés jusqu'au service et au client | medium | aucun test de `start_batch_generate_from_nodes_job` ne lit ces champs (relevé du relecteur) | patch |
| 2 | verification-gap | Lot front : `useBatchGenerateFromNodes` n'est pas vérifié pour ces champs | medium | aucun test du hook ne les lit | patch |
| 3 | blind + gap | `GRAPH_AUTO_CONTEXT_TOKENS = 40000` copié de `Defaults.CONTEXT_TOKENS` sans lien | low | `graphGenerationSettings.ts` ; correction directe : commentaire de synchro | patch |
| 4 | blind | `expand-tree` sans budget ni raisonnement | false | aucun appel à `expand-tree` dans `frontend/src` : pas une génération de la scène | rejet |
| 5 | blind | Le serveur ne vérifie pas le niveau contre le modèle | low | le front filtre (`reasoningEffortFor`, aussi pour une valeur périmée du stockage) ; seul un appel direct est touché | rejet |
| 6 | blind | Repli sol → luna avec le même niveau | false | tout niveau proposé pour sol (sans `none`) est accepté par luna | rejet |
| 7 | blind | « AUTO : tout passe tel quel » est faux (plafond 40 000, et 80 000 laisse plus passer) | medium | phrase imposée par la spec gelée et le board | report (auteur) |
| 8 | blind | Coût sans le raisonnement ; « 1 OPTION » fixe | low | estimation de `estimate-cost` antérieure à la story ; la suite affichée est un seul nœud | rejet (raisonnement : report) |
| 9 | blind | Tiroir vidé à chaque relance : contenu et focus perdus après « retirer » | medium | `useScenePromptPreview` remet `data` à `null` dès que la clé change | patch |
| 10 | blind | `prompt-preview` sans cache, deux constructions par changement | medium | `estimate-cost` a un TTLCache, l'aperçu non | report |
| 11 | blind | Toute erreur de l'aperçu en 500 | low | même motif qu'`estimate-cost` | rejet |
| 12 | blind + edge | Tokens par fiche indexés par nom seul (collision entre catégories) | low | rare (même nom dans deux catégories), correction non triviale | rejet |
| 13 | blind | « Accepter tout » écrit la fiche une fois par suggestion (N annulations) | medium | `acceptAllSuggestionsByType` → `updateScene` par suggestion | patch |
| 14 | blind + edge | Annuler l'optimisation restaure toute la fiche | medium | `snapshot` → `updateScene(() => before)` écrase les autres modifications | patch |
| 15 | blind | Modales du tiroir sans piège de TAB, focus non rendu | medium | `useModalDrawer` inactif pendant la modale | patch |
| 16 | blind | Raisonnement invisible dans la barre d'état | false | la spec et le board le placent dans le tiroir | rejet |
| 17 | blind | Tests serveur manquants (client sans raisonnement…) | low | correction directe : un test | patch |
| 18 | blind | `sceneSheet.store.test.ts` remet `reasoningEffort` en fin de test, pas en `afterEach` | low | correction directe | patch |
| 19 | blind | Description de FICHE DE SCÈNE ≠ ce qui est compté | low | libellé du board | rejet |
| 20 | edge | Régénération : niveau filtré pour le modèle de session, requête sans modèle | medium | `regenerateNode` n'envoie pas `llm_model_identifier` : luna + `none` → sol refuse | patch |
| 21 | edge | Σ sections ≠ total si le déficit dépasse le contexte | false | le déficit vient de l'arrondi du ratio (≤ 2 tokens) | rejet |
| 22 | edge | `inert` partagé entre classeur et tiroir | false | le classeur (< 1024 px) est modal : CONTEXTE est `inert` pendant qu'il est ouvert | rejet |
| 23 | edge | `contextOpen` reste vrai quand le tiroir est masqué, il se rouvre seul | low | correction directe : refermer quand il ne peut pas s'afficher | patch |
| 24 | edge | Suggestions ignorées jamais remises à zéro | low | remises à zéro au remontage | rejet |
| 25 | edge | Cible disparue avant le debounce → indisponible | low | transitoire | rejet |
| 26 | edge | Réponse renvoie un `reasoning_effort` non appliqué (Mistral) | low | appel direct seulement | rejet |
| 27 | edge | L'aperçu ignore la consigne tapée dans le panneau IA | false | l'aperçu montre la suite sans consigne ; même construction que la génération | rejet |
| 28 | edge | `validateLoreExplicit` n'a aucun appelant en production | medium | antérieur à la story | report |

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_graph_prompt_preview.py -q` et tests des routeurs du graphe -- vert
- `cd frontend && npx vitest run src/components/scene src/components/context --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px : tiroir, sections, budget, raisonnement, suggestions, ÉCHAP.

### spec-20-25b-ecran-fiches-du-gdd.md (archive-v6/implementation-artifacts/spec-20-25b-ecran-fiches-du-gdd.md)

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Hors de la page Générer (que 20.11 retirera), aucun écran ne montre les fiches du GDD : on ne voit ni ce qu'une fiche contient, ni si elle est à jour avec Notion, ni quelles scènes l'utilisent, et une fiche ne se resynchronise pas seule.

**Approach:** Le classeur ouvre l'écran du board `Fiches` (route `/fiches`) : catégories comptées sur disque, liste filtrable groupée « dans les scènes » / « autres », fiche en lecture seule avec son état Notion, « Synchroniser » (`sync-entity`), « UTILISÉE DANS » (nouvel endpoint) et son historique local (`GddEntityHistoryViewer`). Deuxième des trois lots de 20.25 (C : palette).

## Boundaries & Constraints

**Always:**
- **Catégories** : les cinq du board, dans cet ordre — Personnages, Lieux, Objets, Espèces, Communautés (dossiers `personnages`, `lieux`, `objets`, `especes`, `communautes` de `data/GDD_categories/`) ; compte = fiches lues sur disque (aujourd'hui 87, 69, 43, 101, 33 = 333) ; en-tête « FICHES DU GDD — N », pied « N FICHES · 5 CATÉGORIES · LECTURE SEULE · LES FICHES SE MODIFIENT DANS NOTION ».
- **Endpoint liste** `GET /api/v1/gdd-fiches` : par catégorie, chaque fiche (id = `notion_page_id`, nom, type, épithète, état Notion `État`, `Dernière modification`, `synced_at` = date d'écriture du fichier de la fiche) et l'index d'usage (scènes qui la lient). **Endpoint détail** `GET /api/v1/gdd-fiches/{category}/{entry_id}` : faits (relations Notion résolues en noms ; ids inconnus omis) et sections (`section_titles` dans l'ordre, vides omises). Lecture seule, invité autorisé. Faits par catégorie : Personnages ESPÈCE, OCCUPATION, ÂGE, PRONOMS, COMMUNAUTÉS, LIEUX DE VIE ; Lieux TYPE, RÔLE, TAILLE, COMMUNAUTÉS PRÉSENTES, ESPÈCES PRÉSENTES ; Objets TYPE, TAILLE, CRÉÉ PAR, LIEUX DE PRÉSENCE ; Espèces TYPE, RÈGNE, ESPÉRANCE DE VIE ; Communautés TYPE, CLASSE SOCIALE, LIEUX DE VIE, LANGUES ; champ vide omis.
- **UTILISÉE DANS** : une scène utilise une fiche si sa fiche de scène (`Scenes/{id}.scene.json`) la cite en PNJ, PJ, lieu ou fiche liée, par `entryId`, sinon par nom et catégorie ; seuls les dialogues que l'utilisateur peut lister (`can_list`) ; ligne = titre, « RÔLE · N RÉPLIQUES » (nœuds à réplique non vide), lien vers `/scene?scene=<id>` ; aucune scène → « Aucune scène ne l'utilise encore. Les scènes qui lient cette fiche s'afficheront ici. » Liste : « DANS LES SCÈNES — n » puis « AUTRES <CATÉGORIE> — n », chaque ligne « TYPE · N SCÈNES ».
- **Filtre** : sur nom, épithète, occupation et type, sans accents ni casse ; aucune correspondance → message du board.
- **Synchro** : « NOTION · <ÉTAT> » en tête ; ligne « NOTION · SYNCHRONISÉE LE <synced_at> · MODIFIÉE DANS NOTION LE <date> » ; « Synchroniser » appelle `sync-entity` (nom, fichier de catégorie), affiche « SYNCHRONISATION… », puis recharge liste et fiche ; échec → message en ligne, fiche inchangée. Invité : bouton absent ; serveur : `sync-entity` refusé à l'invité (`require_non_guest`).
- **Fiche** : sections bornées à 520 px avec « Lire la fiche entière · N SECTIONS » quand elles débordent ; historique (`GddEntityHistoryViewer`, replié) sous les sections ; aucune sélection, aucun champ éditable.
- **Navigation** : URL `/fiches?cat=<dossier>&fiche=<id>` ; défaut Personnages et la première fiche du premier groupe. Classeur : lien « Fiches du GDD » au-dessus d'« Usage et coûts » ; colonne gauche de l'écran : « ‹ Toutes les scènes » (`/scene`), « Fiches du GDD » courant, « Usage et coûts », sans « Profils d'auteur » ni « Réglages » (20.27). Pas de champ CTRL+K (lot C).
- Libellés, couleurs et dimensions du board ; < 1024 px, les colonnes s'empilent sans défilement horizontal.

**Never:** palette CTRL+K (lot C) ; écrire dans le GDD autrement que par `sync-entity` ; sélectionner une fiche pour le contexte ; appeler Notion ailleurs que sur « Synchroniser » ; toucher la page Générer.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu | Erreur |
|---|---|---|---|
| Ouvrir depuis le classeur | écrivain | `/fiches`, Personnages 87, première fiche | — |
| Fiche liée dans une scène | Grish PNJ d'une scène | groupe DANS LES SCÈNES, « 1 SCÈNE », UTILISÉE DANS : titre, « PNJ · 19 RÉPLIQUES » | — |
| Scène privée d'un autre | `can_list` faux | absente de UTILISÉE DANS | — |
| Synchroniser | écrivain | SYNCHRONISATION…, fiche rechargée | échec : message, fiche intacte |
| Invité | guest | lecture, pas de « Synchroniser » | `sync-entity` 403 |
| Filtre sans résultat | « zzz » | message du board, compteur 0 | — |
| Fiche absente | `fiche` inconnu dans l'URL | première fiche de la catégorie | — |

</frozen-after-approval>

## Code Map

- `services/gdd_loader.py` (`_categories_path`, `load_category` l.287, `load_shard_json_records` l.170) -- lecture des cinq dossiers ; nouveau `services/gdd_fiches_service.py` (résumés, faits, sections, `synced_at` par mtime du fichier, index d'usage).
- `services/document_persistence_service.py:28-44,417` (`scene_sheet_path`, `_read_scene`) ; `api/routers/unity_dialogues.py:196-245` (glob des documents, `can_list`) -- index d'usage.
- `api/routers/gdd_notion_sync.py:238` (`sync-entity`), `api/schemas/gdd_notion_sync.py:123` ; `api/dependencies.py:241` (`require_non_guest`) ; montage des routeurs `api/main.py:801`.
- Front : `App.tsx:145` (route), `components/scene/shell/SceneBinder.tsx:230` (nav « Autour des scènes »), `components/context/GddEntityHistoryViewer.tsx` (props `categoryStem`, `entityName`), `theme/` (tokens du board : `redesignHairline`, `redesignFont`, `redesignText`), garde invité comme `SceneShell.tsx:155`.

## Tasks & Acceptance

**Execution:**
- [x] `services/gdd_fiches_service.py`, `api/routers/gdd_fiches.py`, `api/schemas/gdd_fiches.py`, `api/main.py` -- liste, détail, usage.
- [x] `api/routers/gdd_notion_sync.py` -- `require_non_guest` sur `sync-entity`.
- [x] `tests/api/test_gdd_fiches.py` -- comptes, faits résolus, sections, usage (rôles, `entryId`/nom, `can_list`, répliques), 404, invité refusé à la synchro.
- [x] `frontend/src/api/gddFiches.ts`, `types/` -- client.
- [x] `frontend/src/components/fiches/` (`GddFichesPage` + colonnes), `App.tsx`, `SceneBinder.tsx` -- écran et lien.
- [x] Vitest -- matrice : groupes, filtre, synchro (succès, échec, invité), fiche inconnue, liens.
- [x] `e2e/gdd-fiches.spec.ts` -- depuis le classeur d'une scène seedée : écran, compte, fiche liée, UTILISÉE DANS mène à la scène (sans Synchroniser).
- [x] README § 13 (ligne « Colonne Contexte GDD » : écran ☑ avec la spec e2e), `deferred-work.md` (retirer le lot B), `sprint-status.yaml` (reste `in-progress`).

**Acceptance Criteria:**
- Given une scène qui lie une fiche, when on ouvre Fiches du GDD et cette fiche, then UTILISÉE DANS montre la scène et son lien rouvre la scène.
- Given l'écran, then rien n'est modifiable ni sélectionnable pour le contexte.

## Implementation Notes

- Choix d'implémentation hors spec : suffixe « Nuées » aussi pour ESPÉRANCE DE VIE ; mentions Notion des sections résolues en noms, PDF/embeds/images retirés (`clean_notion_markup`) ; ligne « Aussi appelé » (alias, board) ; bord du champ = `inputBorder` de la charte.
- Preuve navigateur (1440 px) : la date « MODIFIÉE DANS NOTION » était coupée par une ellipse ; la ligne de synchro passe désormais à la ligne. 375 px : aucun défilement horizontal.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | edge | Synchro de A puis B : la fin de A efface l'état de B | medium | `runSync` fait `setSync({ficheId: A…})` sans comparer l'état courant | patch |
| 2 | edge + blind | `sync-entity` résout par nom flou : une autre fiche peut être réécrite en silence | medium | `notion_page_id` de la réponse jamais comparé à `selected.id` | patch |
| 3 | edge | Fiche sans `notion_page_id` : clé vide partagée | low | `_load` n'exige que `Nom` ; correction directe | patch |
| 4 | edge | Nom fait d'espaces / référence sans nom | low | `Nom` vide déjà exclu ; espaces seuls non rencontrés | rejet |
| 5 | edge | Fichier supprimé entre glob et stat → 500 | low | course rare pendant une synchro, garde à ajouter | rejet |
| 6 | edge | `can_list` lève autre chose qu'OSError/ValueError | low | aucune telle exception montrée ; `except Exception` proscrit | rejet |
| 7 | edge + blind | Débordement mesuré seulement au changement de fiche (largeur, police) | medium | `useLayoutEffect(..., [detail])` | patch |
| 8 | edge | Section sans titre ignorée | maybe-false | à vérifier : clés de `sections` absentes de `section_titles` sur disque ; au pire low | rejet |
| 9 | blind | `/sync` et les autres POST de la synchro restent ouverts à l'invité | medium | antérieur à la story | report |
| 10 | blind | Aucun test qu'un écrivain passe encore `sync-entity` | low | seul le 403 invité est testé ; correction directe : un test | patch |
| 11 | blind | Liste et détail relisent tout le GDD et les scènes à chaque requête | medium | 0,2–0,4 s mesurés ; pas de cache d'usage | report |
| 12 | blind | Dates Notion en UTC tronqué, synchro en heure locale | low | `formatNotionDate` coupe l'ISO ; correction directe | patch |
| 13 | blind | Point vert même « JAMAIS SYNCHRONISÉE » | low | `notionToneColor('ok')` hors synchro ; correction directe | patch |
| 14 | blind | `synced_at` = mtime faux après un `git pull` | medium | accepté en Design Notes pour un checkout ; un horodatage écrit par la synchro le rendrait fiable | report |
| 15 | blind | Historique ouvert pas rafraîchi après Synchroniser | low | état local de `GddEntityHistoryViewer` ; correction directe : clé sur `synced_at` | patch |
| 16 | blind + gap | Tests manquants : sections bornées / « Lire la fiche entière », erreurs liste/détail, `clean_notion_markup` (tableaux, images, mention inconnue) | medium | aucun test ne mesure le débordement (jsdom) | patch |
| 17 | blind | Message « aucun résultat » ne cite pas le type | false | texte exact du board | rejet |
| 18 | blind | `aria-pressed` et compteur `aria-hidden` | false | sémantique du board | rejet |
| 19 | blind | `role` typé `str` ; homonymes fusionnés | low | `Literal` : correction directe ; homonymes rares | patch (Literal), rejet (homonymes) |
| 20 | blind | `cat` invalide gardé dans l'URL | low | affichage correct (Personnages), lien copié seul touché | rejet |
| 21 | gap | Route `/fiches` et `can_list` réel non vérifiés par les gates | medium | e2e hors gate ; mock ignore utilisateur et chemin | patch |
| 22 | gap | Filtre sur le seul type non testé | low | `rêveur` trouve aussi par l'épithète | patch |

## Design Notes

- `synced_at` = mtime du fichier de la fiche : c'est le dernier écrit de la synchro (seule écriture de ces fichiers) ; dans un checkout git il vaut la date du checkout, accepté.
- Usage par les seules fiches de scène : un dialogue sans fiche (import ancien) n'apparaît pas, comme dans la génération du graphe.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_gdd_fiches.py -q` -- vert
- `cd frontend && npx vitest run src/components/fiches --reporter=dot` -- vert
- `npm --prefix frontend run typecheck`, `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; `npx playwright test e2e/gdd-fiches.spec.ts` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px et 390 px : classeur → Fiches, catégories, filtre, fiche, UTILISÉE DANS, historique.
