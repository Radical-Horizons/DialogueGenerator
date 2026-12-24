"""Router contexte GDD — sélection automatique du contexte à partir de la consigne de l'auteur.

``POST /select-context`` : le modèle économique choisit des passages du GDD, puis le contexte est
construit avec eux. Rien n'est écrit : ni dialogue, ni sélection. Invité refusé (403), comme un lecteur qui
nomme une scène qu'il ne peut pas éditer ; budget contrôlé avant
tout appel (429) ; un échec du modèle rend le contexte des seules fiches imposées, en 200.

``GET …/estimate`` donne le coût au plus ; ``POST …/{search_id}/cancel`` arrête une recherche que le
client a nommée : un appel parti va au bout, sa dépense est comptée et son résultat abandonné.

``POST …/status`` compare les fiches d'une scène au GDD chargé, sans modèle ; invité et lecteur compris.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Path, status

from api.dependencies import (
    get_context_builder,
    get_cost_governance_service,
    get_document_persistence_service,
    get_gdd_system_pages,
    get_llm_pricing_service,
    get_request_id,
    get_gdd_passage_selector,
)
from api.exceptions import APIException, InternalServerException, ValidationException
from api.middleware.billable_user_context import get_billable_user_id
from api.routers.auth import get_current_user
from api.routers.graph_rewrite import _reject_guest_user
from api.routers.graph_router_helpers import require_generation_rights
from api.schemas.context import (
    ChosenFichesStatusResponse,
    SelectContextEstimateResponse,
    SelectContextRequest,
    SelectContextResponse,
)
from api.schemas.context_selection import GddSearch
from constants import ModelNames
from core.context.context_builder import ContextBuilder
from services.context_search_stops import ContextSearchStops
from services.cost_governance_service import CostGovernanceService
from services.document_persistence_service import DocumentPersistenceService
from services.gdd_system_pages import GddSystemPagesReader
from services.llm_call_provenance import capture_llm_cost
from services.llm_cost_estimation import USD_TO_EUR_RATE
from services.llm_pricing_service import LLMPricingService
from services.gdd_passage_selector import GddPassageSelector, ImposedAndExcludedError
from services.scene_search_context import read_fiche_status
from services.selected_context_service import index_gdd, select_and_render_context

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])

_stops = ContextSearchStops()


def _cost_ceiling(pricing_service: LLMPricingService) -> float:
    """Coût en dollars d'une recherche qui irait au bout de ses plafonds de tokens."""
    return float(
        pricing_service.calculate_cost(
            model_name=ModelNames.ECONOMY,
            prompt_tokens=GddPassageSelector.MAX_INPUT_TOKENS,
            completion_tokens=GddPassageSelector.MAX_OUTPUT_TOKENS,
            service_tier=GddPassageSelector.SERVICE_TIER,
        )
    )


@router.get("/select-context/estimate", response_model=SelectContextEstimateResponse)
def estimate_select_context(
    _current_user: Annotated[dict[str, object], Depends(_reject_guest_user)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    system_pages: Annotated[GddSystemPagesReader, Depends(get_gdd_system_pages)],
    background_tasks: BackgroundTasks,
) -> SelectContextEstimateResponse:
    """Coût au plus d'une recherche, sans appel au modèle.

    Demandé à l'ouverture du tiroir Contexte : le GDD est indexé dans la foulée, pour que la
    recherche qui suit parte aussitôt.
    """
    background_tasks.add_task(index_gdd, context_builder, system_pages)
    return SelectContextEstimateResponse(max_cost_eur=round(_cost_ceiling(pricing_service) * USD_TO_EUR_RATE, 6))


@router.post("/select-context/status", response_model=ChosenFichesStatusResponse)
async def chosen_fiches_status(
    body: GddSearch,
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> ChosenFichesStatusResponse:
    """Fiches choisies ou gardées qui ont quitté le GDD, ou perdu toutes leurs sections ; aucun modèle."""
    try:
        status_of = await asyncio.to_thread(read_fiche_status, body, context_builder)
    except Exception as exc:
        logger.exception("select-context/status en échec (request_id=%s)", request_id)
        raise InternalServerException(message="Les fiches n'ont pas pu être vérifiées.", request_id=request_id) from exc
    return ChosenFichesStatusResponse(missing=status_of.missing, sections_gone=status_of.sections_gone)


@router.post("/select-context/{search_id}/cancel", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_select_context(
    _current_user: Annotated[dict[str, object], Depends(_reject_guest_user)],
    search_id: Annotated[str, Path(min_length=1, max_length=64)],
) -> None:
    """Arrête une recherche de l'auteur, même si elle n'est pas encore arrivée."""
    _stops.stop(get_billable_user_id(), search_id)


@router.post("/select-context", response_model=SelectContextResponse, status_code=status.HTTP_200_OK)
async def select_context(
    current_user: Annotated[dict[str, object], Depends(_reject_guest_user)],
    body: SelectContextRequest,
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    system_pages: Annotated[GddSystemPagesReader, Depends(get_gdd_system_pages)],
    selector: Annotated[GddPassageSelector, Depends(get_gdd_passage_selector)],
    persistence_service: Annotated[DocumentPersistenceService, Depends(get_document_persistence_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SelectContextResponse:
    """Choisit les fiches du GDD utiles à la consigne et construit le contexte avec elles."""
    await require_generation_rights(persistence_service, current_user, body.dialogue_id, request_id)
    owner = get_billable_user_id()
    # Hors du pré-filtre du middleware, dont le forfait est au prix du modèle par défaut.
    estimated_cost = _cost_ceiling(pricing_service)
    budget = await asyncio.to_thread(
        cost_service.check_budget, user_id=owner, estimated_cost=estimated_cost
    )
    if not budget["allowed"]:
        raise APIException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="QUOTA_EXCEEDED",
            message=budget.get("warning", "Monthly quota reached"),
            details={"percentage": budget["percentage"], "estimated_cost": estimated_cost},
            request_id=request_id,
        )
    search_id = body.search_id
    should_stop = None if search_id is None else lambda: _stops.is_stopped(owner, search_id)
    try:
        with capture_llm_cost() as costs:
            response = await select_and_render_context(body, selector, context_builder, system_pages, should_stop)
        response.cost_eur = round(sum(costs) * USD_TO_EUR_RATE, 6)
    except ImposedAndExcludedError as exc:
        raise ValidationException(message=str(exc), details={"hints": str(exc)}, request_id=request_id) from exc
    except Exception as exc:
        logger.exception("select-context en échec (request_id=%s)", request_id)
        raise InternalServerException(
            message="Le contexte n'a pas pu être construit.", request_id=request_id
        ) from exc
    finally:
        if search_id is not None:
            _stops.forget(owner, search_id)
    trace = response.trace
    logger.info(
        "select-context : %d fiche(s), %d tokens de contexte, %d passage(s) sur %d, %d + %d tokens, %d ms, repli %s (request_id=%s)",
        sum(len(group) for group in response.selected_elements.values()),
        trace.context_tokens,
        trace.passages,
        trace.candidates,
        trace.prompt_tokens,
        trace.completion_tokens,
        trace.duration_ms,
        trace.fallback_reason,
        request_id,
    )
    return response
