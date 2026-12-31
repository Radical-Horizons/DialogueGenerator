"""Router pour les endpoints de cost governance."""
import logging
from typing import Annotated, Dict, Any

from fastapi import APIRouter, Depends, Request, status

from api.authz import require_admin_user
from api.routers.auth import get_current_user

from api.dependencies import get_auth_service, get_cost_governance_service, get_request_id
from api.exceptions import InternalServerException, NotFoundException
from api.schemas.costs import (
    AccountBudgetResponse,
    BudgetResponse,
    UpdateBudgetRequest,
    UpdateTeamQuotaRequest,
)
from api.services.auth_service import AuthService
from services.cost_governance_service import CostGovernanceService

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


def _billable_scope_id(user: Dict[str, Any]) -> str:
    """Identifiant stable pour quota / agrégation (username ou id)."""
    return str(user.get("username") or user.get("id") or "default_user")


@router.get(
    "/budget",
    response_model=BudgetResponse,
    status_code=status.HTTP_200_OK
)
def get_budget(
    current_user: Annotated[dict, Depends(get_current_user)],
    request: Request,
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> BudgetResponse:
    """Récupère le budget actuel (quota, amount, percentage).
    
    Args:
        request: La requête HTTP.
        cost_service: Service de cost governance injecté.
        request_id: ID de la requête.
        
    Returns:
        Statut du budget actuel.
        
    Raises:
        InternalServerException: Si la récupération échoue.
    """
    try:
        uid = _billable_scope_id(current_user)
        return BudgetResponse(**cost_service.get_budget_status(user_id=uid))
    except Exception as e:
        logger.error(f"Erreur lors de la récupération du budget: {e}", exc_info=True)
        raise InternalServerException(
            message="Erreur lors de la récupération du budget",
            request_id=request_id
        )


@router.get("/budgets", response_model=list[AccountBudgetResponse])
def list_budgets(
    _admin_user: Annotated[dict[str, object], Depends(require_admin_user)],
    auth_service: Annotated[AuthService, Depends(get_auth_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
) -> list[AccountBudgetResponse]:
    """Budget du mois de chaque compte actif, réservé à l'administrateur."""
    return [
        AccountBudgetResponse(
            username=user["username"], **cost_service.get_budget_status(user["username"])
        )
        for user in auth_service.list_users()
        if user["is_active"]
    ]


@router.put("/team-quota", response_model=BudgetResponse)
def update_team_quota(
    admin_user: Annotated[dict[str, object], Depends(require_admin_user)],
    team_request: UpdateTeamQuotaRequest,
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
) -> BudgetResponse:
    """Change le quota des comptes sans quota propre ; rend le budget de l'administrateur."""
    cost_service.update_team_quota(team_request.quota)
    return BudgetResponse(**cost_service.get_budget_status(_billable_scope_id(admin_user)))


@router.put(
    "/budget",
    response_model=BudgetResponse,
    status_code=status.HTTP_200_OK
)
def update_budget(
    admin_user: Annotated[dict[str, object], Depends(require_admin_user)],
    budget_request: UpdateBudgetRequest,
    auth_service: Annotated[AuthService, Depends(get_auth_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> BudgetResponse:
    """Change le quota mensuel d'un compte, réservé à l'administrateur.

    Args:
        admin_user: Administrateur à l'origine du changement.
        budget_request: Nouveau quota (null : suivre l'équipe), et le compte visé (l'administrateur
            lui-même si absent).
        auth_service: Comptes de l'application.
        cost_service: Service de cost governance injecté.
        request_id: ID de la requête.

    Returns:
        Statut du budget mis à jour.

    Raises:
        NotFoundException: Aucun compte actif ne porte ce nom.
        InternalServerException: Si la mise à jour échoue.
    """
    uid = _billable_scope_id(admin_user)
    if budget_request.username is not None:
        account = auth_service.get_user_by_username(budget_request.username)
        if account is None:
            raise NotFoundException(
                resource_type="Compte",
                resource_id=budget_request.username,
                request_id=request_id,
            )
        uid = str(account["username"])
    try:
        cost_service.update_quota(user_id=uid, new_quota=budget_request.quota)
        return BudgetResponse(**cost_service.get_budget_status(user_id=uid))
    except Exception as e:
        logger.error(f"Erreur lors de la mise à jour du budget: {e}", exc_info=True)
        raise InternalServerException(
            message="Erreur lors de la mise à jour du budget",
            request_id=request_id
        )
