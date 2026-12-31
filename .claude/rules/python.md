---
description: Python (global) — conventions, qualité, Windows-first, migration web
paths:
  - "**/*.py"
---
- Architecture : modules core dans `core/` (context, prompt, llm), services réutilisables dans `services/`, API dans `api/`
- Imports : Préférer `from core.context.context_builder import ContextBuilder` aux anciens imports racine (modules supprimés)
- Configuration : Utiliser `services.configuration_service.ConfigurationService` uniquement
- Injection de dépendances : Via `api/container.py` (ServiceContainer), pas de singletons globaux
- Conserver l’architecture existante (répertoires `core/`, `services/`, `models/`, `utils/`, qui n'importent jamais `api/` : `tests/test_layering.py`) et réutiliser les services plutôt que dupliquer la logique.
- Windows-first: utiliser `pathlib.Path`, encodage `utf-8`, éviter les hypothèses POSIX (chemins, commandes, signaux).
- Pour tout code Python modifié/ajouté: annotations de types complètes + docstrings PEP257 (fonctions, méthodes, classes). Ne pas supprimer les commentaires existants.
- Types : `npm run typecheck:python` (mypy) reste à zéro, sous Linux comme sous Windows (la CI joue les deux) : une branche de plateforme se garde par `sys.platform`, que mypy comprend, jamais par `os.name`. Une erreur se corrige par le type juste, pas par `# type: ignore` ni `Any` (une dérogation devenue inutile est une erreur, `warn_unused_ignores`) ; l'une d'elles cachait des avertissements de schéma affichés en dictionnaire brut à l'auteur (2026-12-26). Un attribut que `ILLMClient` déclare se lit directement : pas de `getattr` ni de conversion pour ménager un mock.
- Erreurs: messages utiles + logging contextualisé; pas de `except Exception` silencieux. Le système de logs archive automatiquement dans `data/logs/` (voir `.claude/rules/logging.md`).
- Config/secrets: aucun secret en dur; passer par variables d'environnement et config existante (ex: `OPENAI_API_KEY`, `config/*.json`).
- Chemins GDD: utiliser `data/GDD_categories/` (lien symbolique). Voir `.claude/rules/gdd_paths.md`.
- Fichier d'état réécrit sur place : `write_text_atomic` (`services/atomic_io.py`), jamais `open(…, "w")` ni un `.tmp` maison. Illisible n'est pas vide : `data/cost_budgets.json` lève `CostBudgetUnreadableError` et reste en place (le renommer rouvrirait le quota par défaut), un prompt système vide ou illisible refuse la génération avant tout appel (`require_system_prompt`, `core/prompt/prompt_engine.py`), un état de lot est renommé `….corrupt-<horodatage>`, un fichier de config illisible au démarrage n'est plus réécrit.
- Classification champs: métadonnées (avant "Introduction") vs contexte narratif, champs essentiels (MINIMAL_FIELDS). Voir `.claude/rules/field_classification.md`.

- Migration web terminée (API REST FastAPI + Frontend React):
  - Frontend React (`frontend/`) ↔ API REST FastAPI (`api/`) ↔ Services existants (`services/`) ↔ LLM/GDD/Storage
  - L'UI desktop et le frontend web sont tous deux des clients de l'API. La logique métier reste dans `services/` (réutilisable).
  - Voir `.claude/rules/backend_api.md`, `.claude/rules/api_usage.md`, `.claude/skills/api-runbook/SKILL.md` ; contrats → `docs/api/api-contracts-api.md` ; quickstart partiel → `README_API.md`.

- Outils: avant d’inférer, localiser la source réelle (recherche sémantique + grep). Si une API “récente” est incertaine (Cursor rules, OpenAI SDK, Qt), valider via navigateur/web.

- **Tests (agents)** : après changement Python, **exécuter** pytest ciblé ou `npm test` ; ne pas affirmer le succès sans preuve d’exécution. Détail et frontend : `.claude/rules/workflow.md` (obligation agents).



- **Comparer deux noms** (personnage, lieu, fiche, flag du GDD) : `utils/text_folding.comparable_name`, jamais une normalisation écrite sur place. Une dizaine de copies avaient divergé : « L’Éthérée » (apostrophe typographique) échappait à certaines, et le contrôle de contradictions du lore ne reconnaissait aucun nom accentué dans le texte (2026-12-26). `fold_search_text` garde la longueur du texte, pour les extraits et les positions ; `gdd_fiches_service.normalize_name` garde les accents, qui distinguent deux fiches.

- **Complexité** (C901, `max-complexity` de `ruff.toml`) : le seuil est la complexité de la pire fonction du dépôt, tests compris. Il vaut ce que le code permet, pas un idéal : il arrête une fonction qui deviendrait la pire, et **ne peut que baisser**. Simplifier la pire fonction oblige à l'abaisser (`tests/test_complexity_ratchet.py`). Un dépassement se règle en simplifiant (branche morte, repli d'un format disparu, étape qui a un nom), jamais par un `noqa`, un seuil relevé ou un découpage qui ne sert que le chiffre. Posé à 33, il est à 15 depuis le 2026-12-26.
