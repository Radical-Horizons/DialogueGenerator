---
description: Rôle et objectif principal de l'application DialogueGenerator
---
- **Rôle**: Outil de génération de dialogues IA pour jeux de rôle (LLM + GDD → JSON Unity).
- **Architecture**: React (frontend) + FastAPI (backend) + Services Python réutilisables.
- **Données**: GDD depuis `data/GDD_categories/` et `data/Vision.json` (`.claude/rules/gdd_paths.md`) ; scènes en fichiers dans `Assets/` ; comptes, droits et recherche dans SQLite (`.claude/rules/storage.md`).
- **Références**: `README.md` ; suivi / ADRs : `_bmad-output/` ; détails techniques : `docs/index.md`, `docs/architecture/architecture.md`.
