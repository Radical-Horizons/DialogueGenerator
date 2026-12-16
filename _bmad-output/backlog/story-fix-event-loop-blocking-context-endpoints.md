---
type: story
title: Endpoints contexte GDD non-bloquants pour la boucle asyncio
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Endpoints contexte GDD non-bloquants pour la boucle asyncio

## Description

**Problem:** `ContextBuilder.build_context_json()`/`load_gdd_files()` (`core/context/context_builder.py`) sont synchrones, appelées depuis de nombreux handlers `async def` FastAPI. Sur la boucle asyncio mono-thread, ce travail bloque toute autre requête HTTP en vol pendant son exécution. v1 (RLock + 3 endpoints déportés) et v2 (11 endpoints) ont chacune été revertées après revue à 3 lentilles (adversarial, edge-case-hunter, verification-gap) ayant trouvé des appelants supplémentaires non couverts — le pattern « chasser chaque site un par un » ne convergeait pas, et un verrou bloquant classique aggravait le bug (boucle event elle-même bloquée en attente du verrou).

**Approche (v3)** : deux mécanismes indépendants, plutôt qu'une seule liste de sites à chasser.
1. **Verrou asymétrique sur `ContextBuilder`** : `load_gdd_files()` (écriture, mutation multi-étapes non atomique) reste strictement bloquant. `build_context_json()` (lecture) passe en `acquire(timeout=0.2s)` + repli **sans verrou** si contesté — ferme structurellement le risque « boucle event bloquée sur le verrou », quel que soit l'appelant, présent ou futur.
2. **Garde-fou runtime** dans les deux méthodes : si exécutées alors qu'une boucle asyncio tourne sur le thread appelant (détecté via `asyncio.get_running_loop()`, silencieux sous pytest via `"pytest" in sys.modules`), log ERROR throttlé avec stack — rend visible toute future régression au lieu de la laisser geler l'app en silence.
3. **Déport `asyncio.to_thread`** sur l'inventaire complet vérifié des appelants synchrones directs (voir Code Map) — ferme le problème initial (travail CPU-bound sur la boucle) pour tous les sites connus aujourd'hui.

Reproduction réelle effectuée avant cette spec (sync GDD complète réelle + requêtes concurrentes mesurées) : latences 0.2-2.9s pendant la sync, jamais 90-140s — confirme que le verrou non bloquant + déport ciblé est proportionné ; une refonte async complète (chiffrée à 66 fichiers, ~29 signatures, 2 ponts thread↔event-loop) n'est pas justifiée.

## Notes

- Spec isolée v6 (spec-fix-event-loop-blocking-context-endpoints.md), migrée en story de backlog le 2026-12-16.
