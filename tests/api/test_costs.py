"""Tests pour les endpoints de cost governance."""
from pathlib import Path
from typing import Iterator

import pytest
from fastapi.testclient import TestClient
from constants import Defaults
from services.cost_governance_service import CostGovernanceService
from services.repositories.cost_budget_repository import FileCostBudgetRepository
from services.repositories.sqlite import DatabaseConnection, TeamSettingsRepository
from api.main import app
from api.dependencies import get_cost_budget_repository, get_cost_governance_service
from tests.api.guest_support import Site

BUDGET = "/api/v1/costs/budget"
TEAM_QUOTA = "/api/v1/costs/team-quota"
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
        # Budget par défaut (pas de budget configuré) — aligné sur Defaults.DEFAULT_MONTHLY_LLM_QUOTA_EUR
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
def budgets(
    site: Site, temp_budget_file: Path, isolated_app_database: DatabaseConnection
) -> Iterator[CostGovernanceService]:
    """Budgets vides, lus et écrits par le site."""
    service = CostGovernanceService(
        FileCostBudgetRepository(storage_file=str(temp_budget_file)),
        TeamSettingsRepository(isolated_app_database),
    )
    app.dependency_overrides[get_cost_governance_service] = lambda: service
    yield service
    app.dependency_overrides.pop(get_cost_governance_service, None)


def test_only_the_administrator_changes_a_quota(site: Site, budgets: CostGovernanceService) -> None:
    """Un auteur lit son plafond ; il ne change ni le sien ni celui d'un autre."""
    for body in ({"quota": 500.0}, {"quota": 500.0, "username": "voisin"}):
        assert site.ask("autrice", "PUT", BUDGET, json=body).status_code == 403
        assert site.ask("invite", "PUT", BUDGET, json=body).status_code == 403
    assert site.ask("autrice", "GET", f"{BUDGET}s").status_code == 403
    assert site.ask("autrice", "GET", BUDGET).json()["quota"] == Defaults.DEFAULT_MONTHLY_LLM_QUOTA_EUR


def test_administrator_sets_the_quota_of_one_account(site: Site, budgets: CostGovernanceService) -> None:
    """Le plafond posé est celui que la dépense de ce compte rencontre, et de lui seul."""
    budgets.update_budget("autrice", 3.0)

    changed = site.ask("admin", "PUT", BUDGET, json={"quota": 4.0, "username": "Autrice"})

    assert changed.json() == {
        "quota": 4.0, "amount": pytest.approx(2.802), "percentage": pytest.approx(70.05),
        "remaining": pytest.approx(1.198),
        "own_quota": True, "team_quota": Defaults.DEFAULT_MONTHLY_LLM_QUOTA_EUR,
    }
    assert site.ask("autrice", "GET", BUDGET).json()["quota"] == 4.0
    assert budgets.check_budget("autrice", 2.0)["allowed"] is False
    default = Defaults.DEFAULT_MONTHLY_LLM_QUOTA_EUR
    quotas = {row["username"]: row["quota"] for row in site.ask("admin", "GET", f"{BUDGET}s").json()}
    assert quotas == {"admin": default, "autrice": 4.0, "voisin": default}


def test_team_quota_is_changed_by_the_administrator_only(site: Site, budgets: CostGovernanceService) -> None:
    """Le quota commun vaut aussitôt pour qui n'a pas le sien, qui se retire avec ``null``."""
    for account in ("autrice", "invite"):
        assert site.ask(account, "PUT", TEAM_QUOTA, json={"quota": 500.0}).status_code == 403
    assert site.ask("admin", "PUT", TEAM_QUOTA, json={"quota": -1}).status_code == 422
    site.ask("admin", "PUT", BUDGET, json={"quota": 4.0, "username": "autrice"})

    changed = site.ask("admin", "PUT", TEAM_QUOTA, json={"quota": 40.0}).json()

    assert (changed["quota"], changed["own_quota"], changed["team_quota"]) == (40.0, False, 40.0)
    quotas = {row["username"]: row["quota"] for row in site.ask("admin", "GET", f"{BUDGET}s").json()}
    assert quotas == {"admin": 40.0, "autrice": 4.0, "voisin": 40.0}

    given_back = site.ask("admin", "PUT", BUDGET, json={"quota": None, "username": "autrice"}).json()
    assert (given_back["quota"], given_back["own_quota"]) == (40.0, False)


def test_every_budget_check_reads_the_team_quota(isolated_app_database: DatabaseConnection) -> None:
    """Service injecté dans les routes et service de la discussion : même quota commun."""
    TeamSettingsRepository(isolated_app_database).set_monthly_quota(33.0)
    container = app.state.container
    injected = get_cost_governance_service(
        get_cost_budget_repository(), container.get_team_settings_repository()
    )
    discussion = container.get_ai_conversation_service()._cost_governance

    assert (injected.get_team_quota(), discussion.get_team_quota()) == (33.0, 33.0)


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
