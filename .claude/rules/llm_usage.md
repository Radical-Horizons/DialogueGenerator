---
description: "Usage des appels LLM — action, durée, issue, statistiques"
paths:
  - "services/llm_usage_*.py"
  - "api/routers/{llm_usage,costs}.py"
  - "core/llm/usage_recording.py"
  - "frontend/src/components/usage/**"
  - "frontend/src/api/{llmUsage,costs}.ts"
  - "e2e/usage-*.spec.ts"
---
# Usage des appels LLM

- **Durées et issue des appels LLM** (story 13.1, écran `/usage` et Réglages, `components/usage/`) : chaque record d'usage porte `action` et `interrupted`, posés par le serveur seul. Toute nouvelle voie qui appelle un LLM ouvre le contexte d'action de `services/llm_usage_action.py` (seul endroit qui nomme les types ; `endpoint` ne change jamais de valeur) ; sans lui, l'appel tombe dans « Autre ». `interrupted` = arrêt demandé par l'auteur ; arrêt du serveur ou délai dépassé = échec. Chiffres, groupes, filtres et tri : fonctions pures de `services/llm_usage_stats.py`, communes à `/statistics` et `/history` (médiane et p95 sur les réussis, p95 absent sous 20 ; une recherche de fiches à plusieurs tours = un appel). Réplique d'un appel : `services/llm_usage_reply.py` (`present` / `missing` / `forbidden`). Dossier : `resolve_llm_usage_dir()` (`LLM_USAGE_DIR`, temporaire sous pytest et e2e). Invité : toute route `llm-usage` ou `costs` en 403, aucune entrée à l'écran. E2E : `e2e/usage-durations.spec.ts` (le modèle factice n'inscrit rien : les appels y sont écrits en fichier).
