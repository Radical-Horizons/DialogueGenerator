---
description: "Usage des appels LLM — action, durée, issue, statistiques"
paths:
  - "services/llm_usage_*.py"
  - "api/routers/{llm_usage,costs}.py"
  - "core/llm/usage_recording.py"
  - "frontend/src/components/usage/**"
  - "frontend/src/api/{llmUsage,costs}.ts"
  - "frontend/src/store/persistence/rejectedReplies.ts"
  - "e2e/usage-*.spec.ts"
  - "services/repositories/llm_usage_repository.py"
  - "services/{cost_governance_service,csv_cells}.py"
  - "core/llm/answers.py"
  - "models/llm_usage.py"
  - "api/schemas/*usage*.py"
---
# Usage des appels LLM

- **Durées et issue des appels LLM** (story 13.1, écran `/usage` et Réglages, `components/usage/`) : chaque record d'usage porte `action` et `interrupted`, posés par le serveur seul. Toute nouvelle voie qui appelle un LLM ouvre le contexte d'action de `services/llm_usage_action.py` (seul endroit qui nomme les types ; `endpoint` ne change jamais de valeur) ; sans lui, l'appel tombe dans « Autre ». `interrupted` = arrêt demandé par l'auteur, que l'appel soit diffusé ou rendu d'un bloc ; arrêt du serveur ou délai dépassé = échec. Chiffres, groupes, filtres et tri : fonctions pures de `services/llm_usage_stats.py`, communes à `/statistics` et `/history` (médiane et p95 sur les réussis, p95 absent sous 20 ; une recherche de fiches à plusieurs tours = un appel). Réplique d'un appel : `services/llm_usage_reply.py` (`present` / `missing`). Dossier : `resolve_llm_usage_dir()` (`LLM_USAGE_DIR`, temporaire sous pytest et e2e). Invité : toute route `llm-usage` ou `costs` en 403, aucune entrée, « Cet écran demande un compte. » par l'adresse. E2E : `e2e/usage-durations.spec.ts` (le modèle factice n'inscrit rien : les appels y sont écrits en fichier).
- **Évolution et export** (story 13.2, `UsageEvolution.tsx`, `UsagePlot.tsx`, calculs purs `evolutionModel.ts`) : l'écran et l'export comptent en jours locaux (`timezone` IANA envoyé par `usageParams`, `usage_zone` côté serveur : 422 si inconnu, UTC par défaut) ; le budget et les fichiers d'usage restent en UTC. `/statistics` porte `days` (jours avec appel seulement, l'interface complète) et `previous` (même nombre de jours juste avant, mêmes filtres, `null` si impossible), d'une seule lecture. Toute lecture d'usage part de `get_period_calls` + `filter_calls`, sinon les totaux divergent. `GET /llm-usage/export` : même CSV pour tous les comptes, titres seuls (`UsageReplyResolver.titles`), jamais identifiant, extrait, prompt ni erreur ; cellules par `services/csv_cells.py`.
- **Une ligne par appel, écrite par le client** (2026-12-26) : une réponse facturée inutilisable (coupée, hors schéma, vide) est inscrite en échec, à ses vrais tokens, par le client qui l'a reçue ; son `error_message` commence par la raison (`UnusableReason`, `core/llm/answers.py`). Une route ou un service n'ajoute jamais sa propre ligne d'échec : l'évaluation qualité en ajoutait une à zéro token, qui comptait l'appel deux fois.
- **Appel rattaché à une réplique ≠ appel qui l'a écrite** (2026-12-26) : une variante porte l'identifiant de la réplique qu'elle réécrit (`variant_of` de `generate-node`, `START` pour une ouverture), gardée ou non ; avant cette date, un identifiant que la scène ne contient pas. Seul `wrote_its_node` (`llm_usage_repository.py`) dit si le texte vient de l'appel : ni réécriture, ni relecture, ni variante sans `option_rank`. Tout lecteur qui cherche « la génération d'une réplique » (prompt, conversation, nombre de répliques, `node_generation`) passe par lui ; une variante non gardée reste « présente » à l'historique tant que le journal d'édition la propose, « absente » ensuite.
- **Droits** (2026-12-31) : l'historique, message d'un échec compris, les statistiques et le CSV sont les mêmes pour tous les comptes. Tout ce qui porte sur une scène (coûts, prompts, réponses, pertinence, `/dialogues/costs`) est réservé à qui peut l'ouvrir ; marquer une réplique supprimée (`mark-deleted`) ou la rendre (`restore-calls`) demande le droit d'écrire et le nom de la scène (`tests/api/test_dialogue_usage_rights.py`). `is_same_dialogue` compare les noms : d'anciens appels portent `D.json`.
- **Un nom de scène repris** (2026-12-26) : un appel n'est rattaché qu'au nom de sa scène, et supprimer une scène ne touche pas à l'usage (elle peut revenir d'une sauvegarde). À la création d'une scène, `DocumentPersistenceService` range donc sous « nom (avant le …) » les appels d'autres comptes et les exports restés sous ce nom (`release_name`, `tests/api/test_other_author_leaks.py`) ; ceux du créateur restent, une ouverture se génère avant le premier enregistrement.
- **Coût d'une réplique rejetée** (`store/persistence/rejectedReplies.ts`) : marqué supprimé quand le serveur a la scène sans elle ; un enregistrement qui la contient de nouveau, même texte, rend les seuls appels alors marqués (`call_ids`). Une autre réplique générée sous le même identifiant (START) ne rend rien. Le modèle factice n'inscrit pas d'appel : à prouver par les tests.
