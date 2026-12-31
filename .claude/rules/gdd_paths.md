---
description: >-
  Chemins et données GDD (GDD_categories, shards, Vision.json, cache .gdd_snapshot,
  gdd_loader, gdd_paths, gdd_disk_cache, context_builder, split_gdd_category_to_shards,
  sync Notion .archive/.staging). Apply when changing GDD layout on disk, loaders,
  fingerprints, or DATA_MAINTENANCE.
paths:
  - "services/gdd_*.py"
  - "core/context/**"
---
# Chemins GDD

- **Catégories GDD** : `data/GDD_categories/` (relatif à la racine du dépôt ; alimenter via sync Notion / copie ; voir `docs/deployment/DATA_MAINTENANCE.md`). Les dossiers `.archive/` et `.staging/` sont gitignored (backups sync), pas nécessairement tout le répertoire.
- **Shards (listes)** : forme cible — répertoires `personnages/*.json`, `systemes_de_jeu/*.json`, etc. (une fiche = un fichier Notion = un JSON ; prioritaire s’il y a au moins un JSON). **Monolithes `*.json` à la racine** : tolérés temporairement (transition) ; découpe → shards : `python scripts/split_gdd_category_to_shards.py --category <clé>`
- **Table des catégories** : `GDDLoader.CATEGORIES_CONFIG` associe un dossier (`personnages`) à un attribut de `GDDData` (`characters`). Toutes sont des listes de fiches ; un monolithe est une liste, nue ou sous le nom de sa catégorie. Toute lecture passe par `GDDLoader._load_through_cache`. Les catégories « objet unique » (`structure_macro`, `structure_micro`) et la variante `<catégorie>_full.json` ont été retirées le 2026-12-26 : aucun fichier, aucun lecteur.
- **Sync Notion (complète)** : réserve `.archive/` (snapshots, listables via API) et `.staging/` (temporaire) ; ne pas versionner ; restauration et détails dans `.claude/rules/gdd_notion_sync_builder.md`.
- **Écran Fiches** (`gdd_fiches_service.py`) : `_PARSED` garde de chaque fichier ce que la liste en montre (fiche sans ses sections, titre et répliques d'une scène) et ne relit que ceux dont la date ou la taille change ; une fiche ouverte relit la sienne en entier.
- **Vision.json** : `data/Vision.json` (dans le même dossier que GDD_categories)
- **Variable d'environnement** : `GDD_IMPORT_PATH` peut pointer vers le dossier contenant Vision.json ou directement vers le fichier
- **Cache disque** : `data/.gdd_snapshot/` (gitignored) — pickle du `GDDData` si l’empreinte source est inchangée ; l’empreinte porte sur tous les fichiers de fiches, pages système et bases annexes comprises (`gdd_paths.gdd_json_files`, `services/gdd_disk_cache.compute_gdd_fingerprint`), et vaut aussi pour l'index des relations UUID → nom (`relation_index.json`, `load_relation_index`) ; `GDD_DISK_CACHE=false` pour désactiver. Son manifeste est `gdd_data.manifest.json` : `manifest.json`, dans le même dossier, est celui de la synchro Notion et le cache n'y écrit jamais.
- **Fichier illisible** (JSON tronqué, pas en UTF-8, mauvais type) : `GDDLoader` le note dans `GDDData.unreadable_files`, charge le reste, et n'écrit alors aucun cache (mémoire ou disque, index des relations compris), qui ferait oublier la panne. `/health` devient `degraded` (« GDD incomplet »), le nom du fichier est dans `/health/detailed`.
- **Base hors des listes** (`Flags`, `Axes_de_caractère`…) : `services/gdd_system_pages.read_gdd_base(gdd_root, stem)` la lit découpée en dossier de fiches ou d'un bloc. Un nouveau lecteur passe par lui, pas par `<base>.json`.
- **Pages système** (`Flags.json`, `Game_Design.json`, `Rappel_du_Core_System.json`, `systemes_de_jeu/`) : hors `GDDData` et de son pickle, mais dans l'empreinte du cache disque. La sélection de contexte les lit par `services/gdd_system_pages.GddSystemPagesReader` (dossier de fiches sinon monolithe, relu quand une date ou une taille de fichier change, source absente = catégorie vide).

⚠️ **Note** : `data/GDD_categories/` peut être versionné (fiches) ; `.archive/` et `.staging/` restent ignorés. Les tests « vraies données » exigent des fiches présentes (shards ou monolithe temporaire).

⚠️ **Churn git** : ces fichiers sont de la donnée secondaire, ils bougent tout seuls au gré des
syncs. Ne jamais s'arrêter dessus ni interroger l'utilisateur — règle : `.claude/rules/git_commit.md`.

- **Même changement que le code** : toute évolution de stratégie de chemins, shards ou chargeur GDD dans le code doit mettre à jour **ce fichier** dans le même lot (évite dérive doc ↔ runtime).
