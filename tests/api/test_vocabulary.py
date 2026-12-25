"""Tests pour les endpoints API du vocabulaire."""
import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch
from api.main import app
from api.utils.notion_cache import NotionCache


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
    cache.set("vocabulary", sample_vocabulary_data)
    return cache


class TestVocabularyEndpoints:
    """Tests pour les endpoints du vocabulaire."""
    
    @patch('services.vocabulary_service.get_notion_cache')
    def test_get_vocabulary_stats(self, mock_get_cache, client, mock_cache):
        """Test GET /api/vocabulary/stats."""
        mock_get_cache.return_value = mock_cache
        
        response = client.get("/api/vocabulary/stats")
        
        assert response.status_code == 200
        assert response.json() == {
            "total": 2,
            "by_popularité": {"Mondialement": 1, "Régionalement": 1},
        }
    
    @patch('services.vocabulary_service.get_notion_cache')
    def test_get_vocabulary_stats_empty_cache(self, mock_get_cache, client, tmp_path):
        """Vocabulaire jamais synchronisé : des comptes à zéro, pas une erreur."""
        mock_get_cache.return_value = NotionCache(cache_dir=tmp_path / "notion_cache")
        
        response = client.get("/api/vocabulary/stats")
        
        assert response.status_code == 200
        assert response.json() == {"total": 0, "by_popularité": {}}
    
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

