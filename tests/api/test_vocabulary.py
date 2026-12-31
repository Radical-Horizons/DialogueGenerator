"""Tests pour les endpoints API du vocabulaire."""
import pytest
from fastapi.testclient import TestClient
from unittest.mock import AsyncMock, MagicMock, patch
from api.dependencies import get_notion_import_service
from api.main import app
from services.notion_cache import NotionCache
from services.notion_import_service import NotionImportService


@pytest.fixture
def client():
    """Client de test FastAPI."""
    return TestClient(app)


@pytest.fixture
def sample_vocabulary_data():
    """Données de vocabulaire de test."""
    return {
        "terms": [
            {
                "term": "Alteir",
                "definition": "Le monde principal",
                "popularité": "Mondialement",
                "category": "Géographie",
                "type": "Nom propre",
                "origin": "Création originale"
            },
            {
                "term": "Mana",
                "definition": "Énergie magique",
                "popularité": "Régionalement",
                "category": "Magie",
                "type": "Concept",
                "origin": "Fantasy classique"
            }
        ]
    }


@pytest.fixture
def mock_cache(tmp_path, sample_vocabulary_data):
    """Cache mock avec données de test."""
    cache = NotionCache(cache_dir=tmp_path / "notion_cache")
    cache.set("vocabulary", {**sample_vocabulary_data, "synced_at": "2026-12-28T10:00:00+00:00"})
    return cache


class TestVocabularyEndpoints:
    """Tests pour les endpoints du vocabulaire."""
    
    @pytest.fixture(autouse=True)
    def guides_cache(self, tmp_path):
        """Cache des guides, à part de celui de la machine."""
        cache = NotionCache(cache_dir=tmp_path / "guides_cache")
        with patch('services.narrative_guides_service.get_notion_cache', return_value=cache):
            yield cache

    @patch('services.vocabulary_service.get_notion_cache')
    def test_get_vocabulary_stats(self, mock_get_cache, client, mock_cache, guides_cache):
        """Les guides portent leur propre date : la plus ancienne des deux."""
        mock_get_cache.return_value = mock_cache
        guides_cache.set("dialogue_guide", {"content": "A", "synced_at": "2026-12-28T10:00:00+00:00"})
        guides_cache.set("narrative_guide", {"content": "B", "synced_at": "2026-11-02T10:00:00+00:00"})
        
        response = client.get("/api/vocabulary/stats")
        
        assert response.status_code == 200
        assert response.json() == {
            "total": 2,
            "by_popularité": {"Mondialement": 1, "Régionalement": 1},
            "last_sync": "2026-12-28T10:00:00+00:00",
            "guides_last_sync": "2026-11-02T10:00:00+00:00",
            "token_configured": False,
        }
    
    @patch('services.vocabulary_service.get_notion_cache')
    def test_get_vocabulary_stats_empty_cache(self, mock_get_cache, client, tmp_path):
        """Vocabulaire jamais synchronisé : des comptes à zéro, pas une erreur."""
        mock_get_cache.return_value = NotionCache(cache_dir=tmp_path / "notion_cache")
        
        response = client.get("/api/vocabulary/stats")
        
        assert response.status_code == 200
        assert response.json() == {
            "total": 0, "by_popularité": {}, "last_sync": None,
            "guides_last_sync": None, "token_configured": False,
        }

    @patch('services.vocabulary_service.get_notion_cache')
    @patch('api.routers.vocabulary.get_notion_cache')
    def test_last_sync_is_read_back_from_the_server(
        self, router_cache, service_cache, client, tmp_path
    ):
        """La date d'une synchronisation reste après rechargement de la page."""
        router_cache.return_value = service_cache.return_value = NotionCache(tmp_path / "cache")
        notion = MagicMock(spec=NotionImportService, token_configured=True)
        notion.sync_vocabulary = AsyncMock(return_value=[])
        app.dependency_overrides[get_notion_import_service] = lambda: notion
        try:
            synced = client.post("/api/vocabulary/sync").json()
            stats = client.get("/api/vocabulary/stats").json()
        finally:
            app.dependency_overrides.pop(get_notion_import_service)

        assert synced["last_sync"] is not None
        assert (stats["last_sync"], stats["token_configured"]) == (synced["last_sync"], True)
    
    def test_sync_vocabulary(self, client):
        """Test POST /api/vocabulary/sync."""
        response = client.post("/api/vocabulary/sync")
        
        assert response.status_code == 200
        data = response.json()
        assert "success" in data
        # La sync peut réussir si l'API Notion est disponible
        assert isinstance(data["success"], bool)
        if data["success"]:
            assert "terms_count" in data
            assert data["terms_count"] > 0
        else:
            assert "error" in data


class TestNarrativeGuidesEndpoints:
    """Tests pour les endpoints des guides narratifs."""
    
    def test_sync_narrative_guides(self, client):
        """Test POST /api/narrative-guides/sync."""
        response = client.post("/api/narrative-guides/sync")
        
        assert response.status_code == 200
        data = response.json()
        assert "success" in data
        # La sync peut réussir si l'API Notion est disponible
        assert isinstance(data["success"], bool)
        if data["success"]:
            assert "dialogue_guide_length" in data
            assert "narrative_guide_length" in data
        else:
            assert "error" in data

