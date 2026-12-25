"""Tests unitaires pour les endpoints /api/v1/mechanics/flags."""
import pytest
from fastapi.testclient import TestClient
from unittest.mock import MagicMock
from api.main import app


@pytest.fixture
def mock_flag_service():
    """Mock du FlagCatalogService pour tests unitaires."""
    mock_service = MagicMock()
    
    # Mock des définitions de test
    mock_definitions = [
        {
            "id": "PLAYER_KILLED_BOSS",
            "type": "bool",
            "category": "Event",
            "label": "Player killed boss",
            "description": "Player has defeated the final boss",
            "defaultValue": "false",
            "tags": ["quest", "main"],
            "isFavorite": True
        },
        {
            "id": "CURRENT_EFFORT",
            "type": "int",
            "category": "Stat",
            "label": "Current Effort",
            "description": "Current Effort stat",
            "defaultValue": "5",
            "tags": ["stat"],
            "isFavorite": True
        },
        {
            "id": "MINOR_FLAG",
            "type": "bool",
            "category": "Item",
            "label": "Minor Flag",
            "description": "A minor flag",
            "defaultValue": "false",
            "tags": ["item"],
            "isFavorite": False
        }
    ]
    
    mock_service.search = MagicMock(return_value=mock_definitions)
    mock_service.load_definitions = MagicMock(return_value=mock_definitions)
    
    return mock_service


@pytest.fixture
def client(mock_flag_service):
    """Fixture pour créer un client de test avec mocks."""
    from api.routers.mechanics_flags import get_flag_catalog_service
    
    # Override la dépendance
    app.dependency_overrides[get_flag_catalog_service] = lambda: mock_flag_service
    
    yield TestClient(app)
    
    # Nettoyer après le test
    app.dependency_overrides.clear()


def test_list_flags_success(client, mock_flag_service):
    """Test de la liste des flags sans filtre."""
    response = client.get("/api/v1/mechanics/flags")
    
    assert response.status_code == 200
    data = response.json()
    assert "flags" in data
    assert "total" in data
    assert data["total"] == 3
    assert len(data["flags"]) == 3
    
    # Vérifier la structure d'un flag
    flag = data["flags"][0]
    assert "id" in flag
    assert "type" in flag
    assert "category" in flag
    assert "label" in flag


def test_list_flags_with_query(client, mock_flag_service):
    """Test de la liste avec recherche textuelle."""
    # Configurer le mock pour retourner un résultat filtré
    mock_flag_service.search = MagicMock(return_value=[
        {
            "id": "PLAYER_KILLED_BOSS",
            "type": "bool",
            "category": "Event",
            "label": "Player killed boss",
            "description": "Player has defeated the final boss",
            "defaultValue": "false",
            "tags": ["quest", "main"],
            "isFavorite": True
        }
    ])
    
    response = client.get("/api/v1/mechanics/flags?q=boss")
    
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 1
    
    # Vérifier que search a été appelé avec les bons paramètres
    mock_flag_service.search.assert_called_once_with(
        query="boss",
        category=None,
        favorites_only=False,
        semantic_type=None,
        scope=None,
    )


def test_list_flags_with_category(client, mock_flag_service):
    """Test de la liste avec filtre par catégorie."""
    mock_flag_service.search = MagicMock(return_value=[
        {
            "id": "CURRENT_EFFORT",
            "type": "int",
            "category": "Stat",
            "label": "Current Effort",
            "description": "Current Effort stat",
            "defaultValue": "5",
            "tags": ["stat"],
            "isFavorite": True
        }
    ])
    
    response = client.get("/api/v1/mechanics/flags?category=Stat")
    
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 1
    
    mock_flag_service.search.assert_called_once_with(
        query=None,
        category="Stat",
        favorites_only=False,
        semantic_type=None,
        scope=None,
    )


def test_list_flags_favorites_only(client, mock_flag_service):
    """Test de la liste avec filtre favoris."""
    mock_flag_service.search = MagicMock(return_value=[
        {
            "id": "PLAYER_KILLED_BOSS",
            "type": "bool",
            "category": "Event",
            "label": "Player killed boss",
            "description": "Player has defeated the final boss",
            "defaultValue": "false",
            "tags": ["quest", "main"],
            "isFavorite": True
        },
        {
            "id": "CURRENT_EFFORT",
            "type": "int",
            "category": "Stat",
            "label": "Current Effort",
            "description": "Current Effort stat",
            "defaultValue": "5",
            "tags": ["stat"],
            "isFavorite": True
        }
    ])
    
    response = client.get("/api/v1/mechanics/flags?favorites_only=true")
    
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 2
    
    mock_flag_service.search.assert_called_once_with(
        query=None,
        category=None,
        favorites_only=True,
        semantic_type=None,
        scope=None,
    )
