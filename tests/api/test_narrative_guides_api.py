"""Tests pour les endpoints API Narrative Guides."""
import pytest
from fastapi.testclient import TestClient
from unittest.mock import MagicMock, AsyncMock, patch

from core.errors import INTERNAL_ERROR_MESSAGE
from api.main import app
from api.dependencies import get_narrative_guides_service, get_notion_import_service
from services.narrative_guides_service import NarrativeGuidesService
from services.notion_cache import NotionCache
from services.notion_import_service import NotionImportService


@pytest.fixture
def mock_notion_import_service():
    """Mock du NotionImportService."""
    mock_service = MagicMock(spec=NotionImportService)
    mock_service.sync_guide = AsyncMock(return_value="Contenu synchronisé")
    return mock_service


@pytest.fixture
def mock_notion_cache(tmp_path):
    """Mock du NotionCache."""
    from services.notion_cache import NotionCache
    cache = NotionCache(cache_dir=tmp_path / "notion_cache")
    return cache


@pytest.fixture
def client(mock_notion_import_service):
    """Fixture pour créer un client de test avec mocks."""
    app.dependency_overrides[get_notion_import_service] = lambda: mock_notion_import_service
    
    yield TestClient(app)
    
    app.dependency_overrides.clear()


@pytest.mark.parametrize("url", ["/api/narrative-guides/sync", "/api/vocabulary/sync"])
def test_sync_error_text_is_hidden_in_production(
    client: TestClient, mock_notion_import_service: MagicMock, monkeypatch: pytest.MonkeyPatch, url: str
) -> None:
    """La synchro répond 200 avec son erreur : hors des handlers, même règle qu'eux."""
    failure = PermissionError("[Errno 13] Permission denied: '/srv/app/data/notion_cache'")
    mock_notion_import_service.sync_guide = AsyncMock(side_effect=failure)
    mock_notion_import_service.sync_vocabulary = AsyncMock(side_effect=failure)

    monkeypatch.setenv("ENVIRONMENT", "production")
    assert client.post(url).json()["error"] == INTERNAL_ERROR_MESSAGE
    monkeypatch.setenv("ENVIRONMENT", "development")
    assert client.post(url).json()["error"] == str(failure)


def test_status_names_the_parts_sent_and_the_missing_titles(client: TestClient, tmp_path) -> None:
    """Réglages › Notion lit ce que le prompt envoie, et ce que la page n'a plus."""
    cache = NotionCache(cache_dir=tmp_path)
    cache.set("dialogue_guide", {"content": "## Niveau de langue\nSoutenu"})
    app.dependency_overrides[get_narrative_guides_service] = lambda: NarrativeGuidesService(cache=cache)

    response = client.get("/api/narrative-guides/status")

    assert response.status_code == 200
    assert response.json()["guides"] == [
        {
            "label": "Guide des dialogues",
            "synchronized": True,
            "sent": ["Niveau de langue"],
            "missing": ["Complexité de langage", "Structure type", "Choix dans les dialogues"],
        },
        {"label": "Guide de narration", "synchronized": False, "sent": [], "missing": []},
    ]


class TestSyncNarrativeGuides:
    """Tests pour l'endpoint POST /api/narrative-guides/sync."""
    
    @patch('api.routers.narrative_guides.get_notion_cache')
    @patch('api.routers.narrative_guides.NotionImportService.get_dialogue_guide_page_id')
    @patch('api.routers.narrative_guides.NotionImportService.get_narrative_guide_page_id')
    def test_sync_narrative_guides_success(
        self, 
        mock_get_narrative_id, 
        mock_get_dialogue_id,
        mock_get_cache,
        client, 
        mock_notion_import_service,
        mock_notion_cache
    ):
        """Test de synchronisation réussie."""
        mock_get_dialogue_id.return_value = "dialogue_id_123"
        mock_get_narrative_id.return_value = "narrative_id_456"
        mock_notion_import_service.sync_guide = AsyncMock(return_value="Contenu synchronisé")
        mock_get_cache.return_value = mock_notion_cache
        
        response = client.post("/api/narrative-guides/sync")
        
        assert response.status_code == 200
        data = response.json()
        assert "success" in data
        assert data["success"] is True
        assert "dialogue_guide_length" in data
        assert "narrative_guide_length" in data
        assert "last_sync" in data
        assert "error" in data
        assert data["error"] is None
        assert data["dialogue_guide_length"] > 0
        assert data["narrative_guide_length"] > 0
        
        # Vérifier que sync_guide a été appelé deux fois
        assert mock_notion_import_service.sync_guide.call_count == 2
    
    @patch('api.routers.narrative_guides.get_notion_cache')
    @patch('api.routers.narrative_guides.NotionImportService.get_dialogue_guide_page_id')
    @patch('api.routers.narrative_guides.NotionImportService.get_narrative_guide_page_id')
    def test_sync_narrative_guides_config_missing(
        self,
        mock_get_narrative_id,
        mock_get_dialogue_id,
        mock_get_cache,
        client,
        mock_notion_import_service,
        mock_notion_cache
    ):
        """Test avec configuration Notion manquante."""
        mock_get_dialogue_id.return_value = "dialogue_id_123"
        mock_get_narrative_id.return_value = "narrative_id_456"
        mock_notion_import_service.sync_guide = AsyncMock(side_effect=ValueError("NOTION_API_KEY manquante"))
        mock_get_cache.return_value = mock_notion_cache
        
        response = client.post("/api/narrative-guides/sync")
        
        assert response.status_code == 200
        data = response.json()
        assert "success" in data
        assert data["success"] is False
        assert "error" in data
        assert data["error"] is not None
        assert "NOTION_API_KEY" in data["error"] or "Configuration Notion manquante" in data["error"]
        assert data["dialogue_guide_length"] == 0
        assert data["narrative_guide_length"] == 0
        assert data["last_sync"] is None
    
    @patch('api.routers.narrative_guides.get_notion_cache')
    @patch('api.routers.narrative_guides.NotionImportService.get_dialogue_guide_page_id')
    @patch('api.routers.narrative_guides.NotionImportService.get_narrative_guide_page_id')
    def test_sync_narrative_guides_general_error(
        self,
        mock_get_narrative_id,
        mock_get_dialogue_id,
        mock_get_cache,
        client,
        mock_notion_import_service,
        mock_notion_cache
    ):
        """Test avec erreur générale."""
        mock_get_dialogue_id.return_value = "dialogue_id_123"
        mock_get_narrative_id.return_value = "narrative_id_456"
        mock_notion_import_service.sync_guide = AsyncMock(side_effect=Exception("Erreur réseau"))
        mock_get_cache.return_value = mock_notion_cache
        
        response = client.post("/api/narrative-guides/sync")
        
        assert response.status_code == 200
        data = response.json()
        assert "success" in data
        assert data["success"] is False
        assert "error" in data
        assert data["error"] is not None
        assert "Erreur réseau" in data["error"]
        assert data["dialogue_guide_length"] == 0
        assert data["narrative_guide_length"] == 0
        assert data["last_sync"] is None
    
    @patch('api.routers.narrative_guides.get_notion_cache')
    @patch('api.routers.narrative_guides.NotionImportService.get_dialogue_guide_page_id')
    @patch('api.routers.narrative_guides.NotionImportService.get_narrative_guide_page_id')
    def test_an_unread_guide_is_named_and_keeps_its_date(
        self,
        mock_get_narrative_id,
        mock_get_dialogue_id,
        mock_get_cache,
        client,
        mock_notion_import_service,
        mock_notion_cache
    ):
        """Un guide illisible est nommé et garde son texte et sa date ; l'autre avance."""
        before = {"content": "Ancien", "synced_at": "2026-11-02T10:00:00+00:00"}
        mock_notion_cache.set("narrative_guide", before)
        mock_get_dialogue_id.return_value = "dialogue_id_123"
        mock_get_narrative_id.return_value = "narrative_id_456"
        mock_notion_import_service.sync_guide = AsyncMock(side_effect=["Neuf", None])
        mock_get_cache.return_value = mock_notion_cache
        
        response = client.post("/api/narrative-guides/sync")
        
        assert response.status_code == 200
        data = response.json()
        assert (data["success"], data["last_sync"]) == (False, None)
        assert data["error"] == "Page Notion illisible ou vide : Guide de narration."
        assert mock_notion_cache.get("narrative_guide") == before
        written = mock_notion_cache.get("dialogue_guide")
        assert written["content"] == "Neuf"
        assert written["synced_at"] > before["synced_at"]
