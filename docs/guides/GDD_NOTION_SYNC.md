# Sync GDD depuis Notion

## Rôle

Le backend peut **télécharger le GDD depuis Notion** et l’écrire sous `data/GDD_categories/` (fichiers JSON ou répertoires de shards), puis rafraîchir le `ContextBuilder` en mémoire. L’UI expose la configuration et le déclenchement ; l’API REST est utilisable par des scripts (même contrainte **JWT** que le reste de l’API). Régler et lancer demandent un compte administrateur ; un auteur peut actualiser une fiche (`POST …/sync-entity`).

## Fichiers et chemins

| Élément | Emplacement |
|--------|-------------|
| Paramètres livrés (sources, intervalle, filtres) | `data/gdd_notion_sync/settings.json` (versionné) |
| Paramètres changés sur cette machine | `data/gdd_notion_sync/settings.local.json` (ignoré par git, seulement les différences) |
| Token Notion (prioritaire sur l’env) | `data/gdd_notion_sync/notion_token.secret` |
| Statut dernier run | `data/gdd_notion_sync/status.json` (ignoré par git) |
| Manifeste incrémental | `data/.gdd_snapshot/manifest.json` |
| Checkpoint sync complète | `data/gdd_notion_sync/full_sync_checkpoint.json` (+ `.manifest.json`) |
| Snapshots avant promotion | `data/GDD_categories/.archive/<id>/` |
| Staging sync complète | `data/GDD_categories/.staging/<run>/` |
| Logs dédiés | `data/logs/gdd_notion_sync.log` (rotation selon config logging) |

**Token** : si `notion_token.secret` est absent ou vide, le service utilise la variable d’environnement `NOTION_API_KEY` (voir `GddNotionSyncConfigStore.read_token()`).

**Construction initiale des sources** : pour aligner `settings.json` sur le workspace Notion, le dépôt fournit `scripts.build_gdd_notion_settings_from_notion` (clé Notion dans `.env`). Détails : `.claude/rules/gdd_notion_sync_builder.md`.

## Configuration (aperçu)

- **`sources`** : liste d’objets `{ notion_id, kind: "database" \| "page", category_file, notion_data_source_ids? }`. Chaque source mappe une page ou une base Notion vers un nom de fichier cible (ex. `personnages.json`).
- **`included_categories`** : si **non vide**, seules les sources **database** dont `category_file` est listé sont synchronisées ; les sources **page** sont exclues pour ce run (comportement documenté dans `GddNotionSyncConfigPublic`). Après une **sync complète** réussie (promotion miroir), les fichiers ou dossiers shards correspondant aux bases **non cochées** sont **supprimés** du disque sous `GDD_categories/` (les JSON issus des fiches `page` déjà présents ne sont pas effacés).
- **`[]` signifie « aucun filtre »** : toutes les bases **et** toutes les fiches `page` deviennent éligibles. Ce n’est pas « zéro base ».

### Périmètre des runs (persisté vs éphémère)

Deux mécanismes distincts contrôlent quelles sources sont synchronisées :

| Mécanisme | Où | Usage |
|-----------|-----|--------|
| **`included_categories` persisté** | `settings.json` et sa surcharge locale | Défaut pour chaque run (`included_filter=persisted`, défaut API). Mis à jour via `PUT /config` ou bouton **Sauver** de l’UI. |
| **Filtre éphémère UI** | Query `included_filter=ui` + `included_category` répété | Cases cochées **sans** sauvegarde : le prochain run utilise uniquement cette sélection. L’UI envoie ce mode à chaque sync depuis v1.8.4. |

**Sync incrémentale et complète** appliquent le même filtre de périmètre (`collect_eligible_sources` dans `services/gdd_notion_sync_scope.py`). Avant juillet 2026, la sync incrémentale ignorait parfois le périmètre coché — corrigé ; les deux modes sont alignés.

**Piège UI** : ne pas lancer de sync tant que `GET /config` n’a pas répondu. Si l’UI envoyait `included_filter=ui` avec une liste vide pendant le chargement, le service interpréterait « aucun filtre » et parcourrait **toutes** les sources (bases + fiches page). `GddNotionSyncSection` renvoie `undefined` pour le filtre éphémère tant que `config` est `null` et désactive les boutons de sync.

**Diagnostic** : dans `data/logs/logs_YYYY-MM-DD.json`, un run filtré émet `… exclu du périmètre (included_categories)` ; leur absence indique un filtre vide. `sources_total` du modal de progression = nombre de sources éligibles.
- **`auto_sync_enabled` / `sync_interval_minutes`** : planification côté serveur (voir `api/main.py` / tâches de fond).
- **`archive_retention_count`** : nombre max de dossiers sous `.archive/` (les plus anciens sont supprimés).
- **`mirror_rebuild_on_full_sync`** : **déprécié**, ignoré ; une sync complète applique toujours le miroir disque.

Schémas Pydantic : `api/schemas/gdd_notion_sync.py`.

## Bases « sans corps de page » (optimisation)

Certaines bases Notion n’ont que des **colonnes** (flags, inventaires, skills, vocabulaire…) : les lignes existent comme pages mais le **corps** (markdown / blocs) est vide. Pour ces bases (**export compact**, liste `NOTION_DATABASE_COMPACT_TABLE_IDS` dans le mapper) :

- **Pas de `get_page_content`**.
- **Pas de `get_page` par ligne** : les colonnes sont lues directement depuis le résultat de **`query_database`** (une requête paginée par base).
- Sync **complète** compacte monolithe : réécriture du fichier sans relire l’ancien JSON (~1 Mo).

Pour les autres bases, une **sonde** lit d'avance le corps des 3 premières lignes (ordre du `query_database`) et signale au journal qu'elles sont vides ; `get_page` et `get_page_content` sont lus pour chaque ligne à mettre à jour. Une ligne illisible met seulement fin à la sonde : comme toute autre ligne, elle donne un avertissement et le run continue.

## Sync incrémentale vs complète

- **POST `/api/v1/gdd-notion-sync/sync`** (sans `full=true`) : sync incrémentale guidée par le manifeste. Respecte `included_categories` (persisté ou filtre UI). Une base dont les fiches ont changé sur le disque hors synchro (déploiement, changement de branche) est relue en entier, quelles que soient les dates du manifeste.
- **`full=true`** : sync complète — archive l’état courant, écriture sous `.staging/<run>/`, promotion vers les cibles des sources si pas d’erreur bloquante. Le query param `mirror_rebuild` est **déprécié** (sans effet).

**Contexte non rechargé** : après l'écriture, l'application recharge une fois le GDD en mémoire. Si ce rechargement échoue, les fichiers sont quand même en place : la synchro reste réussie et son message porte l'avertissement « Contexte GDD non rechargé » ; relancer une synchro, même sans fiche à mettre à jour, le retente.

**Reprise / abandon** :

- `resume=true` (avec `full=true`) : reprend une sync complète interrompue (checkpoint + staging valides, empreinte des sources inchangée).
- `fresh=true` (avec `full=true`) : abandon checkpoint + staging référencé, nouveau run complet.
- `DELETE /full-sync-checkpoint` : abandon sans lancer de sync (efface aussi `.staging/`).
- **Pause / annulation** : `POST .../full-sync/pause`, `.../unpause`, `.../cancel`. L'annulation prend effet dès la fin de la lecture en cours, et aussitôt pendant une pause : aucune fiche de plus n'est lue, et la base en cours n'est pas écrite. Seule la promotion du miroir, une fois commencée, va au bout. Annuler une sync complète supprime son checkpoint ; annuler une sync incrémentale laisse intacte une sync complète en attente (à reprendre ou à appliquer) ; les bases qu'elle avait déjà terminées restent écrites, et l'application les recharge.

État du checkpoint : **GET** `/full-sync-checkpoint`. Progression live : **GET** `/sync-progress`.

## Archives et restauration

- **GET** `/archives?limit=N` : liste des snapshots sous `.archive/`.
- **POST** `/archives/{archive_id}/restore` : corps optionnel `{ "backup_current": true }` (défaut : archiver le GDD actuel avant restauration).

Après restauration, le manifeste Notion est réinitialisé pour éviter un décalage disque / manifeste (voir règle `gdd_notion_sync_builder.mdc`).

## Export NotebookLM (ZIP Markdown)

**GET** `/api/v1/gdd-notion-sync/notebooklm-export?max_files=64` (entier 1–128, défaut 64).

- Réponse : `application/zip`, fichier suggéré `gdd-notebooklm-export.zip`.
- Contenu : regroupe le JSON **déjà présent sur disque** (périmètre `sources` + `included_categories`) en fichiers Markdown thématiques, plus `Vision.json` si trouvé (résolution identique à `GDDLoader` / `GDD_IMPORT_PATH`).
- Taille : chaque fichier Markdown reste sous ~1,8M caractères (`_MAX_EXPORT_CHARS_PER_PART` dans `services/gdd_notebooklm_export.py`) ; un thème trop volumineux est **découpé** en `…-part02.md`, `…-part03.md`, etc., sans tronquer le texte. Si le nombre de fichiers dépassait `max_files`, l’API renvoie une erreur explicite (augmenter le paramètre).

Implémentation : `services/gdd_notebooklm_export.py`, `GddNotionSyncService.build_notebooklm_export_zip()`.

## Références code

| Zone | Fichiers |
|------|-----------|
| Routes HTTP | `api/routers/gdd_notion_sync.py` |
| Service (enchaîne les phases d'un run) | `services/gdd_notion_sync_service.py` |
| Phases d'un run | `services/gdd_notion_sync_scope.py` (périmètre), `…_run_state.py` (archive, staging, checkpoint), `…_source.py` (une source), `…_promotion.py` (staging vers le live) |
| Lecture Notion, fiche seule | `services/gdd_notion_sync_reader.py`, `services/gdd_notion_entity_sync.py` |
| Client frontend | `frontend/src/api/gddNotionSync.ts` |
| Injection DI | `api/container.py` (`get_gdd_notion_sync_service`) |
| Constantes chemins | `constants.py` (`FilePaths.GDD_NOTION_SYNC_*`) |

Contrat API détaillé : [Backend API Contracts — GDD Notion Sync](../api/api-contracts-api.md#gdd-notion-sync-endpoints).
