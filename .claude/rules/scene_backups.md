---
description: "Sauvegardes nocturnes des scènes et des données d'auteur, restauration, dépôt privé"
paths:
  - "services/scene_backup_*.py"
  - "services/author_data_backup.py"
  - "services/repositories/sqlite/migrations/*.sql"
  - "scripts/restore_author_data.py"
  - "api/routers/scene_backups.py"
  - "services/{scene_files,scene_recovery_service}.py"
  - "frontend/src/components/settings/Backups*"
  - "frontend/src/api/sceneBackups.ts"
  - "docs/deployment/SAUVEGARDES.md"
  - "e2e/scene-backup.spec.ts"
  - "frontend/src/components/scene/shell/home/HomeBackupAlert.tsx"
  - "frontend/src/components/settings/backupsModel.ts"
---
# Sauvegardes

- **Sauvegardes des scènes** (story 10.3, `services/scene_backup_{service,archive,remote,scheduler}.py`, `/api/v1/scene-backups`, `components/settings/BackupsSettings.tsx`, `docs/deployment/SAUVEGARDES.md`) : une archive zip par nuit (4 h, Paris) déclenchée par le `lifespan`, jamais par le serveur ; l'échéance se lit dans les archives présentes. Dossier `SCENE_BACKUP_DIR`, hors de l'app en production (`~/DialogueGenerator-sauvegardes`). **Tout nouveau fichier d'une scène** s'ajoute à `scene_companion_paths` (`services/scene_files.py`), sinon il n'est ni archivé ni récupéré. Récupérer (`SceneRecoveryService.recover`, `services/scene_recovery_service.py`) décide sous verrou, d'après le fichier du dialogue : absent ⇒ recréé avec propriétaire et dates, ou rien du tout en cas d'échec, à une révision qu'aucun onglet n'a pu atteindre (`_recovered_meta`, `recovered_revision` et `recovered_from_revision` : un onglet resté ouvert, plus avancé que l'archive, garde sa scène, voir `scene_saving.md`) ; présent ⇒ version d'origine `backup`, ignorée par la règle des 10 min, `_loses_reply` et la fusion d'empreintes. Dépôt privé (`SCENE_BACKUP_GIT_URL`, `SCENE_BACKUP_GIT_SSH_KEY`) : un commit par archive par `fast-import` dans un clone nu, jamais forcé ; ni adresse, ni clé, ni sortie de git dans un journal ou une réponse. Télécharger une archive est réservé à l'administrateur (2026-12-26) : elle porte les scènes de tous ; un auteur, lui, récupère scène par scène. Tests et e2e : toujours un dossier temporaire. E2E : `e2e/scene-backup.spec.ts` (modèle factice).
- **Données d'auteur** (`services/author_data_backup.py`, 2026-12-26) : même archive, même rotation, même écran que les scènes. `AUTHOR_FILES` et `AUTHOR_FOLDERS` disent quoi, sous le chemin du dépôt ; **un nouveau dossier écrit par l'auteur s'y ajoute**, sinon il n'a pas de copie. `.env` et `notion_token.secret` n'y entrent jamais. La base est copiée par l'API `backup` de sqlite3, jamais par une copie de fichier (journal WAL). Base ou fichier illisible ⇒ la sauvegarde échoue : une archive sans lui chasserait les bonnes.
- **Rien ne sort du serveur sans `read_outside_tree`** (dépôt privé, téléchargement) : `without_accounts` réduit chaque compte à son identifiant et son rôle, vide `audit_logs`, puis `VACUUM` (sinon les empreintes restent dans les pages libres). Une table ou une colonne de `users` ajoutée par une migration fait échouer `tests/services/test_author_data_backup.py` : décider si elle peut sortir. Téléchargement : scènes seules, sauf pour l'administrateur ; archive illisible, jamais. La base sort en morceaux de 50 Mo (`in_parts`, `whole`) : GitHub refuse un fichier de plus de 100 Mo, et tout l'envoi avec lui. Les fichiers d'auteur sont petits ; un nouveau fichier sans borne passe par le même découpage.
- **Restaurer** : `scripts/restore_author_data.py` (`donnees`, `compte`), service arrêté ; il refuse si un processus tient la base et met l'état remplacé dans `data/avant-restauration-<date>`. Procédure dans `SAUVEGARDES.md`, jouée de bout en bout par `tests/test_restore_author_data.py`.
- **Alertes** : `SCENE_BACKUP_HEARTBEAT_URL` (`services/scene_backup_heartbeat.py`) est appelée au tour qui suit une archive gardée et envoyée ; aucun appel d'échec, le silence alerte. L'adresse vaut un secret : ni journal, ni `state.json` (pas `httpx`, qui journalise les adresses). Tout échec (sauvegarde, envoi, signal) est un `logger.error`. L'Accueil le montre à l'administrateur (`HomeBackupAlert`, `homeBackupAlert` de `backupsModel.ts`), jamais pour une installation neuve sans archive ; copie hors du serveur jamais réglée : statut `missing` en production (alerte), `off` ailleurs (rien).
