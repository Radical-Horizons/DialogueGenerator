"""Tests pour le service de cost governance."""
import json
import threading

import pytest
from datetime import datetime
from unittest.mock import Mock
from constants import Defaults
from services.cost_governance_service import CostGovernanceService
from services.llm_cost_estimation import usd_to_eur
from services.repositories.cost_budget_repository import (
    FileCostBudgetRepository,
    ICostBudgetRepository,
)
from services.repositories.sqlite import TeamSettingsRepository


@pytest.fixture
def mock_budget_repository():
    """Crée un repository mock pour les budgets."""
    return Mock(spec=ICostBudgetRepository)


@pytest.fixture
def cost_governance_service(mock_budget_repository):
    """Crée un service de cost governance avec mock repository."""
    return CostGovernanceService(repository=mock_budget_repository)


def test_check_budget_allowed_under_90_percent(cost_governance_service, mock_budget_repository):
    """Teste check_budget quand budget < 90% (pas de warning)."""
    # Setup: budget actuel = 50€ sur 100€ (50%)
    current_month = datetime.now().strftime("%Y-%m")
    mock_budget_repository.get_stored_budget.return_value = {
        "month": current_month,
        "amount": 50.0,
        "quota": 100.0,
        "updated_at": datetime.now().isoformat()
    }
    
    result = cost_governance_service.check_budget(user_id="user_1", estimated_cost=10.0)
    
    assert result["allowed"] is True
    assert result["percentage"] == pytest.approx(60.0, rel=1e-2)  # (50+10)/100 = 60%
    assert result["warning"] is None


def test_check_budget_soft_warning_at_90_percent(cost_governance_service, mock_budget_repository):
    """Teste check_budget avec soft warning à 90%."""
    # Setup: budget actuel = 80€ sur 100€, coût estimé = 10€ → 90€ total (90%)
    current_month = datetime.now().strftime("%Y-%m")
    mock_budget_repository.get_stored_budget.return_value = {
        "month": current_month,
        "amount": 80.0,
        "quota": 100.0,
        "updated_at": datetime.now().isoformat()
    }
    
    result = cost_governance_service.check_budget(user_id="user_1", estimated_cost=10.0)
    
    assert result["allowed"] is True
    assert result["percentage"] == pytest.approx(90.0, rel=1e-2)  # (80+10)/100 = 90%
    assert result["warning"] is not None
    assert "Budget atteint" in result["warning"]
    assert "90" in result["warning"]  # Vérifie que le pourcentage est dans le message


def test_check_budget_hard_block_at_100_percent(cost_governance_service, mock_budget_repository):
    """Teste check_budget avec hard block à 100%."""
    # Setup: budget actuel = 90€ sur 100€, coût estimé = 10€ → 100€ total (100%)
    current_month = datetime.now().strftime("%Y-%m")
    mock_budget_repository.get_stored_budget.return_value = {
        "month": current_month,
        "amount": 90.0,
        "quota": 100.0,
        "updated_at": datetime.now().isoformat()
    }
    
    result = cost_governance_service.check_budget(user_id="user_1", estimated_cost=10.0)
    
    assert result["allowed"] is False
    assert result["percentage"] == pytest.approx(100.0, rel=1e-2)  # (90+10)/100 = 100%
    assert result["warning"] is not None


def test_check_budget_hard_block_over_100_percent(cost_governance_service, mock_budget_repository):
    """Teste check_budget avec hard block > 100%."""
    # Setup: budget actuel = 95€ sur 100€, coût estimé = 10€ → 105€ total (105%)
    current_month = datetime.now().strftime("%Y-%m")
    mock_budget_repository.get_stored_budget.return_value = {
        "month": current_month,
        "amount": 95.0,
        "quota": 100.0,
        "updated_at": datetime.now().isoformat()
    }
    
    result = cost_governance_service.check_budget(user_id="user_1", estimated_cost=10.0)
    
    assert result["allowed"] is False
    assert result["percentage"] == pytest.approx(105.0, rel=1e-2)  # (95+10)/100 = 105%


@pytest.fixture
def file_repository(tmp_path):
    """Vrai repository fichier : un mock rendait le budget d'un mois passé, pas lui."""
    return FileCostBudgetRepository(storage_file=str(tmp_path / "cost_budgets.json"))


@pytest.mark.parametrize(
    ("quota", "percentage"),
    [(100.0, 9.34), (0.0, 0.0)],
    ids=["quota-releve", "sans-plafond"],
)
def test_new_month_keeps_the_chosen_quota(file_repository, quota, percentage):
    """Au premier contrôle du mois, la dépense repart de zéro et le quota choisi reste.

    Avant, le quota retombait à 10 USD chaque mois, « sans plafond » (0) compris.
    """
    file_repository.set_quota("user_1", "2025-12", quota)
    file_repository.add_cost("user_1", "2025-12", 90.0)
    service = CostGovernanceService(repository=file_repository)

    result = service.check_budget(user_id="user_1", estimated_cost=10.0)
    status = service.get_budget_status("user_1")

    assert result["allowed"] is True
    assert result["percentage"] == pytest.approx(percentage)
    assert (status["quota"], status["amount"]) == (quota, 0.0)

    service.update_budget("user_1", 2.0)

    status = service.get_budget_status("user_1")
    assert (status["quota"], status["amount"]) == (quota, pytest.approx(usd_to_eur(2.0)))


def test_update_quota_in_a_new_month_forgets_last_month_spending(file_repository):
    """Changer son quota en début de mois ne ramène pas la dépense du mois passé."""
    file_repository.set_quota("user_1", "2025-12", 100.0)
    file_repository.add_cost("user_1", "2025-12", 90.0)
    service = CostGovernanceService(repository=file_repository)

    service.update_quota("user_1", 50.0)

    status = service.get_budget_status("user_1")
    assert (status["quota"], status["amount"]) == (50.0, 0.0)


def test_update_quota_keeps_costs_recorded_meanwhile(file_repository):
    """Une dépense inscrite depuis un autre fil pendant un changement de quota n'est pas effacée."""
    service = CostGovernanceService(repository=file_repository)
    service.update_quota("user_1", 10.0)
    spender = threading.Thread(
        target=lambda: [service.update_budget("user_1", 1.0) for _ in range(20)]
    )

    spender.start()
    quota = 10.0
    while spender.is_alive():
        quota += 1.0
        service.update_quota("user_1", quota)
    spender.join()

    status = service.get_budget_status("user_1")
    assert (status["quota"], status["amount"]) == (quota, pytest.approx(usd_to_eur(20.0)))


def test_account_without_budget_gets_the_default_quota(file_repository):
    """Un compte jamais vu suit le quota produit par défaut."""
    service = CostGovernanceService(repository=file_repository)

    assert service.check_budget(user_id="nouveau", estimated_cost=10.0)["allowed"] is True
    assert service.check_budget(user_id="nouveau", estimated_cost=11.0)["allowed"] is False
    assert service.get_budget_status("nouveau")["quota"] == Defaults.DEFAULT_MONTHLY_LLM_QUOTA_EUR


def test_team_quota_applies_at_once_to_accounts_without_their_own(
    file_repository, isolated_app_database, tmp_path
):
    """Le quota commun vaut dès son changement, dépense du mois comprise ; un quota propre l'emporte.

    « ancien » porte les 10 USD que sa première dépense avait écrits sans qu'on les choisisse.
    """
    month = datetime.now().strftime("%Y-%m")
    (tmp_path / "cost_budgets.json").write_text(
        json.dumps({"budgets": {"ancien": {"month": month, "amount": 10.5, "quota": 10.0}}}),
        encoding="utf-8",
    )
    service = CostGovernanceService(file_repository, TeamSettingsRepository(isolated_app_database))
    service.update_quota("choisi", 10.0)
    assert service.check_budget("ancien", 1.0)["allowed"] is False

    service.update_team_quota(50.0)

    assert service.check_budget("ancien", 1.0)["allowed"] is True
    quotas = {name: service.get_budget_status(name)["quota"] for name in ("ancien", "nouveau", "choisi")}
    assert quotas == {"ancien": 50.0, "nouveau": 50.0, "choisi": 10.0}

    service.update_quota("choisi", None)

    status = service.get_budget_status("choisi")
    assert (status["quota"], status["own_quota"], status["team_quota"]) == (50.0, False, 50.0)


def test_get_budget_status(cost_governance_service, mock_budget_repository):
    """Dépense facturée en dollars, comparée en euros au quota choisi en euros."""
    current_month = datetime.now().strftime("%Y-%m")
    mock_budget_repository.get_stored_budget.return_value = {
        "month": current_month,
        "amount": 75.0,
        "quota_eur": 100.0,
        "updated_at": datetime.now().isoformat()
    }
    
    status = cost_governance_service.get_budget_status(user_id="user_1")
    
    assert status["quota"] == 100.0
    assert status["amount"] == pytest.approx(70.05)
    assert status["percentage"] == pytest.approx(70.05)
    assert status["remaining"] == pytest.approx(29.95)


def test_spending_is_recorded_once(cost_governance_service, mock_budget_repository):
    """Une dépense part en une seule écriture atomique, sans relecture du budget."""
    mock_budget_repository.add_cost.return_value = 65.0

    cost_governance_service.update_budget(user_id="user_1", cost=15.0)

    mock_budget_repository.add_cost.assert_called_once_with(
        "user_1", datetime.now().strftime("%Y-%m"), 15.0
    )
    assert [call[0] for call in mock_budget_repository.method_calls] == ["add_cost"]


def test_spending_that_cannot_be_recorded_is_not_retried(cost_governance_service, mock_budget_repository):
    """Un échec d'écriture remonte : un second essai pourrait compter la dépense deux fois."""
    mock_budget_repository.add_cost.side_effect = OSError("disque plein")

    with pytest.raises(OSError, match="disque plein"):
        cost_governance_service.update_budget(user_id="user_1", cost=15.0)

    assert mock_budget_repository.add_cost.call_count == 1


def test_check_budget_quota_zero_means_unlimited(cost_governance_service, mock_budget_repository):
    """Quota 0 (ou absent) = pas de plafond : générations autorisées."""
    current_month = datetime.now().strftime("%Y-%m")
    mock_budget_repository.get_stored_budget.return_value = {
        "month": current_month,
        "amount": 0.0,
        "quota": 0.0,
        "updated_at": datetime.now().isoformat(),
    }

    result = cost_governance_service.check_budget(user_id="user_1", estimated_cost=50.0)

    assert result["allowed"] is True
    assert result["percentage"] == 0.0
    assert result["warning"] is None
