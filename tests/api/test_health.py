"""Tests pour le health check."""
from datetime import datetime, timedelta
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from api.app_version import APP_VERSION
from api.main import app
from api.utils.health_check import HealthCheckResult


@pytest.fixture
def client():
    """Fixture pour créer un client de test FastAPI."""
    return TestClient(app)


def test_health_check(client: TestClient):
    """Test du health check endpoint."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "timestamp" in data
    assert "service" in data
    assert data["app_version"] == APP_VERSION


@pytest.mark.parametrize("path", ["/health", "/api/v1/healthcheck"])
def test_public_health_hides_the_checks(client: TestClient, path: str) -> None:
    """La réponse publique ne montre ni chemins du serveur, ni environnement, ni texte d'erreur."""
    data = client.get(path).json()

    assert set(data) == {"status", "reasons", "active_operations", "timestamp", "service", "app_version"}
    assert datetime.fromisoformat(data["timestamp"]).utcoffset() == timedelta(0)


def test_public_health_still_answers_503_when_unhealthy(client: TestClient) -> None:
    """Sans détails, le statut et le code HTTP restent ceux des vérifications."""
    broken = HealthCheckResult("storage", "unhealthy", "Pas d'accès à /srv/app", {"path": "/srv/app"})
    with patch("api.utils.health_check.check_storage", return_value=broken):
        response = client.get("/health")
        detailed = client.get("/health/detailed")

    assert response.status_code == 503
    assert response.json()["status"] == "unhealthy"
    assert response.json()["reasons"] == ["Dossier des scènes inaccessible en écriture"]
    assert "/srv/app" not in response.text
    assert detailed.status_code == 503
    assert "/srv/app" in detailed.text
