# Guide de Migration : Refactoring 2026

Ce document décrit les changements structurels effectués lors du refactoring de consolidation progressive (Janvier 2026).

## Changements Importants

### Imports Déplacés

Les modules principaux ont été déplacés vers `core/` :

- `from context_builder import` → `from core.context.context_builder import`
- `from prompt_engine import` → `from core.prompt.prompt_engine import`
- `from llm_client import` → `from core.llm.llm_client import`

**Exemple** :
```python
# Ancien (supprimé)
from context_builder import ContextBuilder

# Nouveau (recommandé)
from core.context.context_builder import ContextBuilder
```

### Configuration

- `config_manager` (racine) est supprimé
- Utiliser `services.configuration_service.ConfigurationService` pour la gestion de configuration
- `services.config_manager` (variables d'environnement via Pydantic Settings) reste valide et complémentaire

**Exemple** :
```python
# Ancien (supprimé)
from config_manager import load_llm_config
config = load_llm_config()

# Nouveau (recommandé)
from services.configuration_service import ConfigurationService
config_service = ConfigurationService()
config = config_service.get_llm_config()
```

### Injection de Dépendances

- Les singletons globaux ont été supprimés
- Tous les services sont maintenant gérés par `ServiceContainer` dans `app.state`
- Les fonctions `get_*` dans `api/dependencies.py` utilisent exclusivement le container

**Impact** : Les fonctions `get_*` lèvent maintenant `RuntimeError` si le container n'est pas initialisé (au lieu de fallback vers singleton).

### Tests

- Fichiers temporaires déplacés vers `tests/manual/`
- Tous les tests automatiques restent dans `tests/`
- Les scripts de debug manuels de `tests/manual/` ont été supprimés en décembre 2026

## Compatibilité

Les modules racine `context_builder.py`, `prompt_engine.py`, `llm_client.py` et `config_manager.py`
sont supprimés (décembre 2026) : les anciens imports échouent. `tests/test_no_deprecated_imports.py`
les refuse.

## Vérification

Pour vérifier que votre code utilise les nouveaux imports :

```bash
# Chercher les imports dépréciés
grep -r "from context_builder import" --exclude-dir=node_modules --exclude-dir=.git
grep -r "from prompt_engine import" --exclude-dir=node_modules --exclude-dir=.git
grep -r "from llm_client import" --exclude-dir=node_modules --exclude-dir=.git
```

## Questions Fréquentes

**Q: Que se passe-t-il si j'utilise get_* sans Request ?**
R: Les fonctions `get_*` nécessitent maintenant un `Request` pour accéder au container. Si vous appelez ces fonctions hors contexte FastAPI, vous devez créer un container manuellement ou utiliser les services directement.
