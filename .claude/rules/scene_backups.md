---
description: "Sauvegardes nocturnes des scènes, récupération, dépôt privé"
paths:
  - "services/scene_backup_*.py"
  - "api/routers/scene_backups.py"
  - "services/document_persistence_service.py"
  - "frontend/src/components/settings/Backups*"
  - "frontend/src/api/sceneBackups.ts"
  - "docs/deployment/SAUVEGARDES.md"
  - "e2e/scene-backup.spec.ts"
---
# Sauvegardes des scènes

- **Sauvegardes des scènes** (story 10.3, `services/scene_backup_{service,archive,remote,scheduler}.py`, `/api/v1/scene-backups`, `components/settings/BackupsSettings.tsx`, `docs/deployment/SAUVEGARDES.md`) : une archive zip par nuit (4 h, Paris) déclenchée par le `lifespan`, jamais par le serveur ; l'échéance se lit dans les archives présentes. Dossier `SCENE_BACKUP_DIR`, hors de l'app en production (`~/DialogueGenerator-sauvegardes`). **Tout nouveau fichier d'une scène** s'ajoute à `scene_companion_paths` (`document_persistence_service.py`), sinon il n'est ni archivé ni récupéré. Récupérer (`recover_scene`) décide sous verrou, d'après le fichier du dialogue : absent ⇒ recréé avec propriétaire et dates, ou rien du tout en cas d'échec ; présent ⇒ version d'origine `backup`, ignorée par la règle des 10 min, `_loses_reply` et la fusion d'empreintes. Dépôt privé (`SCENE_BACKUP_GIT_URL`, `SCENE_BACKUP_GIT_SSH_KEY`) : un commit par archive par `fast-import` dans un clone nu, jamais forcé ; ni adresse, ni clé, ni sortie de git dans un journal ou une réponse. Tests et e2e : toujours un dossier temporaire. E2E : `e2e/scene-backup.spec.ts` (modèle factice).
