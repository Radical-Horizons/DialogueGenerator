"""Tests pour les health checks."""
import os
from unittest.mock import patch, MagicMock
from pathlib import Path

import pytest

from api.app_version import APP_VERSION
from api.utils import health_check
from services.configuration_service import ConfigurationService
from api.utils.health_check import (
    HealthCheckResult,
    check_config,
    check_storage,
    check_llm_connectivity,
    perform_health_checks
)


def test_health_check_result_to_dict():
    """Test la conversion d'un HealthCheckResult en dictionnaire."""
    result = HealthCheckResult(
        name="test_check",
        status="healthy",
        message="Test message",
        details={"key": "value"}
    )
    
    result_dict = result.to_dict()
    
    assert result_dict["name"] == "test_check"
    assert result_dict["status"] == "healthy"
    assert result_dict["message"] == "Test message"
    assert result_dict["details"] == {"key": "value"}


DIALOGUES_PATH = "api.utils.health_check.DEFAULT_UNITY_DIALOGUES_PATH"


def test_check_storage_success(tmp_path: Path) -> None:
    """Le dossier des scènes accessible en écriture est sain, sans fichier résiduel."""
    dialogues_dir = tmp_path / "Dialogue"
    with patch(DIALOGUES_PATH, dialogues_dir):
        result = check_storage()

    assert (result.name, result.status) == ("storage", "healthy")
    assert list(dialogues_dir.iterdir()) == []


def test_check_storage_cannot_create(tmp_path: Path) -> None:
    """Un dossier des scènes absent et impossible à créer est signalé."""
    with patch(DIALOGUES_PATH, tmp_path / "nonexistent" / "subdir"):
        with patch("pathlib.Path.mkdir", side_effect=PermissionError("Permission denied")):
            result = check_storage()

    assert result.status == "unhealthy"
    assert "Permission denied" in result.message


def test_check_storage_reports_an_unwritable_dialogue_folder(tmp_path: Path) -> None:
    """La sonde écrit là où vivent les scènes : elle lisait ``data/interactions``, que l'app n'utilise plus."""
    with patch(DIALOGUES_PATH, tmp_path):
        with patch(
            "api.utils.health_check.tempfile.TemporaryFile", side_effect=PermissionError("Permission denied")
        ) as probe:
            result = check_storage()

    probe.assert_called_once_with(dir=tmp_path)
    assert result.status == "unhealthy"
    assert result.details["path"] == str(tmp_path)


def test_check_storage_probes_the_folder_served_by_the_configuration() -> None:
    """Même dossier que celui que le service de configuration sert aux routes."""
    assert health_check.DEFAULT_UNITY_DIALOGUES_PATH == ConfigurationService().get_unity_dialogues_path()


def test_check_config_development():
    """Test que check_config accepte la valeur par défaut en développement."""
    with patch.dict(os.environ, {"ENVIRONMENT": "development"}, clear=True):
        with patch("api.utils.health_check.get_security_config") as mock_config:
            mock_security_config = MagicMock()
            mock_security_config.is_production = False
            mock_security_config.jwt_secret_key = "your-secret-key-change-in-production"
            mock_security_config.validate_config = MagicMock()  # Ne lève pas d'exception
            mock_config.return_value = mock_security_config
            
            result = check_config()
            
            assert result.status in ("healthy", "degraded")
            # En dev, même avec valeur par défaut, ce n'est pas un problème bloquant


def test_check_config_production_default_key():
    """Test que check_config détecte la clé par défaut en production."""
    with patch.dict(os.environ, {"ENVIRONMENT": "production"}, clear=True):
        with patch("api.utils.health_check.get_security_config") as mock_config:
            mock_security_config = MagicMock()
            mock_security_config.is_production = True
            mock_security_config.jwt_secret_key = "your-secret-key-change-in-production"
            mock_security_config.validate_config = MagicMock(side_effect=ValueError("Invalid config"))
            mock_config.return_value = mock_security_config
            
            result = check_config()
            
            assert result.status == "unhealthy"


def test_check_llm_connectivity_disabled():
    """Test que check_llm_connectivity retourne healthy si le ping est désactivé."""
    with patch.dict(os.environ, {"HEALTH_CHECK_LLM_PING": "false"}, clear=True):
        result = check_llm_connectivity()
        
        assert result.status == "healthy"
        assert "désactivée" in result.message.lower()


def test_check_llm_connectivity_no_api_key():
    """Test que check_llm_connectivity retourne degraded si pas de clé API."""
    with patch.dict(os.environ, {"HEALTH_CHECK_LLM_PING": "true", "OPENAI_API_KEY": ""}, clear=True):
        result = check_llm_connectivity()
        
        assert result.status == "degraded"
        assert "clé api" in result.message.lower() or "api key" in result.message.lower()


def test_check_llm_connectivity_with_api_key():
    """Test que check_llm_connectivity retourne healthy si clé API présente."""
    with patch.dict(os.environ, {"HEALTH_CHECK_LLM_PING": "true", "OPENAI_API_KEY": "test-key"}, clear=True):
        result = check_llm_connectivity()
        
        assert result.status == "healthy"


CHECK_NAMES = ("config", "storage", "database", "gdd_files", "startup", "llm_connectivity")
CHECK_FUNCTIONS = dict(
    zip(
        CHECK_NAMES,
        ("check_config", "check_storage", "check_database", "check_gdd_files", "check_startup",
         "check_llm_connectivity"),
    )
)


@pytest.fixture
def check_statuses(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    """État rendu par chaque vérification, « healthy » sauf indication du test."""
    statuses = dict.fromkeys(CHECK_NAMES, "healthy")
    for name, function in CHECK_FUNCTIONS.items():
        monkeypatch.setattr(
            health_check, function, lambda *args, name=name: HealthCheckResult(name, statuses[name])
        )
    return statuses


@pytest.mark.parametrize(("detailed", "expected"), [(False, CHECK_NAMES[:5]), (True, CHECK_NAMES)])
def test_perform_health_checks_when_healthy(
    check_statuses: dict[str, str], detailed: bool, expected: tuple[str, ...]
) -> None:
    """Le modèle n'est vérifié qu'en mode détaillé, et rien n'est reproché à une API saine."""
    result = perform_health_checks(detailed=detailed)

    assert (result["status"], result["reasons"]) == ("healthy", [])
    names = tuple(check["name"] for check in result["checks"])
    assert tuple(name for name in names if name not in health_check.PROMPT_SOURCES) == expected
    assert set(names) - set(expected) == set(health_check.PROMPT_SOURCES)
    assert result["app_version"] == APP_VERSION


@pytest.mark.parametrize("name", CHECK_NAMES)
@pytest.mark.parametrize("status", ["degraded", "unhealthy"])
def test_each_check_gives_its_public_reason(
    check_statuses: dict[str, str], name: str, status: str
) -> None:
    """Toute vérification en défaut a sa raison publique."""
    check_statuses[name] = status

    result = perform_health_checks(detailed=True)

    assert (result["status"], result["reasons"]) == (status, [health_check.PUBLIC_REASONS[name]])


def test_the_worst_check_gives_the_status(check_statuses: dict[str, str]) -> None:
    """Une vérification dégradée ne cache pas une panne."""
    check_statuses.update(gdd_files="degraded", database="unhealthy")

    result = perform_health_checks()

    assert result["status"] == "unhealthy"
    assert result["reasons"] == [
        health_check.PUBLIC_REASONS["database"], health_check.PUBLIC_REASONS["gdd_files"]
    ]


@pytest.mark.parametrize("name", list(health_check.PROMPT_SOURCES))
def test_a_missing_prompt_source_is_named(check_statuses: dict[str, str], name: str) -> None:
    """La raison publique nomme la source ; le fichier à réparer n'est que dans le détail."""
    result = perform_health_checks(missing_prompt_sources=[name])

    assert (result["status"], result["reasons"]) == ("degraded", [health_check.PUBLIC_REASONS[name]])
    [check] = [check for check in result["checks"] if check["status"] != "healthy"]
    assert check["details"]["file"] == health_check.PROMPT_SOURCES[name]
    assert (Path(__file__).resolve().parents[2] / check["details"]["file"]).is_file()
    assert check["details"]["file"] not in result["reasons"][0]
