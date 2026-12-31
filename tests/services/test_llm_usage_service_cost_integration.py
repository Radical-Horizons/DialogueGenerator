"""Tests d'intégration pour vérifier que LLMUsageService met à jour le budget."""
from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock

import pytest
from services.llm_cost_estimation import USD_TO_EUR_RATE
from services.llm_usage_action import usage_action
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.cost_governance_service import CostGovernanceService
from services.repositories.cost_budget_repository import FileCostBudgetRepository


@pytest.fixture
def temp_budget_file(tmp_path):
    """Crée un fichier de budget temporaire."""
    return tmp_path / "cost_budgets.json"


@pytest.fixture
def temp_usage_dir(tmp_path):
    """Crée un dossier d'usage temporaire."""
    return tmp_path / "llm_usage"


def test_track_usage_updates_budget(temp_budget_file, temp_usage_dir):
    """Teste que track_usage met à jour le budget automatiquement."""
    # Créer les repositories
    usage_repository = FileLLMUsageRepository(storage_dir=str(temp_usage_dir))
    budget_repository = FileCostBudgetRepository(storage_file=str(temp_budget_file))
    
    # Créer les services
    cost_service = CostGovernanceService(repository=budget_repository)
    usage_service = LLMUsageService(
        repository=usage_repository,
        cost_governance_service=cost_service
    )
    
    # Configurer un budget initial (0€ dépensés sur 100€)
    cost_service.update_quota("default_user", 100.0)
    
    # Vérifier le budget initial
    initial_status = cost_service.get_budget_status("default_user")
    assert initial_status["amount"] == 0.0
    assert initial_status["quota"] == 100.0
    
    # Enregistrer un usage LLM
    usage_service.track_usage(
        request_id="req_test_1",
        model_name="gpt-5.6-luna",
        prompt_tokens=1000,
        completion_tokens=500,
        total_tokens=1500,
        duration_ms=2500,
        success=True,
        endpoint="test/endpoint",
        k_variants=1
    )
    
    # Vérifier que le budget a été mis à jour
    updated_status = cost_service.get_budget_status("default_user")
    assert updated_status["amount"] > 0.0  # Le montant devrait être > 0
    assert updated_status["quota"] == 100.0  # Le quota ne change pas
    assert updated_status["percentage"] > 0.0  # Le pourcentage devrait être > 0


def test_track_usage_counts_billed_failure_in_budget(temp_budget_file, temp_usage_dir):
    """Un appel en échec mais facturé (réponse reçue puis inexploitable) compte dans le budget.

    Avant la PR #103, seul ``success=True`` mettait le budget à jour : une réponse tronquée,
    refusée ou mal formée était payée sans être comptée.
    """
    usage_repository = FileLLMUsageRepository(storage_dir=str(temp_usage_dir))
    budget_repository = FileCostBudgetRepository(storage_file=str(temp_budget_file))
    cost_service = CostGovernanceService(repository=budget_repository)
    usage_service = LLMUsageService(
        repository=usage_repository,
        cost_governance_service=cost_service
    )
    cost_service.update_quota("default_user", 100.0)
    initial_amount = cost_service.get_budget_status("default_user")["amount"]

    usage_service.track_usage(
        request_id="req_test_billed_fail",
        model_name="gpt-5.6-luna",
        prompt_tokens=1000,
        completion_tokens=200,
        total_tokens=1200,
        duration_ms=1000,
        success=False,
        endpoint="test/endpoint",
        k_variants=1,
        error_message="Réponse tronquée par l'API",
    )

    assert cost_service.get_budget_status("default_user")["amount"] > initial_amount


def test_track_usage_does_not_update_budget_on_unbilled_failure(temp_budget_file, temp_usage_dir):
    """Un échec sans aucun token (erreur API avant réponse) ne touche pas au budget."""
    # Créer les repositories
    usage_repository = FileLLMUsageRepository(storage_dir=str(temp_usage_dir))
    budget_repository = FileCostBudgetRepository(storage_file=str(temp_budget_file))
    
    # Créer les services
    cost_service = CostGovernanceService(repository=budget_repository)
    usage_service = LLMUsageService(
        repository=usage_repository,
        cost_governance_service=cost_service
    )
    
    # Configurer un budget initial
    cost_service.update_quota("default_user", 100.0)
    
    # Vérifier le budget initial
    initial_status = cost_service.get_budget_status("default_user")
    initial_amount = initial_status["amount"]
    
    # Enregistrer un usage LLM en échec
    usage_service.track_usage(
        request_id="req_test_fail",
        model_name="gpt-5.6-luna",
        prompt_tokens=0,
        completion_tokens=0,
        total_tokens=0,
        duration_ms=1000,
        success=False,  # Échec
        endpoint="test/endpoint",
        k_variants=1,
        error_message="API Error"
    )

    # Vérifier que le budget n'a PAS été mis à jour (rien n'a été facturé)
    updated_status = cost_service.get_budget_status("default_user")
    assert updated_status["amount"] == initial_amount  # Le montant ne devrait pas changer


def test_track_usage_with_prompt_response_then_get_by_dialogue_node(temp_usage_dir):
    """Story 1.15: après track_usage avec prompt/response/dialogue_id/node_id, get_by_dialogue_and_node retourne le record avec prompt et response."""
    usage_repository = FileLLMUsageRepository(storage_dir=str(temp_usage_dir))
    usage_service = LLMUsageService(repository=usage_repository)
    usage_service.track_usage(
        request_id="req_int_1",
        model_name="gpt-5.6-luna",
        prompt_tokens=100,
        completion_tokens=50,
        total_tokens=150,
        duration_ms=200,
        success=True,
        endpoint="generate-node",
        k_variants=1,
        dialogue_id="Dialogue_Test",
        node_id="NODE_CHOICE_0",
        prompt="System: You are a writer.\n\nUser: Continue the dialogue.",
        response='{"node": {"id": "NODE_CHOICE_0", "line": "Hello."}}',
    )
    found = usage_repository.get_by_dialogue_and_node("Dialogue_Test", "NODE_CHOICE_0")
    assert found is not None
    assert found.prompt == "System: You are a writer.\n\nUser: Continue the dialogue."
    assert found.response == '{"node": {"id": "NODE_CHOICE_0", "line": "Hello."}}'


# Jeu mêlé : (type d'action, tokens d'entrée, tokens de sortie, réussi, arrêté par l'auteur).
_MIXED_CALLS = [
    ("continuation", 12_000, 700, True, False),
    ("lot", 11_000, 650, True, False),
    ("lot", 11_500, 0, False, False),
    ("lot", 11_200, 640, True, False),
    ("continuation", 12_300, 210, False, True),
    ("variant", 0, 0, False, True),
    ("variant", 12_100, 900, False, False),
]


def _spend(tmp_path, *, with_new_fields):
    """Inscrit le jeu mêlé, avec ou sans type d'action ni cause d'arrêt ; rend budget et relevé."""
    root = tmp_path / ("apres" if with_new_fields else "avant")
    pricing = MagicMock()
    pricing.calculate_cost.side_effect = lambda **call: (call["prompt_tokens"] + 6 * call["completion_tokens"]) / 1e6
    budget = CostGovernanceService(FileCostBudgetRepository(storage_file=str(root / "cost_budgets.json")))
    usage = LLMUsageService(
        FileLLMUsageRepository(storage_dir=str(root / "usage")), pricing, cost_governance_service=budget
    )
    budget.update_quota("default_user", 0.1 * USD_TO_EUR_RATE)
    for action, prompt, completion, success, interrupted in _MIXED_CALLS:
        call = {
            "request_id": "r",
            "model_name": "modele",
            "prompt_tokens": prompt,
            "completion_tokens": completion,
            "total_tokens": prompt + completion,
            "duration_ms": 1000,
            "success": success,
            "endpoint": "unknown",
        }
        if with_new_fields:
            with usage_action(action):
                usage.track_usage(**call, interrupted=interrupted)
        else:
            usage.track_usage(**call)
    today = datetime.now(UTC).date()
    billed = usage.repository.get_cost_lines(today - timedelta(days=1), today)
    assert {line.billable_user_id for line in billed} == {"default_user"}
    return budget, billed


def test_budget_ignores_action_and_interruption(tmp_path):
    """Budget, total du mois et refus de dépense : mêmes valeurs avec et sans les champs de la story 13.1."""
    before, billed_before = _spend(tmp_path, with_new_fields=False)
    after, billed_after = _spend(tmp_path, with_new_fields=True)

    assert {line.action for line in billed_before} == {None}
    assert {line.action for line in billed_after} == {"continuation", "lot", "variant"}
    assert sum(line.interrupted for line in billed_after) == 2

    # 70 100 tokens d'entrée et 3 100 de sortie, à 1 $ et 6 $ le million.
    for budget, billed in ((before, billed_before), (after, billed_after)):
        assert budget.get_budget_status("default_user")["amount"] == pytest.approx(0.0887 * USD_TO_EUR_RATE)
        assert sum(line.estimated_cost for line in billed) == pytest.approx(0.0887)
    for estimate, allowed in ((0.001, True), (0.0112, True), (0.0114, False), (1.0, False)):
        checks = [budget.check_budget("default_user", estimate) for budget in (before, after)]
        assert checks[0] == checks[1]
        assert checks[1]["allowed"] is allowed
