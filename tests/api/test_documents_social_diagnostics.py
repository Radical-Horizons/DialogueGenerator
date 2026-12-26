"""Diagnostics sociaux rendus par l'enregistrement d'un document (Story 9.6)."""

from collections.abc import Generator
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from services.configuration_service import ConfigurationService


@pytest.fixture
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    """Client isolé sur un dossier Unity temporaire."""
    mock_config_service = MagicMock(spec=ConfigurationService)
    mock_config_service.get_unity_dialogues_path.return_value = tmp_path
    app.dependency_overrides[get_config_service] = lambda: mock_config_service
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_put_document_reports_reputation_influence_respect_confusion(
    client: TestClient,
) -> None:
    """La validation document réelle remonte la confusion Respect/Réputation."""
    response = client.put(
        "/api/v1/documents/fr94-social-validation",
        json={
            "revision": 1,
            "document": {
                "schemaVersion": "1.1.0",
                "nodes": [
                    {
                        "id": "START",
                        "speaker": "PNJ",
                        "line": "Bonjour",
                        "choices": [],
                        "visibilityConditions": {
                            "combinator": "AND",
                            "items": [
                                {
                                    "kind": "reputation",
                                    "axisId": "Respect",
                                    "factionId": "garde",
                                    "operator": ">=",
                                    "threshold": 10,
                                }
                            ],
                        },
                    }
                ],
            },
        },
    )

    assert response.status_code == 200
    report = response.json()["validationReport"]
    assert {
        "code": "social_system_confusion",
        "message": "Respect appartient au système Influence & Respect (PJ possédés), pas à la Réputation.",
        "path": "nodes[0](START).visibilityConditions.items[0].axisId",
    } in report
