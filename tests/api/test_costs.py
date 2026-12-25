"""Tests pour les endpoints de cost governance."""
import pytest
from fastapi.testclient import TestClient
from services.cost_governance_service import CostGovernanceService
from services.repositories.cost_budget_repository import FileCostBudgetRepository
from api.main import app
from api.dependencies import get_cost_governance_service


@pytest.fixture
def client():
    """Crée un client de test FastAPI."""
    return TestClient(app)


@pytest.fixture
def temp_budget_file(tmp_path):
    """Crée un fichier de budget temporaire."""
    return tmp_path / "cost_budgets.json"


def test_get_budget(client, temp_budget_file):
    """Teste l'endpoint GET /api/v1/costs/budget."""
    # Créer un repository temporaire
    repository = FileCostBudgetRepository(storage_file=str(temp_budget_file))
    cost_service = CostGovernanceService(repository=repository)
    
    # Override la dépendance FastAPI
    app.dependency_overrides[get_cost_governance_service] = lambda: cost_service
    
    try:
        # Faire la requête
        response = client.get("/api/v1/costs/budget")
        
        assert response.status_code == 200
        data = response.json()
        assert "quota" in data
        assert "amount" in data
        assert "percentage" in data
        assert "remaining" in data
        # Budget par défaut (pas de budget configuré) — aligné sur Defaults.DEFAULT_MONTHLY_LLM_QUOTA_USD
        assert data["quota"] == 10.0
        assert data["amount"] == 0.0
    finally:
        # Nettoyer l'override
        app.dependency_overrides.pop(get_cost_governance_service, None)


def test_update_budget(client, temp_budget_file):
    """Teste l'endpoint PUT /api/v1/costs/budget."""
    # Créer un repository temporaire
    repository = FileCostBudgetRepository(storage_file=str(temp_budget_file))
    cost_service = CostGovernanceService(repository=repository)
    
    # Override la dépendance FastAPI
    app.dependency_overrides[get_cost_governance_service] = lambda: cost_service
    
    try:
        # Mettre à jour le quota
        response = client.put(
            "/api/v1/costs/budget",
            json={"quota": 100.0}
        )
        
        assert response.status_code == 200
        data = response.json()
        assert data["quota"] == 100.0
        assert data["amount"] == 0.0  # Pas encore de dépenses
        assert data["percentage"] == 0.0
        
        # Vérifier que le budget a été sauvegardé
        get_response = client.get("/api/v1/costs/budget")
        assert get_response.status_code == 200
        assert get_response.json()["quota"] == 100.0
    finally:
        # Nettoyer l'override
        app.dependency_overrides.pop(get_cost_governance_service, None)
