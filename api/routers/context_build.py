"""Router contexte GDD — optimisation de la sélection."""
import asyncio
import logging
from typing import Annotated
from fastapi import APIRouter, Depends, Request, status
from api.routers.auth import get_current_user
from api.schemas.dialogue import OptimizeContextRequest
from models.context_optimization import OptimizeContextResponse
from services.context_selection_optimizer import optimize_context_selection
from api.dependencies import get_context_builder, get_request_id
from api.exceptions import InternalServerException
from core.context.context_builder import ContextBuilder

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


@router.post(
    "/optimize",
    response_model=OptimizeContextResponse,
    status_code=status.HTTP_200_OK,
)
async def optimize_context(
    request_data: OptimizeContextRequest,
    request: Request,
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> OptimizeContextResponse:
    """Propose une sélection GDD réduite pour respecter le budget tokens (FR21).

    Args:
        request_data: Sélection, budget et règles d'optimisation.
        request: Requête HTTP.
        context_builder: ContextBuilder injecté.
        request_id: ID de corrélation.

    Returns:
        Sélection proposée, métriques et avertissements éventuels.
    """
    def _run() -> OptimizeContextResponse:
        """Corps synchrone déporté sur un thread (passe par ContextBuilder, bloquant)."""
        return optimize_context_selection(
            context_builder,
            initial_selection=request_data.context_selections,
            user_instructions=request_data.user_instructions,
            field_configs=request_data.chosen_fields(context_builder.context_config),
            organization_mode=request_data.organization_mode,
            budget_tokens=request_data.max_context_tokens,
            rules=request_data.optimization_rules,
        )

    try:
        return await asyncio.to_thread(_run)
    except Exception as e:
        logger.exception(
            "Erreur lors de l'optimisation de contexte (request_id: %s)", request_id
        )
        raise InternalServerException(
            message="Erreur lors de l'optimisation de contexte",
            details={"error": str(e)},
            request_id=request_id,
        ) from e
