"""Tests pour les endpoints de cost governance."""
from pathlib import Path
from typing import Iterator

import pytest
from fastapi.testclient import TestClient
from constants import Defaults
from services.cost_governance_service import CostGovernanceService
from services.repositories.cost_budget_repository import FileCostBudgetRepository
from api.main import app
from api.dependencies import get_cost_governance_service
from tests.api.guest_support import Site

BUDGET = "/api/v1/costs/budget"
USERS = "/api/v1/users"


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


@pytest.fixture
def budgets(site: Site, temp_budget_file: Path) -> Iterator[CostGovernanceService]:
    """Budgets vides, lus et écrits par le site."""
    service = CostGovernanceService(FileCostBudgetRepository(storage_file=str(temp_budget_file)))
    app.dependency_overrides[get_cost_governance_service] = lambda: service
    yield service
    app.dependency_overrides.pop(get_cost_governance_service, None)


def test_only_the_administrator_changes_a_quota(site: Site, budgets: CostGovernanceService) -> None:
    """Un auteur lit son plafond ; il ne change ni le sien ni celui d'un autre."""
    for body in ({"quota": 500.0}, {"quota": 500.0, "username": "voisin"}):
        assert site.ask("autrice", "PUT", BUDGET, json=body).status_code == 403
        assert site.ask("invite", "PUT", BUDGET, json=body).status_code == 403
    assert site.ask("autrice", "GET", f"{BUDGET}s").status_code == 403
    assert site.ask("autrice", "GET", BUDGET).json()["quota"] == Defaults.DEFAULT_MONTHLY_LLM_QUOTA_USD


def test_administrator_sets_the_quota_of_one_account(site: Site, budgets: CostGovernanceService) -> None:
    """Le plafond posé est celui que la dépense de ce compte rencontre, et de lui seul."""
    budgets.update_budget("autrice", 3.0)

    changed = site.ask("admin", "PUT", BUDGET, json={"quota": 4.0, "username": "Autrice"})

    assert changed.json() == {"quota": 4.0, "amount": 3.0, "percentage": 75.0, "remaining": 1.0}
    assert site.ask("autrice", "GET", BUDGET).json()["quota"] == 4.0
    assert budgets.check_budget("autrice", 2.0)["allowed"] is False
    default = Defaults.DEFAULT_MONTHLY_LLM_QUOTA_USD
    quotas = {row["username"]: row["quota"] for row in site.ask("admin", "GET", f"{BUDGET}s").json()}
    assert quotas == {"admin": default, "autrice": 4.0, "voisin": default}


def test_unknown_or_inactive_account_has_no_quota(site: Site, budgets: CostGovernanceService) -> None:
    """Un nom inconnu ne crée pas de budget ; un compte désactivé sort de la liste."""
    voisin = next(u for u in site.ask("admin", "GET", USERS).json() if u["username"] == "voisin")
    assert site.ask("admin", "PATCH", f"{USERS}/{voisin['id']}", json={"is_active": False}).status_code == 200

    for username in ("personne", "voisin"):
        body = {"quota": 4.0, "username": username}
        assert site.ask("admin", "PUT", BUDGET, json=body).status_code == 404
        assert budgets.repository.get_stored_budget(username) is None
    listed = [row["username"] for row in site.ask("admin", "GET", f"{BUDGET}s").json()]
    assert listed == ["admin", "autrice"]
