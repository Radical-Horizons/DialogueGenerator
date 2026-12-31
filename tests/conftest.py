"""Configuration globale des tests pytest."""
import json
import os
import shutil
import tempfile
from pathlib import Path
from typing import Iterator
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from services.context_truncator import BUNDLED_ENCODINGS_DIR
from services.repositories.cost_budget_repository import FileCostBudgetRepository
from services.repositories.sqlite.bootstrap import initialize_database
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.state import reset_database_status
from api.config.security_config import get_security_config

# IMPORTANT: certains singletons (SecurityConfig / rate limiter) sont initialisés à l'import de `api.main`.
# On fixe donc l'env AVANT l'import pour éviter des 429 en tests.
os.environ.setdefault("AUTH_RATE_LIMIT_ENABLED", "false")
# Pytest: JWT mock admin (disable_auth). L'app hors tests défaut DISABLE_AUTH=false.
os.environ.setdefault("DISABLE_AUTH", "true")
# Prometheus middleware + FastAPI récent (_IncludedRouter) → AttributeError sur TestClient en CI.
os.environ.setdefault("PROMETHEUS_ENABLED", "false")
# L'index des fiches (2 s) se construit à la demande : la plupart des démarrages de test n'en ont pas besoin.
os.environ["SKIP_STARTUP_GDD_INDEX"] = "true"
# ~30 000 entrées par run T2 : hors de `data/logs/`, que le diagnostic lit comme la trace
# de l'app réelle. Dossier fixe, borné par la rétention du handler. Imposé, pas `setdefault` :
# un `LOG_DIR` hérité de la machine passerait devant, comme les clés ci-dessous.
# Une part de `pytest-tier.cjs --parts` a le sien : deux processus se disputeraient le fichier du jour.
_PYTEST_PART = os.environ.get("PYTEST_PART", "")
os.environ["LOG_DIR"] = str(
    Path(tempfile.gettempdir()) / "dialoguegenerator-pytest" / f"logs{_PYTEST_PART and '-' + _PYTEST_PART}"
)
# Même raison pour le suivi d'usage : un test qui ne surcharge pas le service n'écrit pas dans `data/llm_usage`.
os.environ["LLM_USAGE_DIR"] = str(
    Path(tempfile.gettempdir()) / "dialoguegenerator-pytest" / f"llm-usage{_PYTEST_PART and '-' + _PYTEST_PART}"
)

# L'encodage de tokens livré avec l'app, même si la machine a son propre cache : aucun test n'a besoin
# du réseau pour compter.
os.environ["TIKTOKEN_CACHE_DIR"] = str(BUNDLED_ENCODINGS_DIR)

# Clés des services facturés ou distants. Sur un poste de dev elles vivent souvent dans
# l'environnement utilisateur Windows : pytest en hérite, et le garde `load_dotenv` de
# `api.main` n'y peut rien. Sans ce retrait, un test « DummyLLM » appelait OpenAI pour de
# vrai et un test de sync importait Notion dans `data/notion_cache/`. Retirées pour que la
# suite tourne comme en CI ; un test réseau les redemande via `real_service_credentials`.
_EXTERNAL_SERVICE_KEYS = (
    "OPENAI_API_KEY",
    "MISTRAL_API_KEY",
    "OPENROUTER_API_KEY",
    "NOTION_API_KEY",
)
_REAL_SERVICE_CREDENTIALS: dict[str, str] = {
    name: os.environ.pop(name) for name in _EXTERNAL_SERVICE_KEYS if name in os.environ
}

from api.main import app

# Avec un `frontend/dist` construit sur le poste, l'app sert l'interface sur `/` : un chemin d'API mal
# formé y tombe et rend 405 au lieu de 404. La suite se joue sans, comme en CI.
app.router.routes[:] = [route for route in app.router.routes if getattr(route, "name", "") != "static"]


@pytest.fixture(scope="session", autouse=True)
def disable_rate_limiting():
    """Désactive le rate limiting pour tous les tests.
    
    Cette fixture s'exécute automatiquement avant tous les tests pour s'assurer
    que le rate limiting est désactivé, ce qui évite les erreurs 429 pendant les tests.
    """
    # Désactiver le rate limiting via variable d'environnement
    os.environ["AUTH_RATE_LIMIT_ENABLED"] = "false"
    
    yield
    
    # Nettoyer après les tests (optionnel, car les tests ne modifient pas l'environnement global)
    if "AUTH_RATE_LIMIT_ENABLED" in os.environ:
        del os.environ["AUTH_RATE_LIMIT_ENABLED"]


@pytest.fixture(scope="function", autouse=True)
def unlimited_llm_cost_budget(tmp_path):
    """Isole les tests du fichier ``data/cost_budgets.json`` machine (quotas bas → 429)."""
    # Sous-dossier dédié : beaucoup de tests réutilisent ``tmp_path`` comme racine Unity
    # (listing JSON) — ne pas y placer ``*.json`` de budget.
    budget_dir = tmp_path / ".pytest-cost-governance"
    budget_dir.mkdir(parents=True, exist_ok=True)
    budget_file = budget_dir / "cost_budgets.json"
    month = "2099-12"
    payload = {
        "budgets": {
            "admin": {
                "month": month,
                "amount": 0.0,
                "quota": 1_000_000.0,
                "updated_at": "1970-01-01T00:00:00",
            },
            "default_user": {
                "month": month,
                "amount": 0.0,
                "quota": 1_000_000.0,
                "updated_at": "1970-01-01T00:00:00",
            },
        }
    }
    budget_file.write_text(json.dumps(payload), encoding="utf-8")
    repository = FileCostBudgetRepository(storage_file=str(budget_file))
    with patch(
        "api.middleware.cost_governance.get_cost_budget_repository",
        return_value=repository,
    ):
        yield


@pytest.fixture(autouse=True)
def isolated_local_state(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Redirige l'état local que le code écrit sous la racine du dépôt, sans injection possible.

    Sans ça, chaque run local incrémentait le budget LLM mensuel réel (celui qui déclenche
    les 429), ajoutait des lignes au registre d'usage, et remplissait l'historique de vraies
    fiches — plafonné à 40 entrées — avec des snapshots de test qui en évinçaient le contenu.
    """
    monkeypatch.setattr("api.llm_usage_factory._PROJECT_ROOT", tmp_path / ".pytest-llm-usage")
    # Chemin absolu : `repo_root / _HISTORY_ROOT` rend alors `_HISTORY_ROOT` tel quel.
    monkeypatch.setattr(
        "services.gdd_entity_history._HISTORY_ROOT", tmp_path / ".pytest-entity-history"
    )
    monkeypatch.setattr(
        "api.services.in_memory_batch_job_manager._BATCH_JOBS_DIR",
        tmp_path / ".pytest-batch-jobs",
    )
    # Fiches compilées : un test sur GDD factice y déposait ses fiches, et un run suivant
    # relisait une version compilée par un autre code (vécu le 2026-11-18).
    monkeypatch.setattr(
        "services.gdd_context_precompile._PRECOMPILE_ROOT", tmp_path / ".pytest-gdd-precompile"
    )
    # Images des fiches (story 20.20 lot B) : synchro et route écrivaient sous data/gdd_images.
    monkeypatch.setattr("services.gdd_image_service._GDD_IMAGES_ROOT", tmp_path / ".pytest-gdd-images")
    # Règles d'oubli de contexte : un test supprimait le vrai fichier du poste. Chemin absolu,
    # donc `root / FilePaths.CONTEXT_DROPPING_RULES_FILE` du container le rend tel quel.
    monkeypatch.setattr(
        "constants.FilePaths.CONTEXT_DROPPING_RULES_FILE",
        tmp_path / ".pytest-cd-rules" / "context-dropping.json",
    )
    # Templates : un test qui joue le démarrage de l'app y importe presets et fiches livrées.
    monkeypatch.setattr(
        "services.template_service.DEFAULT_TEMPLATES_DIR",
        tmp_path / ".pytest-templates" / "custom",
    )
    # Surcharges locales (modèles, tarifs, synchro) : ni lues ni écrites à côté des vrais fichiers.
    # Un test qui place sa base sous ``tmp_path`` garde la règle normale.
    monkeypatch.setattr(
        "services.layered_config.local_path_of",
        lambda base: (
            (base.parent if base.is_relative_to(tmp_path) else tmp_path / ".pytest-local-config")
            / f"{base.stem}.local.json"
        ),
    )
    # Sauvegardes : ni templates, ni profils, ni images, ni réglages du poste dans une archive.
    monkeypatch.setattr(
        "services.author_data_backup._AUTHOR_DATA_ROOT", tmp_path / ".pytest-author-data"
    )
    # Archives de scènes (story 10.3) : jamais celles du poste, jamais d'envoi réglé sur le poste.
    monkeypatch.setenv("SCENE_BACKUP_DIR", str(tmp_path / ".pytest-scene-backups"))
    monkeypatch.delenv("SCENE_BACKUP_GIT_URL", raising=False)
    monkeypatch.delenv("SCENE_BACKUP_GIT_SSH_KEY", raising=False)
    monkeypatch.delenv("SCENE_BACKUP_HEARTBEAT_URL", raising=False)


@pytest.fixture
def real_service_credentials() -> dict[str, str]:
    """Clés réelles retirées de l'environnement au chargement, pour les tests réseau explicites."""
    return dict(_REAL_SERVICE_CREDENTIALS)


@pytest.fixture(scope="session")
def migrated_database_template(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Base migrée une seule fois par session, copiée pour chaque test.

    Rejouer les migrations à chaque test coûtait l'essentiel de la durée de la suite.
    """
    template_path = tmp_path_factory.mktemp("app-database-template") / "app.db"
    database = initialize_database(template_path)
    if database is None:
        raise RuntimeError(f"Impossible de préparer la base modèle: {template_path}")
    # `close` referme le journal WAL : le fichier copié est complet à lui seul.
    database.close()
    reset_database_status()
    return template_path


@pytest.fixture(scope="function", autouse=True)
def isolated_app_database(
    tmp_path: Path, migrated_database_template: Path
) -> Iterator[DatabaseConnection]:
    """Isole chaque test dans une base SQLite temporaire migrée."""
    previous_database = os.environ.get("APP_DATABASE")
    database_path = tmp_path / ".pytest-app-database" / "app.db"
    os.environ["APP_DATABASE"] = str(database_path)
    reset_database_status()
    database_path.parent.mkdir(parents=True)
    shutil.copyfile(migrated_database_template, database_path)
    database: DatabaseConnection | None = None
    try:
        database = initialize_database(database_path)
        if database is None:
            raise RuntimeError(f"Impossible d'initialiser la base de test: {database_path}")
        yield database
    finally:
        if database is not None:
            database.close()
        reset_database_status()
        if previous_database is None:
            os.environ.pop("APP_DATABASE", None)
        else:
            os.environ["APP_DATABASE"] = previous_database


@pytest.fixture(scope="function", autouse=True)
def setup_service_container(isolated_app_database: DatabaseConnection) -> Iterator[None]:
    """Initialise le ServiceContainer dans app.state pour chaque test.
    
    Cette fixture s'exécute automatiquement avant chaque test pour s'assurer
    que le ServiceContainer est initialisé, ce qui est requis par les fonctions
    get_* dans api/dependencies.py.
    """
    from api.container import ServiceContainer
    
    # Initialiser le container dans app.state
    app.state.container = ServiceContainer(
        database_connection=isolated_app_database,
    )
    
    yield
    
    app.state.container = None


@pytest.fixture
def client():
    """Fixture pour créer un client de test FastAPI.
    
    Returns:
        TestClient: Client de test FastAPI.
    """
    return TestClient(app)


@pytest.fixture
def seeded_auth_client(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    """Fournit un client auth réel avec un admin seedé dans SQLite temporaire."""
    monkeypatch.setattr(get_security_config(), "disable_auth", False)
    app.state.container.get_auth_service().seed_admin_if_needed("admin123")
    yield client



