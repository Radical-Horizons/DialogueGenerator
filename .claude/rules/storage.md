---
description: "Stockage — ce qui vit dans la base SQLite, ce qui vit en fichiers, ajouter une migration ou un état"
paths:
  - "services/repositories/**"
  - "services/atomic_io.py"
  - "frontend/src/utils/userSettingsRegistry.ts"
---
# Stockage : une base SQLite et des fichiers

Pas de serveur de base ni de Docker, mais bien **deux** supports. Le choix tient à la nature
de la donnée, pas à l'habitude.

| Support | Ce qui y vit | Pourquoi |
|---|---|---|
| **SQLite**, `data/app.db` (chemin : `APP_DATABASE`) | comptes et `token_version`, collections, réglages par compte (`user_settings`), conversations avec l'IA, journal d'audit, réglages de l'équipe (`team_settings`), index des dialogues (propriétaire, dernier auteur, ouverture aux invités), index de recherche plein texte | relations, droits, unicité, requêtes |
| **Fichiers d'une scène**, `Assets/` | `Dialogue/*.json` (le JSON Unity, **seule source du texte**), `Layouts/`, `Scenes/`, `Versions/`, `Journal/` | le jeu lit le premier, le reste l'accompagne et s'archive avec lui |
| **Fichiers de `data/`** | GDD et catalogues CSV (versionnés) ; templates, profils d'auteur, essais A/B, usage et budget LLM, lots, images des fiches, archives de scènes (gitignorés) | un fichier par objet ou par jour, lu seul, jamais croisé avec d'autres |

Le texte de l'auteur ne vit jamais seulement en base : l'index de recherche se reconstruit
depuis les fichiers. Comptes, droits, propriétaires, collections et conversations, eux, n'ont
pas d'autre exemplaire.

## Accès à la base

- Tout SQL vit dans `services/repositories/sqlite/*_repository.py`. Un repository reçoit la
  `DatabaseConnection` par son constructeur, se crée dans `api/container.py` et s'injecte par
  `api/dependencies.py` ; ni router ni service n'ouvre de connexion (seule
  exception : la sonde de `/health`).
- Une seule connexion par processus, sous verrou (`RLock`, WAL, clés étrangères actives). Une
  écriture en plusieurs requêtes passe par `database.transaction()` ; « lire puis écrire selon
  ce qu'on a lu », par `transaction(immediate=True)`.
- Une liste d'identifiants passe en **un** paramètre, par `IN_ID_LIST` et `id_list`
  (`id_list.py`) : un `?` par élément échoue au-delà de 32 766.
- `dialogues_index.storage_path` est absolu, et un chemin qui diffère ferme la scène à tous, administrateur
  compris (un homonyme d'un autre dossier n'hérite d'aucun droit). `follow_moved_folder`, au démarrage,
  rattache les scènes dont l'ancien fichier n'existe plus : sans lui, déplacer le projet les cachait.
- `audit_logs` refuse `UPDATE` et `DELETE` (déclencheurs, migration 016), et n'a pas de purge. L'inscription
  d'une scène enregistrée passe par `log_dialogue_saved` (une ligne par auteur et par dix minutes).
- Une base qui ne s'ouvre pas ne bloque pas le démarrage : `/health` le dit, et les routes qui
  en dépendent répondent en erreur.

## Ajouter une migration

1. Créer `migrations/NNN_<sujet>.sql`, numéro suivant (un numéro en double est refusé). Elle
   s'applique au démarrage suivant, dans une transaction, et s'inscrit dans `schema_migrations`.
2. **Ne jamais modifier ni renuméroter une migration déjà livrée** : une base existante ne la
   rejouera pas. Corriger = une migration de plus.
3. Pas de `BEGIN` / `COMMIT` dans le script ; chaque instruction finit par `;`.
4. Ajouter le numéro à `EXPECTED_MIGRATION_VERSIONS`
   (`tests/services/repositories/sqlite/test_migrations.py`) et tester le passage depuis une base
   remplie quand la migration transforme des données.

## Ajouter un état durable

- **Réglage d'un compte** : aucune migration, une entrée du registre `user_settings`
  (`.claude/rules/frontend.md`, `utils/userSettingsRegistry.ts`).
- **Réglage commun à l'équipe** : aucune migration, une clé de `team_settings` et sa lecture dans
  `TeamSettingsRepository`. (`app_settings`, retirée par la migration 017, ne revient pas.)
- **Fichier à côté d'une scène** : l'ajouter à `scene_companion_paths`
  (`.claude/rules/scene_backups.md`).
- **Fichier de `data/`** : écrire par `write_text_atomic` (`services/atomic_io.py`), jamais
  `open(..., "w")` ; l'ajouter à `.gitignore`, sinon `git add .` le versionne et le
  déploiement suivant écrase celui du serveur ; le détourner des tests s'il a un chemin en dur
  (`isolated_local_state`, `.claude/rules/tests.md`).
- Dans tous les cas, vérifier quelle sauvegarde le prend (`docs/deployment/PRODUCTION.md`,
  `docs/deployment/SAUVEGARDES.md`) : aucune ne copie un fichier parce qu'il est dans `data/`.
