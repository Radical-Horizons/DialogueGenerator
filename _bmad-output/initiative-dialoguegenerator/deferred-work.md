# Travail reporté

Seulement les reports **ouverts**. Une entrée tient en un bloc : `- source_spec:` ou
`- source_plan:` (d'où elle vient), `summary:`, `evidence:` ; elle s'ajoute en fin de fichier.

**Clore** une entrée (livrée, sans objet, abandonnée) :

1. lui ajouter une dernière ligne `  status: done (<date ou PR>) — <preuve>` ;
2. lancer `node scripts/getPythonPath.js scripts/archive_deferred_work.py`, qui la déplace
   telle quelle dans `deferred-work-archive.md`.

Ne jamais supprimer une entrée à la main, ni réécrire une entrée ouverte pour la trier.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-se-connecter-et-se-deconnecter-du-systeme-fr65-plan.md`
  summary: Rendre `get_current_user_or_none` compatible avec les overrides imbriqués de dépendances FastAPI.
  evidence: La fonction appelle directement `get_current_user`, ce qui peut ignorer un override de test de cette dépendance; le comportement existait avant la story et n'est pas requis par le flux utilisateur 7.2.
  status: done (dette 2026-12-26) — sans correctif : une seule garde l'emploie (`api/authz.py`) et ses tests la surchargent directement (`tests/api/test_health_auth_gaps.py`) ; aucun code de production ne pose de surcharge.
- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-se-connecter-et-se-deconnecter-du-systeme-fr65-plan.md`
  summary: Isoler les fixtures d'application et de container pour permettre une exécution pytest réellement parallèle.
  evidence: `tests/conftest.py` partage `app.state.container` et les overrides globaux entre tests; cette dette de harness est préexistante et les suites actuelles s'exécutent séquentiellement.
  status: done (dette 2026-12-26) — sans correctif : les suites tournent déjà en parallèle, un processus par part (`scripts/pytest-tier.cjs`, `PYTEST_PART` dans `tests/conftest.py`), donc une `app` et un container par part.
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

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-collaboration-et-controle-d-acces/tickets/story-preferences-utilisateur-synchronisees-serveur-plan.md`
  summary: Course TOCTOU multi-onglets sur la migrate localStorage → serveur (GET puis PUT des clés absentes).
  evidence: Revue 7.9 — un second client peut peupler le serveur entre GET et PUT migrate ; acceptable best-effort MVP.

- source_spec: `_bmad-output/backlog/story-guest-first-auth-entry-plan.md`
  summary: Exercer le parcours guest-first en Playwright (DISABLE_AUTH=false + storageState) au lieu de forcer true dans webServer.env.
  evidence: Exception Ask First volontaire ; l'entrée guest + Connexion n'est pas couverte E2E aujourd'hui.

- source_spec: `_bmad-output/backlog/story-silent-unity-model-migration-plan.md`
  summary: Couvrir tous les littéraux LEGACY_MODEL_ID_MAP (pas seulement gpt-5.4) dans les tests.
  evidence: Revue — la map a 7 entrées ; un seul littéral est asserté.
  status: done (dette 2026-12-26) — `test_every_legacy_slug_lands_on_an_offered_model` parcourt toute la table.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-rechercher-des-dialogues-nom-personnage-lieu-plan.md`
  summary: Afficher un extrait surligné de la réplique quand un dialogue matche uniquement via son contenu (search_text), pas via nom/personnage.
  evidence: Revue adversarial — un résultat de recherche par réplique s'affiche sans indice visible de la raison du match ; lisibilité de la recherche, proche du panneau métadonnées 8.7.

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

- source_spec: `docs/design/refonte-ui-2026/etats-2a-2e.dc.html` (bloc 2b, colonne Diagnostic)
  summary: Lignes de diagnostic qualitatives (« ton demandé : tenu », « mensonge possible », « répétition détectée ») — voir la proposition ci-dessus, dont elles sont la brique 2.
  evidence: Les lignes calculables sont livrées (longueur vs cible, réponses mécaniques, flags, fiches citées / envoyées inutilement). Les jugements demandent une évaluation par modèle — le service existe (`LLMQualityJudgeService`), il n'est simplement pas branché sur les variantes de génération. Coût N× à arbitrer, et vocabulaire à trancher : « variante » est aujourd'hui le libellé d'une **action** (relancer une option seule), pas de l'objet.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-configurer-templates-anti-context-dropping-plan.md`
  summary: Toast GraphEditor du warning post-detect non couvert par un test de montage GraphEditor.
  evidence: Revue 6.5 — le store et generationSlice sont testés ; monter GraphEditor pour l’effet toast est hors budget T1.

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
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Métadonnées hors nœuds et métadonnées éditeur traitées différemment selon le chemin — le lot garde `title`, `status`, `contextGddHash`, `lastGenerationInstructions`, `gddContextSelectionsSnapshot` ; `front-canonique` ne retire que `status` et perd le `title` du document (Voknir) ; `save-and-write` retire toutes les métadonnées éditeur (L'offre sous les braises, export accepté). À aligner sur une seule liste dans une PR à part, avant 20.4 (qui ajoute `scene`), jamais dans 20.4.
  evidence: `graphToDocument` renvoie `{ schemaVersion: '1.1.0', nodes }` (`frontend/src/utils/documentToGraph.ts:425`) ; `graph_to_unity_json` retire cinq champs éditeur (`services/graph_conversion_service.py:353`) ; lot : `preserve_source_fields=True` (`services/batch_export_service.py:119`).
  note: (PR `fix/export-unity-golden-ecarts`) l'aperçu servi par « Exporter » garde, comme le lot, `title` et les métadonnées éditeur ; reste `python-graphe` qui les retire. Toujours à aligner avant 20.4.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-1a-golden-export-unity.md`
  summary: Étendre le contrôle local des dialogues d'`Assets/Dialogue/` aux chemins front (`front-canonique`, `front-payload`), que 20.8 et 20.4 réécrivent.
  evidence: `scripts/golden-export-local.py` ne passe que par `python-lot` ; les chemins front ne sont contrôlés que sur 5 fixtures. À reprendre avec le script local du volet 2 de 20.1 (`parse`/`serialize`).
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4a-fiche-de-scene-document-et-generation.md`
  summary: En lot par job, le contexte noté sur les nœuds créés est recalculé à l'application du rapport, pas celui envoyé au lancement.
  evidence: `contextForParent` (`useBatchGenerateFromNodes.ts`) relit la fiche à l'application ; une fiche modifiée entre-temps fausse `gddContextSelectionsSnapshot` et l'indicateur « GDD périmé ». Le même recalcul existait avec la colonne globale.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-indicateur-de-synchronisation-et-annonce-plan.md`
  summary: `SceneFlagsWindow` garde son propre affichage d'état d'enregistrement (« Non enregistré », « En attente », `role="status"` relu à chaque rafale), différent de l'indicateur unique de 18.8.
  evidence: relevé en revue 18.8 ; il lit `lastSaveError` (non nul hors ligne) au lieu de `deriveGraphSaveStatus`. Préexistant. À aligner quand la barre d'état (20.5) remplace l'en-tête.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-enveloppe-en-tete-classeur-barre-de-vue-barre-d-plan.md`
  summary: Sous 1024 px, les boutons de la barre d'état (PROBLÈMES, MODÈLE, ?) restent à 20 px de haut dans une barre de 28 px, sous la cible de 44 px du README § 11 ; le rail, le tiroir, « Classeur » et la recherche en icône la tiennent.
  evidence: hors des critères du lot D, qui ne fixe 44 px que pour le classeur ; agrandir la barre change sa hauteur de 28 px (board `Main`). À trancher avec la mise en page téléphone (`Mobile`, 20.18 / 20.24).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-5a-enveloppe-scene.md`
  summary: Le menu de compte partagé (`components/layout/AccountMenu.tsx`) annonce `aria-haspopup="menu"` sans `role="menu"`/`menuitem`, ne se ferme pas à ÉCHAP, ne déplace ni ne rend le focus, a deux boutons sans `type="button"` et écoute à la fois `mousedown` et `pointerdown`.
  evidence: relevé en revue du lot A de 20.5 ; défauts copiés tels quels de `Header.tsx` (préexistants). Désormais un seul composant à corriger pour les deux en-têtes.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-reprise-du-journal-apres-plantage-plan.md`
  summary: Le journal local de reprise n'est pas lié à l'utilisateur ; sur un poste partagé, un autre compte peut se voir proposer la saisie non enregistrée du précédent.
  evidence: Revue 20.28 — la clé IndexedDB est le seul `documentId` et la déconnexion ne vide rien ; ajouter l'id utilisateur à l'entrée et vider à la déconnexion.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md`
  summary: `prompt-preview` n'a pas de cache et reconstruit le contexte GDD en même temps qu'`estimate-cost` à chaque changement de fiche, de modèle ou de réglage.
  evidence: Revue 20.25 lot A — `estimate-cost` a un `TTLCache`, l'aperçu non ; la barre d'état et le tiroir partent sur la même clé.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md`
  summary: L'estimation de coût (barre d'état, tiroir, contrôle de budget) ne tient pas compte du niveau de raisonnement choisi.
  evidence: Revue 20.25 lot A — `completion_tokens` identique quel que soit `reasoning_effort` ; antérieur à la story (`estimate-cost`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25b-ecran-fiches-du-gdd.md`
  summary: L'écran Fiches relit les 333 fiches et toutes les fiches de scène à chaque liste et à chaque détail, sans cache d'usage.
  evidence: Revue 20.25 lot B — 0,2–0,4 s par fiche ouverte aujourd'hui ; un cache à empreinte comme `_NameIndexCache` suffira si le GDD grossit.
  status: done (dette 2026-12-26) — cache par fichier (date et taille) ; liste 66 ms puis 14 ms, fiche 71 ms puis 22 ms (médianes, 333 fiches et 100 scènes).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25b-ecran-fiches-du-gdd.md`
  summary: « SYNCHRONISÉE LE » vient de la date du fichier de la fiche, réécrite par un `git pull` ; la synchro devrait poser son propre horodatage dans la fiche.
  evidence: Revue 20.25 lot B — `data/GDD_categories/**` change à chaque fusion ; la date affichée devient celle du pull pour des fiches que personne n'a synchronisées.
  status: done (dette 2026-12-26) — la synchro note sa date dans `data/GDD_categories/.dates_synchro`, versionné ; test en échec si la date du fichier compte.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: (non vérifié, medium si vrai) Une réouverture de la scène de 500 répliques sur environ 200 n'a pas affiché le graphe en 90 s (chrome de la scène présent, aucun viewport React Flow), même symptôme que l'échec intermittent noté en 20.2.
  evidence: un passage du harnais de perf sous charge, non reproduit au passage complet suivant ; à établir en relançant `PERF_STEPS=load` plusieurs fois et en capturant la console et l'état du store au moment de l'échec.


- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: Au palier « situer », la marge haute du cadre « ▲ JAMAIS ATTEINTES » (42 px écran, donc ~120 px de canvas à 34 %) recouvre une carte atteinte placée juste au-dessus du groupe : le cadre passe sur le bas de cette carte.
  evidence: capture headless du 2026-12-09 (5 répliques, 2 orphelines, 34 %) : le haut du cadre coupe la carte « Le marteau ». Sans redisposition (exigence du lot B), piste : borner la marge haute à l'espace libre au-dessus du groupe, ou poser le libellé dans le cadre.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: À 1440 px, quand la barre d'état est pleine (état, branche déconnectée, contexte, tokens, modèle), l'aide de gestes est tronquée (« … L : TEC… »).
  evidence: capture headless du 2026-12-09, vue Graphe d'une scène, 1440 × 900 ; à revoir avec la vérification du libellé par 18.5b et 20.9.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: `CHARS_PER_LINE` (estimation de hauteur des cartes) n'a pas été recalé sur la largeur de texte du champ (326 px au lieu de 332 px) : l'estimation peut sous-compter d'une ligne sur les répliques longues.
  evidence: `LINE_BLOCK_PADDING_PX` a pris les +13 px de la boîte du champ ; la largeur utile a perdu 6 px (marges négatives et padding du board `Carte`). À mesurer sur Voknir avant de toucher la constante.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: Une demande d'édition jamais servie (carte hors écran ou aux paliers « lire »/« situer ») n'expire pas : elle ouvre le champ et prend le focus dès que la carte repasse au palier « écrire », parfois bien plus tard, après un zoom sans rapport.
  evidence: `graphViewStore.nodeEditRequest` n'est vidé que par le champ qui la sert ; ni changement de sélection ni délai ne l'efface. À trancher avec 20.9 (indice « Zoomez pour écrire », zoom automatique ou expiration au changement de sélection).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Glisser à 500 répliques au-dessus de 200 ms quand le poste est chargé ; rejouer `PERF_STRICT=1 npm run test:perf:graph` poste calme sur le code final.
  evidence: 186 et 194 ms à 2 cœurs occupés, 227 et 300 ms à 15 cœurs (avant la story : 357 et 455). Plus gros poste restant à la frappe, préexistant : la fiche de scène déduite, refaite à chaque touche (~18 ms, build non minifié).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Une réponse testée prend jusqu'à 88 px de plus sur sa carte ; dans une scène déjà disposée, une carte peut donc recouvrir celle du dessous jusqu'au prochain « Disposer ».
  evidence: `outcomesHeight` (7 + 4 × 18 + 3 × 3) contre 48 px d'écart vertical (36 en compact), et la spec interdit de déplacer à l'ouverture une carte déjà placée. Relevé en revue à la lecture, non mesuré sur les scènes réelles.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Le graphe de mesure à 500 répliques n'a aucun lien lointain : le coût de `GutterEdge` et de `gutterKey` n'est pas mesuré.
  evidence: `scripts/generate-perf-graph.mjs` construit un arbre strict. Ajouter des renvois dans une fixture à part, pour garder comparables les chiffres de 20.2.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Une issue reliée depuis une carte dont l'id contient `-choice-` n'est pas enregistrée.
  evidence: `parseTestNodeId` (`testNodeSync.ts`, figé par la spec) découpe sur `-choice-` et refuse plus de deux morceaux ; l'ancien `graphToDocument` relisait l'arête. Aucun id de ce genre dans les 63 dialogues du dépôt le 2026-12-10. Correctif : découper sur le dernier `-choice-`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: (préexistant) Juste après l'ouverture d'une scène, l'ajustement automatique peut reprendre un zoom posé entre-temps ; `e2e/graph-authoring-journey.spec.ts` en devient instable.
  evidence: page à « 53 % · LIRE » après un zoom à 100 %, 1 échec sur 4 passages sur `2494f89e9` et 1 sur 7 avec la story. Cause probable, non prouvée : `runAutoFit` (`GraphCanvas`) relève sa vue de référence après le zoom, donc ne voit aucun mouvement.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-clavier-pattern-composite-focus-visible-curseur-a-plan.md`
  summary: Les cartes focalisables gardent l’annonce anglaise par défaut de React Flow (« Press enter or space to select a node… arrow keys to move ») et les flèches déplacent la carte sélectionnée, alors qu’ENTRÉE ouvre la réplique en scène.
  evidence: NodeWrapper de `@reactflow/core` 11.11.4 pose `aria-describedby` et traite les flèches dès que `nodesFocusable` ; aucune `ariaLabel` par carte ni `disableKeyboardA11y` en scène (préexistant depuis 18.9 lot A).
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9a-puces-et-popover-de-la-reponse.md`
  summary: Le PUT d'un document remet `targetNode: 'END'` sur une réponse testée, alors que le store (20.9 lot A) n'en écrit plus.
  evidence: `api/routers/documents.py:730` appelle `normalize_unity_export_document(doc, keep_author_input=True)`, dont `_clean_choice` (`services/unity_export_normalizer.py` l. 141) pose `END` sur toute réponse sans cible, testée comprise ; préexistant, sans effet visible (`documentToGraph` retire `targetNode` d'un choix testé au chargement). Les e2e 20.9 vérifient l'absence de `targetNode` dans le store et gardent `END` dans le GET. À trancher : ne plus poser `END` quand `test` est non vide.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9b-lentille-technique.md`
  summary: `useGddStaleIndicator` envoie un POST d'empreinte à chaque montage de carte en lentille Technique (déplacement, passage de palier, bascule de lentille), sans cache.
  evidence: le hook n'a aucune mémoïsation (déjà vrai pour `DialogueNode`) ; avec `onlyRenderVisibleElements`, les cartes se remontent souvent. Piste : cache module par instantané sérialisé, à courte durée de vie.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9b-lentille-technique.md`
  summary: Non vérifié — une carte en lentille Technique (rangée d'id + pied ENTRÉE/POSE, ~84 px de plus ; réplique bornée à 2 lignes) peut dépasser la hauteur estimée en vue texte et chevaucher la carte suivante de sa colonne, la redisposition étant exclue.
  evidence: gravité medium si avéré ; à trancher en mesurant le pire cas (réplique courte, plusieurs réponses) sur la scène de démonstration au palier « écrire », lentille Technique.
- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-lentille-technique-et-popovers-ancres-plan.md`
  summary: Lâcher « SUITE → » sur le corps d'une carte ne relie rien, alors que les ports de réponse le peuvent ; il faut viser le port d'entrée.
  evidence: `onConnectStart` (`useReactFlowHandlers.ts`) ne retient que les poignées de réponse (`isChoiceHandle`), donc `onConnectEnd` ne complète pas un lâcher hors poignée pour le port sans id ; l'e2e `graph-connection-target-dropdown` vise `entryPortOf` pour cette raison.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-jouer-plan.md`
  summary: Entre 768 et 1023 px, les contrôles de la vue Jouer (outils de la barre de vue, champs du rail, liens d'aide, réponses non testées) restent à 22–30 px de haut, sous les 44 px du README § 11 ; au téléphone (< 768 px) le rail n'est pas monté et les cibles font 44 px.
  evidence: revue 20.24c, constat 4 ; même arbitrage que la barre d'état de 20.5d (hauteur du chrome du board `Main`).
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md`
  summary: Jouer ne simule pas le forçage par l'influence (`allowInfluenceForcing`, `influenceThreshold`) : une réponse verrouillée qui se forcerait avec assez d'influence reste verrouillée dans la partie.
  evidence: hors du lot B par décision de spec (« Never ») ; l'influence par locuteur existe désormais dans le rejeu (`replayPlaythrough`, `relations`), il reste à dire quand le seuil ouvre la réponse et comment le rail le montre. Décision de l'auteur (2026-12-26) : pas maintenant, la règle du jeu est à fixer d'abord.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Réponse à test structuré FR94 (`skillCheck`, sans chaîne `test`) — Jouer suit la branche calculée par les scores du rail, le Script suit `targetNode` : les deux vues divergent (non vérifié en usage réel, gravité medium si avéré).
  evidence: `playthroughReplay.ts` (branche `result.nextNodeId`) contre `resolveScriptPath` ; trancher en ouvrant une scène qui porte un `skillCheck` structuré et en comparant ALT+3 puis ALT+1.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Scène sans `START` — Jouer part de `findPlaythroughStartNode` (racine sans arête entrante), le Script de `nodes[0]` : le chemin recopié peut s'appliquer depuis une autre ouverture (non vérifié, medium si avéré).
  evidence: semer une scène sans `START` dont `nodes[0]` n'est pas la racine, jouer 2 choix, ALT+1.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Après un renvoi vers une réplique déjà lue, le Script s'arrête (fin « return ») alors que la partie continue : les choix joués au-delà ne s'y voient pas.
  evidence: `resolveScriptPath` finit sur un nœud déjà montré ; `replayPlaythrough` n'a pas cette borne.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md`
  summary: "`read_trait_axes` (route `GET /api/v1/gdd-fiches/trait-axes/{id}`) ne lit que le monolithe `Axes_de_caractère.json` : découpée en shards, la base rendrait une liste vide sans rien dire (traits à 0)."
  evidence: "maybe-false (medium si avéré) : à trancher si `split_gdd_category_to_shards` est lancé sur cette catégorie ; réutiliser le parcours de `GddFichesService` et noter le lecteur dans `.claude/rules/gdd_paths.md`."
  status: done (dette 2026-12-26) — lecture par `read_gdd_base` (`services/gdd_system_pages.py`), qui connaît le découpage ; test en échec sans le correctif.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Les appels LLM des variantes non gardées restent rattachés à des ids de nœud que le front ne crée jamais ; coût par nœud et conversations IA les listent comme des nœuds fantômes.
  evidence: "`reopen_node_id` n'existe que côté front ; le job annote l'id généré par le serveur (`annotate_generated_nodes`). Seule l'option gardée est rattachée à la réplique (`option-kept`). Faire porter au serveur la cible rouverte, ou rattacher chaque variante à la réplique."

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Garder le texte d'origine après « Régénérer » n'est inscrit nulle part au suivi d'usage (option 1 sans `callId`) ; `option_rank` ne décrit que des options générées.
  evidence: low ; inscrire le refus sur les appels des variantes écartées, ou documenter la limite.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-emplacement-a-ecrire-et-options-sur-place-plan.md`
  summary: "Endpoints serveur gardés sans appelant front depuis le retrait de la page Générer : `POST /api/v1/context/estimate-tokens`, `POST /api/v1/context/precomputed-entity-tokens`, `GET /api/v1/dialogues/generate/jobs/{id}` (reprise de la page), `POST /api/v1/mechanics/flags/import-snapshot` (modale des flags de la page), `POST /api/v1/templates/suggestions/used`. Leurs fonctions client (`estimateContextTokens`, `fetchPrecomputedEntityTokens`, `getGenerationJobStatus`, `importSnapshot`, `recordSuggestionUsedApi`) restent dans `frontend/src/api/`."
  evidence: "la spec interdit de supprimer un endpoint serveur au lot D ; à retirer ou à rebrancher (import de snapshot de flags dans la vue Jouer, suggestions de templates dans Profils) dans une story dédiée."
  status: done (dette 2026-12-26) — `POST /context/estimate-tokens` retiré avec ses tests et sa documentation ; les trois autres routes l'étaient déjà. `generate/jobs/{id}` est traité avec les routes `/dialogues/generate/*`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-remplir-et-revoir-en-serie-5-sessions-estimation-plan.md`
  summary: "(20.12 lot B) Les tokens engagés du tiroir Lot sont une proportion de l'estimation (suites générées / total) : le job ne garde pas les tokens réels de chaque appel. La dépense, elle, est réelle (`spent_cost_eur`, somme des `cost_usd` convertie par le serveur)."
  evidence: "`spentTokens` (`frontend/src/components/scene/lot/sceneLotModel.ts`) ; `SceneLotItemResult` n'a pas de champ de tokens. Ajouter `prompt_tokens`/`completion_tokens` par résultat si l'auteur veut le chiffre exact."
- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-remplir-et-revoir-en-serie-5-sessions-estimation-plan.md`
  summary: "(cas limite) Une réponse testée qui garde un `targetNode` vers un nœud absent compte, comme `listOpenSlots`, un emplacement de réponse (`parent|i|-`) ; l'orchestrateur, voyant le test, écrit alors toutes ses issues vides en un passage au lieu d'une seule réplique."
  evidence: "aucun cas dans le corpus (`tests/fixtures/unity_dialogues/inputs`) ; `_open_target_copy` (`api/routers/scene_lots.py`) vide la cible absente. À trancher si un import en produit."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-papier-taille-mesure-focus-2-sessions-plan.md`
  summary: "(non vérifié, medium si vrai) L'hydratation du compte (`appearanceStore`, `subscribeUserSettingsHydration`) remplace l'apparence sans regarder un changement local en attente : un A+ fait pendant la lecture des préférences serait affiché puis effacé par l'instantané serveur d'avant, alors que le PUT suivant écrit la nouvelle taille."
  evidence: "lu dans le code, non reproduit ; un test « A+ pendant `synchronizeUserSettings` en vol » le trancherait, et le motif de `sceneGenerationSettingsStore` (changement local en attente prioritaire) le fermerait."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-telephone-tactile-et-petits-gestes-4-sessions-integre-18-10-plan.md`
  summary: Au téléphone, la fiche de scène compacte n'est pas le bandeau de 44 px « fiche de scène ▾ » du board Mobile.
  evidence: Le board `docs/design/refonte-scene/Mobile.dc.html` montre un bandeau repliable de 44 px sous l'en-tête ; le rendu actuel garde la fiche compacte livrée en 20.4/20.5, antérieure au lot A (écart préexistant, non causé par 20.18).

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-ambiance-teinte-de-lieu-portraits-couvertures-3-sessions-plan.md`
  summary: "(préexistant) Aucun champ de la fiche de scène (lieu, teinte, brief, tons, distribution) n'est une étape d'undo : CTRL+Z ne défait pas un changement de fiche."
  evidence: "`store/slices/sceneSlice.ts` `updateScene` ne fait que `set` + `markDirty`, sans `runGraphTransaction` ; `GraphSnapshot` (`store/types/graphState.ts`) n'a pas de `scene`. Relevé à la revue du lot A de 20.20."


- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-notes-d-intention-experience-mesuree-1-session-plan.md`
  summary: "Les estimations (`estimate-cost`, `prompt-preview`, aperçu des lots) ignorent les notes d'intention : avec `intent_notes_default: true`, chaque génération écrit ≈ 100–200 tokens de plus que l'estimation, sur laquelle portent les refus de budget."
  evidence: "Relevé à la revue de 20.23 : aucune de ces routes ne lit `intent_notes` ni `resolve_intent_notes` ; écart ≈ 0,002 $ par nœud, à ajouter à la complétion estimée quand l'interrupteur est ouvert."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-savoir-quand-refaire-la-recherche-plan.md`
  summary: "L'alerte « GDD modifié » d'une réplique déjà écrite ne regarde pas les fiches choisies par la recherche ni les fiches gardées : l'une d'elles modifiée après la génération ne déclenche rien."
  evidence: "`POST /context/gdd-content-fingerprint` ne lit que les listes de `context_selections` ; `gdd_search` en est retiré avant l'enregistrement dans le nœud (`withoutGddSearch`). Exclu de 15.6 ; inventorié dans `tests/api/test_scene_search_inventory.py`."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-monitoring-et-analytics/tickets/story-voir-l-evolution-des-durees-des-echecs-et-des-couts-plan.md`
  summary: "Ajouter à `CLAUDE.md`, après « Durées et issue des appels LLM », le fait technique de la 13.2 (jours locaux, `days` et `previous`, export). Ce fichier d'instructions n'a pas été modifié sans accord direct de l'auteur."
  evidence: "Texte proposé : **Évolution et export de l'usage** (story 13.2, `components/usage/UsageEvolution.tsx`, `UsagePlot.tsx`, calculs purs `evolutionModel.ts`) : tout l'écran et l'export comptent en jours locaux (`timezone` IANA envoyé par `usageParams`, `usage_zone` côté serveur, 422 si inconnu, UTC par défaut) ; budget et fichiers d'usage restent en UTC. `/statistics` porte `days` (jours avec appel seulement, le front complète) et `previous` (même nombre de jours juste avant, mêmes filtres, `null` si impossible), d'une seule lecture. Toute lecture d'usage part de `get_period_calls` + `filter_calls`, sinon les totaux divergent. `GET /llm-usage/export` : même CSV pour tous les comptes, titres seuls (`UsageReplyResolver.titles`), jamais identifiant, extrait, prompt ni erreur ; cellules par `services/csv_cells.py`. Couleurs : famille `chart` de `tokenValues.ts`. E2E : `e2e/usage-evolution.spec.ts`."

