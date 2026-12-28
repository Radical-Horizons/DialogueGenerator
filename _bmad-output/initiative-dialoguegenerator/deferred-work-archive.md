# Reports clos

Entrées sorties telles quelles de `deferred-work.md` par `scripts/archive_deferred_work.py`,
dans l'ordre de leur clôture. En lecture seule : un sujet qui revient s'ouvre comme une
nouvelle entrée de `deferred-work.md`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-se-connecter-et-se-deconnecter-du-systeme-fr65-plan.md`
  summary: Garantir atomiquement qu'une désactivation concurrente ne puisse pas se produire entre la vérification du compte et la signature d'un token.
  evidence: Login et refresh lisent l'état actif puis signent le token sans verrou transactionnel; la désactivation persistée appartient à la story 7.3.
  status: done (tri du 2026-12-25) — api/services/auth_service.py:589-610 : `get_user_from_payload` relit le compte à chaque requête (actif et `token_version`), donc un jeton signé pendant une désactivation est refusé dès la requête suivante.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md`
  summary: Liens invités par dialogue (`share_links`, token URL) — **hors intérêt produit** (rétro Epic 7, 2026-07-20). Ne pas replanifier ; l’invité retenu est uniquement la session app-wide lecture seule.
  evidence: Décision Project Lead en rétrospective ; FR68 epic-07 historique obsolète.
  status: cancelled

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md`
  summary: Appliquer `require_non_guest` de façon systématique à tous les POST métier restants (config write, presets, GDD sync, quality LLM) plutôt qu’aux seuls chemins génération/mutation document.
  evidence: La revue 7.5 a durci generate-node, streaming jobs, unity-dialogue et save-and-write ; d’autres routes authentifiées restent appelables par un JWT guest sans écrire de documents.
  status: done (tri du 2026-12-25) — api/authz.py (`deny_guest_by_default`) est posé sur toute l'application en api/main.py:366, avec le test tests/api/test_guest_deny_by_default.py.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md`
  summary: Rafraîchir `share_count` / badges liste après invite ou révocation depuis le panneau ou la modal.
  evidence: Revue 7.7 — le panneau se met à jour localement mais la liste conserve l'ancien compte jusqu'au prochain fetch.
  status: sans objet (tri du 2026-12-25) — `share_count` n'est plus qu'un champ de type (frontend/src/types/api.ts:499) : aucun écran n'affiche ce badge depuis le retrait de l'ancienne liste.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md`
  summary: Piège de focus / restauration focus pour DialoguePermissionsPanel (et alignement SharingModal).
  evidence: Revue 7.7 — `aria-modal` seul ; même dette que la modal Partager 7.6.
  status: done (tri du 2026-12-25) — frontend/src/components/scene/SceneSheetMenu.tsx:313-325 enveloppe ces fenêtres dans `SceneWindowFocus` (frontend/src/components/scene/SceneWindow.tsx:39) : focus initial, piège de TAB, retour du focus, ÉCHAP.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md`
  summary: Étendre la grille responsive toolbar UnityDialogueEditor pour Permissions + Partager en layout narrow.
  evidence: Revue 7.7 — zones CSS historiques à 4 actions ; boutons supplémentaires peuvent créer des lignes implicites.
  status: sans objet (tri du 2026-12-25) — `UnityDialogueEditor` n'existe plus dans frontend/src ; partage et droits s'ouvrent depuis frontend/src/components/scene/SceneSheetMenu.tsx:313.

- source_spec: `_bmad-output/backlog/story-guest-first-auth-entry-plan.md`
  summary: Retirer le short-circuit axios refresh token sous `import.meta.env.DEV` dans `frontend/src/api/client.ts`.
  evidence: Préexistant ; exposé par guest-first + DISABLE_AUTH=false — refresh JWT mid-session toujours skippé en Vite DEV.
  status: done (tri du 2026-12-25) — frontend/src/api/client.ts:66-120 renouvelle le jeton dans tous les modes ; `import.meta.env.DEV` n'y sert plus qu'aux journaux.

- source_spec: `_bmad-output/backlog/story-silent-unity-model-migration-plan.md`
  summary: Ajouter un test d'intégration boot draft gpt-5.4 + store sol sans bandeau.
  evidence: Revue Quick Dev — seuls des unitaires isolés couvrent detect/store ; le parcours loadDraft+sync n'est pas exercé bout-en-bout.
  status: sans objet (tri du 2026-12-25) — Le brouillon de la page Générer et `loadDraft` n'existent plus dans frontend/src ; l'initialisation du modèle est testée en frontend/src/store/llmStore.defaultModel.test.ts.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-infrastructure-setup-brownfield/tickets/story-multi-provider-llm-avec-openrouter-extension-adr-plan.md`
  summary: Validation stricte du provider localStorage et message explicite si bascule modèle Unity silencieuse.
  evidence: Edge Case Hunter — pattern de fallback déjà utilisé pour GPT-5.6 ; hors scope MVP OpenRouter.
  status: done (tri du 2026-12-25) — un modèle absent du catalogue est refusé avec son nom (422 `LLM_MODEL_UNKNOWN`, `factories/llm_factory.py` `require_known_model`) au lieu de rendre du texte factice ; tests `TestUnknownModel` et `test_model_out_of_catalog_is_422_and_named`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-rechercher-des-dialogues-nom-personnage-lieu-plan.md`
  summary: Recherche de dialogues insensible aux accents (« uresair » → « Uresaïr ») en normalisant les diacritiques côté filtre.
  evidence: Revues adversarial + edge-case — pour un jeu FR à noms accentués, l'utilisateur tape sans accents ; la spec 8.2 ne couvre que l'insensibilité à la casse. Valeur réelle, mais au-delà du périmètre MVP figé.
  status: done (tri du 2026-12-25) — frontend/src/utils/sceneHomeFilters.ts:51-62 ignore casse, accents et ligatures, et l'index serveur est en `unicode61` (migrations/007_dialogues_search_fts.sql) ; test en SceneHome.test.tsx:487.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-filtrer-les-dialogues-par-metadonnees-date-auteur-plan.md`
  summary: Modéliser et exposer un statut éditorial de dialogue (Validé / En cours / Brouillon) pour le filtre FR82.
  evidence: Story 8.3 MVP — aucune source persistée (ni dialogues_index, ni JSON Unity, ni API) ; tags nœud et validationMode ne conviennent pas. Nécessite schéma + UI d'édition avant le filtre statut.
  status: sans objet (décision de l'auteur, 2026-12-26) — « À VALIDER » et « SUITES À ÉCRIRE » suffisent : pas de statut manuel par scène.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-creer-des-collections-dossiers-de-dialogues-fr84-plan.md`
  summary: Couverture RTL complète des AC UI (ajout batch?filtre, 2 badges+clic, rename/delete toast) et refresh collections après delete dialogue.
  evidence: Verification-gap — couvert API + hook + manager create ; parcours liste intégrés reportés.
  status: done (tri du 2026-12-25) — frontend/src/hooks/useDialogueBatchActions.test.ts:170-225, SceneHome.test.tsx:598-632, 839-933 et 1023-1058, et e2e/scene-home.spec.ts:140-184 couvrent ces parcours ; les deux badges appartenaient à la liste retirée.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-indexer-les-dialogues-pour-recherche-rapide-1000-plan.md`
  summary: Rebuild FTS shadow/swap + backfill auto corpus existant.
  evidence: Revues 8.6 — clear_all pendant rebuild vide l'index ; pas de reindex auto au startup pour peupler un corpus jamais indexé.
  status: done (tri du 2026-12-25) — la reconstruction n'efface plus l'index, elle retire à la fin les scènes sans fichier ; index jamais construit ou interrompu : rempli au démarrage (`services/dialogue_index_service.py` `rebuild_if_needed`). Le texte indexé n'est plus tronqué (migration 015). Tests `tests/services/test_dialogue_index_service.py`.

# RESOLVED 2026-08-11 — reset statut running stale au boot
# - source_spec: spec-8-6 … crash laissait rebuild_status='running' en base (CAS durable),
#   bloquant tout futur POST /reindex en 409 permanent jusqu'à intervention manuelle.
#   Fix : services/repositories/sqlite/bootstrap.py::_reset_stale_dialogue_search_rebuild,
#   appelé depuis initialize_database() juste après les migrations. Tests :
#   tests/services/repositories/sqlite/test_bootstrap.py.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-afficher-les-metadonnees-d-un-dialogue-nodes-cout-plan.md`
  summary: Afficher un statut éditorial (Validé / En cours / Brouillon) dans le panneau métadonnées FR86.
  evidence: Décision A1 ? aucun champ persisté ; déjà différé en 8.3 pour le filtre. Nécessite schéma + UI d?édition avant affichage.
  status: sans objet (décision de l'auteur, 2026-12-26) — même choix : pas de statut manuel par scène.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-afficher-les-metadonnees-d-un-dialogue-nodes-cout-plan.md`
  summary: Historique détaillé des modifications d?un dialogue dans le panneau métadonnées.
  evidence: AC epic renvoie à Story 10.5 ; MVP 8.7 se limite à last_modified_by + username.
  status: done (tri du 2026-12-25) — services/scene_version_service.py et frontend/src/components/scene/versions/SceneVersionsDrawer.tsx livrent l'historique daté des versions d'une scène (story 10.5), dans un tiroir et non dans le panneau de métadonnées.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-afficher-les-metadonnees-d-un-dialogue-nodes-cout-plan.md`
  summary: Requete couts LLM ciblee par document_ids (eviter get_all_dialogues_costs a chaque listing).
  evidence: Revue 8.7 — filtrage wanted apres scan global ; corpus usage_*.json toujours lu en entier.
  status: done (tri du 2026-12-25) — services/repositories/llm_usage_repository.py:294-314 garde les lignes de coût par jour et ne relit qu'un fichier modifié : les `usage_*.json` ne sont plus relus à chaque listing.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-afficher-les-metadonnees-d-un-dialogue-nodes-cout-plan.md`
  summary: Clarifier en UI cout/noeud document vs avg cout/generation du breakdown 1.12.
  evidence: Adversarial — deux semantiques cote a cote ; FR86 calcule sur count_nodes JSON.
  status: done (tri du 2026-12-25) — `services/llm_usage_service.py` `_count_generated_nodes` compte les répliques distinctes, sans variantes, réécritures ni relectures ; test `test_node_count_ignores_variants_rewrites_and_reviews`.

# RESOLVED 2026-08-04 — store app-level ``batchValidationJobStore`` + toastManager
# - source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-valider-en-batch-plusieurs-dialogues-fr87-plan.md`
#   summary: Persister le polling job batch-validate hors page bibliotheque pour toast de fin apres navigation.
#   evidence: Revue 8.8 — hook monte dans UnityDialogueList ; demontage coupe le poll.

# RESOLVED 2026-08-04 — guest JWT ``sid`` + job_owner_key(`guest:{sid}`) ; tests IDOR
# - source_spec: spec-8-8 … Owner job guest base sur session UUID

# RESOLVED 2026-08-11 — revue PR #68 avant merge (voir aussi RESOLVED 8-6 ci-dessus) :
#   cost gate ×N recalculé server-side sur N réel (api/routers/graph_generation.py
#   ::_check_batch_budget_or_raise) au lieu du header client X-Batch-Parent-Count ;
#   double-soumission UI corrigée (submittingRef + disabled bouton) dans
#   useBatchGenerateFromNodes.ts/useBatchDialogueValidation.ts ; cleanup périodique
#   des jobs batch expirés (api/services/in_memory_batch_job_manager.py, base
#   commune factorisée entre BatchValidationJobManager et
#   BatchNodeGenerationJobManager — résout aussi la duplication job-manager
#   signalée en revue).

# RESOLVED 2026-11-12 — état des jobs persisté en JSON atomique
#   (data/batch_jobs/*.json, InMemoryBatchJobManager(storage_path=…)) à chaque
#   transition et à chaque item terminé (on_item = point de reprise par
#   parent/document) ; au démarrage, un job queued/running devient
#   ``interrupted`` sans relance automatique (aucune dépense LLM implicite) ;
#   le polling renvoie ``interrupted`` + rapport partiel (id inconnu = 404,
#   autre propriétaire = 404) ; reprise via ``resume_job_id`` ou en repostant
#   le même lot : seuls les parents restants sont générés et comptés par le
#   cost gate, 409 si le job tourne encore ; front : polling tolérant aux
#   pannes passagères, modale « Lot interrompu » + bouton « Reprendre », le
#   rapport fusionné n'est appliqué qu'une fois (pas de nœud en double).
#   JSON plutôt que SQLite : états courts (TTL 1 h), imbriqués, sans requête,
#   même procédé que les autres états locaux. Tests :
#   tests/api/test_batch_jobs_restart.py, batchNodeGenerationJobStore.test.ts.
# - source_spec: spec-8-9 … Persistance/reprise des jobs batch (FR87 + FR88)

- source_spec: `_bmad-output/backlog/story-refonte-ui-phases-4-8-plan.md`
  summary: Éditeur de graphe — remplacer les 7 panneaux flottants (validation/schéma/quality-llm/ai-slop/coût) par un inspecteur à onglets fixe 300px piloté par un seul state `inspectorTab`, en gardant `FlowSimulationPanel`/`GraphContextDroppingPanel`/`GameSystemsIntegrationPanel` en modales.
  evidence: Split au checkpoint spec (2883 tokens, >1600) — le doc de design le qualifie lui-même de "plus gros PR — à faire seul" ; ≥15 fichiers de test référencent les 5 booléens actuels (`showValidationPanel` etc.) et devront être mis à jour.
  status: done (commit ef62e00af — inspecteur 300px `uiLayoutStore.inspectorTab`)

- source_spec: `_bmad-output/backlog/story-refonte-ui-phases-4-8-plan.md`
  summary: Toolbar de l'éditeur de graphe — collapser 3 rangées (`GraphToolbarStatusRow` ×2 + `GraphToolbarToolsRow`) en une seule, badges couleur → point + libellé mono.
  evidence: Split au checkpoint spec — dépend structurellement du goal inspecteur (même zone, même PR logique côté doc de design).
  status: done (commit 3723d78d7 — rangée 46px, seuil dédié 980px, fix ResizeObserver StrictMode)

- source_spec: `_bmad-output/backlog/story-refonte-ui-phases-4-8-plan.md`
  summary: Restyle visuel `DialogueNode`/`EndNode`/`TestNode` (bordures par état, typo mono/serif) via la fonction de précédence de validation déjà partagée (`getValidationHighlightKind`).
  evidence: Split au checkpoint spec — cohérent à traiter avec l'inspecteur de graphe (même famille de composants) plutôt que dans le même spec que le streaming inline.
  status: done (commit ae62d5008 — bordures neutres, pieds mono, plaques FIN/TEST)

- source_spec: `_bmad-output/backlog/story-refonte-ui-phases-4-8-plan.md`
  summary: États responsive — mode écriture (`⌘\`/`ctrl+\`, deux colonnes en rail 52px), tiroir bas plafonné 60vh à ≤1024px (nouvelle variante `side: 'bottom'` sur `NarrowOverlayDrawer`), nouveau store `uiLayoutStore`.
  evidence: Split au checkpoint spec — touche à la fois l'écran de génération et l'éditeur de graphe ; mieux traité une fois les deux zones stabilisées visuellement.
  status: done — 2c complet (header minimal, rails 52px à puces, barre de pied unique) et 2d complet (barre basse `PromptBudgetBottomDrawer` entre 1024 et 1200px, colonne droite repliée pour éviter le doublon).

- source_spec: `docs/design/refonte-ui-2026/etats-2a-2e.dc.html` (bloc 2d)
  summary: À ≤1024px, transformer le panneau droit « Ce qui part au modèle » en barre repliable au-dessus de la barre d'action (variante `side: 'bottom'` de `NarrowOverlayDrawer`, plafond 60vh).
  evidence: Vérifié navigateur (août 2026) : à 1024px l'app garde déjà 3 colonnes conformes (GDD ~212px, colonne 600px, panneau droit avec TOTAL visible) — l'essentiel de 2d (« le total reste toujours visible ») est satisfait ; la barre basse est un raffinement, à faire avec les tests FR119/FR120 des drawers.
  status: done — livré le 2026-08-05, vérifié à 1100px (total visible replié, détail sous le plafond 60vh, colonne droite absente) et à 1400px (retour à la colonne).

- source_spec: `_bmad-output/backlog/story-refonte-ui-phases-4-8-plan.md`
  summary: Écran 2b — le bouton « Variante » par option n'est PAS une fonctionnalité neuve : il correspond à la Story 1.10 (FR10, régénérer avec instructions ajustées), déjà implémentée via `RegenerateNodeModal`. À recâbler sur la nouvelle UI, pas à réécrire. Idem « Éditer » (Story 1.4, accepter/rejeter inline).
  evidence: Relevé dans `_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-01.md` (Story 1.7 duplication FR7, Story 1.10 régénération FR10). Seule la génération de N options SIMULTANÉES reste sans support backend (`GenerateUnityDialogueResponse` est one-shot) — c'est le seul point qui coûterait N appels LLM.
  status: done — décision utilisateur (2026-08-04) : appels multiples autorisés, parallèles, plafonnés. Implémenté frontend-only : `generationOptionsStore` (plafond `MAX_GENERATION_OPTIONS=4`, N-1 jobs `createGenerationJob` supplémentaires chacun avec son EventSource — le backend n'exécute un job que quand son stream est réclamé), comparaison `GenerationOptionsComparison` (Garder / Variante / Réessayer), sélecteur ×N dans la barre d'action, interruption qui annule aussi les jobs d'arrière-plan. Vérifié en live : 2 appels parallèles réels, 2 OPTIONS SUR 2 — À COMPARER, Garder pousse le résultat.

- source_spec: `docs/design/refonte-ui-2026/etats-2a-2e.dc.html` (bloc 2b)
  summary: **Proposition produit à évaluer — « comparer des variantes », pas seulement les afficher.** Trois briques, dans cet ordre de dépendance : (1) une variante par **modèle** au lieu de N tirages du même ; (2) **évaluation automatique** de chaque variante ; (3) disposition **côte à côte**. La 3 est de l'UI, mais elle n'a d'intérêt que si 1 et/ou 2 existent : lire en parallèle N sorties du même modèle avec les mêmes réglages n'apprend rien de plus que les lire l'une après l'autre.
  evidence: |
    Origine : lien « vue côte à côte » présent dans la maquette 2b, dont l'écran n'a
    jamais été dessiné — la maquette le liste elle-même en « À TRANCHER »
    (`etats-2a-2e.dc.html`, bloc de notes). Discussion utilisateur 2026-08-06 : la
    disposition seule n'est pas le sujet, la comparaison de modèles + l'évaluation
    auto le sont. Reconnu comme **conception applicative**, pas travail d'UI.

    Ce qui existe déjà et ne serait pas à réécrire :
    - Génération de N variantes en parallèle : `generationOptionsStore`
      (`MAX_GENERATION_OPTIONS=4`, un job + un EventSource par variante).
      **Limite** : toutes les variantes rejouent le même `lastRequest` — même
      modèle, mêmes réglages ; seul l'échantillonnage LLM les distingue.
    - Juge LLM **déjà implémenté** (Story 4.7 / FR42) : `LLMQualityJudgeService`,
      `POST /api/v1/graph/evaluate-dialogue-quality`, panneau `GraphQualityLlmPanel`
      (onglet QUALITÉ de l'inspecteur 2e). L'endpoint prend `nodes`/`edges` **et un
      `llm_model_identifier` optionnel** — il est sans état, donc utilisable sur une
      variante fraîchement générée sans travail backend.
    - Diagnostic déterministe par variante : `generationOptionDiagnostics`
      (longueur vs cible, réponses portant test/flag/coût, flags posés, fiches
      citées vs envoyées).

    Ce qui manque réellement : un `request` **par variante** au lieu d'un par lot
    (aujourd'hui `startRun(count, request)` en stocke un seul), le choix du modèle
    par variante côté UI, et le câblage variante → juge (+ affichage du score dans
    la colonne Diagnostic).

    À vérifier avant de planifier : l'utilisateur développe un **mode benchmark sur
    une autre branche** (mentionné le 2026-08-06). Recouvrement probable avec la
    brique 1 — ne pas concevoir en double, partir de ce qui y est déjà décidé.
  related: Epic 4 Story 4.7 (juge LLM, livré) · Epic 1 Story 1.10 (régénérer une
    variante, livré et recâblé sur le bouton « Variante » de 2b).
  status: sans objet (décision de l'auteur, 2026-12-26) — ni variante par modèle, ni jugement automatique payant. La disposition côte à côte existe (story 12.2).

- source_spec: `_bmad-output/backlog/story-audit-rendu-ui-plan.md`
  summary: Le test de régression d'ancrage de la barre d'action lit `parent.style.overflow` — le style **inline**. Il deviendrait muet si le défilement passait un jour en classe CSS.
  evidence: Relevé en revue (angle verification-gap). Acceptable aujourd'hui car `GenerationPanel` style tout en inline, mais la garantie est liée à ce choix d'implémentation plutôt qu'au comportement. `getComputedStyle` serait plus robuste ; il retourne des valeurs peu fiables en jsdom, d'où le compromis actuel. À revoir si le panneau migre vers des classes.
  status: sans objet (tri du 2026-12-25) — `GenerationPanel` n'existe plus dans frontend/src (page Générer retirée, commit c3501c6c), et aucun test ne lit plus `parent.style.overflow`.

- source_spec: none
  summary: Story 6.2 — Sauvegarder, éditer et supprimer les templates (FR56).
  evidence: Split de l'épic 6 au kickoff quick-dev — 6.1 pose la création ; l'édition et la suppression sont un livrable CRUD distinct.
  status: done (tri du 2026-12-25) — services/template_service.py:146 et 200, routes en api/routers/templates.py:732 et 802, écran frontend/src/components/generation/TemplateEditorModal.tsx.

- source_spec: none
  summary: Story 6.3 — Appliquer un template à la génération (FR57).
  evidence: Split de l'épic 6 — chargement snapshot + hydratation des champs de génération, indépendant de la création.
  status: done (tri du 2026-12-25) — frontend/src/components/scene/SceneTemplateApplyWindow.tsx:54-95 applique un template à la fiche de scène, avec e2e/templates-apply.spec.ts.

- source_spec: none
  summary: Story 6.4 — Fournir les templates pré-built Alteir (FR58).
  evidence: Split de l'épic 6 — catalogue lecture seule, dépend du modèle et de l'application (6.1/6.3).
  status: done (tri du 2026-12-25) — config/prebuilt_templates.json (10 fiches), lu par services/template_service.py:354, avec e2e/templates-prebuilt.spec.ts.

- source_spec: none
  summary: Story 6.5 — Configurer l'anti-context-dropping (explicite vs subtil) (FR59).
  evidence: Split de l'épic 6 — règles de validation à la génération, distinctes de la sauvegarde d'un template custom.
  status: done (tri du 2026-12-25) — api/schemas/preset.py:36 porte `contextDroppingRules`, réglé en TemplateEditorModal.tsx:624-645 et appliqué à la génération en frontend/src/store/slices/generationSlice.ts:282 et 702.

- source_spec: none
  summary: Story 6.6 — Parcourir le marketplace de templates (V1.5+, FR60).
  evidence: Split de l'épic 6 — phase V1.5+, hors noyau V1.
  status: sans objet (tri du 2026-12-25) — services/repositories/sqlite/migrations/012_drop_template_sharing.sql supprime les tables du marketplace, remplacé par un catalogue unique à statut partagé ou privé (TemplateCatalog.tsx).

- source_spec: none
  summary: Story 6.7 — A/B tester les templates et scorer la qualité (V2.5+, FR61).
  evidence: Split de l'épic 6 — phase V2.5+, hors noyau V1.
  status: done (tri du 2026-12-25) — api/routers/templates.py:388 et services/template_ab_testing_service.py, écran TemplateABTestingModal.tsx, avec e2e/templates-ab-test.spec.ts.

- source_spec: none
  summary: Story 6.8 — Partager les templates avec les membres de l'équipe (FR62).
  evidence: Split de l'épic 6 — s'appuie sur les identités Epic 7 ; hors scope de la création locale.
  status: done (tri du 2026-12-25) — Le partage passe par le statut `shared` ou `private` (services/template_service.py:91 et 180, bascule dans TemplateCatalog.tsx) ; le partage nominatif a été retiré par la migration 012.

- source_spec: none
  summary: Story 6.9 — Suggérer des templates selon le scénario (FR63).
  evidence: Split de l'épic 6 — ranking contextuel, dépend de la liste et de l'application (6.1/6.3).
  status: done (tri du 2026-12-25) — services/template_suggestion_service.py:107, route en api/routers/templates.py:177 et TemplateSuggestionsModal.tsx, avec e2e/templates-suggestions.spec.ts.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-story-6-1-1-creer-des-templates-custom-de-plan.md`
  summary: Story 6.1.2 — Filtrer les templates custom par nom, catégorie ou contexte GDD (FR55).
  evidence: Split token de 6.1 — la création + liste groupée est 6.1.1 ; le filtre est un livrable UI distinct (spec `spec-6-1-2-filtrer-templates-nom-categorie-contexte-fr55.md`).
  status: done (tri du 2026-12-25) — frontend/src/utils/templateCatalog.ts:82-101 filtre par nom, catégorie, contexte et statut, depuis TemplateCatalog.tsx:86-94.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-story-6-1-1-creer-des-templates-custom-de-plan.md`
  summary: Le nettoyage lazy des refs GDD obsolètes ne filtre que `characters` et `locations`, pas `region` / `subLocation` / `contextSelections` (même limite que les presets).
  evidence: Revue 6.1.1 (edge-case-hunter) — `template_service.py` copie le strip de `PresetService.create_preset` ; un ID obsolète hors ces deux listes reste dans le snapshot malgré les warnings. À traiter avec le même correctif presets, pas seulement templates.
  status: sans objet (tri du 2026-12-25) — plus aucun nom n'est retiré d'un template, l'avertissement seul reste (`services/template_service.py`, correctif du même tri) : il n'y a plus de filtre à étendre à la région.

## Deferred from: code review of spec-6-1-1 + spec-6-1-2 (2026-08-16)

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-story-6-1-1-creer-des-templates-custom-de-plan.md`
  summary: Strip GDD lazy seulement `characters`/`locations` (pas region / subLocation / contextSelections) — confirmé en revue combinée 6.1.1+6.1.2 ; même limite presets.
  evidence: `services/template_service.py` ~L91 ; déjà au ledger après la revue 6.1.1.
  status: sans objet (tri du 2026-12-25) — doublon de l'entrée de la revue 6.1.1 ci-dessus, fermée au même tri.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-appliquer-templates-a-generation-dialogue-fr57-plan.md`
  summary: Enregistrer le `template_id` dans les logs de génération (Story 1.15 / AC épic 6.3).
  evidence: Livré en patch 2026-08-16 — `template_id` / `template_name` annotés à generate/regenerate, exposés dans GET generation-logs et le panneau Logs.
  status: done (tri du 2026-12-25) — frontend/src/store/slices/generationSlice.ts:315 envoie le template appliqué, api/routers/graph_generation.py:291 l'inscrit et GenerationLogsPanel.tsx:240 l'affiche.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-configurer-templates-anti-context-dropping-plan.md`
  summary: Overlay `tolerance: null` retombe sur le seuil du fichier 4.10 via le merge options existant.
  evidence: Revue 6.5 — `_context_dropping_options_to_data` ne distingue pas « null explicite » d’« omit » ; la spec demande de réutiliser ce merge.
  status: sans objet (tri du 2026-12-25) — services/context_dropping_detector.py:47-50 : la détection n'utilise plus `tolerance`, donc le repli de api/routers/graph_quality.py:105-110 ne change aucun résultat. Le champ « Tolérance », sans effet, est retiré de `ContextDroppingRulesEditor.tsx`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-6-8-partager-templates-avec-membres-équipe-fr62.md`
  summary: Un writer désactivé avec un JWT encore valide continue de lire les templates partagés (list_template_ids ne joint pas users.is_active).
  evidence: Revue 6.8 — grant refuse is_active=0, mais can_read ignore ce flag ; la spec ne dit la cible active qu’à l’invite.
  status: sans objet (tri du 2026-12-25) — La table des partages nominatifs est supprimée (migrations/012_drop_template_sharing.sql), et api/services/auth_service.py:568 refuse un compte inactif à chaque requête.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-6-8-partager-templates-avec-membres-équipe-fr62.md`
  summary: POST /ab-test résout encore les UUID custom sans ACL 6.8 (guest peut lancer un A/B sur le live d’un autre writer).
  evidence: Revue 6.8 — brancher require_readable casse les tests 6.7 (guest A/B sur templates d’un autre compte, 400 N invalide avant 404 UUID). Ask First : scoping 6.6/6.7 par user. Never : ne pas casser 6.7.
  status: done (tri du 2026-12-25) — api/routers/templates.py:419 refuse l'invité et 427-432 exige le droit de lecture sur les deux templates.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-suggerer-templates-bases-sur-scenario-dialogue-plan.md`
  summary: Pagination GDD page 1 / alias de noms — un PNJ hors de la première page n’a pas sa fiche dans `contextStore.characters` donc pas de `rencontre_initiale`.
  evidence: Revue 6.9 — 3B = fiches déjà dans le store ; le trou est préexistant ContextSelector (`setElementLists`), pas un bug du scorer.
  status: done (tri du 2026-12-25) — `services/template_suggestion_service.py` lit lui-même la « rencontre initiale » dans les fiches du GDD ; champ retiré de la requête ; test `tests/api/test_templates_suggestions.py`.

- source_spec: `_bmad-output/backlog/story-fix-event-loop-blocking-context-endpoints-plan.md`
  summary: `services/dialogue_generation_service.py::_build_context_summary` appelle encore `build_context_json` en synchrone direct — code mort en production (aucun appelant réel, seulement 4 tests unitaires), non déporté ni supprimé.
  evidence: Revue à 3 lentilles (adversarial) sur la spec v3. À trancher : supprimer (code mort) ou déporter si un futur appelant est prévu.
  status: done (tri du 2026-12-25) — `_build_context_summary` n'existe plus dans `services/`, `api/` ni `tests/` : méthode sans appelant retirée par le commit bc82cb68, et `services/dialogue_generation_service.py` ne construit plus de contexte en direct.

- source_spec: `_bmad-output/backlog/story-ai-conversation-noeud-dialogue-plan.md`
  summary: Relier à leur dialogue les nœuds générés avant que celui-ci ait un nom de fichier (START de « Générer », brouillon non sauvegardé), pour qu'on puisse discuter avec l'IA qui les a produits.
  evidence: Le front n'envoie `dialogue_id` que si `dialogueMetadata.filename` existe (`frontend/src/store/slices/generationSlice.ts:248`) et « Générer » crée START avant que le dialogue existe : aucun record n'est annoté, la conversation renvoie 404 `generation_trace_not_found`. À traiter avec le front (renvoyer les `call_id` par nœud et les rattacher à la première sauvegarde).
  status: done (tri du 2026-12-25) — Une scène est enregistrée dès sa création (`frontend/src/utils/createScene.ts:51`), son ouverture envoie `dialogue_id` (`frontend/src/store/writeSlot/openingRequest.ts:38`) et le serveur annote START (`api/routers/streaming.py:324`).

- source_spec: none
  summary: Story 20.1, second volet — conversion `parse`/`serialize` (blocs didascalie/réplique avec positions `start`/`end`, `*` non fermé gardé en texte) qui remplace `splitDialogueLine` dans `DialogueLineText` et l'estimation de hauteur de `dagreLayout.ts`, avec l'aller-retour `serialize(parse(x)) === x` sur les fixtures et le script local.
  evidence: Découpée le 2026-11-26 à la demande de l'auteur : la story exige que le golden d'export soit committé seul, depuis le code actuel, avant tout changement ; le golden (premier volet) part dans sa propre PR et protège ce second volet.
  status: done (`spec-20-1b-parse-serialize-blocs.md`) — `frontend/src/utils/dialogueLineBlocks.ts` (`parseDialogueLine` / `serializeDialogueBlocks`) remplace `splitDialogueLine` ; aller-retour en CI (`dialogueLineRoundTrip.test.ts`) et sur les dialogues réels (`node scripts/dialogue-roundtrip-local.cjs`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Export bloqué pour trois des cinq fixtures — forgeron, Plis d'ossements et Nef centrale ont des ids de nœud que le schéma Unity refuse (`NODE_…_CHOICE_N`, uuid nu) : `validate-schema` répond `is_valid: false`, donc « Exporter » s'arrête sur « export bloqué » dans tous les modes (le hook valide avant de choisir sa branche), et `save-and-write` répond 422 `VALIDATION_ERROR` (golden `python-graphe/*.error.txt`). Seul le lot (`skip_validation=True`) les exporte. À corriger dans une PR à part, avant 20.8, jamais dans 20.8.
  evidence: Schéma `docs/resources/dialogue-format.schema.json` : `id` ∈ {`END`, `START`, `^(node|manual)-[a-zA-Z0-9_-]+$`} ; `useUnityExport.ts:67-82` appelle `validateSchema` avant les branches invité / `documentId` / `save-and-write` ; contrôle du 2026-11-26 : `POST /graph/validate-schema` sur les trois corps `front-payload` renvoie une erreur `champ 'id'` chacun.
  status: done (PR `fix/export-unity-golden-ecarts`) — le schéma accepte les ids `NODE_…` de l'ancien générateur (story 0.5.5, plus produits), sans réécrire aucun id ; forgeron et Plis s'exportent. Nef centrale : refus voulu (artefact de l'ancien stockage `data/interactions/`, dialogue entier en chaîne dans `line`), golden inchangé.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Export `save-and-write` (« Exporter » d'un dialogue sans `documentId`) — toutes les issues d'un choix testé (une à quatre) sont perdues et le choix part vers `END`. Visible sur Voknir (6 choix, export accepté) ; sur le forgeron (3 choix) et les Plis d'ossements (4 choix, dont 2 à une seule issue) l'export est d'abord bloqué par les ids hors schéma (entrée précédente) et le défaut réapparaîtra dès que ces ids passeront. Le défaut est dans le corps envoyé par le front, pas dans le rendu Python ; `validate-schema` reçoit le même corps. À corriger dans une PR à part, avant 20.8, jamais dans 20.8.
  evidence: `buildGraphApiPayload` (`frontend/src/utils/buildGraphApiPayload.ts:51`) recopie `id`, `source`, `target`, `type`, `label`, `data` des arêtes mais pas `sourceHandle` (golden `front-payload`) ; `GraphConversionService._rebuild_connections` (`services/graph_conversion_service.py`, seconde passe) n'attribue `test*Node` qu'aux arêtes issues d'un TestNode qui portent un `sourceHandle`. Contrôle fait le 2026-11-26 : en reposant `sourceHandle` sur les arêtes `test-node-…` du corps Voknir, `graph_to_unity_json_content` rend bien les quatre issues.
  status: done (PR `fix/export-unity-golden-ecarts`) — `buildGraphApiPayload` recopie `sourceHandle` ; `python-graphe` rend les issues comme le lot (test `buildGraphApiPayload.test.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Choix à la fois testé et ciblé (`test` + `targetNode`) — trois sorties pour le même choix : le lot garde la cible, `front-canonique` la retire, `save-and-write` (`python-graphe`) la remplace par `END` (6 choix sur Voknir, 4 sur L'offre sous les braises, dont la cible valait déjà `END` ; ces deux exports sont acceptés). À trancher : la cible d'un choix testé a-t-elle un sens pour Unity ? À corriger dans une PR à part, avant 20.8, jamais dans 20.8.
  evidence: Front : `documentToGraph` ne crée l'arête de cible que pour un choix sans test (`frontend/src/utils/documentToGraph.ts:204`) et `graphToDocument` supprime `targetNode` dès que `test` est posé (`:349`). Python graphe : `graph_to_unity_json` retire `targetNode` puis `_rebuild_connections` ignore l'arête vers le TestNode ; `_clean_choice` (`services/unity_export_normalizer.py:125`) pose `END`. Lot : `preserve_source_fields=True` (`services/batch_export_service.py:119`) garde la cible.
  status: done (PR `fix/export-unity-golden-ecarts`, jugé voulu) — les 4 issues routent un choix testé ; sa `targetNode` n'est que le champ requis par le schéma (`END`). Le lot garde la cible d'une source jamais rééditée (`preserve_source_fields`) ; « Exporter » sauvegarde d'abord, donc sert `END`. Le chemin `front-canonique` n'est plus téléchargé.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Normalisation Unity appliquée par les chemins Python seulement — `front-canonique` (et l'invité) exportent sans `normalize_unity_export_document` : flags bruts (`MetGrish` contre `METGRISH` côté lot), `influenceDelta`/`respectDelta` à `null` (26 sur le forgeron, 15 sur les Plis), `condition: ""`, choix vides `__idx_N` conservés avec `targetNode: "END"` ; à l'inverse le normaliseur pose `targetNode: "END"` sur les choix testés (43 sur le forgeron, 21 sur les Plis, par le lot), que le front laisse sans cible. Un même document donne donc deux fichiers Unity différents selon le chemin ; sur le forgeron et les Plis, « Exporter » est de toute façon bloqué par les ids hors schéma et l'écart se voit par l'export par lot. À corriger dans une PR à part, avant 20.8, jamais dans 20.8.
  evidence: `exportToUnity` (`frontend/src/store/slices/persistenceSlice.ts:701`) = `graphToDocument` + retrait de `status`, sans autre nettoyage ; Python : `normalize_unity_export_document` appelé par `graph_to_unity_json` (`services/graph_conversion_service.py:375`) et par `write_unity_dialogue_to_file` (`services/unity_dialogue_export_service.py:217`). Comparer `expected/front-canonique/` et `expected/python-lot/` du forgeron.
  status: done (PR `fix/export-unity-golden-ecarts`) — « Exporter » d'un dialogue enregistré (menu et aperçu) sauvegarde par révision puis sert `GET /dialogues/{id}/preview-export`, identique octet pour octet au lot (golden `python-apercu`). `exportToUnity` reste la projection que l'autosave persiste. Invité : copie du document tel que stocké (corrigé par la PR `fix/droits-invite-lot-conditions` : `preview-export` lui était ouvert, il reçoit désormais le même rendu qu'un compte, sans écriture).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Le normaliseur de flags efface les lettres accentuées au lieu de les translittérer — `Grish_Allié_et_Accord_Forgé` devient `GRISH_ALLI_ET_ACCORD_FORG`, `RéparationImparfaite` devient `R_PARATIONIMPARFAITE` (forgeron, export par lot ; `save-and-write` refuse ce dialogue avant, ids hors schéma). Deux flags qui ne diffèrent que par un accent fusionneraient. À corriger dans une PR à part, avant 20.8, jamais dans 20.8.
  evidence: `_normalize_unity_flag_token` (`services/unity_export_normalizer.py:48`) remplace tout `[^A-Za-z0-9_]+` par `_` sans `unicodedata.normalize("NFKD")` préalable.
  status: done (PR `fix/export-unity-golden-ecarts`) — NFKD avant le remplacement : `REPARATIONIMPARFAITE`, `GRISH_ALLIE_ET_ACCORD_FORGE`. Un flag déjà exporté sous l'ancienne forme change de nom à la prochaine exportation.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Un choix vide `__idx_N` est retiré par les chemins Python même quand il porte un `test` et des `traitRequirements` — le nœud `manual-e23d…` du forgeron (5 choix testés sans texte ni cible) sort sans `choices` par l'export par lot (`save-and-write` refuse ce dialogue avant, ids hors schéma). Le front les garde. À corriger dans une PR à part, avant 20.8, jamais dans 20.8.
  evidence: `_is_placeholder_choice` (`services/unity_export_normalizer.py:83`) ne regarde que `choiceId`, `text` et `targetNode`, ni `test`, ni `traitRequirements`, ni `test*Node`.
  status: done (PR `fix/export-unity-golden-ecarts`, jugé voulu) — sans texte ni cible, ces choix feraient des boutons vides dans Unity ; la Santé signale déjà le nœud (« contenu vide »).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Golden du chemin lot avec la validation activée (défaut de `POST /dialogues/batch-export`), pas seulement `skip_validation=True`.
  evidence: `api/schemas/dialogue.py:606-609` (défaut `False`) et `services/batch_export_service.py:109` ; un validateur durci refuserait des dialogues réels sans que `python-lot` ne change. Gèlerait des `.error.txt` : à faire avec la PR qui règle les écarts entre chemins.
  status: done (PR `fix/export-unity-golden-ecarts`) — chemin `python-lot-valide` ; Nef centrale figée en refus, les quatre autres identiques à `python-lot`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Ajouter au golden, avant 20.8, une fixture écrite sous le modèle actuel (réponses uniques, test = 4 issues) avec au moins une issue à `END`.
  evidence: Sur les 5 fixtures, 13 choix testés seulement portent des issues, dont 6 sur Voknir (import Notion hors modèle) ; aucune issue ne vaut `END`. C'est précisément ce que 20.8 risque de perdre.
  status: done (story 20.8 lot A) — `passeur-du-gue.json` ; la perte, réelle avant la story, est corrigée dans `graphToDocument`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: (non vérifié, medium si vrai) « Exporter depuis l'aperçu » d'un dialogue déjà enregistré enverrait `document_id` à `save-and-write`, qui répond 409 `canonical_revision_required`.
  evidence: `frontend/src/hooks/useUnityExportPreview.ts:102-106` et `:193` n'ont pas la branche `documentId` de `useUnityExport.ts:98-110` ; route `api/routers/graph_io.py:277-283`. À trancher en lançant l'aperçu sur un dialogue persisté.
  status: done (PR `fix/export-unity-golden-ecarts`) — reproduit dans l'app (409 `canonical_revision_required` affiché brut) ; l'aperçu passe par `exportPersistedUnityDocument` comme « Export Unity » (test `useUnityExportPreview.test.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-preuve-de-performance-cartes-360-px-flux-lr-plan.md`
  summary: Propager la décision de la story 20.2 à `.claude/rules/ui_refonte_scene.md`, à A9 de `docs/architecture/refonte-scene-architecture.md` et au plan de tests de l'epic 20, une fois confirmée par l'auteur.
  evidence: Ces trois documents décrivent encore les cartes de 360 px comme attendues ; la règle est injectée dans chaque build de l'epic 20.
  status: sans objet — la reprise de 20.2 conclut au plan A (360 px), ce que ces documents décrivent déjà.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-preuve-de-performance-cartes-360-px-flux-lr-plan.md`
  summary: La story 20.7 doit retirer ou reprendre le prototype 20.2 (carte 360 px, drapeaux localStorage, clés `nodesLR`, voies courtes `patchLineOnly` et glisser).
  evidence: Code livré derrière un drapeau sans interface ; les voies courtes doublent la synchronisation document et layout, et des `nodesLR` peuvent exister dans des layouts enregistrés. La reprise de 20.2 y ajoute, sous le même marqueur, les positions du glisser hors du store (`graphViewStore.dragPositions`), le journal et la validation différés (`utils/quietWork.ts`), la copie d'annulation (`utils/cloneJson.ts`) et la réutilisation des nœuds du canvas (`utils/reuseUnchanged.ts`).
  status: fait — story 20.7 lot A (`spec-20-7a`) : drapeaux `localStorage` retirés, cartes posées par `GraphEditor mode="scene"` (`uiLayoutStore.textCards`, `graphStore.setTextCardsMode`), clés `nodesLR` reprises comme positions des cartes de la scène, voies courtes gardées et branchées sur le seul marqueur du layout en mémoire. Harnais de perf migré au lot B (`spec-20-7b`) : variantes `scene` et `historic`, plus aucune clé `ui.textCards*`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-preuve-de-performance-cartes-360-px-flux-lr-plan.md`
  summary: Le journal IndexedDB du graphe (ADR-006) n'est relu par aucun code de production ; chaque modification y lit puis réécrit tout le graphe.
  evidence: `readDocument` de `frontend/src/utils/graphJournal.ts` n'est appelé que par son test ; au profil de 20.2, ces écritures pesaient 28 à 50 ms de fil principal par modification à 500 répliques (hors prototype, inchangé).
  status: done (tri du 2026-12-23) — story 20.28 : `readJournalEntry` est relu à l'ouverture (`JournalRecoveryBanner`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-preuve-de-performance-cartes-360-px-flux-lr-plan.md`
  summary: (non vérifié) Le harnais de perf échoue par intermittence à l'ouverture du premier passage (« Graphe non affiché en 90 s »).
  evidence: 2 échecs sur 4 essais du passage « avant 1 » (build de référence), puis 1 sur le passage « après 1 » du build mesuré ; jamais aux passages 2 à 5. La page reste sur la liste des dialogues, sans canvas. Reste à établir si c'est le harnais (serveur froid) ou l'ouverture par `/graph-editor/{id}`.
  status: sans objet (tri du 2026-12-25) — L'ouverture par `/graph-editor/{id}` et sa liste des dialogues n'existent plus : le harnais ouvre `/scene?scene=…&vue=graphe` (`e2e/perf-document-load.spec.ts:109-111`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-preuve-de-performance-cartes-360-px-flux-lr-plan.md`
  summary: Pendant un glisser, le prototype tient les positions hors de `useGraphStore` ; la story 20.7 doit confirmer ou annuler cet écart à ADR-007.
  evidence: `graphViewStore.dragPositions`, appliquées par `GraphCanvas` seul et écrites au lâcher par `moveNodes` ; l'écart n'est consigné que dans la spec de la story 20.2.
  status: fait — confirmé par la story 20.7 lot A et consigné dans `.claude/rules/graph_editor.md` (Architecture contrôlée, écart des cartes de la scène).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-tokens-en-variables-css-theme-nuit-seul-plan.md`
  summary: Couleurs encore en dur, à passer en tokens avec la story 20.16 (thème Papier) ; tant qu'elles le restent, un second jeu de valeurs sous `:root[data-theme="…"]` ne les change pas.
  evidence: Au 2026-11-28, 394 littéraux (`#…`, `rgb(`) hors tests et hors `tokenValues.ts` dans 97 fichiers de `frontend/src` : 8 feuilles CSS (172, surtout `usage/*.css`, `ExportLogsPanel.css`, `index.css`), 85 composants (166), `theme.ts` (50, dont le fond de l'app `#17171b`, repris aussi par `index.css` et `App.css`) et 3 autres fichiers (6, dont les 4 couleurs des issues de test, `TEST_RESULT_EDGE_COLORS` dans `utils/graphEdgeBuilders.ts`). Redéfinir `--dg-surface-base` ne change donc pas le fond des écrans 1c et 2e. Hors de ce compte, les concaténations d'alpha sur `theme.ts` (`ContextSelectionBudgetBar`, `GenerationPanelControls`) casseraient avec des `var()`.
  status: done — story 20.16 (lot B, 2026-12-18) : toutes les couleurs passent par un token (`tokenValues.ts`, nouvelles familles `outcome`, `category`, `shadow`, `backdrop`), Nuit inchangé au pixel près ; reste en dur une liste d'exceptions motivées (masques `#000`, vignette Nuit des Réglages), tenue par la garde `frontend/src/theme/hardcodedColors.test.ts`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-tokens-en-variables-css-theme-nuit-seul-plan.md`
  summary: L'export PNG/SVG du graphe n'embarque pas les polices de l'app en production, sauf quand une `<style>` d'un composant est montée par hasard.
  evidence: `html-to-image` 1.11.13 (`embed-webfonts.js`, `getCSSRules`) ne peut pas lire la feuille Google Fonts (autre origine) et insère les `@font-face` dans la première feuille en ligne, sinon dans `styleSheets[0]`, où l'insertion échoue : l'image sort en Georgia et police système. Mesuré sur le build de production en rendant la feuille des tokens visible (9 787 pixels d'écart, polices de l'app). 20.3 garde le comportement (feuille adoptée). Correctif probable : passer `fontEmbedCSS` calculé par l'app, ou héberger les polices.
  status: done (tri du 2026-12-25) — Les polices sont servies par l'application (`frontend/src/fonts.css:5-12`, commit 66c7bde1) et `frontend/index.html` n'appelle plus Google Fonts : la feuille est de même origine, donc lisible par html-to-image.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-tokens-en-variables-css-theme-nuit-seul-plan.md`
  summary: Des documents désignent encore `redesignTokens.ts` comme siège des valeurs ; depuis 20.3 elles sont dans `theme/tokenValues.ts`.
  evidence: `epic-18.md` (ajouter les tokens de focus « dans `redesignTokens.ts` » créerait une valeur non publiée), `design-system-foundation.md` (ligne 21), `.claude/rules/ui_redesign_2026.md`, `docs/design/refonte-scene/README.md` § 10. Différé : la correction touche une règle d'agent.
  status: done — corrigé le 2026-11-28, aussi dans `visual-design-foundation.md`, `refonte-scene-architecture.md` (A8) et `project-context.md`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4a-fiche-de-scene-document-et-generation.md`
  summary: Le serveur ajoute un figurant en extrait à chaque génération du graphe : la fiche de scène n'est pas la seule source de fiches.
  evidence: `services/scene_dramatis.py` (`random_excerpt_count=1`) ; il choisit aussi un jouable quand aucun PNJ n'est donné. Hors périmètre : la story interdisait de changer le prompt côté serveur.
  status: done (décision de l'auteur, 2026-12-26) — `enrich_context_selections_for_scene` ne tire plus personne ; `test_only_the_characters_of_the_scene`, `test_kept_fiches_leave_the_rest_of_the_context_unchanged`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4a-fiche-de-scene-document-et-generation.md`
  summary: L'analyse manuelle de context dropping et la validation lore lisent toujours la colonne Contexte GDD.
  evidence: `GraphContextDroppingPanel.tsx` envoie les sélections globales alors que l'analyse automatique après génération juge sur la fiche de scène ; les deux peuvent se contredire. À trancher avec le tiroir Contexte (20.25).
  status: done (tri du 2026-12-25) — Le panneau lit la fiche de scène par `openSceneContext` (`frontend/src/components/graph/GraphContextDroppingPanel.tsx:30-34`) et la validation lore aussi (`frontend/src/store/slices/uiSlice.ts:109-111`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4a-fiche-de-scene-document-et-generation.md`
  summary: Mettre à jour le fait « PJ/PNJ d'une génération du graphe » de CLAUDE.md après la fusion de la fiche de scène.
  evidence: Il impose `resolveGraphGenerationDramatis`, supprimé ; la source est désormais `buildSceneGeneration` / `useSceneGeneration` (fiche de scène).
  status: done — corrigé avec le lot B (story 20.4).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4a-fiche-de-scene-document-et-generation.md`
  summary: Toute sauvegarde d'un dialogue peut retirer sans le dire des réponses à test dont le texte est vide (risque de perte de données).
  evidence: Le `PUT` valide avec `normalize_unity_export_document(in_place=True)` puis écrit le document modifié. Sur `forgeron-itinerant.json`, le nœud ajouté à la main (`manual-e23d929d…`) a quatre réponses à test sans texte : après un seul geste sur la fiche (ou n'importe quelle autre modification), elles ont disparu du fichier avec leur barre de test. Chemin inchangé par la story 20.4.
  status: done (PR `fix/enregistrement-sans-perte`) — le `PUT` (brouillon comme export) valide une copie ; le fichier garde les réponses sans texte, seule la copie exportée les retire (`keep_placeholder_choices`, test `TestPutDocumentKeepsAuthoredChoices`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4b-fiche-de-scene-complete.md`
  summary: La régénération d'un nœud applique sa réponse sans vérifier que le dialogue ouvert est encore le même.
  evidence: `regenerateNode` (`generationSlice.ts`) remplace le nœud par son seul `nodeId` après l'appel LLM, sans contrôle de séquence de chargement, contrairement à `applyGenerateNodeResponse`. Si l'auteur change de dialogue pendant l'appel, un nœud de même identifiant (`START`) serait écrasé. Antérieur au lot B.
  status: done (PR `fix/reponse-autre-dialogue`) — reproduit par test ; régénération, génération, « Accepter », « Rejeter » et les lots vérifient le dialogue d'origine (`store/utils/dialogueOrigin.ts`, tests `graphStore.dialogueSwitchDuringCall.test.ts` et `useBatchGenerateFromNodes.dialogueSwitch.test.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4b-fiche-de-scene-complete.md`
  summary: `test_un_tableau_vraiment_corrompu_est_signale` échoue sous Python 3.13.5 (venv neuf d'un worktree).
  evidence: Échec reproduit sur la base propre ; 9/9 sous le venv du dépôt principal (3.13.3) et sous 3.11.0, version de la CI. Cause supposée, non vérifiée : l'avertissement émis depuis `emit` (`api/utils/log_file_handler.py`) est écarté par la garde anti-récursion de `logging`, donc perdu aussi en usage réel sous cette version.
  status: done (tri du 2026-12-25) — `_warn_from_emit` contourne la garde anti-récursion de Python 3.13 en passant par `callHandlers` (`api/utils/log_file_handler.py:19-34`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-fiche-de-scene-dans-le-document-plan.md`
  summary: Un dialogue supprimé depuis le graphe (bibliothèque ou fiche) reste sélectionné dans la section Éditer, qui affiche alors une erreur de lecture.
  evidence: Seul `useDialogueLoader` écoute `dialogueDeleted` ; `selectedDialogue` de `Dashboard.tsx` n'est pas vidé. Antérieur au lot C pour la suppression par la bibliothèque.
  status: sans objet par défaut (tri du 2026-12-23) — la section Éditer n'existe plus que derrière le réglage « Ancien éditeur » (20.15).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-fiche-de-scene-dans-le-document-plan.md`
  summary: Sur un 409, le graphe remplace les flags du serveur par les siens même quand l'auteur ne les a pas touchés ici.
  evidence: `putDocumentAt` (`persistenceSlice.ts`) garde le titre et la fiche du serveur quand ils ne sont pas modifiés ici, pas `dialogueFlags`. Antérieur au lot C ; `flagsDirty` permettrait la même garde.
  status: done (PR `fix/enregistrement-sans-perte`) — sans modification ici, le renvoi porte les flags du serveur (ou aucun) et le graphe les adopte (test `persistenceSlice.revisionConflict.test.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-fiche-de-scene-dans-le-document-plan.md`
  summary: Un template perd les personnages absents du GDD (PNJ ou PJ en nom libre).
  evidence: `services/template_service.py` retire les références inconnues de `characters` et `locations` à l'écriture. Le lieu libre est gardé par la fiche dans `subLocation` ; garder les personnages demande de changer l'API des templates.
  status: done (tri du 2026-12-25) — un personnage ou un lieu absent du GDD reste dans le template, avec un avertissement dit une seule fois ; tests `TestTemplateKeepsFreeNames` et `TemplateEditorModal.test.tsx`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-fiche-de-scene-dans-le-document-plan.md`
  summary: L'état « ENREGISTRÉ · HH:MM » de l'en-tête du graphe est rogné à 1440 px avec la bibliothèque ouverte.
  evidence: Vu au navigateur : l'en-tête dépasse son conteneur d'environ 80 px (`graph-save-status-mono`). Antérieur au lot C.
  status: sans objet (tri du 2026-12-25) — L'en-tête du graphe n'affiche plus cet état : `GraphSaveStatusIndicator` n'est monté que par la barre d'état de la scène (`frontend/src/components/scene/shell/SceneStatusBar.tsx:161` et `:194`).

- source_spec: PR `fix/enregistrement-sans-perte`
  summary: L'export par lot retire du dialogue source les réponses à test sans texte.
  evidence: `export_persisted_document` réécrit le fichier sur place (le dossier d'export est celui des dialogues) avec la normalisation d'export. L'enregistrement les garde désormais, pas ce chemin ; golden `python-lot`. À trancher : écrire ailleurs, ou refuser tant qu'il en reste.
  status: done (PR `fix/export-lot-sans-perte`, choix de l'auteur : ne plus réécrire) — l'export par lot valide sans écrire ; « Télécharger » et l'archive rendent la copie d'export (tests `TestBatchExportKeepsAuthoredChoices`). Supprime aussi l'écrasement d'un autre dialogue par le nommage « slug », désormais appliqué aux seuls noms téléchargés.

- source_spec: PR `fix/enregistrement-sans-perte`
  summary: L'enregistrement réécrit une condition de choix sans espace comme un nom de flag.
  evidence: `_normalize_condition_field` laisse `startState == 1` mais transforme `startState==1` en `STARTSTATE_1` (`unity_export_normalizer.py`), y compris dans le fichier enregistré. Lu dans le code, non vécu.
  status: done (PR `fix/droits-invite-lot-conditions`) — reproduit par test ; une expression reste telle quelle (refusée par le schéma comme avec espaces), le `PUT` enregistre la condition saisie (`keep_author_input`), le champ d'Éditer n'ôte plus les espaces à la frappe. L'autosave d'Éditer est passé en brouillon, comme le graphe : une erreur de schéma est enregistrée et signalée (champ et état « ENREGISTRÉ · … · n ERREUR »), seul l'export refuse.

- source_spec: PR `fix/export-lot-sans-perte`
  summary: `POST /dialogues/batch-download` ne vérifie pas le droit d'accès à chaque dialogue.
  evidence: `batch_download_unity_dialogues` (`api/routers/dialogues.py`) n'appelle pas `_require_dialogue_access`, contrairement à `GET /download` et `batch-export`. Antérieur à la PR ; lu dans le code, non exercé.
  status: done (PR `fix/droits-invite-lot-conditions`) — reproduit par test ; un seul dialogue refusé refuse tout le lot (403), comme `batch-export`. Même contrôle ajouté à `POST /{id}/validate-schema`, trouvé à côté (test `test_dialogue_export_access.py`).

- source_spec: PR `fix/reponse-autre-dialogue`
  summary: « Annuler » un lot serveur (10 nœuds de départ ou plus) perd les nœuds déjà générés et facturés.
  evidence: `cancelActiveJob` (`batchNodeGenerationJobStore.ts`) arrête le polling dans le même geste : le rapport `cancelled` n'est jamais lu, `pendingApplyReport` reste vide. Lu dans le code, non reproduit.
  status: done 2026-11-29 (`fix/pertes-lot-et-changement`) — reproduit par test ; le polling continue jusqu'au rapport des nœuds générés.

- source_spec: PR `fix/reponse-autre-dialogue`
  summary: Une réponse arrivée pendant l'enregistrement qui précède un changement de dialogue est perdue sans message.
  evidence: `saveBeforeLeaving` (`useDialogueLoader.ts`) attend son PUT avant `incrementLoadSeq` ; une génération qui revient dans cet intervalle s'applique à l'ancien graphe, puis le chargement du suivant la remplace sans l'avoir enregistrée. Rien n'est écrit dans l'autre dialogue. Lu dans le code, non reproduit.
  status: done 2026-11-29 (`fix/pertes-lot-et-changement`) — reproduit par test ; `saveBeforeLeaving` réenregistre tant qu'une modification arrive pendant le PUT.

- source_spec: PR `fix/droits-invite-lot-conditions`
  summary: Un job de génération par lot en `error` ne rend aucun rapport : les nœuds déjà générés et facturés sont perdus.
  evidence: `get_batch_generate_from_nodes_job` ne reconstruisait le rapport que pour `interrupted` / `cancelled`, et le store front jetait celui d'un `error`.
  status: done (PR `fix/droits-invite-lot-conditions`) — reproduit par test ; rapport reconstruit depuis les points de reprise, nœuds appliqués à leur dialogue comme pour une annulation.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-annulation-updatenode-transactionnel-et-plan.md`
  summary: Le bouton Annuler / Rétablir (et CTRL+Z hors champ) ne pousse pas la saisie en attente du panneau : cliqué moins de 100 ms après une frappe, le debounce réécrit ensuite l'ancien texte par-dessus l'undo.
  evidence: le flush avant undo de la 18.4 est sur le `<form onKeyDown>` de `NodeEditorPanel` ; les autres chemins appellent `undo()` directement. Préexistant ; disparaît quand le panneau passe en lecture seule pour le texte (18.5b).
  status: done pour la réplique (18.5b) et le texte des réponses (18.6 lot A) — le panneau ne les écrit plus, aucun flush ne les réécrit (`NodeEditorPanel.lineLock.test.tsx`, `NodeEditorPanel.choiceTextLock.test.tsx`). Done aussi pour le titre et le locuteur (18.7) : le panneau n'écrit plus aucun texte d'une réplique, et le flush avant undo, devenu sans objet, est retiré.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-indicateur-de-synchronisation-et-annonce-plan.md`
  summary: Le journal IndexedDB du graphe n'est jamais relu : une saisie non acquittée ne survit pas à un plantage ou à une fermeture du navigateur hors ligne.
  evidence: `uiSlice` écrit `setPending` à chaque modification, mais `readDocument` (`utils/graphJournal.ts`) n'a aucun appelant. « HORS LIGNE — MODIFICATIONS GARDÉES » (18.8) n'est vrai que tant que l'onglet reste ouvert. À faire : au chargement, comparer `pending.seq` à la révision serveur et proposer la reprise, jamais en silence.
  status: done (tri du 2026-12-23) — story 20.28, puis 20.27 lot B (`store/graphJournalWriter.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-enveloppe-en-tete-classeur-barre-de-vue-barre-d-plan.md`
  summary: Lecture seule de `NodeEditorPanel` / `UnityDialogueEditor` pour le texte dès qu'un champ in-situ écrit (A14, tests A, B, C de 18.3) : sortie du lot D de 20.5, elle n'a d'objet qu'avec le champ en service.
  evidence: décidé le 2026-12-03 (spec 20.5 lot D, « Never ») ; portée par 18.5b, 18.6 et 18.7 (`epic-18.md`), avec ses tests.
  status: done pour la réplique (18.5b : `NodeEditorPanel`, `UnityDialogueEditor` avec scène, `mergeNodeEditorForm.ts`, scénarios A, B, C) et le texte des réponses (18.6 lot A : `ChoiceEditor` en lecture, `UnityDialogueEditor` avec scène, `mergeDialogueNodeFormIntoStoreData` reprend `choices[].text` du store, `handleRemoveChoice` aussi, scénarios A, B, C dans `NodeEditorPanel.choiceTextLock.test.tsx`), et pour le titre et le locuteur (18.7 : `NodeEditorPanel.lineLock.test.tsx`, locuteur de `UnityDialogueEditor` avec scène).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-5c-accueil-nouvelle-scene-routes.md`
  summary: L'heure « MODIFIÉE AUJOURD'HUI · HH:MM » de l'Accueil et du classeur peut être décalée si le serveur et le navigateur ne sont pas dans le même fuseau.
  evidence: non vérifié — `api/routers/unity_dialogues.py` émet `datetime.fromtimestamp(st_mtime).isoformat()` sans fuseau, lu comme heure locale du navigateur par `formatSceneModified`. À trancher par le fuseau du VPS (`timedatectl`) ou en émettant l'heure en UTC avec son décalage.
  status: done (tri du 2026-12-25) — L'heure est émise en UTC avec son décalage (`datetime.fromtimestamp(…, tz=timezone.utc)`, `api/routers/unity_dialogues.py:313` et `:593`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-enveloppe-en-tete-classeur-barre-de-vue-barre-d-plan.md`
  summary: Le tiroir du classeur (< 1024 px) est `aria-modal` mais le reste de l'enveloppe n'est pas `inert` : le curseur virtuel d'un lecteur d'écran peut en sortir (seul TAB est piégé).
  evidence: relevé en revue du lot D de 20.5 ; à traiter avec les tiroirs de 380 px (20.25), qui ont le même besoin.
  status: done (tri du 2026-12-23) — `SceneBinderDrawer` rend le reste de l'enveloppe `inert` par `useModalDrawer`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-reprise-du-journal-apres-plantage-plan.md`
  summary: ADR-006 décrit encore l'ancien journal snapshot/pending écrit à chaque frappe.
  evidence: Revue 20.28 — le journal est désormais une entrée par enregistrement, relue à l'ouverture ; les saisies entre deux tentatives d'autosave hors ligne (jusqu'à 3 s) ne sont pas journalisées.
  status: done (tri du 2026-12-23) — note d'état ajoutée à l'ADR-006.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md`
  summary: Le tiroir Contexte dit « AUTO : tout passe tel quel » alors qu'AUTO plafonne le contexte à 40 000 tokens et que 80 000 et 150 000 en laissent passer davantage.
  evidence: Revue 20.25 lot A — phrase du board et de la spec gelée ; à trancher par l'auteur (renommer AUTO en « 40 000 (défaut) » ou changer la phrase).
  status: done (décision de l'auteur, 2026-12-26) — l'aperçu nomme toujours les fiches coupées, et la phrase ne s'affiche que si rien ne l'est ; `test_preview_names_the_cuts_without_search`, `SceneContextDrawer.test.tsx`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md`
  summary: L'action `validateLoreExplicit` du store n'a aucun appelant en production : la validation lore explicite n'est atteignable depuis aucun écran.
  evidence: Revue 20.25 lot A — seuls les tests l'appellent ; antérieur à la story.
  status: done (tri du 2026-12-25) — `validateLoreExplicit` est appelée par `GraphEditor.tsx:217`, sur la demande « Lore » du popover Santé (`SceneHealthPopover.tsx:96`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25b-ecran-fiches-du-gdd.md`
  summary: Les POST de synchro GDD autres que `sync-entity` (`/sync` par catégorie, synchro complète, archives) restent ouverts à l'invité.
  evidence: Revue 20.25 lot B — seul `sync-entity` a reçu `require_non_guest` ; `/sync` écrit pourtant une base entière ; antérieur à la story.
  status: done (tri du 2026-12-25) — Toute écriture est refusée à l'invité par défaut (`deny_guest_by_default`, `api/authz.py`, posée sur l'application en `api/main.py:366`) et aucune route de synchro ne figure dans `GUEST_ALLOWED_WRITES`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-7a-graphe-cartes-de-texte-scene.md`
  summary: En scène, une barre de test créée sur une réponse se place sous la carte avec la hauteur et la largeur d'un `DialogueNode` (`testNodeSync.ts:264-277`) et peut mordre sur une carte plus haute.
  evidence: placement par `childNodeTopLeftX/Y` avec `getLayoutNodeHeight(dialogueNode)` ; à traiter avec 20.8, qui retire les barres de test du canevas des cartes.
  status: done (story 20.8 lot A) — sans objet : le canvas des cartes ne rend plus aucune barre.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-7a-graphe-cartes-de-texte-scene.md`
  summary: Le premier `PUT layout` des cartes (`persistFirstTextCardsLayout`) part hors de `saveQueue` ; un autosave simultané peut faire échouer l'un des deux en 409, et l'échec n'est que journalisé (non vérifié, medium si vrai).
  evidence: repris du prototype 20.2 ; à trancher en provoquant un autosave pendant le premier PUT et en lisant les révisions.
  status: done (tri du 2026-12-25) — Le premier PUT du layout part encore hors de la file, mais un 409 de l'autosave est relancé à la bonne révision (`putOverwritingRevisionConflict`, `frontend/src/store/slices/persistenceSlice.ts:193-203`), et si c'est le premier PUT qui échoue, l'autosave a déjà envoyé la même disposition.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: `.claude/agents/playwright-e2e-specialist.md` nomme encore `gotoGraphEditorAndWaitForDocument` et la page autonome `/graph-editor`, retirés par 20.7 lot B.
  evidence: lignes 48 et 55 ; le helper est devenu `gotoSceneGraphAndWaitForDocument` et `/graph-editor(/:id)` redirige vers la scène.
  status: done (tri du 2026-12-23) — fiche de l'agent corrigée.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: L'aide de gestes de la barre d'état (« CLIC DANS LE TEXTE : ÉCRIRE · EN-TÊTE : DÉPLACER · L : TECHNIQUE », texte de la maquette choisi par l'auteur) annonce l'écriture dans la carte et la touche L avant 18.5b et 20.9 : ces deux stories doivent la vérifier.
  evidence: `GRAPH_GESTURE_HINT` (`SceneStatusBar.tsx`) ; clic dans le texte = sélection jusqu'à 18.5b ; L et TECHNIQUE inactifs jusqu'à 20.9.
  status: done — « CLIC DANS LE TEXTE : ÉCRIRE » vrai depuis 18.5b ; « L : TECHNIQUE » vrai depuis 20.9 lot B (`spec-20-9b`) : L bascule la lentille hors champ, en vue Graphe.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: Dans la section Graphe de `/` (`DialogueNode`, haut → bas), la réplique — et depuis 18.6 le texte des réponses — ne s'écrit plus nulle part sur place : le panneau les montre en lecture seule et renvoie par « Écrire dans la scène ».
  evidence: voulu par A14 (un seul écrivain du texte) et par le périmètre « Never : `DialogueNode` » de 18.5b ; `e2e/graph-authoring-journey.spec.ts` écrit désormais les répliques et les réponses dans les cartes de la scène. À trancher avec le retrait de la section Graphe de `/` (20.15).
  status: sans objet par défaut (tri du 2026-12-23) — section Graphe de `/` derrière « Ancien éditeur » (20.15).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: En scène, une demande d'édition (« Éditer » du menu de la carte, « Nouveau nœud ») sur un nœud sans champ in-situ (nœud de test, carte hors palier « écrire » ou hors du rendu) reste en attente jusqu'à ce que la carte soit affichée au palier « écrire », sans retour visible.
  evidence: le formulaire de l'inspecteur ne la consomme plus en scène (`GraphEditor.tsx`) ; la carte la sert dès qu'elle est rendue au palier « écrire ». Un indice (« Zoomez pour écrire ») ou un zoom automatique serait à décider avec 20.9.
  status: done (tri du 2026-12-25) — Une demande d'édition met la carte au palier « écrire » quel que soit le zoom (`frontend/src/components/graph/nodes/TextCardNode.tsx:113-133`), et une création amène la carte à 100 % (`enterTextCard.ts:122-128`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: Le lien « Écrire dans la scène » ouvre le Script sur le chemin enregistré, pas sur la réplique du nœud sélectionné : l'auteur doit la retrouver, et aucune demande d'édition n'est posée.
  evidence: `WriteInSceneLink` construit `/scene?scene=<id>&vue=script` sans nœud (contrat de la spec 18.5b ; reste vrai pour le lien de chaque réponse, 18.6). Il faudrait un paramètre de nœud dans `sceneRoute.ts`, qui ferait défiler le Script jusqu'au bloc (chemin le plus court, `shortestScriptPaths`) et poserait `requestNodeEdit`.
  status: sans objet par défaut (tri du 2026-12-23) — `WriteInSceneLink` ne s'affiche que dans l'ancien éditeur (20.15).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: La mesure `legacyInspectorOpens` (critère de retrait de l'inspecteur, 20.15) change de sens à partir de 18.5b : en scène, « Éditer » et « Nouveau nœud » sur une réplique n'ouvrent plus l'inspecteur et ne comptent donc plus.
  evidence: `GraphEditor.openNodeEditor` n'est plus appelé pour un nœud de dialogue en scène. Les comptes d'avant et d'après 18.5b ne sont pas comparables : 20.15 doit dater sa fenêtre de mesure après cette story.
  status: sans objet (tri du 2026-12-23) — `legacyInspectorOpens` retiré par 20.15.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-18-6a-texte-des-reponses-dans-la-carte-et-le-bloc.md`
  summary: `edgeSlice.updateChoiceEdgeLabel` (étiquette d'arête, section Graphe de `/`) écrit `choices[].text` sans mettre à jour la `line` de la barre de test ni `data.choiceText` des arêtes, contrairement à `updateChoiceText`.
  evidence: `edgeSlice.ts:349-394`, appelé par `useReactFlowHandlers.handleEdgeLabelConfirm` (section Graphe de `/`). Laissé hors de 18.6 lot B (spec « Never ») : c'est encore un second écrivain de `choices[].text`, à traiter avec 20.15 ou par un correctif dédié (passer par `updateChoiceText`, ou retirer l'édition d'étiquette).
  status: sans objet (tri du 2026-12-25) — `updateChoiceEdgeLabel` et `handleEdgeLabelConfirm` n'existent plus (commit 9ddf65f0) : le texte d'une réponse s'écrit par `updateChoiceText` (`frontend/src/store/slices/nodeChoicesSlice.ts:22`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-18-6a-texte-des-reponses-dans-la-carte-et-le-bloc.md`
  summary: (préexistant) Le chemin `requestFlush` → `form.handleSubmit` de `NodeEditorPanel` n'écrit rien pour un nœud de dialogue dont une réponse n'a pas de condition de visibilité : la validation zod échoue en silence, puis `confirmFlush` part quand même.
  evidence: relevé en revue 18.6 (test du flush avec réponse vide). `ConditionEditor` (variante `choice`) monte `useFieldArray` sur `choices.N.visibilityConditions.items`, ce qui crée `visibilityConditions: { items: [] }` (sans `combinator`, `items` vide) : `visibilityConditionsBlockSchema` le refuse. Un delta vide (`valueAsNumber`) donne aussi `NaN`. La saisie arrive au store quand même par la poussée différée (`flushFormToStore`, sans validation). `NodeEditorPanel.choiceTextLock.test.tsx` donne des conditions et des deltas valides à sa fixture pour isoler le texte vide. À corriger : bloc vide normalisé à `undefined` avant validation, `setValueAs` pour les deltas.
  status: sans objet (tri du 2026-12-25) — `NodeEditorPanel`, `requestFlush` et `visibilityConditionsBlockSchema` n'existent plus : inspecteur et formulaires supprimés par le commit 8d7a8432.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-editer-le-texte-des-reponses-pj-dans-le-noeud-plan.md`
  summary: Le toast « Réponse supprimée · Annuler CTRL+Z » s'affiche dans le conteneur global des toasts (en haut à droite), alors que le board `Gestes` (n° 02) le pose en bas au centre de la surface d'écriture.
  evidence: capture headless de 18.6 lot B (`tmp/shots/3-toast-annuler.png`) ; la position est celle de `ToastContainer` pour toute l'app. À trancher avec 20.10 (états transverses) : toasts d'annulation de la scène ancrés au canvas ou position globale revue.
  status: **tranché par 20.10** — un toast `placement: 'scene'` va dans `SceneToastRegion` (montée par `SceneShell`, centrée en bas de la surface d'écriture, au-dessus de la barre d'état) ; sans région montée, il retombe dans le conteneur global. Le toast « Réponse supprimée » et l'annonce 409 de la scène l'utilisent ; tous les autres toasts restent globaux.
  status: done (tri du 2026-12-25) — Le toast de suppression est posé en `placement: 'scene'` (`frontend/src/hooks/useNodeRemovalToast.ts:42`), dans `SceneToastRegion.tsx`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-editer-le-speaker-et-le-titre-dans-le-noeud-fr125-plan.md`
  summary: (préexistant) Une carte glissée pendant un enregistrement peut revenir à sa place d'avant : au retour des PUT, `performSave` remet dans `layout` la copie envoyée.
  evidence: même cause que la perte de texte corrigée en 18.7 pour `document` (`savedDocument`, `persistenceSlice.ts`) ; relevé à la lecture, non reproduit. `reprojectDocument` (ajout ou retrait d'une réponse) place les cartes d'après `state.layout`. À corriger de la même façon : garder le layout du store s'il a changé depuis l'envoi.
  status: done (tri du 2026-12-25) — Au retour des PUT, `layout` n'est remplacé que s'il n'a pas changé depuis l'envoi (`frontend/src/store/slices/persistenceSlice.ts:784`), et tout glisser le change (`layoutSlice.ts:62-70`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-editer-le-speaker-et-le-titre-dans-le-noeud-fr125-plan.md`
  summary: `e2e/graph-node-generation.spec.ts` (AC#7) échoue par moments en local : `selectNode` clique START pendant que la vue se recentre sur le nœud généré, START sort du cadre et du DOM (`onlyRenderVisibleElements`), le clic attend jusqu'au délai.
  evidence: 2 échecs sur 6 passages le 2026-12-10, client LLM simulé ; non rejoué sur `main` sans 18.7. À corriger dans le test : attendre la fin du recentrage, ou ramener START dans la vue avant de cliquer.
  status: done (tri du 2026-12-25) — `selectNode` a disparu : la spec passe par `selectSceneCard` (`e2e/graph-node-generation.spec.ts:145`), dont `showCardAtFullZoom` repose la vue jusqu'à ce qu'elle tienne (`e2e/helpers.ts:161-171`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-editer-le-speaker-et-le-titre-dans-le-noeud-fr125-plan.md`
  summary: (préexistant) Le formulaire de `NodeEditorPanel` ne se recale pas quand un undo ou une régénération change un champ de réponse qu'il écrit encore (`influenceDelta` et voisins) ; changer de nœud peut réécrire l'ancienne valeur.
  evidence: relevé en revue de 18.7, à la lecture, non reproduit. `textFingerprintFromNodeData` et `connectionFingerprintFromNodeData` n'ont jamais couvert ces champs. À prouver par un test « influence tapée, flush, undo, changement de nœud ».
  status: sans objet par défaut (tri du 2026-12-23) — `NodeEditorPanel` ne se monte que derrière « Ancien éditeur » (20.15).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-editer-le-speaker-et-le-titre-dans-le-noeud-fr125-plan.md`
  summary: ESPACE n'ouvre aucun champ d'écriture de la scène (réplique, réponse, locuteur, titre), dont la lecture a pourtant `role="button"` ; seuls ENTRÉE et F2 l'ouvrent.
  evidence: `onReadKeyDown` d'`InSituTextField` (18.5b) et d'`InSituLineField` (18.7). À traiter pour tous les champs avec la story clavier 18.9.
  status: done (story 18.9 lot A) — ESPACE ouvre la lecture focalisée comme ENTRÉE, carte et Script ; sa répétition (touche tenue) ne rouvre pas le champ.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Story 20.8, lot B — écrire une seule issue d'un test (`generate-node` accepte une issue précise) et déclarer une fin voulue « ■ FIN » (métadonnée d'éditeur retirée à l'export).
  evidence: hors du lot A par décision de la spec. D'ici là, « À ÉCRIRE » écrit toutes les issues vides de la réponse, et le panneau le dit avec le coût ; `END` s'affiche « À ÉCRIRE ».
  status: done (story 20.8 lot B, `spec-20-8b-une-issue-a-la-fois-et-fin-voulue.md`) — `target_outcome` sur `generate-node` et `estimate-cost` ; `intendedEnd` sur la réponse, « ■ FIN », retiré à l'export.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: (préexistant, serveur) « Exporter » un dialogue sans `documentId` (`save-and-write`) perd une issue de test à `END`.
  evidence: golden `python-graphe/passeur-du-gue.json` : `graph_to_unity_json` relit les issues sur les arêtes, et une issue à `END` n'en a pas. Les autres chemins la gardent. Le lot A ne touche pas au serveur ; à corriger en lisant les `test*Node` de la réponse, comme `graphToDocument`.
  status: done (story 20.8 lot B) — `graph_to_unity_json` garde les `test*Node` de la réponse testée quand aucune arête ne les donne ; golden `python-graphe/passeur-du-gue.json` régénéré (seul écart : `testCriticalFailureNode: "END"` retrouvé).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: (préexistant, cause inconnue) une ouverture du graphe de 500 répliques reste parfois sans carte pendant 90 s dans le harnais de perf.
  evidence: une fois en 20.8 (passage 2 du premier lancement) et trois fois en 20.2, dont deux sur le build de référence.
  status: sans objet (tri du 2026-12-25) — doublon de l'entrée de 20.7 sur la réouverture de la scène de 500 répliques, qui reste ouverte.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-tests-en-sorties-et-liens-hors-champ-plan.md`
  summary: « Exporter » un graphe neuf (`save-and-write`) enregistre le document de l'auteur sans `intendedEnd`, comme il retire déjà `scene` et les autres métadonnées d'auteur ; la marque ne revient qu'au prochain enregistrement automatique.
  evidence: `save-and-write` écrit le fichier normalisé sans `keep_author_input` (test `test_save_and_write_drops_intended_end`). À régler avec la liste unique des métadonnées éditeur (fixtures README).
  status: sans objet (tri du 2026-12-25) — frontend/src/hooks/useUnityExport.ts:119 ne passe par `save-and-write` que sans `documentId`, or toute scène naît sur le serveur avec son identifiant (frontend/src/utils/createScene.ts:43).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-18-9-clavier-composite-focus-visible-curseur-a-la-creation.md`
  summary: Story 18.9, lot B — TAB / MAJ+TAB entre cartes du graphe dans l'ordre du flux (rang gauche → droite, puis ordre vertical), carte hors champ amenée en vue quand elle reçoit le focus, entrée et sortie du canvas au clavier, liens et gouttière « → TITRE » hors des arrêts de TAB.
  evidence: découpage validé par l'utilisateur le 2026-12-10. Le lot A laisse l'ordre du DOM de React Flow (`onlyRenderVisibleElements` : une carte hors champ n'est pas dans le DOM, donc inatteignable par TAB). Pistes : `breadthFirstDepths` (`utils/dagreLayout.ts:113`) sur le graphe projeté, `graphViewStore.reactFlowInstance` pour centrer sans changer de zoom, `edgesFocusable` en scène.
  status: done (story 18.9 lot B, `spec-18-9b-tab-entre-cartes-ordre-du-flux.md`) — ordre du flux `utils/cardFlowOrder.ts`, navigation `components/graph/cardTabOrder.ts` (carte amenée en vue sans zoom, sortie vers la page, carte d'entrée), `edgesFocusable` faux en scène, « → TITRE » en `tabIndex=-1`. Limite connue : si aucune carte ne touche la vue, aucune n'est dans le DOM et TAB passe le canvas (AJUSTER ou ALT+2 y ramènent).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-clavier-pattern-composite-focus-visible-curseur-a-plan.md`
  summary: `e2e/scene-keyboard.spec.ts` ne tourne dans aucune CI : c’est la seule preuve en vrai navigateur du focus d’une carte hors champ et de l’entrée au TAB natif.
  evidence: `ci.yml` ne lance que `test:e2e:auth` et `test:e2e:pwa` ; la spec n’a pas de tag `@smoke`. L’étiqueter `@smoke` ou l’ajouter à un job e2e scène suffirait.
  status: done (tri du 2026-12-23) — job `e2e-scene` de `ci.yml`, `npm run test:e2e:scene`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-clavier-pattern-composite-focus-visible-curseur-a-plan.md`
  summary: Le paragraphe « Clavier de la scène » de `CLAUDE.md` a encore grossi avec le lot B ; à déplacer dans `.claude/rules/graph_editor.md` avec une ligne de renvoi.
  evidence: `CLAUDE.md` est chargé à chaque session ; entrée déjà ouverte plus haut dans ce fichier pour le lot A.
  status: sans objet (tri du 2026-12-25) — doublon de l'entrée du lot A sur le paragraphe « Clavier de la scène », qui reste ouverte.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-lentille-technique-et-popovers-ancres-plan.md`
  summary: Non vérifié — `flushRequested` reste vrai quand `pagehide`, `visibilitychange` ou `saveGraphBeforeLeaving` le posent sans formulaire monté (scène sans inspecteur) ; seul `handleSave` le remet à faux.
  evidence: gravité medium si avéré ; antérieur à 20.9 lot C (même cas avec l'inspecteur fermé). À trancher : le `NodeEditorPanel` monté ensuite (section Graphe de `/`) se vide-t-il aussitôt sur des valeurs qui ne sont pas celles du store ? Piste : ne poser `flushRequested` que si `flushListeners > 0`.
  status: sans objet (tri du 2026-12-25) — `flushRequested`, `flushListeners` et `NodeEditorPanel` n'existent plus dans `frontend/src` (retirés par les commits 8d7a8432 et e8c47d84).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-etats-transverses-plan.md`
  summary: Le budget atteint n'est dit en place que dans le panneau de génération du graphe ; la page « Générer » (`useGenerationHandlers.ts:155`), les lots, la régénération et l'expand-tree gardent le toast générique sur un 429 `QUOTA_EXCEEDED`.
  evidence: revue de 20.10 (blind hunter) — `toast(budgetCheck.message || 'Budget dépassé', 'error')` dans `useGenerationHandlers.ts`, aucune voie hors `AIGenerationPanel` ne lit `isQuotaExceededError`.
  status: done (tri du 2026-12-23) — le tiroir Lot dit le budget atteint en place (`BudgetReachedNotice`) ; l'expand-tree n'a pas d'appelant front.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-etats-transverses-plan.md`
  summary: Les toasts de repli du panneau de génération (budget illisible, relecture du budget en échec après un 429) n'ont pas de test ; retirer le `toast` laisserait « Générer » muet.
  evidence: revue de 20.10 (verification gap) — aucun test de `AIGenerationPanel*.test.tsx` ne fait rejeter `getBudget` ; un `it` dans `AIGenerationPanel.budget.test.tsx` suffit.
  status: sans objet (20.11 lot D) — `AIGenerationPanel` retiré ; l'emplacement à écrire n'a pas de toast de repli (budget illisible = pas de « BUDGET MENSUEL ATTEINT », la génération reste permise et le serveur tranche).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-27b-profils-auteur.md`
  summary: "`e2e/templates-create.spec.ts` clique « Enregistrer comme template » (`template-save-as-btn`), retiré en 41755c2a9 (convergence des templates) : la spec échoue et ne teste plus rien d'existant. À retirer ou à réécrire sur la création depuis la fiche de scène."
  evidence: "hors CI (`ci.yml` ne joue que l'e2e auth et PWA) ; `templates-edit` et `templates-apply`, touchés par le lot B, créent désormais leur template par l'API (8/8 verts le 2026-12-12)."
  status: done (tri du 2026-12-25) — `e2e/templates-create.spec.ts:1-55` passe maintenant par le menu « fiche de scène ▾ » ; `template-save-as-btn` n'existe plus dans `frontend/src` ni `e2e`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-reglages-plan.md`
  summary: "La longueur maximale des Réglages sert de réponse estimée par nœud : un grand plafond (32 000) sur un lot de 20 estime 640 000 tokens de réponse et peut faire refuser le lot par le contrôle de budget."
  evidence: même règle que la page Générer (`dialogues.py`, `max_completion_tokens or DEFAULT_COMPLETION_TOKENS_PER_NODE`) ; trancher entre plafond (borne) et estimation (min du plafond et de l'estimation par défaut) est un choix produit.
  status: done (décision de l'auteur, 2026-12-26) — simple plafond partout, `capped_completion_tokens` ; `test_the_longest_reply_only_caps_the_estimate`.

- source_spec: none
  summary: "20.11 lot D — retrait : `AIGenerationPanel`, `GenerationStreamingInline` et la page Générer (`GenerationPanel` de `Dashboard`) retirés, ancien onglet Générer redirigé vers le Script, e2e `graph-node-generation`, `graph-authoring-journey` (@smoke), `graph-node-accept-reject` et `graph-test-node-generation-4results` migrés vers l'emplacement sur client factice, « 4 ISSUES · À ÉCRIRE » de la carte (lot B l'a laissé sur `AIGenerationPanel` : l'emplacement n'écrit qu'une réplique par appel) porté sur l'emplacement, lignes du README § 13 cochées ; retirer les entrées reportées devenues sans objet (toasts de budget de la page Générer, toasts de repli d'`AIGenerationPanel`)."
  evidence: découpage de 20.11 accepté le 2026-12-12 ; dépend des lots B et C.
  status: done (20.11 lot D, `spec-20-11d-retrait-page-generer.md`) — « 4 ISSUES » en emplacement de groupe (un job par issue vide), reprise des jobs en cours au rechargement, gestes « générer » de la scène, de la section Graphe et de l'onglet Éditer reroutés sur l'emplacement ; e2e migrées sur client factice (`e2e/helpers/writeSlotJob.ts`) ; `graph-authoring-journey` (@smoke) ne traversait pas la génération et reste inchangé.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11a-diffusion-du-graphe.md`
  summary: "La diffusion n'a pas de relance sur un 429/5xx transitoire à l'ouverture du flux : `FallbackLLMClient.generate_variants_streaming` passe directement au modèle suivant (gpt-6-luna), là où l'appel d'un bloc relance d'abord le même modèle."
  evidence: "antérieur (chemin de la page Générer) ; touche désormais le job du graphe. Relancer l'ouverture du flux avec `retry_with_backoff` tant qu'aucun morceau n'a été reçu."
  status: done (tri du 2026-12-25) — `core/llm/openai/client.py:706` ouvre le flux par `call_provider`, la couche de relances commune avec l'appel d'un bloc (:689).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11b-emplacement-a-ecrire.md`
  summary: L'e2e `graph-test-node-generation-4results` simule le flux en un seul corps SSE : écriture progressive, trace et « Interrompre » ne sont jamais joués au navigateur.
  evidence: low ; à couvrir avec la migration des e2e du lot D.
  status: done (20.11 lot D) — `e2e/write-slot-streaming.spec.ts` (ex `generation-streaming-inline`) joue brouillon progressif, curseur, « TRACE ▸ », Interrompre et ÉCHAP par reconnexion SSE (`retry: 50`, un événement par réponse, `e2e/helpers/writeSlotJob.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Le branchement de « Régénérer » dans `GraphCanvas` (absent pour un invité et en lecture seule, présent pour un auteur) n'est jamais monté en test.
  evidence: seul `NodeContextMenu.test.tsx` teste l'entrée, avec la prop passée à la main ; à couvrir avec la migration des e2e du lot D.
  status: done (20.11 lot D) — `e2e/graph-node-accept-reject.spec.ts` monte « Régénérer » du menu de la carte (variante interrompue, puis menée à son terme en option 2).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Une variante d'une réplique qui a déjà des suites renvoie ses réponses sur `END` ; montrée ou gardée, elle laisse ses suites « jamais atteintes ».
  evidence: "`receivedContent` pose `targetNode: 'END'` ; rien n'est perdu (revenir à l'option d'origine ou CTRL+Z relie à nouveau). Choix produit : garder les liens par rang, prévenir, ou refuser Régénérer sur une réplique qui a des suites."
  status: done (décision de l'auteur, 2026-12-26) — prévenir avant l'appel payé : `DetachWarning` pour Régénérer, Variante et Réessayer ; `writeSlotStore.options.test.ts`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Toutes les options d'une réplique portent les mêmes `choiceId` ; si l'auteur change d'option pendant qu'un emplacement écrit la suite d'une de ses réponses, la suite se pose sous la réponse de même rang de l'option affichée.
  evidence: "`stableChoiceId(nodeId, index)` pour chaque option ; donner des ids propres à chaque option, ou refuser l'arrivée si l'option affichée a changé."
  status: done (tri du 2026-12-25) — deux options d'une réplique ne partagent plus aucun `choiceId` (`frontend/src/store/writeSlot/model.ts` `receivedContent`) : une suite demandée sous une option masquée passe « sans place » au lieu de se poser sous une autre réponse ; tests `writeSlotStore.options.test.ts`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: La comparaison côte à côte de la scène se déclare `aria-modal` sans piéger le TAB ni rendre le focus au bloc à la fermeture.
  evidence: low ; dialogue repris de la vue 2b.
  status: done (tri du 2026-12-25) — frontend/src/components/scene/slot/OptionsCompareDialog.tsx:59 utilise `ModalFocusTrap`, couvert par frontend/src/__tests__/modalKeyboard.test.tsx:191.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "`NodeEditorPanel` et `ChoiceEditor` (section Graphe de `/`, inspecteur) appellent encore `generateFromNode` sur l'ancienne route non diffusée `POST /graph/generate-node`, sans emplacement ni brouillon en direct."
  evidence: "gardé exprès jusqu'à 20.15 (spec, « Never ») ; `e2e/graph-node-generation.spec.ts` mocke cette route pour l'AC#2."
  status: sans objet par défaut (tri du 2026-12-23) — `NodeEditorPanel` et `ChoiceEditor` derrière « Ancien éditeur » (20.15).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "Restes du retrait : `utils/chunkCoalescer.ts` n'a plus d'importeur (la règle `ui_redesign_2026.md` le cite encore comme motif pour les flux SSE) ; `generationStore` garde des champs de la page (`gameRules`, `systemPromptOverride`, `maxChoices`, `maxCompletionTokens`…) que seul l'inventaire des réglages surveille ; dans Profils, `PrebuiltTemplateModal` n'est plus atteignable (`setViewingPrebuilt` jamais posé, `onPrebuiltLoaded` jamais passé)."
  evidence: "low ; élaguer dans une passe de nettoyage (vérifier chaque champ de `generationStore` contre ses lecteurs restants)."
  status: done (tri du 2026-12-25) — `chunkCoalescer`, `generationStore`, `PrebuiltTemplateModal`, `setViewingPrebuilt` et `onPrebuiltLoaded` n'existent plus dans `frontend/src`, et `.claude/rules/ui_redesign_2026.md:117` cite `writeSlotStore`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "La reprise des jobs au rechargement (sessionStorage `dialogueGenerator.writeSlotJobs.v1`) suppose que le `sse_token` du `stream_url` gardé n'a pas expiré (`SSE_TOKEN_EXPIRE_MINUTES`) ; un jeton périmé ferme le flux avant tout message, et le job est alors oublié sans bruit alors qu'il tourne peut-être encore côté serveur (son résultat ne sera pas posé)."
  evidence: "low (un job dure moins d'une minute) ; piste : redemander un jeton (`GET …/jobs/{id}` côté graphe) avant de rouvrir un flux repris."
  status: done (tri du 2026-12-23) — story 20.29 : un flux coupé garde le job ; « Réessayer » rouvre le flux et ne relance que si le serveur répond `not_found`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "Le harnais pointe encore vers des fichiers retirés en 20.11 lot D : `.claude/skills/llm-model-update/SKILL.md:102` et `references/touchpoints.md:34,36` (`GenerationPanel.tsx`, `AIGenerationPanel.tsx`), `.claude/rules/ui_redesign_2026.md` (« cf. `GenerationPanel` », et 2c barré comme retiré alors que le mode écriture CTRL+\\ vit toujours dans les sections Éditer et Graphe)."
  evidence: "fichiers de contexte agent : reportés par la règle de revue ; vérifié par recherche le 2026-12-16."
  status: done (tri du 2026-12-23) — skill `llm-model-update` et règle `ui_redesign_2026.md` corrigés.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "`CLAUDE.md` (« Retrait de la page Générer ») dit d'un job repris « introuvable ou fermé avant tout message : oublié sans bruit » ; le code et la spec oublient aussi un job repris qui finit en `error` ou `cancelled` après un brouillon (« fini sans résultat »)."
  evidence: "`writeSlotStore.ts`, `follow` : `forgetResumed` sans condition sur `received` dans les branches `cancelled` / `error` ; spec ligne 35. Aligner le texte de `CLAUDE.md`."
  status: sans objet (tri du 2026-12-23) — story 20.29 : un texte partiel payé est gardé, et `CLAUDE.md` décrit ce comportement.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "(non vérifié, medium si vrai) Le garde « copie périmée » de l'ancien `continuationRequest` (`resetGraph()` quand Éditer venait d'écrire le dialogue chargé) n'a pas de remplaçant : `openContinuationInScene` ne fait que `requestPendingSlot` puis naviguer, et `useDialogueLoader` saute le rechargement d'un dialogue déjà chargé."
  evidence: "à établir : l'effet `documentSaved` (source `edition`) de `useDialogueLoader` relit le document au montage de la scène si la révision a avancé ; un test « Éditer écrit X, Générer la suite, la scène montre la version d'Éditer » le trancherait."
  status: sans objet (tri du 2026-12-25) — `openContinuationInScene` et `requestPendingSlot` n'existent plus dans `frontend/src` : l'ancien éditeur est supprimé, la scène est le seul lieu d'écriture.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "(préexistant, lot B) « Générer » du menu de lâcher d'un port, ou toute demande avec `choiceIndex` explicite, ouvre l'emplacement même si la réponse est déjà reliée ou finit exprès ; le job payé finit en « CIBLE CHANGÉE »."
  evidence: "`serveWriteSlotRequest` ne vérifie que les groupes sans issue vide ; une garde « cible ouverte » (`isOpenChoiceTarget`) fermerait le cas."
  status: done (tri du 2026-12-25) — « Générer » n'est plus proposé au lâcher du port d'une réponse déjà reliée (`useChoiceDrop.ts`), et `generate` refuse avant tout appel ; tests `useChoiceDrop.test.ts` et `writeSlotStore.options.test.ts`.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-chercher-les-fiches-utiles-a-la-scene-plan.md`
  summary: "(préexistant, laissé tel quel par décision de 15.4) Sans recherche de fiches, les répliques enfants d'une expansion (`expand-tree`) sont écrites sans aucune fiche du GDD, et sans le BUDGET de la scène."
  evidence: "Prompts relevés sans modèle sur 4 vraies scènes (forgeron, Voknir, Korga, Zaehria) : aucun bloc `<context>` dans les enfants, 2 727 à 2 731 tokens contre 13 482 à 53 641 pour l'ouverture. Cause : `services/dialogue_tree_expansion_service.py` passe `to_service_dict()`, que la fabrique revalide en `ContextSelection`, d'où des listes vides ; `max_context_tokens` n'est pas transmis. Corrigé seulement quand la scène porte une recherche."
  status: done (décision de l'auteur, 2026-12-26) — chaque réplique d'un arbre reçoit les fiches et le budget de l'ouverture, essais A/B compris, et le contrôle de budget de l'essai compte ce prompt ; `test_every_node_of_a_tree_gets_the_fiches_without_search`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-administrateurs-gerent-les-utilisateurs-fr66-plan.md`
  summary: Corriger les exemples historiques du contrat d'authentification qui utilisent encore `email` et omettent `expires_in`.
  evidence: L'écart entre `docs/api/api-contracts-api.md` et `api/schemas/auth.py` précédait l'US 7.3 et ne concerne pas le parcours de gestion des utilisateurs.
  status: done (dette 2026-12-26) — `docs/api/api-contracts-api.md` : la requête de `/auth/login` porte `username`, la réponse `expires_in`, comme `api/schemas/auth.py`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-tests-en-sorties-et-liens-hors-champ-plan.md`
  summary: Le texte de 20.8 (lots A et B) est recopié presque à l'identique dans `CLAUDE.md` et `.claude/rules/graph_editor.md` ; garder le détail dans la règle et une ligne de renvoi dans `CLAUDE.md`.
  evidence: puce « Cartes de texte de la scène » de `CLAUDE.md` et puce « Issue seule et fin voulue » de `graph_editor.md`.
  status: done (dette 2026-12-26) — `CLAUDE.md` ne porte plus aucun fait technique ; le texte vit dans `.claude/rules/graph_editor.md` et `scene_cards.md`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-18-9-clavier-composite-focus-visible-curseur-a-la-creation.md`
  summary: Le paragraphe « Clavier de la scène » ajouté à `CLAUDE.md` par 18.9 devrait vivre dans `.claude/rules/graph_editor.md`, avec une ligne de renvoi dans `CLAUDE.md`.
  evidence: relevé en revue de 18.9 ; `graph_editor.md` se charge déjà quand on lit `GraphCanvas.tsx` ou `TextCardNode.tsx`. Correctif sur un fichier de contexte d'agent, à faire avec l'allègement de `CLAUDE.md` déjà demandé plus haut.
  status: done (dette 2026-12-26) — le paragraphe vit dans `.claude/rules/scene_cards.md`, chargée par `GraphCanvas.tsx` et `nodes/**` ; `CLAUDE.md` n'a que la ligne de routage.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-etats-transverses-plan.md`
  summary: `CLAUDE.md` (« Faits techniques appris ») ne dit rien du routage des toasts de scène (`placement: 'scene'`, `registerSceneRegion`, repli global au démontage de la dernière région).
  evidence: revue de 20.10 (blind hunter) ; fichier de contexte agent, hors du diff d'une story.
  status: done (dette 2026-12-26) — puce « Toasts de la scène » dans `.claude/rules/frontend.md`, vérifiée contre `store/toastStore.ts`.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-experience-utilisateur-et-workflow/tickets/story-comparer-deux-repliques-cote-a-cote-plan.md`
  summary: "Ajouter à `CLAUDE.md`, « Faits techniques appris », le fait technique de la 12.2. Ce fichier d'instructions n'a pas été modifié sans accord direct de l'auteur (même cas que la 13.2 ci-dessus)."
  evidence: "Texte proposé : **Comparer deux répliques** (story 12.2, board `Comparer`, `components/scene/compare/`, `store/replyComparisonStore.ts`, modèle pur `utils/replyComparison.ts`) : une seule fenêtre, ouverte par « Comparer » (barre de sélection, deux répliques exactement) ou « Comparer avec… » (menu d'une carte, bloc du Script, palette). Lecture seule, invité et lecteur compris, jamais au téléphone, aucun appel. Une rangée par critère ; un mot vaut par son texte et sa nature (didascalie ou parole), alignement `diffTokens` (`utils/wordDiff.ts`), la même marque des deux côtés, jamais ancien / nouveau (`LineDiff` reste aux versions). Où mène une réponse n'est pas comparé. Tout nouveau champ de mécanique d'une réplique ou d'une réponse s'ajoute à `replyContent` / `chipsOf`, sinon « Même contenu » ment. Touches gardées dans la fenêtre ; un écouteur de la scène posé en capture sur `window` s'efface par `isComparingReplies()`. E2E : `e2e/scene-compare.spec.ts`."
  status: done (dette 2026-12-26) — puce « Comparer deux répliques » dans `.claude/rules/write_slot.md` ; les faits vont désormais dans la règle de leur thème, plus dans `CLAUDE.md`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-06.md`
  summary: Sortir `_FLAG_NOMS_CACHE` du niveau module et l'invalider après une resync GDD.
  evidence: `services/template_suggestion_service.py` cache la liste des flags dans un global chargé une fois par process. Une sync Notion ne le rafraîchit pas : le scoring « rencontre initiale » travaille sur une liste potentiellement obsolète jusqu'au redémarrage. Contraire à la règle DI du dépôt (pas de singleton global).
  status: done (dette 2026-12-26) — les noms viennent du lecteur partagé `GddSystemPagesReader`, relu à chaque changement de fichier.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Métadonnées hors nœuds et métadonnées éditeur traitées différemment selon le chemin — le lot garde `title`, `status`, `contextGddHash`, `lastGenerationInstructions`, `gddContextSelectionsSnapshot` ; `front-canonique` ne retire que `status` et perd le `title` du document (Voknir) ; `save-and-write` retire toutes les métadonnées éditeur (L'offre sous les braises, export accepté). À aligner sur une seule liste dans une PR à part, avant 20.4 (qui ajoute `scene`), jamais dans 20.4.
  evidence: `graphToDocument` renvoie `{ schemaVersion: '1.1.0', nodes }` (`frontend/src/utils/documentToGraph.ts:425`) ; `graph_to_unity_json` retire cinq champs éditeur (`services/graph_conversion_service.py:353`) ; lot : `preserve_source_fields=True` (`services/batch_export_service.py:119`).
  note: (PR `fix/export-unity-golden-ecarts`) l'aperçu servi par « Exporter » garde, comme le lot, `title` et les métadonnées éditeur ; reste `python-graphe` qui les retire. Toujours à aligner avant 20.4.
  status: done (dette 2026-12-26) — une seule liste, `EDITOR_ONLY_*_FIELDS` (`services/unity_export_normalizer.py`), pour toute copie livrée ; `title` reste, comme au lot (`test_editor_fields_do_not_leave_in_the_export_copy`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Étendre le contrôle local des dialogues d'`Assets/Dialogue/` aux chemins front (`front-canonique`, `front-payload`), que 20.8 et 20.4 réécrivent.
  evidence: `scripts/golden-export-local.py` ne passe que par `python-lot` ; les chemins front ne sont contrôlés que sur 5 fixtures. À reprendre avec le script local du volet 2 de 20.1 (`parse`/`serialize`).
  status: done (dette 2026-12-26) — `scripts/golden-export-local.py` contrôle `export-fichier` (serveur) et `front-canonique` (éditeur, par Vitest) ; `front-payload` n'existe plus. Joué sur 7 dialogues copiés : 0 écart, puis 2 écarts et code 1 après en avoir modifié un.

- source_spec: PR `fix/enregistrement-sans-perte`
  summary: `test_unity_export_normalizer.py` modifie la fixture partagée `RAW_POST_GENERATION_DOCUMENT`.
  evidence: Copie en surface puis `choiceId` ajouté en place ; `test_raw_validator_flags_missing_choice_id_and_target_node` échoue s'il passe après (ordre de la suite complète : il passe avant, donc vert).
  status: done (dette 2026-12-26) — copie profonde dans les deux tests qui la normalisaient ; les tests passent dans les deux ordres.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9a-puces-et-popover-de-la-reponse.md`
  summary: Le PUT d'un document remet `targetNode: 'END'` sur une réponse testée, alors que le store (20.9 lot A) n'en écrit plus.
  evidence: `api/routers/documents.py:730` appelle `normalize_unity_export_document(doc, keep_author_input=True)`, dont `_clean_choice` (`services/unity_export_normalizer.py` l. 141) pose `END` sur toute réponse sans cible, testée comprise ; préexistant, sans effet visible (`documentToGraph` retire `targetNode` d'un choix testé au chargement). Les e2e 20.9 vérifient l'absence de `targetNode` dans le store et gardent `END` dans le GET. À trancher : ne plus poser `END` quand `test` est non vide.
  status: done (dette 2026-12-26) — l'enregistrement n'ajoute plus de cible à une réponse testée ; la copie d'export garde `END`, requis par le schéma (`test_put_does_not_add_a_target_to_a_tested_choice`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Réponse à test structuré FR94 (`skillCheck`, sans chaîne `test`) — Jouer suit la branche calculée par les scores du rail, le Script suit `targetNode` : les deux vues divergent (non vérifié en usage réel, gravité medium si avéré).
  evidence: `playthroughReplay.ts` (branche `result.nextNodeId`) contre `resolveScriptPath` ; trancher en ouvrant une scène qui porte un `skillCheck` structuré et en comparant ALT+3 puis ALT+1.
  status: done (dette 2026-12-26) — rien n'écrit `skillCheck`, aucun document suivi n'en porte : lecture retirée, Jouer suit `targetNode` comme le Script (`playthroughReplay.test.ts`, « champ `skillCheck` sans test écrit »).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-infrastructure-setup-brownfield/tickets/story-multi-provider-llm-avec-openrouter-extension-adr-plan.md`
  summary: Rollback transactionnel complet create/patch/delete entre llm_config et llm_pricing (pricing OSError après delete catalogue).
  evidence: Edge Case Hunter — états partiels possibles hors chemin create déjà rollbacké ; rare en single-process file I/O.
  status: done (dette 2026-12-26) — `LLMCatalogService` (services/llm_catalog_service.py) écrit ou remet les deux fichiers ; tests/services/test_llm_catalog_service.py refuse l'écriture de chacun, à la création, au remplacement et au retrait.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-reglages-plan.md`
  summary: Le dry-run d'expand-tree n'a pas de test qui vérifie le coût avec `max_completion_tokens` (`_estimate_tree_cost_usd`).
  evidence: expand-tree n'a pas d'appelant front aujourd'hui ; deux assertions dans `tests/api/test_graph_expand_tree.py` suffiraient.
  status: done (dette 2026-12-26) — `test_expand_tree_dry_run_costs_the_replies_at_their_cap` : sept appels au plafond demandé, un plafond plus haut que l'estimation n'y change rien.

- source_spec: PR `fix/enregistrement-sans-perte`
  summary: `test_unity_export_normalizer.py` modifie la fixture partagée `RAW_POST_GENERATION_DOCUMENT`.
  evidence: Copie en surface puis `choiceId` ajouté en place ; `test_raw_validator_flags_missing_choice_id_and_target_node` échoue s'il passe après (ordre de la suite complète : il passe avant, donc vert).
  status: done (dette 2026-12-26) — le test travaille sur une copie profonde ; `test_unity_schema_save_contract.py` passe quel que soit l'ordre.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-se-connecter-et-se-deconnecter-du-systeme-fr65-plan.md`
  summary: Isoler les fixtures d'application et de container pour permettre une exécution pytest réellement parallèle.
  evidence: `tests/conftest.py` partage `app.state.container` et les overrides globaux entre tests; cette dette de harness est préexistante et les suites actuelles s'exécutent séquentiellement.
  status: done (dette 2026-12-26) — la suite se joue en parts parallèles, un processus chacune (`scripts/pytest-tier.cjs --parts`), donc sans état partagé entre elles.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-papier-taille-mesure-focus-2-sessions-plan.md`
  summary: "(non vérifié, medium si vrai) L'hydratation du compte (`appearanceStore`, `subscribeUserSettingsHydration`) remplace l'apparence sans regarder un changement local en attente : un A+ fait pendant la lecture des préférences serait affiché puis effacé par l'instantané serveur d'avant, alors que le PUT suivant écrit la nouvelle taille."
  evidence: "lu dans le code, non reproduit ; un test « A+ pendant `synchronizeUserSettings` en vol » le trancherait, et le motif de `sceneGenerationSettingsStore` (changement local en attente prioritaire) le fermerait."
  status: done (dette 2026-12-26) — reproduit, puis corrigé : un réglage envoyé pendant la lecture du compte n'est plus remplacé par ce qu'elle rend (`noteUserSettingSaved`) ; tests dans appearanceStore.test.ts et userSettingsSync.test.ts.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-reprise-du-journal-apres-plantage-plan.md`
  summary: Le journal local de reprise n'est pas lié à l'utilisateur ; sur un poste partagé, un autre compte peut se voir proposer la saisie non enregistrée du précédent.
  evidence: Revue 20.28 — la clé IndexedDB est le seul `documentId` et la déconnexion ne vide rien ; ajouter l'id utilisateur à l'entrée et vider à la déconnexion.
  status: done (dette 2026-12-26) — Entrée par compte et document (`frontend/src/utils/graphJournal.ts`, IndexedDB v3, entrées v2 reprises) ; rien n'est vidé à la déconnexion, l'auteur retrouve sa saisie en revenant (`journalRecovery.test.ts`, `graphJournal.test.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-se-connecter-et-se-deconnecter-du-systeme-fr65-plan.md`
  summary: Rendre `get_current_user_or_none` compatible avec les overrides imbriqués de dépendances FastAPI.
  evidence: La fonction appelle directement `get_current_user`, ce qui peut ignorer un override de test de cette dépendance; le comportement existait avant la story et n'est pas requis par le flux utilisateur 7.2.
  status: done (dette 2026-12-26) — sans effet sur l'application : les tests surchargent directement `get_current_user_or_none` (tests/api/test_health_auth_gaps.py).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-preferences-utilisateur-synchronisees-serveur-plan.md`
  summary: Course TOCTOU multi-onglets sur la migrate localStorage → serveur (GET puis PUT des clés absentes).
  evidence: Revue 7.9 — un second client peut peupler le serveur entre GET et PUT migrate ; acceptable best-effort MVP.
  status: done (dette 2026-12-26) — sans correctif : deux onglets d'un même navigateur partagent la même copie locale et envoient donc la même valeur ; deux postes à la même seconde ne se croisent qu'à la première connexion d'un compte.

- source_spec: `_bmad-output/backlog/story-guest-first-auth-entry-plan.md`
  summary: Exercer le parcours guest-first en Playwright (DISABLE_AUTH=false + storageState) au lieu de forcer true dans webServer.env.
  evidence: Exception Ask First volontaire ; l'entrée guest + Connexion n'est pas couverte E2E aujourd'hui.
  status: done (dette 2026-12-26) — `npm run test:e2e:auth` tourne avec DISABLE_AUTH=false : invité en lecture seule, écriture refusée sans jeton, scène créée et relue sous un compte (e2e/auth.spec.ts).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md`
  summary: Découper les requêtes `IN (...)` de comptage de shares au-delà de la limite de paramètres SQLite.
  evidence: Revue 7.7 — une bibliothèque très large pourrait faire échouer le listing Unity ; hors MVP (3–5 users).
  status: done (dette 2026-12-26) — `services/repositories/sqlite/id_list.py` (liste passée en un seul paramètre par `json_each`), seule aide des dépôts ; test à 33 000 identifiants, en échec sans elle.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-audit-logs-actions-utilisateurs-fr71-v1-5-plan.md`
  summary: À la suppression d'un dialogue, émettre aussi des `dialogue.share.revoked` pour les co-éditeurs orphelins (CASCADE SQLite).
  evidence: Revue 7.8 — `delete_document` journalise seulement `dialogue.deleted` ; les lignes `dialogue_shares` disparaissent sans entrée revoke.
  status: done (dette 2026-12-26) — une entrée par co-éditeur, `reason: dialogue_deleted` ; test en échec sans le correctif.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-audit-logs-actions-utilisateurs-fr71-v1-5-plan.md`
  summary: Réduire le bruit d'audit des `dialogue.saved` (autosaves / writes fréquents) via actions distinctes create vs update ou sampling.
  evidence: Revue 7.8 — chaque write réussie produit une ligne ; acceptable MVP mais noie les événements sécurité.
  status: done (dette 2026-12-26) — une ligne par auteur, scène et tranche de 10 min (`SAVE_WINDOW_SECONDS`), la création toujours notée ; test en échec sans le correctif.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-audit-logs-actions-utilisateurs-fr71-v1-5-plan.md`
  summary: Durcir l'append-only `audit_logs` (triggers SQLite / droits) au-delà de l'absence d'API mutante.
  evidence: Revue 7.8 — la convention repository n'empêche pas un DELETE SQL direct.
  status: done (dette 2026-12-26) — déclencheurs de la migration 016 (UPDATE et DELETE refusés) ; aucune purge ni suppression de compte n'y écrit.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-audit-logs-actions-utilisateurs-fr71-v1-5-plan.md`
  summary: Snapshot transactionnel COUNT+SELECT pour pagination audit sous écritures concurrentes.
  evidence: Revue 7.8 — total et page peuvent diverger brièvement ; hors charge MVP 3–5 users.
  status: done (dette 2026-12-26) — total et page lus dans la même transaction.

- source_spec: `_bmad-output/backlog/story-silent-unity-model-migration-plan.md`
  summary: Couvrir tous les littéraux LEGACY_MODEL_ID_MAP (pas seulement gpt-5.4) dans les tests.
  evidence: Revue — la map a 7 entrées ; un seul littéral est asserté.
  status: done (dette 2026-12-26) — `test_every_legacy_slug_lands_on_an_offered_model` parcourt toute la table.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-creer-des-collections-dossiers-de-dialogues-fr84-plan.md`
  summary: Bornes / lots pour document_ids (limite paramètres SQLite) et transaction unique validation+insert membership.
  evidence: Revues adversarial + edge-case — volumes MVP faibles ; IntegrityError concurrent non traduit.
  status: done (dette 2026-12-26) — liste sans limite de paramètres, validation et insertion dans une seule transaction immédiate, IntegrityError traduite.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-creer-des-collections-dossiers-de-dialogues-fr84-plan.md`
  summary: Éviter N+1 list_document_ids et séquencer listCollections (génération de requête) sous refresh concurrent.
  evidence: Revue adversarial — perf / race UI hors MVP 8.5.
  status: done (dette 2026-12-26) — les membres de toutes les collections sont lus en une requête ; côté écran, `listCollections` passe par `useQuery` (`SceneHome`), qui écarte une réponse dépassée.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-indexer-les-dialogues-pour-recherche-rapide-1000-plan.md`
  summary: Sur-fetch RBAC multi-pages et lock multi-workers reindex ; enrichir réponse search de métadonnées légères.
  evidence: LIMIT FTS avant filtre accès ; garde app.state mono-processus.
  status: done (dette 2026-12-26) — la recherche FTS n'a plus de limite avant le filtre de droits (test en échec sans le correctif). Sans correctif pour le reste : un seul worker, tenu par `tests/test_gunicorn_config.py`, et l'Accueil prend les métadonnées dans sa liste déjà chargée.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-afficher-les-metadonnees-d-un-dialogue-nodes-cout-plan.md`
  summary: Distinguer JSON illisible (422) dun dialogue inaccessible (404) sur GET metadata.
  evidence: Edge-case — _read_document leve NotFound ; listing garde l item avec node_count None.
  status: done (dette 2026-12-26) — 422 « Le fichier de cette scène est illisible. », 404 pour une scène absente ; test en échec sans le correctif.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-lister-tous-les-dialogues-du-systeme-fr80-plan.md`
  summary: Extraire `list_unity_dialogues` (api/routers/unity_dialogues.py) vers un service de listing dédié.
  evidence: |
    Revue backend PR #68 (2026-08-11) — le handler fait le glob fichier, le
    parsing JSON par item, le cache owner_username et l'orchestration
    tri/pagination directement dans le router (~230 lignes), contrairement à
    la convention `backend_api.md` ("Routers = routes uniquement"). Fonctionnel
    et testé (voir `tests/api/test_unity_dialogues_list_counts.py`), mais un
    refactor vers `dialogue_metadata_service.py` (ou un nouveau
    `dialogue_listing_service.py`) est plus sûr en isolation, avec sa propre
    passe de tests, qu'inséré dans un correctif de revue déjà large.
  status: done (dette 2026-12-26) — `services/dialogue_listing_service.py` ; le routeur ne garde que la route.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-generer-en-batch-depuis-plusieurs-noeuds-de-plan.md`
  summary: Factoriser la boucle séquentielle "should_cancel → remplir le reste en cancelled" dupliquée entre `batch_node_generation_service.py::generate_batch` et `batch_validation_service.py::validate_batch`.
  evidence: Revue backend PR #68 (2026-08-11) — même pattern d'annulation/progression sur deux services aux items et rapports différents ; à factoriser avec précaution (pas de comportement partagé pour le moment, juste la structure de boucle).
  status: done (dette 2026-12-26) — sans correctif : l'une est asynchrone et prévient après chaque parent, l'autre est synchrone, et leurs résultats n'ont pas le même type ; l'aide commune serait plus longue que les deux boucles.

- source_spec: `_bmad-output/backlog/story-fix-event-loop-blocking-context-endpoints-plan.md`
  summary: `GddNotionSyncService._sync_progress` (dict d'état muté par `_sync_progress_update`) est maintenant écrit depuis des threads workers (`_apply_staging_despite_errors`, l'écriture par source, `_promote_and_finalize`, tous déportés en v3) pendant que `read_sync_progress()` continue de le lire depuis la boucle event via le polling de statut — aucune synchronisation ajoutée alors que la docstring de la méthode suppose un seul thread.
  evidence: Revue à 3 lentilles (edge-case-hunter) sur la spec v3. Risque borné : lecture partiellement incohérente d'un dict de progression affiché en UI, pas de donnée durable corrompue. Correctif proposé : `threading.Lock` autour de `_sync_progress_update`/`read_sync_progress`.
  status: done (dette 2026-12-26) — sans correctif : `dict.update` et `dict(état)` sont atomiques sous le GIL. Mesuré 20 s à bascule de thread de 1 µs : 12,5 M lectures, 17,4 M écritures, 0 incohérente. À rouvrir si la production passe à un Python sans GIL.

- source_spec: `_bmad-output/backlog/story-fix-event-loop-blocking-context-endpoints-plan.md`
  summary: Sur les ~17-18 sites `asyncio.to_thread` de la spec v3, seuls 2 (`estimate_context_tokens`, `gdd-content-fingerprint`) ont un test dédié qui mesure réellement le non-blocage (requête légère concurrente à un mock bloquant). Les autres sont couverts par des tests fonctionnels ordinaires qui passeraient identiquement si le `to_thread` disparaissait par erreur dans un futur refactor.
  evidence: Revue à 3 lentilles (verification-gap) sur la spec v3, cross-check exhaustif des 17-18 sites contre les tests existants.
  status: done (dette 2026-12-26) — sans correctif : `tests/api/test_blocking_handlers_off_loop.py` refuse toute route `async` qui n'attend rien, et `tests/api/test_scene_routes_off_loop.py` mesure les routes de la scène.

- source_spec: `_bmad-output/backlog/story-fix-event-loop-blocking-context-endpoints-plan.md`
  summary: `tests/test_context_builder_concurrency.py::test_build_context_json_falls_back_without_lock_on_contention` simule l'écriture concurrente via `with builder._reload_lock:` directement plutôt que par un vrai `load_gdd_files()` (patché pour bloquer sur un `threading.Event`) — le repli sans verrou n'est donc jamais prouvé contre la mutation multi-étapes réelle que `load_gdd_files()` documente.
  evidence: Revue à 3 lentilles (verification-gap) sur la spec v3.
  status: done (dette 2026-12-26) — le test bloque un vrai `load_gdd_files()` en cours et lit pendant ce temps.

- source_spec: `_bmad-output/backlog/story-fix-event-loop-blocking-context-endpoints-plan.md`
  summary: `api/routers/context_build.py::precomputed_entity_tokens` appelle `lookup_precomputed_entity_tokens` (chemin `_build_context_item`, pas `build_context_json`/`load_gdd_files`) en synchrone direct, non déporté — hors périmètre déclaré de la spec v3 (qui n'audite que les deux méthodes `ContextBuilder` nommées) mais un cache-miss froid après sync GDD pourrait bloquer la boucle event de façon comparable.
  evidence: Revue à 3 lentilles (adversarial) sur la spec v3.
  status: done (dette 2026-12-26) — route déjà retirée ; plus aucun appelant.

- source_spec: `_bmad-output/backlog/story-fix-event-loop-blocking-context-endpoints-plan.md`
  summary: `api/routers/presets.py` (3 endpoints `def` non-async) et `api/container.py:get_context_builder` restent sûrs uniquement parce que Starlette auto-threadpoole les handlers non-async — mécanisme implicite jamais testé/documenté comme contrat. Un futur passage accidentel en `async def` réintroduirait un appel bloquant direct sans qu'aucun test ne le détecte.
  evidence: Revue à 3 lentilles (adversarial) sur la spec v3. Correctif proposé : test de régression asserting ces endpoints restent `def`, ou lint AST dédié.
  status: done (dette 2026-12-26) — sans correctif : `tests/api/test_blocking_handlers_off_loop.py` parcourt tous les routeurs et échoue si une route bloquante passe en `async def`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-06.md`
  summary: Rendre atomique l'écriture des profils d'auteur, et aligner la gestion d'erreurs de leur routeur sur celui des templates.
  evidence: `AuthorProfileService._save()` fait un `write_text` direct là où `TemplateService` passe par un fichier temporaire puis `replace()`. Une interruption laisse un JSON tronqué. `update_author_profile` et `delete_author_profile` n'ont pas les `except OSError`/`PermissionError` de leurs équivalents templates.
  status: done (dette 2026-12-26) — `AuthorProfileService._save` passait déjà par `write_text_atomic` ; les deux routeurs partagent `api/utils/owned_item_errors.py`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-06.md`
  summary: Retirer les schémas Pydantic orphelins du marketplace et faire remonter les erreurs des routeurs templates/profils via `api/exceptions.py`.
  evidence: Neuf classes de `api/schemas/template.py` (partage nominatif, marketplace) n'ont plus d'appelant ; `VALID_SOURCES` accepte encore `"marketplace"`. Les deux routeurs lèvent des `HTTPException` brutes, donc leurs 500 ne remontent pas à Sentry et perdent leur code structuré — ce qui a retardé la détection de deux bloquants.
  status: done (dette 2026-12-26) — dernier `marketplace` retiré des types ; erreurs levées par `api/exceptions.py`, un échec disque atteint le gestionnaire global et Sentry (`tests/api/test_owned_item_errors.py`).

- source_spec: `_bmad-output/backlog/story-ai-conversation-noeud-dialogue-plan.md`
  summary: Sous `DISABLE_AUTH=true`, l'admin factice `{"id": "1"}` n'existe pas dans `users` : créer une conversation IA (comme une collection) lève une `IntegrityError` de clé étrangère, donc un 500.
  evidence: `ai_conversations.owner_id` et `collections.owner_id` référencent `users(id)` avec `foreign_keys=ON` ; `get_current_user` renvoie l'id `"1"` sans jeton quand l'auth est désactivée (`api/routers/auth.py:143-149`). Dev uniquement, défaut applicatif `DISABLE_AUTH=false`.
  status: done (dette 2026-12-26) — l'appel sans jeton agit comme le compte `admin` de la base ; test en échec sans le correctif. Reste le compte factice si aucun admin n'est semé.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25b-ecran-fiches-du-gdd.md`
  summary: L'écran Fiches relit les 333 fiches et toutes les fiches de scène à chaque liste et à chaque détail, sans cache d'usage.
  evidence: Revue 20.25 lot B — 0,2–0,4 s par fiche ouverte aujourd'hui ; un cache à empreinte comme `_NameIndexCache` suffira si le GDD grossit.
  status: done (dette 2026-12-26) — cache par fichier (date et taille) ; liste 66 ms puis 14 ms, fiche 71 ms puis 22 ms (médianes, 333 fiches et 100 scènes).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25b-ecran-fiches-du-gdd.md`
  summary: « SYNCHRONISÉE LE » vient de la date du fichier de la fiche, réécrite par un `git pull` ; la synchro devrait poser son propre horodatage dans la fiche.
  evidence: Revue 20.25 lot B — `data/GDD_categories/**` change à chaque fusion ; la date affichée devient celle du pull pour des fiches que personne n'a synchronisées.
  status: done (dette 2026-12-26) — la synchro note sa date dans `data/GDD_categories/.dates_synchro`, versionné ; test en échec si la date du fichier compte.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md`
  summary: "`read_trait_axes` (route `GET /api/v1/gdd-fiches/trait-axes/{id}`) ne lit que le monolithe `Axes_de_caractère.json` : découpée en shards, la base rendrait une liste vide sans rien dire (traits à 0)."
  evidence: "maybe-false (medium si avéré) : à trancher si `split_gdd_category_to_shards` est lancé sur cette catégorie ; réutiliser le parcours de `GddFichesService` et noter le lecteur dans `.claude/rules/gdd_paths.md`."
  status: done (dette 2026-12-26) — lecture par `read_gdd_base` (`services/gdd_system_pages.py`), qui connaît le découpage ; test en échec sans le correctif.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "Endpoints serveur gardés sans appelant front depuis le retrait de la page Générer : `POST /api/v1/context/estimate-tokens`, `POST /api/v1/context/precomputed-entity-tokens`, `POST /api/v1/mechanics/flags/import-snapshot` (modale des flags de la page), `POST /api/v1/templates/suggestions/used`. Leurs fonctions client (`estimateContextTokens`, `fetchPrecomputedEntityTokens`, `importSnapshot`, `recordSuggestionUsedApi`) restent dans `frontend/src/api/`."
  evidence: "la spec interdit de supprimer un endpoint serveur au lot D ; à retirer ou à rebrancher (import de snapshot de flags dans la vue Jouer, suggestions de templates dans Profils) dans une story dédiée."
  status: done (dette 2026-12-26) — `POST /context/estimate-tokens` retiré avec ses tests et sa documentation ; les trois autres routes l'étaient déjà. `generate/jobs/{id}` est traité avec les routes `/dialogues/generate/*`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-configurer-templates-anti-context-dropping-plan.md`
  summary: Toast GraphEditor du warning post-detect non couvert par un test de montage GraphEditor.
  evidence: Revue 6.5 — le store et generationSlice sont testés ; monter GraphEditor pour l’effet toast est hors budget T1.
  status: done (dette 2026-12-26) — l'effet est dans `useContextDroppingToast`, testé seul (`useContextDroppingToast.test.ts`)

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-monitoring-et-analytics/tickets/story-voir-l-evolution-des-durees-des-echecs-et-des-couts-plan.md`
  summary: "Ajouter à `CLAUDE.md`, après « Durées et issue des appels LLM », le fait technique de la 13.2 (jours locaux, `days` et `previous`, export). Ce fichier d'instructions n'a pas été modifié sans accord direct de l'auteur."
  evidence: "Texte proposé : **Évolution et export de l'usage** (story 13.2, `components/usage/UsageEvolution.tsx`, `UsagePlot.tsx`, calculs purs `evolutionModel.ts`) : tout l'écran et l'export comptent en jours locaux (`timezone` IANA envoyé par `usageParams`, `usage_zone` côté serveur, 422 si inconnu, UTC par défaut) ; budget et fichiers d'usage restent en UTC. `/statistics` porte `days` (jours avec appel seulement, le front complète) et `previous` (même nombre de jours juste avant, mêmes filtres, `null` si impossible), d'une seule lecture. Toute lecture d'usage part de `get_period_calls` + `filter_calls`, sinon les totaux divergent. `GET /llm-usage/export` : même CSV pour tous les comptes, titres seuls (`UsageReplyResolver.titles`), jamais identifiant, extrait, prompt ni erreur ; cellules par `services/csv_cells.py`. Couleurs : famille `chart` de `tokenValues.ts`. E2E : `e2e/usage-evolution.spec.ts`."
  status: done (dette 2026-12-26) — fait écrit dans `.claude/rules/llm_usage.md`, où vont désormais les faits techniques

- source_spec: `dette 2026-12-26, lot complexité`
  summary: "L'interface sait encore redécouper une fiche dont tout le texte tient dans `sections._general` (`splitSectionsGeneral.ts`, `ContextDetail.tsx`, `gddSummary.ts`), format qu'aucune fiche ne porte plus. Le serveur ne le lit plus."
  evidence: "0 fiche sur 3 870 dans `data/GDD_categories` ; la synchro écrit `sections.<slug>` (`markdown_body_to_sync_sections`). À retirer avec les tests de ces trois fichiers. Garder `sections._general.<slug>`, qui reste le nom d'une section dans le sélecteur de champs."
  status: done (dette 2026-12-26) — le découpage `sections._general` est retiré de `ContextDetail.tsx` et de `gddSummary.ts`, `splitSectionsGeneral.ts` supprimé ; 0 fiche sur 3 870 le portait.

- source_spec: `dette 2026-12-26, lot complexité`
  summary: "Six consignes de scène (`config/scene_instructions/*.txt`) et trois modèles de `config/scene_instruction_templates.json` (première rencontre, révélation, confrontation) sont des textes de l'auteur que plus aucune génération ne lit, et qui n'existent nulle part ailleurs."
  evidence: "Comparés mot pour mot à `config/prebuilt_templates.json` le 2026-12-26 : absents. À l'auteur de dire s'ils deviennent des templates ou s'ils partent. L'écran Réglages › Fichiers de Prompts ne les présente plus comme actifs ; les quatre profils de `config/author_profiles/`, copies exactes de `config/author_profile_templates.json`, sont retirés."
  status: done (dette 2026-12-26) — décision de l'auteur : en faire des templates. Six fiches « … (brief narratif) » dans `config/prebuilt_templates.json`, textes repris mot pour mot ; l'import les livre aussi aux installations en place (`tests/services/test_template_convergence_service.py`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4a-fiche-de-scene-document-et-generation.md`
  summary: En lot par job, le contexte noté sur les nœuds créés est recalculé à l'application du rapport, pas celui envoyé au lancement.
  evidence: `contextForParent` (`useBatchGenerateFromNodes.ts`) relit la fiche à l'application ; une fiche modifiée entre-temps fausse `gddContextSelectionsSnapshot` et l'indicateur « GDD périmé ». Le même recalcul existait avec la colonne globale.
  status: done (dette 2026-12-26) — le serveur rend avec chaque réplique la sélection sur laquelle il a calculé l'empreinte (`context_gdd_selections`), le contexte envoyé est gardé du lancement à la pose, reprise comprise ; `useBatchGenerateFromNodes.dialogueSwitch.test.ts` (« fiche de scène changée entre le lancement et la pose »).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md`
  summary: `prompt-preview` n'a pas de cache et reconstruit le contexte GDD en même temps qu'`estimate-cost` à chaque changement de fiche, de modèle ou de réglage.
  evidence: Revue 20.25 lot A — `estimate-cost` a un `TTLCache`, l'aperçu non ; la barre d'état et le tiroir partent sur la même clé.
  status: done (dette 2026-12-26) — `_shared_prompt` (`api/routers/graph_cost.py`) : un seul prompt construit pour les deux demandes simultanées, gardé 60 s, 16 au plus, refait si la demande ou le GDD change ; `test_state_bar_and_drawer_share_one_prompt`, `test_preview_cache_follows_the_request_and_the_gdd`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md`
  summary: L'estimation de coût (barre d'état, tiroir, contrôle de budget) ne tient pas compte du niveau de raisonnement choisi.
  evidence: Revue 20.25 lot A — `completion_tokens` identique quel que soit `reasoning_effort` ; antérieur à la story (`estimate-cost`).
  status: done (dette 2026-12-26) — `expected_completion_tokens` (`services/token_estimation_service.py`) ajoute le raisonnement selon l'effort envoyé, partout où un coût s'estime ; `test_estimate_cost_follows_reasoning_effort`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Les appels LLM des variantes non gardées restent rattachés à des ids de nœud que le front ne crée jamais ; coût par nœud et conversations IA les listent comme des nœuds fantômes.
  evidence: "`reopen_node_id` n'existe que côté front ; le job annote l'id généré par le serveur (`annotate_generated_nodes`). Seule l'option gardée est rattachée à la réplique (`option-kept`). Faire porter au serveur la cible rouverte, ou rattacher chaque variante à la réplique."
  status: done (dette 2026-12-26) — la demande porte la réplique rouverte (`variant_of`), l'appel lui est rattaché et ne compte ni comme un nœud ni comme sa génération tant qu'il n'est pas gardé (`wrote_its_node` ; `test_variant_is_attached_to_the_reply_it_rewrites`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Garder le texte d'origine après « Régénérer » n'est inscrit nulle part au suivi d'usage (option 1 sans `callId`) ; `option_rank` ne décrit que des options générées.
  evidence: low ; inscrire le refus sur les appels des variantes écartées, ou documenter la limite.
  status: done (dette 2026-12-26) — le refus se lit sans rien inscrire de plus : les variantes sont rattachées à la réplique et restent sans rang, l'historique d'usage les dit absentes et le texte d'origine présent (`test_texte_d_origine_garde`, limite notée dans `write_slot.md`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-remplir-et-revoir-en-serie-5-sessions-estimation-plan.md`
  summary: "(20.12 lot B) Les tokens engagés du tiroir Lot sont une proportion de l'estimation (suites générées / total) : le job ne garde pas les tokens réels de chaque appel. La dépense, elle, est réelle (`spent_cost_eur`, somme des `cost_usd` convertie par le serveur)."
  evidence: "`spentTokens` (`frontend/src/components/scene/lot/sceneLotModel.ts`) ; `SceneLotItemResult` n'a pas de champ de tokens. Ajouter `prompt_tokens`/`completion_tokens` par résultat si l'auteur veut le chiffre exact."
  status: done (dette 2026-12-26) — chaque résultat porte les tokens réels de ses appels, échecs compris (`spent_tokens`, `SceneLotSlotResult` et job), le tiroir en affiche la somme et `spentTokens` a disparu ; `test_lot_porte_estimation_et_depense_en_euros`.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-notes-d-intention-experience-mesuree-1-session-plan.md`
  summary: "Les estimations (`estimate-cost`, `prompt-preview`, aperçu des lots) ignorent les notes d'intention : avec `intent_notes_default: true`, chaque génération écrit ≈ 100–200 tokens de plus que l'estimation, sur laquelle portent les refus de budget."
  evidence: "Relevé à la revue de 20.23 : aucune de ces routes ne lit `intent_notes` ni `resolve_intent_notes` ; écart ≈ 0,002 $ par nœud, à ajouter à la complétion estimée quand l'interrupteur est ouvert."
  status: done (dette 2026-12-26) — la note demandée, ou ouverte par défaut au serveur, compte 80 tokens de réponse dans l'estimation, l'aperçu, le lot de scène et le refus de budget ; `test_estimate_cost_counts_intent_notes`, `test_apercu_compte_les_notes_d_intention`.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-savoir-quand-refaire-la-recherche-plan.md`
  summary: "L'alerte « GDD modifié » d'une réplique déjà écrite ne regarde pas les fiches choisies par la recherche ni les fiches gardées : l'une d'elles modifiée après la génération ne déclenche rien."
  evidence: "`POST /context/gdd-content-fingerprint` ne lit que les listes de `context_selections` ; `gdd_search` en est retiré avant l'enregistrement dans le nœud (`withoutGddSearch`). Exclu de 15.6 ; inventorié dans `tests/api/test_scene_search_inventory.py`."
  status: done (dette 2026-12-26) — la réplique garde les ids des fiches trouvées ou gardées (`searched_fiches`) et l'empreinte les couvre, flags et règles du jeu compris ; `test_changing_a_searched_fiche_marks_the_reply`, `test_searched_fiche_counts_in_the_check`. Les répliques écrites avant gardent leur empreinte d'origine.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-savoir-quand-refaire-la-recherche-plan.md`
  summary: "« Régénérer » ne retire pas l'alerte « GDD modifié » : une option de plus (Variante, Réessayer, Régénérer) laisse au nœud l'empreinte et la sélection de sa première génération."
  evidence: "Reproduit le 2026-12-26 : première réponse à l'empreinte `v2:call-1`, variante à `v2:call-2`, le nœud montre le texte de la seconde et garde `v2:call-1`. Le titre du badge (`TechnicalIdRow.tsx`) conseille pourtant de régénérer. Le serveur rend bien les deux champs ; `applyVariant` (`store/writeSlot*`) ne lit que le nœud de la réponse. À faire : `JobMeta` et `ReplyOption` portent `context_gdd_content_fingerprint` et `context_gdd_selections`, et chaque option affichée les écrit dans le nœud avec son contenu (`showNodeContent`) ; l'option d'origine garde ceux du nœud."
  status: done (dette 2026-12-26) — chaque option porte le contexte noté de son appel et l'écrit dans le nœud quand elle s'affiche ; `writeSlotStore.options.test.ts` (« le contexte noté suit l'option affichée »).

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-savoir-quand-refaire-la-recherche-plan.md`
  summary: "La première réplique d'une scène (`START`) ne note aucun contexte du GDD : l'alerte « GDD modifié » ne la couvre jamais."
  evidence: "`execute_generate_node` (`api/routers/graph_generation.py`) n'appelle `note_gdd_context_safe` que pour une suite, et `writeOpening` (`store/writeSlot/documentWrites.ts`) n'écrit que le texte reçu. À faire : noter le contexte pour l'ouverture aussi, puis recopier les deux champs de la réponse sur `START`."
  status: done (dette 2026-12-26) — `execute_generate_node` note le contexte d'une ouverture comme d'une suite, la pose le recopie sur `START` ; `test_result_notes_the_context_it_was_sent`, `writeSlotStore.options.test.ts` (« START note le contexte »).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: (non vérifié, medium si vrai) Une réouverture de la scène de 500 répliques sur environ 200 n'a pas affiché le graphe en 90 s (chrome de la scène présent, aucun viewport React Flow), même symptôme que l'échec intermittent noté en 20.2.
  evidence: un passage du harnais de perf sous charge, non reproduit au passage complet suivant ; à établir en relançant `PERF_STEPS=load` plusieurs fois et en capturant la console et l'état du store au moment de l'échec.
  status: done (dette 2026-12-26) — non reproduit : 355 ouvertures de suite sur le build de production, machine chargée (charge 10 à 14 pour 4 cœurs), toutes affichées, médiane 4,4 à 5 s, la plus lente 11 s ; seule une lecture du document ou de sa disposition restée sans réponse du serveur garde l'écran vide 90 s, le temps que sa requête expire (120 s).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: Au palier « situer », la marge haute du cadre « ▲ JAMAIS ATTEINTES » (42 px écran, donc ~120 px de canvas à 34 %) recouvre une carte atteinte placée juste au-dessus du groupe : le cadre passe sur le bas de cette carte.
  evidence: capture headless du 2026-12-09 (5 répliques, 2 orphelines, 34 %) : le haut du cadre coupe la carte « Le marteau ». Sans redisposition (exigence du lot B), piste : borner la marge haute à l'espace libre au-dessus du groupe, ou poser le libellé dans le cadre.
  status: done (dette 2026-12-26) — avéré au navigateur (cadre 4 px au-dessus du bas de la carte à 34 %, 19 px à 21 %, libellé coupé) ; marges haute et basse bornées à l'espace libre, cadre 10 à 16 px sous la carte après (`UnreachedFrameNode.test.tsx`, `unreachedGroups.test.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: `CHARS_PER_LINE` (estimation de hauteur des cartes) n'a pas été recalé sur la largeur de texte du champ (326 px au lieu de 332 px) : l'estimation peut sous-compter d'une ligne sur les répliques longues.
  evidence: `LINE_BLOCK_PADDING_PX` a pris les +13 px de la boîte du champ ; la largeur utile a perdu 6 px (marges négatives et padding du board `Carte`). À mesurer sur Voknir avant de toucher la constante.
  status: done (dette 2026-12-26) — mesuré sur 267 cartes au navigateur (dont 87 de vraies scènes) : 2 à 31 px sous-comptés (bordures, mots insécables), plus aucun ; `textCards.layout.test.ts` tient l'estimation au-dessus de hauteurs mesurées.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: Une demande d'édition jamais servie (carte hors écran ou aux paliers « lire »/« situer ») n'expire pas : elle ouvre le champ et prend le focus dès que la carte repasse au palier « écrire », parfois bien plus tard, après un zoom sans rapport.
  evidence: `graphViewStore.nodeEditRequest` n'est vidé que par le champ qui la sert ; ni changement de sélection ni délai ne l'efface. À trancher avec 20.9 (indice « Zoomez pour écrire », zoom automatique ou expiration au changement de sélection).
  status: done (dette 2026-12-26) — elle tombe au clic ou à la molette suivants, au changement de scène, ou quand une touche sélectionne une autre carte (`useDropStaleEditRequest.test.ts` ; les gestes qui la posent restent servis : `e2e/scene-graph.spec.ts`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Une réponse testée prend jusqu'à 88 px de plus sur sa carte ; dans une scène déjà disposée, une carte peut donc recouvrir celle du dessous jusqu'au prochain « Disposer ».
  evidence: `outcomesHeight` (7 + 4 × 18 + 3 × 3) contre 48 px d'écart vertical (36 en compact), et la spec interdit de déplacer à l'ouverture une carte déjà placée. Relevé en revue à la lecture, non mesuré sur les scènes réelles.
  status: done (dette 2026-12-26) — les issues sont une colonne à droite du texte depuis le 2026-12-17 : une réponse testée ajoute au plus 33 px de haut, sous l'écart de 36 à 48 px, et 40 cartes testées mesurées tiennent toutes dans leur place ; plusieurs tests ajoutés après coup à la même carte se rangent par « Disposer ».

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Le graphe de mesure à 500 répliques n'a aucun lien lointain : le coût de `GutterEdge` et de `gutterKey` n'est pas mesuré.
  evidence: `scripts/generate-perf-graph.mjs` construit un arbre strict. Ajouter des renvois dans une fixture à part, pour garder comparables les chiffres de 20.2.
  status: done (dette 2026-12-26) — `perf-graph-500-renvois.json` (120 renvois, `PERF_RENVOIS=1`), l'arbre reste inchangé ; mesuré sur le build : `gutterKey` coûtait 10,7 ms par touche, 3,8 après tri des seules cartes sources, et 2 à 5 ms par glisser ; `GutterEdge` 0,3 ms.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Une issue reliée depuis une carte dont l'id contient `-choice-` n'est pas enregistrée.
  evidence: `parseTestNodeId` (`testNodeSync.ts`, figé par la spec) découpe sur `-choice-` et refuse plus de deux morceaux ; l'ancien `graphToDocument` relisait l'arête. Aucun id de ce genre dans les 63 dialogues du dépôt le 2026-12-10. Correctif : découper sur le dernier `-choice-`.
  status: done (dette 2026-12-26) — `parseTestNodeId` et son pendant serveur `split_test_node_id` coupent sur le dernier `-choice-` ; `graphStore.linkTestOutcome.test.ts` relie et relit l'issue d'une carte `node-choice-porte`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: (préexistant) Juste après l'ouverture d'une scène, l'ajustement automatique peut reprendre un zoom posé entre-temps ; `e2e/graph-authoring-journey.spec.ts` en devient instable.
  evidence: page à « 53 % · LIRE » après un zoom à 100 %, 1 échec sur 4 passages sur `2494f89e9` et 1 sur 7 avec la story. Cause probable, non prouvée : `runAutoFit` (`GraphCanvas`) relève sa vue de référence après le zoom, donc ne voit aucun mouvement.
  status: done (dette 2026-12-26) — cause établie : la vue de référence se relevait à la demande, donc après le premier geste. Elle se relève à l'ouverture (`CanvasViewFraming`). Au navigateur, images ralenties : zoom repris 4 fois sur 4 avant, tenu 4 fois sur 4 après ; `GraphCanvas.loadFit.test.tsx`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-clavier-pattern-composite-focus-visible-curseur-a-plan.md`
  summary: Les cartes focalisables gardent l’annonce anglaise par défaut de React Flow (« Press enter or space to select a node… arrow keys to move ») et les flèches déplacent la carte sélectionnée, alors qu’ENTRÉE ouvre la réplique en scène.
  evidence: NodeWrapper de `@reactflow/core` 11.11.4 pose `aria-describedby` et traite les flèches dès que `nodesFocusable` ; aucune `ariaLabel` par carte ni `disableKeyboardA11y` en scène (préexistant depuis 18.9 lot A).
  status: done (dette 2026-12-26) — `disableKeyboardA11y` : au navigateur, trois flèches poussaient la carte de 45 px, elles ne déplacent plus que la vue ; description et liens en français (`GraphCanvas.textCards.test.tsx`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9b-lentille-technique.md`
  summary: `useGddStaleIndicator` envoie un POST d'empreinte à chaque montage de carte en lentille Technique (déplacement, passage de palier, bascule de lentille), sans cache.
  evidence: le hook n'a aucune mémoïsation (déjà vrai pour `DialogueNode`) ; avec `onlyRenderVisibleElements`, les cartes se remontent souvent. Piste : cache module par instantané sérialisé, à courte durée de vie.
  status: done (dette 2026-12-26) — une requête par sélection de fiches, partagée entre cartes et gardée une minute par React Query (`useGddStaleIndicator.test.tsx` : trois montages, un POST).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9b-lentille-technique.md`
  summary: Non vérifié — une carte en lentille Technique (rangée d'id + pied ENTRÉE/POSE, ~84 px de plus ; réplique bornée à 2 lignes) peut dépasser la hauteur estimée en vue texte et chevaucher la carte suivante de sa colonne, la redisposition étant exclue.
  evidence: gravité medium si avéré ; à trancher en mesurant le pire cas (réplique courte, plusieurs réponses) sur la scène de démonstration au palier « écrire », lentille Technique.
  status: done (dette 2026-12-26) — avéré au navigateur : jusqu'à 79 px de plus pour une réplique courte, 31 px de recouvrement une fois disposée ; « Disposer » en lentille Technique réserve désormais la place des deux vues (plus aucun recouvrement sur `passeur-du-gue`), basculer ne déplace rien.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-lentille-technique-et-popovers-ancres-plan.md`
  summary: Lâcher « SUITE → » sur le corps d'une carte ne relie rien, alors que les ports de réponse le peuvent ; il faut viser le port d'entrée.
  evidence: `onConnectStart` (`useReactFlowHandlers.ts`) ne retient que les poignées de réponse (`isChoiceHandle`), donc `onConnectEnd` ne complète pas un lâcher hors poignée pour le port sans id ; l'e2e `graph-connection-target-dropdown` vise `entryPortOf` pour cette raison.
  status: done (dette 2026-12-26) — `onConnectStart` retient aussi le port sans id : lâché au milieu d'une carte, il la relie (`useReactFlowHandlers.test.tsx`, `e2e/graph-suite-link.spec.ts` vise maintenant le corps).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-remplir-et-revoir-en-serie-5-sessions-estimation-plan.md`
  summary: "(cas limite) Une réponse testée qui garde un `targetNode` vers un nœud absent compte, comme `listOpenSlots`, un emplacement de réponse (`parent|i|-`) ; l'orchestrateur, voyant le test, écrit alors toutes ses issues vides en un passage au lieu d'une seule réplique."
  evidence: "aucun cas dans le corpus (`tests/fixtures/unity_dialogues/inputs`) ; `_open_target_copy` (`api/routers/scene_lots.py`) vide la cible absente. À trancher si un import en produit."
  status: done (dette 2026-12-26) — elle se suit désormais par ses issues des deux côtés (`readPathNodes` du front, `_script_nodes` du serveur) : un emplacement par issue vide, donc un appel par emplacement ; cas ajouté au miroir `scene_slot_cases.json`.

- source_spec: `dette 2026-12-26, lot complexité (suite)`
  summary: "La validation d'un lot de dialogues annonce un contrôle du lore qui ne trouve jamais rien : aucune écriture ne pose `gdd_lore_facts`, `context_selections` ni `generation_context` dans une scène. Chaque dialogue du rapport porte donc l'avertissement « lore non applicable »."
  evidence: "`_persisted_lore_facts` et `_lore_issues` (`services/batch_validation_service.py`) sont les seuls lecteurs ; `git grep` ne montre aucun écrivain, et aucune scène de `Assets/` ne porte ces clés. À trancher : lire la vitalité dans le GDD, comme la validation du graphe, ou retirer le contrôle avec la source `lore` du contrat et du rapport (`BatchValidationModal.tsx`)."
  status: done (dette 2026-12-26) — contrôle retiré avec la source `lore` du rapport : une scène ne garde pas de quoi le nourrir. La validation du lore d'une scène ouverte (`validate-lore-explicit`) reste.

- source_spec: `dette 2026-12-26, lot complexité (suite)`
  summary: "(cas limite) Synchroniser une seule fiche d'une base tenue en un seul fichier JSON illisible (marques de conflit git) réécrit ce fichier avec cette seule fiche. La synchronisation complète suivante relit toute la base et la remet."
  evidence: "`read_json_file` rend sa valeur par défaut sur un fichier illisible, et `write_category_records` (`services/gdd_notion_sync_workspace.py`) fusionne avec ce vide (reproduit sur un `Flags.json` factice). Les bases découpées en dossier de fiches ne sont pas concernées."
  status: done (dette 2026-12-26) — `write_category_records` refuse la fusion et dit de lancer une synchronisation complète ; `test_a_lone_record_never_replaces_an_unreadable_base`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-indicateur-de-synchronisation-et-annonce-plan.md`
  summary: `SceneFlagsWindow` garde son propre affichage d'état d'enregistrement (« Non enregistré », « En attente », `role="status"` relu à chaque rafale), différent de l'indicateur unique de 18.8.
  evidence: relevé en revue 18.8 ; il lit `lastSaveError` (non nul hors ligne) au lieu de `deriveGraphSaveStatus`. Préexistant. À aligner quand la barre d'état (20.5) remplace l'en-tête.
  status: done (dette 2026-12-26) — la fenêtre affiche `GraphSaveStatusIndicator`, comme la barre d'état ; `SceneSheetMenu.test.tsx` (échec et hors ligne).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-enveloppe-en-tete-classeur-barre-de-vue-barre-d-plan.md`
  summary: Sous 1024 px, les boutons de la barre d'état (PROBLÈMES, MODÈLE, ?) restent à 20 px de haut dans une barre de 28 px, sous la cible de 44 px du README § 11 ; le rail, le tiroir, « Classeur » et la recherche en icône la tiennent.
  evidence: hors des critères du lot D, qui ne fixe 44 px que pour le classeur ; agrandir la barre change sa hauteur de 28 px (board `Main`). À trancher avec la mise en page téléphone (`Mobile`, 20.18 / 20.24).
  status: done (dette 2026-12-26) — barre et boutons à 44 px sous 1024 px et au doigt (`useSceneTouchTargets`), tous dans la fenêtre alors que MOTS et « ? » en sortaient jusqu'à 1230 px ; `SceneStatusBar.test.tsx`, `scene-mobile.spec.ts` à 768 px.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-5a-enveloppe-scene.md`
  summary: Le menu de compte partagé (`components/layout/AccountMenu.tsx`) annonce `aria-haspopup="menu"` sans `role="menu"`/`menuitem`, ne se ferme pas à ÉCHAP, ne déplace ni ne rend le focus, a deux boutons sans `type="button"` et écoute à la fois `mousedown` et `pointerdown`.
  evidence: relevé en revue du lot A de 20.5 ; défauts copiés tels quels de `Header.tsx` (préexistants). Désormais un seul composant à corriger pour les deux en-têtes.
  status: done (dette 2026-12-26) — `role="menu"`, flèches, ÉCHAP, focus rendu, un seul écouteur, posé menu ouvert ; `AccountMenu.test.tsx` et parcours au clavier à 820 et 1 440 px.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: À 1440 px, quand la barre d'état est pleine (état, branche déconnectée, contexte, tokens, modèle), l'aide de gestes est tronquée (« … L : TEC… »).
  evidence: capture headless du 2026-12-09, vue Graphe d'une scène, 1440 × 900 ; à revoir avec la vérification du libellé par 18.5b et 20.9.
  status: done (dette 2026-12-26) — chaque geste se montre entier ou pas du tout, la liste complète est dans « ? RACCOURCIS » ; `scene-graph.spec.ts` de 1100 à 1920 px.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-jouer-plan.md`
  summary: Entre 768 et 1023 px, les contrôles de la vue Jouer (outils de la barre de vue, champs du rail, liens d'aide, réponses non testées) restent à 22–30 px de haut, sous les 44 px du README § 11 ; au téléphone (< 768 px) le rail n'est pas monté et les cibles font 44 px.
  evidence: revue 20.24c, constat 4 ; même arbitrage que la barre d'état de 20.5d (hauteur du chrome du board `Main`).
  status: done (dette 2026-12-26) — outils, rail, issues et fins à 44 px (`useSceneTargetHeight`) ; `PlayView.test.tsx` à 820 px, `scene-mobile.spec.ts` à 768 px.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Scène sans `START` — Jouer part de `findPlaythroughStartNode` (racine sans arête entrante), le Script de `nodes[0]` : le chemin recopié peut s'appliquer depuis une autre ouverture (non vérifié, medium si avéré).
  evidence: semer une scène sans `START` dont `nodes[0]` n'est pas la racine, jouer 2 choix, ALT+1.
  status: done (dette 2026-12-26) — divergence reproduite au navigateur (Jouer partait de la racine, le Script de la première réplique) ; une seule règle, `openingNode`, celle de Santé côté serveur ; `playthroughReplay.test.ts` et `scriptPath.test.ts`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Après un renvoi vers une réplique déjà lue, le Script s'arrête (fin « return ») alors que la partie continue : les choix joués au-delà ne s'y voient pas.
  evidence: `resolveScriptPath` finit sur un nœud déjà montré ; `replayPlaythrough` n'a pas cette borne.
  status: done (dette 2026-12-26) — reproduit, puis corrigé : le Script lit le chemin joué au-delà du renvoi, la réplique relue tient en une ligne « → TITRE · RÉPONSE 02 » ; `scriptPath.test.ts`, `ScriptView.test.tsx`.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-telephone-tactile-et-petits-gestes-4-sessions-integre-18-10-plan.md`
  summary: Au téléphone, la fiche de scène compacte n'est pas le bandeau de 44 px « fiche de scène ▾ » du board Mobile.
  evidence: Le board `docs/design/refonte-scene/Mobile.dc.html` montre un bandeau repliable de 44 px sous l'en-tête ; le rendu actuel garde la fiche compacte livrée en 20.4/20.5, antérieure au lot A (écart préexistant, non causé par 20.18).
  status: done (dette 2026-12-26) — bandeau de 44 px du board (`SceneSheetPhoneBand`) au lieu de 120 px environ ; `SceneSheetBar.test.tsx`, `scene-mobile.spec.ts` à 375 px.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-ambiance-teinte-de-lieu-portraits-couvertures-3-sessions-plan.md`
  summary: "(préexistant) Aucun champ de la fiche de scène (lieu, teinte, brief, tons, distribution) n'est une étape d'undo : CTRL+Z ne défait pas un changement de fiche."
  evidence: "`store/slices/sceneSlice.ts` `updateScene` ne fait que `set` + `markDirty`, sans `runGraphTransaction` ; `GraphSnapshot` (`store/types/graphState.ts`) n'a pas de `scene`. Relevé à la revue du lot A de 20.20."
  status: done (dette 2026-12-26) — chaque geste sur la fiche est une étape de CTRL+Z (`GraphSnapshot.scene`, rafale pour le brief et le lieu) ; `sceneSheet.store.test.ts` « CTRL+Z sur la fiche », `SceneSheetBar.complete.test.tsx` pour le brief et le lieu.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "(préexistant) La confirmation de suppression d'une scène dit « irréversible », alors que Réglages › Sauvegardes sait la récupérer."
  evidence: "`frontend/src/utils/dialogueDeletion.ts` ; récupération livrée en 10.3 (`recover_scene`, `e2e/scene-backup.spec.ts`)."
  status: done (2026-12-28) — story 11.3 : `utils/dialogueDeletion.ts` dit que la scène se récupère dans Réglages › Sauvegardes, testé par `dialogueDeletion.test.ts`.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "(préexistant) Export Unity refusé par le schéma depuis Script ou Jouer : seul un message court s'affiche, la liste des erreurs n'est visible que dans la vue Graphe."
  evidence: "`useUnityExport` remplit les erreurs de validation, dont le panneau (`SchemaValidationPanel`) est rendu dans `GraphEditor` par `GraphToolPanels`, masqué hors de la vue Graphe. Le guide `ecrire-et-generer` le dit."
  status: done (2026-12-28) — story 11.3 : la même liste, avec « aller à », dans Santé, Actions et l'Accueil (`SchemaValidationIssueList`), en Script, Graphe et Jouer ; `e2e/scene-understand.spec.ts`.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "(préexistant) `test_unknown_archive_is_not_found` échoue sur un poste où `frontend/dist` existe : un build local suffit à rendre `test:premerge` rouge."
  evidence: "`api/main.py` monte `StaticFiles` sur `/` si `frontend/dist` existe ; `POST /scene-backups/..%2Fdehors/scenes/forgeron/recover` répond alors 405 au lieu de 404. Joué le 2026-12-27 : 1 échec avec `dist`, 7 réussites sans. Correctif : accepter 405 dans le test, ou ne pas monter `dist` sous pytest."
  status: done (2026-12-28) — `tests/conftest.py` ne monte pas `frontend/dist` sous pytest.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "Ajouter à `.claude/rules/ai_conversations.md`, qui porte déjà la page d'aide et les questions sur l'outil (`paths` à compléter : `frontend/src/utils/helpRoute.ts`, `frontend/src/hooks/useOpenHelp.ts`, `scripts/help_images.py`, `e2e/scene-help.spec.ts`), le fait technique de la 11.2. Ces fichiers d'instructions n'ont pas été modifiés sans accord direct de l'auteur."
  evidence: "Texte proposé : **Aide** (story 11.2, board `Aide`, `components/help/`, adresses `utils/helpRoute.ts`, `hooks/useOpenHelp.ts`) : tout accès passe par `HelpLink` ou `useOpenHelp`, qui gardent l'écran quitté dans `location.state` (retour dans la même vue, F5 compris ; adresse tapée : Accueil) ; un nouvel écran ajoute son accès. Recherche locale (`helpSearch.ts`, `?q=`, sans accents, tous les mots), jamais d'appel au modèle ; « Demander à l'IA » ouvre le tiroir prérempli, absent au téléphone. Compte requis : `HelpLink` ne rend rien pour l'invité, l'adresse répond « Cet écran demande un compte. ». Guides : `docs/guides/auteur/*.md`, liste blanche ordonnée de `services/help_guides.py` ; un titre renommé garde son ancre par `{#ancre}` (67 ancres publiées, `tests/fixtures/help_published_anchors.json`), lien ou image sans cible = test en échec, et tous les guides doivent tenir dans `UI_HELP_GUIDE_TOKENS`. Images : table `HELP_IMAGES`, une par thème, scène inventée, refaites par `e2e/scene-help.spec.ts` (`HELP_CAPTURES_DIR`) puis `scripts/help_images.py`. Règle d'écriture : consigne à l'infinitif, libellé exact du bouton, une idée par phrase ; un libellé changé à l'écran se change dans le guide."
  status: done (2026-12-28) — règles mises à jour après la rétrospective de l'epic 11

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-plan.md`
  summary: "Ajouter à `.claude/rules/ui_charter.md` (composants, fenêtres, menus) le fait technique de la 11.3. Ce fichier d'instructions n'a pas été modifié sans accord direct de l'auteur."
  evidence: "Texte proposé : **Comprendre sur place** (story 11.3, board `Comprendre`). Un terme s'explique par `FieldHelp` ou `useFieldHelp` (« ? », définition dépliée sous le champ, jamais au survol), avec un texte de `utils/helpTerms.ts`, présent mot pour mot dans la section du guide que son lien ouvre (`helpTerms.test.ts`). Un contrôle inactif passe par `InactiveAction` (`reason`), jamais par `disabled` seul : une raison par cause, phrases communes dans `utils/inactiveReasons.ts`, test par `expectInactive`. Un bouton sans mot visible porte un `aria-label` et pas de `title` : `IconNames` affiche ce nom, et `IconNames.inventory.test.ts` refuse l'oubli. Un échec réessayable s'affiche par `RetryNotice`, sa phrase par `failureMessage(quoi, erreur)` ; un code (`utils/errorCodes.ts`), jamais un texte, décide d'un comportement. ÉCHAP d'une couche ouverte par-dessus un popover ou un tiroir : `useEscapeLayer`. Échec tenu pendant le réessai (le bouton garde place et focus) : `useQueryFailure` / `useHeldFailure`. À corriger aussi dans `.claude/rules/scene_play.md` : « respect et influence se cumulent par locuteur (`relations`…) » devient « respect et influence sont ceux du PJ possédé, une seule paire de jauges cumulée avec tous les PNJ (`relation`, base éditable `playStore.relationBase`) ; sans PJ possédé, pas de jauges »."
  status: done (2026-12-28) — règles mises à jour après la rétrospective de l'epic 11

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-partir-d-une-scene-d-exemple-result.md`
  summary: "Mettre à jour quatre règles de `.claude/rules/` avec les faits techniques de la 11.4. Ces fichiers d'instructions n'ont pas été modifiés sans accord direct de l'auteur."
  evidence: "Texte proposé pour `scene_home.md` : **Scène d'exemple** (story 11.4, board `Exemple`) : `services/sample_scene/` (identifiant réservé `SAMPLE_SCENE_ID`, même valeur dans `utils/sampleScene.ts`, comparée par un test), livrée avec l'app, jamais dans le dossier des scènes. Lecture seule pour tous, administrateur et `DISABLE_AUTH=true` compris, par `DialogueAccess.capabilities` et `refuse_sample_scene`. Listing : champ `sample`, à part de `dialogues` et `total`. Toute route nouvelle se range dans `tests/api/test_sample_scene_inventory.py`. Masquer : `sample_scene` de l'espace `interface` (compte, pas poste). Changer son texte : rejouer `e2e/scene-sample.spec.ts` (toutes les fins, aucune carte superposée). **Copier et Dupliquer** : `SceneCopyService`, `POST /documents/{id}/copy`, appelé par `useCopyScene` (saisie enregistrée d'abord, une copie à la fois) ; un nouveau champ posé par une génération s'ajoute à `_GENERATION_NODE_FIELDS`, un nouveau fichier à côté d'une scène se décide dans la copie. Pour `graph_store.md` : en lecture seule, toute écriture du store passe par `isSceneReadOnly` (`store/utils/sceneAccess.ts`), dans `runGraphTransaction`, `commitFieldEdit`, `updateNodePosition` et la pose d'une génération ; un geste nouveau l'appelle, et l'écran le rend inactif par `InactiveAction`. Pour `guest_first_auth.md` (§ lectures de l'invité) : « rien d'autre » devient « rien d'autre, sauf la scène d'exemple et les images des fiches qu'elle cite » ; « Aucune scène ouverte ⇒ accueil vide » devient « ⇒ l'exemple seul ». Pour `backend_api.md` : ajouter `copies` aux collaborateurs du verrou d'écriture."
  status: done (2026-12-28) — règles mises à jour après la rétrospective de l'epic 11

