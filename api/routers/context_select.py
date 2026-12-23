"""Router contexte GDD — sélection automatique du contexte à partir de la consigne de l'auteur.

``POST /select-context`` : le modèle économique choisit les fiches, puis le contexte est construit
avec elles. Rien n'est écrit : ni dialogue, ni sélection. Invité refusé (403), budget contrôlé avant
tout appel (429) ; un échec du modèle rend le contexte des seules fiches imposées, en 200.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Annotated

from fastapi import APIRouter, Depends, status

from api.dependencies import (
    get_context_builder,
    get_cost_governance_service,
    get_gdd_system_pages,
    get_llm_pricing_service,
    get_request_id,
    get_rlm_context_selector,
)
from api.exceptions import APIException, InternalServerException, ValidationException
from api.middleware.billable_user_context import get_billable_user_id
from api.routers.auth import get_current_user
from api.routers.graph_rewrite import _reject_guest_user
from api.schemas.context import SelectContextRequest, SelectContextResponse
from constants import ModelNames
from core.context.context_builder import ContextBuilder
from services.cost_governance_service import CostGovernanceService
from services.gdd_system_pages import GddSystemPagesReader
from services.llm_pricing_service import LLMPricingService
from services.rlm_context_selector import ImposedAndExcludedError, RLMContextSelector
from services.selected_context_service import select_and_render_context

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])

_OUTPUT_SHARE = 0.1
"""Part de la sortie dans les tokens d'une exploration, le reste étant de l'entrée."""


def _cost_ceiling(pricing_service: LLMPricingService) -> float:
    """Coût en dollars d'une exploration qui irait au bout de son plafond de tokens."""
    ceiling = RLMContextSelector.MAX_EXPLORATION_TOKENS
    completion_tokens = int(ceiling * _OUTPUT_SHARE)
    return float(
        pricing_service.calculate_cost(
            model_name=ModelNames.ECONOMY,
            prompt_tokens=ceiling - completion_tokens,
            completion_tokens=completion_tokens,
            service_tier=RLMContextSelector.SERVICE_TIER,
        )
    )


@router.post("/select-context", response_model=SelectContextResponse, status_code=status.HTTP_200_OK)
async def select_context(
    _current_user: Annotated[dict[str, object], Depends(_reject_guest_user)],
    body: SelectContextRequest,
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    system_pages: Annotated[GddSystemPagesReader, Depends(get_gdd_system_pages)],
    selector: Annotated[RLMContextSelector, Depends(get_rlm_context_selector)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SelectContextResponse:
    """Choisit les fiches du GDD utiles à la consigne et construit le contexte avec elles."""
    # Hors du pré-filtre du middleware, dont le forfait est au prix du modèle par défaut.
    estimated_cost = _cost_ceiling(pricing_service)
    budget = await asyncio.to_thread(
        cost_service.check_budget, user_id=get_billable_user_id(), estimated_cost=estimated_cost
    )
    if not budget["allowed"]:
        raise APIException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="QUOTA_EXCEEDED",
            message=budget.get("warning", "Monthly quota reached"),
            details={"percentage": budget["percentage"], "estimated_cost": estimated_cost},
            request_id=request_id,
        )
    try:
        response = await select_and_render_context(body, selector, context_builder, system_pages)
    except ImposedAndExcludedError as exc:
        raise ValidationException(message=str(exc), details={"hints": str(exc)}, request_id=request_id) from exc
    except Exception as exc:
        logger.exception("select-context en échec (request_id=%s)", request_id)
        raise InternalServerException(
            message="Le contexte n'a pas pu être construit.", request_id=request_id
        ) from exc
    trace = response.trace
    logger.info(
        "select-context : %d fiche(s), %d tokens de contexte, %d tour(s), %d tokens d'exploration, repli %s (request_id=%s)",
        sum(len(group) for group in response.selected_elements.values()),
        trace.context_tokens,
        trace.turns,
        trace.exploration_tokens,
        trace.fallback_reason,
        request_id,
    )
    return response
