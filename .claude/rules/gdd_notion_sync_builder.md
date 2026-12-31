---
description: GDD Notion sync — régénérer settings depuis l’API quand le flux ou le script change
paths:
  - "services/gdd_notion_*.py"
  - "services/gdd_entity_history.py"
  - "data/gdd_notion_sync/settings.json"
  - "scripts/build_gdd_notion_settings_from_notion.py"
  - "services/layered_config.py"
  - "frontend/src/components/generation/GddNotionSync*.tsx"
  - "frontend/src/hooks/useGddNotionSync*.ts"
---
- Après modification du script de construction des sources ou d’une logique qui impose un `settings.json` aligné sur le workspace Notion (filtres page/database, compact tables, etc.) : exécuter **sans attendre** une demande explicite :  
  `node scripts/getPythonPath.js -m scripts.build_gdd_notion_settings_from_notion`  
  (`.env` avec `NOTION_API_KEY`).
- Si l’appel réseau est impossible ou refusé par l’utilisateur, l’indiquer clairement plutôt que de laisser un `settings.json` supposé à jour.

- `settings.json` est la base **versionnée** : seul ce script l'écrit. Ce que l'administrateur règle dans l'application va dans `settings.local.json`, ignoré par git, source par source (clé `category_file`) : `services/layered_config.py`. `status.json` n'est plus suivi par git (2026-12-26).

## Où vit quoi

`GddNotionSyncService` (`gdd_notion_sync_service.py`) enchaîne les phases d'un run et tient le verrou ; chaque phase a son module (préfixe `gdd_notion` omis ci-après), qui reçoit ce dont il a besoin : périmètre `_sync_scope`, préparation et checkpoint `_sync_run_state`, une source `_sync_source`, promotion du staging `_sync_promotion`, lecture Notion `_sync_reader`, une fiche seule `gdd_notion_entity_sync.py`. Dossiers, empreintes, écriture des fiches (`write_category_records`, seul chemin pour une base comme pour une fiche seule) et rechargement du contexte : `_sync_workspace` ; pause et annulation : `service.progress` (`_sync_progress`). Un test remplace un nom **dans le module qui l'utilise** (`gdd_notion_sync_workspace.write_gdd_shard_atomic`), jamais dans le service.

À l'écran, `GddNotionSyncSection` ne fait que relier les hooks `hooks/useGddNotionSync*` aux encarts `components/generation/GddNotionSync*.tsx`, un fichier par encart. Régler et lancer sont réservés à l'administrateur (écran et routes) ; un auteur garde le résumé, l'état, l'export et `sync-entity`.

## Sync complète + historique

- **Sync complète** (`POST .../sync?full=true`) : archive automatique de l’état courant, écriture sous `.staging/<run>/`, promotion miroir vers le live (cibles des sources) si aucune erreur bloquante ; `archive_retention_count` limite le nombre de dossiers sous `.archive/`. Le paramètre query `mirror_rebuild` est déprécié (sans effet). La clé JSON `mirror_rebuild_on_full_sync` est tolérée mais n’influence plus le comportement.
- **API historique** : `GET .../archives?limit=N` liste les snapshots valides ; `POST .../archives/{id}/restore` rétablit un snapshot (option `backup_current` pour archiver l’état actuel avant).
- **Après restauration** : le manifeste Notion (`data/.gdd_snapshot/manifest.json`) est réinitialisé pour éviter un décalage avec le disque.
- **Fiches changées hors synchro** (déploiement, changement de branche) : le manifeste garde par `category_file` une empreinte du contenu écrit (`content_digest`, JSON analysé, donc sans effet des fins de ligne) ; à la synchro incrémentale suivante, une base dont le disque diffère est relue en entier, elle seule. Manifeste sans empreinte : rien n'est invalidé, une sync complète les pose toutes.
- **Historique d'une fiche** (`services/gdd_entity_history.py`) : une version ne s'ajoute que si le contenu a changé ; la lecture ignore les copies identiques des fichiers d'avant le 2026-12-31. Un fichier abîmé est gardé à côté (`…_abime.json`), jamais écrasé.
- **« SYNCHRONISÉE LE » de l'écran Fiches** : `data/GDD_categories/.dates_synchro` (`gdd_notion_sync_dates.py`), posée par la synchro, jamais par la date du fichier qu'un `git pull` réécrit. Une ligne par base promue par une sync complète, une par fiche écrite sinon. Versionné avec les fiches, puisque la production les reçoit par git ; sans extension `.json`, sinon les lecteurs du dossier le prendraient pour une base. Toute nouvelle écriture de fiche dans le live appelle `record_synced`. Restaurer une archive sans ce fichier (d'avant le 2026-12-26) garde les dates du live, ramenées à celle de l'archive (`dates_as_of`).

## Filtre de bases (périmètre du run)

- **Deux filtres distincts** : `included_categories` **persisté** dans `settings.json` (utilisé par défaut, `included_filter=persisted`) et le filtre **éphémère** de l’UI (`included_filter=ui` + `included_category` répété).
- **`[]` signifie « aucun filtre »** côté service (`collect_eligible_sources`, `services/gdd_notion_sync_scope.py`) : toutes les bases **et** toutes les fiches `page` deviennent éligibles. Un filtre non vide restreint aux bases listées et **ignore** les sources `page`.
- **Piège UI** : ne jamais envoyer `included_filter=ui` avec une liste vide quand l’état des cases n’est pas encore connu (config `GET /config` en vol). `GddNotionSyncSection` renvoie `undefined` tant que `config` est `null` (retombe sur le périmètre persisté) et désactive les boutons de sync — sinon un clic pendant le chargement lance un run sur **toutes** les sources (116 en juillet 2026 : 40 bases + 76 fiches).
- **Diagnostic** : dans `data/logs/logs_YYYY-MM-DD.json`, un run filtré émet `… exclu du périmètre (included_categories)` / `… ignoré (périmètre restreint aux bases listées)` avec le `request_id` du run ; leur absence = filtre vide. `sources_total` du modal de progression = nombre de sources éligibles.

## Reprise sync complète, zéro, pause

- **Checkpoint** : pendant une sync complète, état sous `data/gdd_notion_sync/full_sync_checkpoint.json` + `full_sync_checkpoint.manifest.json` (manifeste de run jusqu’à promotion) ; mis à jour après chaque source terminée.
- **Reprendre** : `POST .../sync?full=true&resume=true` (validation : staging présent, empreinte sources + ordre des `category_file` inchangés).
- **Tout recommencer** : `POST .../sync?full=true&fresh=true` (abandon checkpoint + staging référencé, nouvelle archive + nouveau staging). Une sync complète sans `resume` ni `fresh` abandonne aussi un checkpoint précédent.
- **Abandon sans relancer** : `DELETE .../full-sync-checkpoint` (efface aussi tout ``.staging/`` — un seul run incomplet à la fois).
- **État UI** : `GET .../full-sync-checkpoint` (`checkpoint_status`, `orphan_staging_runs`, message explicite).
- **Pause / reprise / annulation coopératives** : `POST .../full-sync/pause`, `.../unpause`, `.../cancel` (la sync en cours tient le verrou asyncio : le planificateur auto-sync attend la fin). Un `progress.cooperative_point()` précède chaque fiche lue, l'écriture d'une base et la promotion.
- **Jeton refusé (401)** : `stop_if_token_refused` arrête le run à la première réponse, message « jeton Notion refusé », rien d'écrit, checkpoint gardé. Une fiche interdite (403) ou absente (404) reste un avertissement. Tout nouveau `except SYNC_RECOVERABLE_ERRORS` autour d'une lecture Notion l'appelle en premier.

## Mettre à jour le GDD en production

Le serveur n'a pas de token Notion, et un déploiement remet `data/GDD_categories/` dans l'état du dépôt : une sync lancée depuis le site ne tient pas. Marche à suivre : sync complète en local (`POST /api/v1/gdd-notion-sync/sync?full=true`), PR, déploiement depuis le dossier où la sync a tourné : `npm run deploy` envoie aussi les images, le vocabulaire et les guides, hors de git (`deployment.md`). Ne pas renvoyer l'utilisateur sur le bouton « Synchronisation complète » du site (vécu le 2026-12-25).
