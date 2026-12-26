---
description: "Accueil des scènes — listing, filtres, sélection, REPRENDRE, anciennes adresses"
paths:
  - "frontend/src/components/scene/shell/{SceneHome,SceneListViews,SceneResumeRecorder,RootRedirect,legacyRoutes,sceneHomeModel,useSceneList}*"
  - "frontend/src/components/scene/shell/home/**"
  - "frontend/src/components/unityDialogues/**"
  - "frontend/src/store/sceneHomeStore.ts"
  - "frontend/src/utils/{sceneHomeFilters,sceneResume,dialogueListSort}.ts"
  - "frontend/src/hooks/{useDialogueBatchActions,useNewScene}.ts"
  - "services/dialogue_listing_service.py"
  - "services/unity_dialogue_search_fields.py"
  - "api/routers/unity_dialogues.py"
  - "e2e/scene-{home,old-links}.spec.ts"
---
# Accueil des scènes

- **Accueil des scènes** (story 20.26 lot A, `SceneHome`, blocs sous `components/scene/shell/home/`) : le listing `GET /unity-dialogues` tire `excerpt`, `pending_count`, `open_slot_count`, `empty_choice_count` du contenu de chaque scène et les garde tant que son fichier ne change pas (`read_listing_fields`, clé chemin + date + taille ; jamais les droits ni la fiche de scène) (`services/unity_dialogue_search_fields.py`, miroir `scriptCounters`, attendus partagés `tests/fixtures/scene_list_aggregates.json`) et lit `cast` dans la fiche (`read_scene_sheet`, `null` sans fiche → `speakers`). « REPRENDRE » lit `localStorage` `ui.sceneResume` (`utils/sceneResume.ts`), écrit seulement par `SceneResumeRecorder` tant qu'une scène est chargée (chemin, fin de lecture, vue, départ) ; jamais dans le document. Lot B : barre « Filtrer et trier » (`SceneHomeFilterBar`, filtrage pur `utils/sceneHomeFilters.ts`), filtres en mémoire de session (`store/sceneHomeStore.ts`, survivent à l'aller-retour dans une scène), tri gardé sous `dialogueGenerator.sceneHomeSort` avec le même comparateur que la liste des dialogues (`compareDialogueListEntries`) ; la recherche passe si le texte local **ou** `GET /unity-dialogues/search` trouve la scène ; pied « n SUR N AFFICHÉES » remonté de `SceneHome` à `SceneStatusBar` par `SceneShell`. Lot C : fonctions de l'ancienne liste des dialogues par un seul hook, `useDialogueBatchActions` (sélection, lot, collections), et `DialogueBatchDialogs` ; sélection en mémoire du composant, « Tout sélectionner » = scènes affichées, une scène sortie du listing quitte la sélection ; collections gérées depuis le menu Collection de la barre de filtres (`CollectionFormDialog`, `CollectionDeleteDialog`) ; « ouvrir » d'un rapport de validation = `setPendingValidationFocus` puis la scène ; `/unity-dialogues` redirige vers `/scene` (`replace`). Invité : ni case, ni barre, ni écriture de collection. Défilement (décision de l'auteur, 2026-12-19, au lieu du board `Ambiance`) : titre, filtres et sélection fixes, « REPRENDRE » défile avec la liste dans `scene-home-scroll`, masqué dès qu'un filtre agit (`hasActiveSceneFilters`) ; au téléphone, toute la page défile et seule la sélection reste (`sticky`).
- **Où vit la liste** : `services/dialogue_listing_service.py` (lecture des scènes, comptes, tri, pages) ; `api/routers/unity_dialogues.py` ne garde que la route. La recherche rend tous les identifiants trouvés, puis les droits filtrent : une limite posée avant cacherait des scènes à leur auteur.
- **Ancien éditeur supprimé** (2026-12-25) : anciens favoris `/?section=edition|graph[&dialogue=X]` → (replace) Script ou vue Graphe de X, sinon l'Accueil. « Actions ▾ » ouvre Simulation flow, Systèmes de jeu et Règles de contexte. Un arbre d'essai A/B (Profils › Templates) se lit dans la fenêtre de l'essai (`ABTreeReading`, chemin en état local, jamais le store du graphe) ; « Garder comme scène » en crée une scène (`useNewScene` → `createScene({ document, title })`), absent pour l'invité.
- **Alerte de sauvegarde** : `home/HomeBackupAlert`, sous le titre et dans l'état vide, pour l'administrateur seulement (aucune requête sinon) ; règles dans `scene_backups.md`.
