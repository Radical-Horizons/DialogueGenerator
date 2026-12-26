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

- **Durées et issue des appels LLM** (story 13.1, écran `/usage` et Réglages, `components/usage/`) : chaque record d'usage porte `action` et `interrupted`, posés par le serveur seul. Toute nouvelle voie qui appelle un LLM ouvre le contexte d'action de `services/llm_usage_action.py` (seul endroit qui nomme les types ; `endpoint` ne change jamais de valeur) ; sans lui, l'appel tombe dans « Autre ». `interrupted` = arrêt demandé par l'auteur, que l'appel soit diffusé ou rendu d'un bloc ; arrêt du serveur ou délai dépassé = échec. Chiffres, groupes, filtres et tri : fonctions pures de `services/llm_usage_stats.py`, communes à `/statistics` et `/history` (médiane et p95 sur les réussis, p95 absent sous 20 ; une recherche de fiches à plusieurs tours = un appel). Réplique d'un appel : `services/llm_usage_reply.py` (`present` / `missing` / `forbidden`). Dossier : `resolve_llm_usage_dir()` (`LLM_USAGE_DIR`, temporaire sous pytest et e2e). Invité : toute route `llm-usage` ou `costs` en 403, aucune entrée à l'écran. E2E : `e2e/usage-durations.spec.ts` (le modèle factice n'inscrit rien : les appels y sont écrits en fichier).
- **Évolution et export** (story 13.2, `UsageEvolution.tsx`, `UsagePlot.tsx`, calculs purs `evolutionModel.ts`) : l'écran et l'export comptent en jours locaux (`timezone` IANA envoyé par `usageParams`, `usage_zone` côté serveur : 422 si inconnu, UTC par défaut) ; le budget et les fichiers d'usage restent en UTC. `/statistics` porte `days` (jours avec appel seulement, l'interface complète) et `previous` (même nombre de jours juste avant, mêmes filtres, `null` si impossible), d'une seule lecture. Toute lecture d'usage part de `get_period_calls` + `filter_calls`, sinon les totaux divergent. `GET /llm-usage/export` : même CSV pour tous les comptes, titres seuls (`UsageReplyResolver.titles`), jamais identifiant, extrait, prompt ni erreur ; cellules par `services/csv_cells.py`.
- **Une ligne par appel, écrite par le client** (2026-12-26) : une réponse facturée inutilisable (coupée, hors schéma, vide) est inscrite en échec, à ses vrais tokens, par le client qui l'a reçue ; son `error_message` commence par la raison (`UnusableReason`, `core/llm/answers.py`). Une route ou un service n'ajoute jamais sa propre ligne d'échec : l'évaluation qualité en ajoutait une à zéro token, qui comptait l'appel deux fois.
