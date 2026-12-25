---
description: Structure et bonnes pratiques pour les tests pytest
paths:
  - "tests/**/*.py"
---
# Tests — Structure et bonnes pratiques

## Framework et structure

- **Framework** : pytest uniquement (pytest-asyncio, pytest-mock). Pas `unittest`.
- **Structure** : Tests dans `tests/`. Miroir de la structure du code (`tests/api/`, `tests/services/`, etc.).
- **Configuration** : `pytest.ini` définit asyncio_mode, testpaths. Fixtures globales dans `tests/conftest.py`.

## Créer un nouveau test

### Test API (endpoint FastAPI)

1. Créer `tests/api/test_<nom_endpoint>.py`
2. Utiliser `TestClient` de FastAPI (fixture `client` disponible dans `conftest.py`)
3. Mock des dépendances : `app.dependency_overrides[get_x] = …` (retiré en fin de test). Pas `monkeypatch.setattr` sur une fonction passée à `Depends` : sans effet — voir `.claude/rules/tests_patterns.md`
4. **Référence** : Voir `tests/api/test_config_field_validation.py` pour exemple complet

### Test service (logique métier)

1. Créer `tests/services/test_<nom_service>.py`
2. Utiliser `@pytest.mark.asyncio` et `AsyncMock` pour méthodes async
3. **Référence** : Voir `tests/services/test_unity_dialogue_generation_service.py` pour exemple complet

### Test utilitaire

1. Créer `tests/utils/test_<nom_utilitaire>.py`
2. Même structure que test service, sans dépendances complexes

## Bonnes pratiques

- **Annotations de types** : Toutes les fixtures et fonctions de test doivent avoir des types
- **Docstrings** : Chaque test doit avoir une docstring expliquant ce qu'il teste
- **Isolation** : Chaque test est indépendant. Pas de dépendances entre tests
- **Mock réseau/IO** : Toujours mocker OpenAI, fichiers GDD, variables d'env (sauf `tmp_path`)
- **Markers** : voir `pytest.ini` (`unit`, `integration`, `slow`, `api`, `p0`, etc.).
  - `@pytest.mark.asyncio` : Pour les tests async (obligatoire)
  - `@pytest.mark.skip(reason="...")` : Pour désactiver temporairement (toujours documenter)
  - `@pytest.mark.parametrize` : Pour tester plusieurs valeurs
  - Tests **lents** ou **intégration lourde** : `@pytest.mark.slow` et/ou `@pytest.mark.integration` — obligatoire pour tout nouveau test qui allonge la CI (grille T0–T3 : `.claude/commands/test-tiers.md`).
- **tmp_path** : Fixture pytest pour fichiers temporaires (auto-nettoyage)
- **Nommage** : `test_<scenario>` pour les fonctions, `Test<Classe>` pour les classes

## ⚠️ INTERDICTIONS — Tests hardcodés sur entités spécifiques

**JAMAIS de tests hardcodés sur des entités GDD spécifiques** (personnages, lieux, objets) :

- ❌ **INTERDIT** : `test_akthar_extraction()`, `test_character_<nom_specifique>()`
- ❌ **INTERDIT** : Recherche par nom hardcodé (`if "Akthar" in name`)
- ❌ **INTERDIT** : Assertions dépendant d'un nom spécifique
- ✅ **CORRECT** : Utiliser le premier élément disponible (`all_characters[0]` si non vide)
- ✅ **CORRECT** : Utiliser une fixture qui sélectionne dynamiquement une entité
- ✅ **CORRECT** : Tester la logique, pas des données spécifiques

**Raison** : Les tests doivent tester la **fonctionnalité**, pas des données spécifiques.

## Commandes de test

- **Tous les tests (T3)** : `pytest tests/` ou `npm test` / `npm run test:backend:full`
- **Tiers rapides (repo)** : `npm run test:backend:smoke` (T0, `p0 and not integration`), `npm run test:backend:fast` (T2, `not slow`) — implémentation [`scripts/pytest-tier.cjs`](scripts/pytest-tier.cjs)
- **Tests API uniquement** : `pytest tests/api/` ou `npm run test:api`
- **Tests unitaires (hors API)** : `pytest tests/ -k "not api"`
- **Test spécifique** : `pytest tests/path/to/test_file.py::TestClass::test_method`
- **Avec couverture** : `pytest tests/ --cov=api --cov=services --cov-report=html`
- **Mode verbose** : `pytest tests/ -v`
- **Arrêt au premier échec** : `pytest tests/ -x`
- **Filtres par marqueur** (exemples) : `pytest tests/ -m p0`, `pytest tests/ -m "not slow"` — préférer les scripts npm ci-dessus sous Windows pour éviter les problèmes de quoting avec `node scripts/getPythonPath.js`.

## Vitesse et CI

- **PR (GitHub Actions)** : backend et frontend en **T2** (`not slow`, Vitest sans `VITEST_FULL`). **Push sur `main`** : **T3** (pytest complet, `VITEST_FULL=1`). Détail : `.github/workflows/ci.yml`.
- **Orchestration agent / humain** : tableau unique **T0–T3** — `.claude/commands/test-tiers.md` + `.claude/rules/workflow.md`.

### La suite ne touche ni aux services réels ni à `data/`

`tests/conftest.py` retire `OPENAI_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY` et
`NOTION_API_KEY` de l'environnement **avant** d'importer `api.main`. Le garde `load_dotenv`
de `api.main` ne suffit pas : sur le poste de dev, ces clés sont des variables
d'environnement **utilisateur Windows**, héritées par pytest. Vécu en septembre 2026 :
un test nommé « dummy_llm » facturait un vrai appel `gpt-5.6-terra`, un test de sync
réécrivait `data/notion_cache/`, et chaque run incrémentait le budget LLM réel — tout ça
invisible en CI, qui n'a pas ces clés.

- Un test qui doit vraiment appeler un service le demande **explicitement** via la fixture
  `real_service_credentials` (et porte `integration` + `slow`). Jamais `os.getenv` sur une
  clé : elle n'y est plus.
- Du code qui écrit sous la racine du dépôt sans chemin injectable se redirige dans la
  fixture autouse `isolated_local_state` (déjà : registre d'usage + budget LLM, historique
  d'entités GDD, règles d'oubli de contexte, templates). Les logs fichier — JSON principal, journal de sync Notion, journal des
  exports Unity — suivent `LOG_DIR`, que le conftest pointe vers
  `%TEMP%\dialoguegenerator-pytest\logs`. Un nouveau fichier de log doit lire `LOG_DIR`.
- Garde : `tests/test_pytest_isolation.py`. Une assertion sur une variable secrète compare
  des **noms**, jamais des valeurs — l'introspection de pytest imprime la clé en clair.

### Un test qui parcourt l'arborescence doit élaguer, pas filtrer

`Path.rglob("*.py")` **descend** dans un répertoire avant qu'on puisse l'écarter :
filtrer le résultat ne coûte pas moins cher, ça coûte tout le parcours. Sur ce dépôt
le piège est massif — `.venv` (~4 300 `.py`), `.claude/worktrees` (3 copies complètes
du dépôt, ~7 300 `.py`, chacune avec son venv et ses `node_modules`).

Utiliser `os.walk` et élaguer **en place** :

```python
for dirpath, dirnames, filenames in os.walk(PROJECT_ROOT):
    dirnames[:] = [d for d in dirnames if d not in EXCLUDED_DIRS]  # coupe la descente
```

Vécu en août 2026, mesuré : `test_no_deprecated_imports` prenait **2 h 09 min à lui
seul** — sur 2 h 13 de suite T2 complète, les 2 054 autres tests tenant en ~4 minutes.
Après élagage : **0,43 s**, suite complète en 3 min 14. La suite finissait donc, mais
`npm run test:backend:fast` était inutilisable comme gate de pré-merge.

Corollaire : **exclure par chemin, pas par nom de fichier**. L'exclusion des anciens wrappers
racine (`context_builder.py`…, supprimés depuis) matchait le basename et masquait donc aussi
`core/context/context_builder.py` — le vrai module. Un scan rapide ne doit pas être un
scan vide : accompagner tout filtre d'un test qui vérifie que le vrai code est
toujours couvert.

### Un pytest muet n'est pas un pytest lent

- **Jamais deux pytest nus en même temps** sur le poste, worktrees compris : `tests/conftest.py`
  impose un `LOG_DIR` commun, et deux processus s'y disputent le fichier du jour. Pour aller plus
  vite : `node scripts/pytest-tier.cjs <fast|full> --parts 8`, dont chaque part a son dossier de
  logs (`PYTEST_PART`) et sa sortie dans `tmp/pytest-part-<i>.txt`.
- Un test qui recrée un singleton (`_security_config = None`…) le **rend** : l'ordre des fichiers
  change d'une part à l'autre (vécu : `test_rate_limiter.py` laissait des 401 aux suivants).
- **Pas de `| tail` ni de sortie bufferisée** sur un run long : rediriger vers un fichier
  avec `PYTHONUNBUFFERED=1`, sinon un run figé et un run lent se ressemblent.
- **Rien d'écrit au bout de 2 minutes** (ni « collected ») : vider la pile tout de suite,
  ne pas attendre. Script lancé avec `.venv/Scripts/python.exe -u` :
  `faulthandler.dump_traceback_later(60, exit=True, file=open("tmp/stack.txt", "w"))`
  puis `pytest.main([... , "-s"])` — sans `-s`, la capture de pytest avale la pile.

Vécu le 2026-11-20 : ~50 minutes d'attente sur des runs figés avant collecte. La pile
montrait `DateRotatingFileHandler` qui se relançait lui-même en boucle sur un fichier
verrouillé (corrigé, voir `.claude/rules/logging.md`) ; elle était lisible en une commande.

## Quand tester

- **Après modification backend** : ciblé T1 → fichier ou `-k` ; large → `npm run test:backend:fast` ; complet → `pytest tests/` (T3)
- **Après modification API** : `pytest tests/api/` ou sous-ensemble touché
- **Après modification service** : `pytest tests/services/` ou `pytest tests/ -k "<nom_service>"`
- **Avant commit** : **T2** `npm run test:premerge` ; **T3** avant merge release / alignement CI complète
- **Nouveau code** : Créer les tests en même temps que le code

## Workflow "teste X"

1. **Identifier X** : Service, endpoint, fonction, composant ?
2. **Vérifier existence** : Chercher `tests/<module>/test_<X>.py`
3. **Si existe** : Exécuter `pytest tests/<module>/test_<X>.py -v`
4. **Si manquant** : Créer selon structure appropriée (voir exemples dans références)
5. **Résultat** : Tous les tests passent, code coverage acceptable

## Maintenance

- **Test manquant** : Si un composant/service/endpoint n'a pas de test, le créer immédiatement
- **Test cassé** : Corriger avant de continuer. Ne pas skip sauf raison documentée. **Un test rouge croisé en chemin ne s'ignore jamais**, même hors du périmètre de la tâche : le corriger, ou le signaler explicitement à l'utilisateur avec sa sortie — jamais le laisser passer en silence. **Preuve obligatoire** : après toute correction demandée par l’utilisateur (y compris échec CI), **relancer** le test ou la spec touchée et ne pas conclure sans sortie pass/fail — voir `.claude/rules/workflow.md` (section « Correction de tests »).
- **Refactoring** : Mettre à jour les tests en même temps que le code
- **Nouvelle fonctionnalité** : Tests requis pour validation, edge cases, erreurs
- **Couverture** : Viser >80% pour code critique (services, API)

## Persistance Unity / schéma dialogue

- **Fixture canonique** : `tests/fixtures/unity_post_generation.py` (`RAW_POST_GENERATION_DOCUMENT`) et miroir `frontend/src/testFixtures/rawPostGeneration.ts` — réutiliser pour export, PUT, `enrich_with_ids`, validate-schema, Vitest.
- **Validateur obligatoire** : tout **nouveau chemin de persistance** (save, export, write fichier) doit passer par `validate_unity_export_document` (normalisation + schéma + GDD). Réserver `validate_unity_json_structured` aux tests unitaires du validateur brut ou aux assertions « sans normaliseur ».
- **Schéma choices** (`docs/resources/dialogue-format.schema.json`, miroir `docs/JsonDocUnity/Documentation/`) : max **8** choix par nœud ; max **4** seulement si `cutsceneMode: true`. Tout `if/then` sur une propriété optionnelle doit inclure `"required": ["cutsceneMode"]` dans le `if` — sinon jsonschema applique le `then` par défaut (piège connu).
- **Tests régression** : `tests/services/test_unity_export_normalizer.py` (messages `maxItems`, cutscene vs normal) ; `frontend/src/utils/documentValidationFieldErrors.test.ts` (mapping inline).
- **Contrat intégration** : `tests/integration/test_unity_schema_save_contract.py` et `tests/api/test_graph_generate_node_schema_contract.py` couvrent génération IA → validate-schema → PUT.

## Références

- **Tiers T0–T3 (vitesse, scripts npm)** : `.claude/commands/test-tiers.md`
- **Patterns de mock** : Voir `.claude/rules/tests_patterns.md`
- **Tests d'intégration** : Voir `.claude/rules/tests_integration.md`
- **Fixtures communes** : `tests/conftest.py`
- **Exemples API** : `tests/api/test_config_field_validation.py`, `tests/api/test_dialogues.py`
- **Exemples services** : `tests/services/test_unity_dialogue_generation_service.py`, `tests/services/test_context_field_validator.py`
