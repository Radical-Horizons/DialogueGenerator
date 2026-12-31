"""Router API — estimation de coût LLM et aperçu du prompt pour le graphe."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import threading
from dataclasses import asdict
from typing import Annotated, Optional

from cachetools import TTLCache
from fastapi import APIRouter, Depends, HTTPException, status

from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_request_id,
    get_token_estimation_service,
    require_non_guest,
)
from api.routers.auth import get_current_user
from models.context_selection import ContextSelection
from services.scene_search_context import merge_scene_search
from services.graph_prompt_preview import PreviewInput, split_prompt_sections
from services.graph_prompt_context import GraphPromptContextFactory
from api.exceptions import InternalServerException
from api.schemas.graph import (
    EstimateCostPerNodeBreakdown,
    EstimateCostRequest,
    EstimateCostResponse,
    PromptPreviewItem,
    PromptPreviewResponse,
    PromptPreviewSection,
)
from api.utils.graph_estimation import (
    GraphEstimatePrompt,
    build_request_prompt,
    count_request_calls,
    estimate_opening_tokens,
    request_tokens,
    resolve_model_and_provider,
)
from core.context.context_builder import ContextBuilder
from core.errors import AuthorFacingError
from services.configuration_service import ConfigurationService
from services.llm_cost_estimation import usd_to_eur
from services.llm_pricing_service import LLMPricingService
from services.opening_request import GenerateUnityDialogueRequest
from services.token_estimation_service import TokenEstimationService

logger = logging.getLogger(__name__)

# Provider alternatif de comparaison pour l'AC #3 (Mistral: -X% vs OpenAI).
_ALTERNATIVE_MODEL: dict[str, str] = {
    "openai": "mistral-small-latest",
    "mistral": "gpt-4o",
}


#: Derniers prompts construits : la barre d'état et le tiroir Contexte demandent le même au même moment.
#: Peu d'entrées, chacune porte le prompt entier.
_prompt_cache: TTLCache[str, GraphEstimatePrompt] = TTLCache(maxsize=16, ttl=60)
#: Tenu pendant la construction : la seconde demande attend le prompt de la première au lieu de le refaire.
_prompt_cache_lock = threading.Lock()

#: Réglages qui changent le coût, pas le prompt.
_COST_ONLY_FIELDS = {"reasoning_effort", "max_completion_tokens", "intent_notes"}


def _shared_prompt(
    request_data: EstimateCostRequest,
    model_id: str,
    *,
    prompt_context_factory: GraphPromptContextFactory,
    context_builder: ContextBuilder,
) -> GraphEstimatePrompt:
    """Prompt de cette requête, construit une fois par demande et par version du GDD (bloquant)."""
    request_key = request_data.model_dump_json(exclude=_COST_ONLY_FIELDS)
    with _prompt_cache_lock:
        key = hashlib.sha256(
            f"{context_builder.gdd_revision}|{model_id}|{request_key}".encode("utf-8")
        ).hexdigest()
        prompt = _prompt_cache.get(key)
        if prompt is None:
            prompt = build_request_prompt(
                request_data,
                model_id,
                prompt_context_factory=prompt_context_factory,
                context_builder=context_builder,
            )
            _prompt_cache[key] = prompt
    return prompt


router = APIRouter()


@router.post(
    "/estimate-cost",
    response_model=EstimateCostResponse,
    status_code=status.HTTP_200_OK,
)
async def estimate_cost(
    request_data: EstimateCostRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
    request_id: Annotated[str, Depends(get_request_id)],
) -> EstimateCostResponse:
    """Estime le coût LLM avant génération (pas d'appel LLM).

    Construit le prompt que ``generate-node`` enverrait (contexte GDD, catalogues,
    historique), estime les tokens et calcule le coût via TokenEstimationService +
    LLMPricingService.
    """
    try:
        model_id, provider = resolve_model_and_provider(request_data.llm_model_identifier)
        # Une demande sans rien à écrire reste annoncée au prix d'un nœud.
        batch_count = max(1, count_request_calls(request_data))

        def tokens_per_node() -> tuple[int, int]:
            prompt = _shared_prompt(
                request_data,
                model_id,
                prompt_context_factory=prompt_context_factory,
                context_builder=context_builder,
            )
            return request_tokens(
                prompt, request_data, model_id, config_service=config_service, token_service=token_service
            )

        prompt_tokens_per_node, completion_tokens_per_node = await asyncio.to_thread(tokens_per_node)
        # Un nœud = un appel LLM : le prompt complet est renvoyé à chaque fois.
        prompt_tokens = prompt_tokens_per_node * batch_count
        total_completion_tokens = completion_tokens_per_node * batch_count
        cost_usd = pricing_service.calculate_cost(
            model_id, prompt_tokens, total_completion_tokens
        )
        estimated_cost_eur = usd_to_eur(cost_usd)
        per_node_breakdown = None
        if batch_count > 1:
            node_cost_eur = usd_to_eur(
                pricing_service.calculate_cost(
                    model_id, prompt_tokens_per_node, completion_tokens_per_node
                )
            )
            per_node_breakdown = [
                EstimateCostPerNodeBreakdown(
                    choice_index=i,
                    prompt_tokens=prompt_tokens_per_node,
                    completion_tokens=completion_tokens_per_node,
                    estimated_cost_eur=node_cost_eur,
                )
                for i in range(batch_count)
            ]

        # AC #3 : comparaison avec le provider alternatif.
        alt_model = _ALTERNATIVE_MODEL.get(provider)
        alternative_provider: Optional[str] = None
        alternative_model_id: Optional[str] = None
        alternative_cost_eur: Optional[float] = None
        cost_difference_pct: Optional[float] = None
        if alt_model:
            alt_cost_usd = pricing_service.calculate_cost(
                alt_model, prompt_tokens, total_completion_tokens
            )
            if alt_cost_usd > 0 or estimated_cost_eur == 0:
                alt_cost_eur = usd_to_eur(alt_cost_usd)
                alternative_provider = "mistral" if "mistral" in alt_model.lower() else "openai"
                alternative_model_id = alt_model
                alternative_cost_eur = alt_cost_eur
                if estimated_cost_eur > 0:
                    cost_difference_pct = round(
                        (alt_cost_eur - estimated_cost_eur) / estimated_cost_eur * 100, 1
                    )
                else:
                    cost_difference_pct = 0.0

        return EstimateCostResponse(
            estimated_cost_usd=cost_usd,
            estimated_cost_eur=estimated_cost_eur,
            prompt_tokens=prompt_tokens,
            completion_tokens=total_completion_tokens,
            model_id=model_id,
            provider=provider,
            batch_count=batch_count if batch_count > 1 else None,
            per_node_breakdown=per_node_breakdown,
            alternative_provider=alternative_provider,
            alternative_model_id=alternative_model_id,
            alternative_cost_eur=alternative_cost_eur,
            cost_difference_pct=cost_difference_pct,
        )
    except (AuthorFacingError, HTTPException):
        raise
    except Exception as e:
        logger.exception(
            "Erreur lors de l'estimation de coût (request_id: %s): %s",
            request_id,
            e,
        )
        raise InternalServerException(
            message="Erreur lors de l'estimation de coût",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.post(
    "/opening/estimate-cost",
    response_model=EstimateCostResponse,
    status_code=status.HTTP_200_OK,
)
async def estimate_opening_cost(
    request_data: GenerateUnityDialogueRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
) -> EstimateCostResponse:
    """Estime le coût de la première réplique d'une scène (pas d'appel LLM).

    Reçoit la demande d'``opening/jobs`` et la juge comme lui : même prompt, même calcul que
    le contrôle de budget, et 422 pour une demande que la génération refuserait.
    """
    model_id, provider = resolve_model_and_provider(request_data.llm_model_identifier)
    prompt_tokens, completion_tokens = await asyncio.to_thread(
        estimate_opening_tokens,
        request_data,
        config_service=config_service,
        token_service=token_service,
        prompt_context_factory=prompt_context_factory,
    )
    cost_usd = pricing_service.calculate_cost(model_id, prompt_tokens, completion_tokens)
    return EstimateCostResponse(
        estimated_cost_usd=cost_usd,
        estimated_cost_eur=usd_to_eur(cost_usd),
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        model_id=model_id,
        provider=provider,
    )


def _preview_from_request(
    request_data: EstimateCostRequest,
    model_id: str,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    pricing_service: LLMPricingService,
    prompt_context_factory: GraphPromptContextFactory,
    context_builder: ContextBuilder,
) -> PromptPreviewResponse:
    """Construit l'aperçu (bloquant) : prompt de l'estimation, puis découpage par section."""
    prompt = _shared_prompt(
        request_data,
        model_id,
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
    )
    prompt_tokens, completion_tokens = request_tokens(
        prompt, request_data, model_id, config_service=config_service, token_service=token_service
    )
    built = prompt.built
    if built is None or prompt.dramatis is None or prompt.prompt_context is None:
        raise ValueError("Aperçu indisponible : contexte de génération non résolu")
    enriched = prompt.enriched_selections or {}
    cuts = prompt.prompt_context.budget_cuts()
    sections = split_prompt_sections(
        PreviewInput(
            raw_prompt=built.raw_prompt,
            total_tokens=prompt_tokens,
            model_id=model_id,
            user_instructions=request_data.user_instructions,
            composed_instructions=prompt.instructions,
            request_selections=request_data.context_selections or {},
            enriched_selections=enriched,
            dramatis=prompt.dramatis,
            path_steps=prompt.path_steps,
            structured_context=cuts.context,
            scene_search=(
                merge_scene_search(ContextSelection.model_validate(enriched), context_builder)
                if enriched.get("gdd_search")
                else None
            ),
        )
    )
    structured = built.structured_prompt
    cost_eur = usd_to_eur(pricing_service.calculate_cost(model_id, prompt_tokens, completion_tokens))
    return PromptPreviewResponse(
        sections=[
            PromptPreviewSection(
                key=section.key,
                label=section.label,
                tokens=section.tokens,
                items=[PromptPreviewItem(**asdict(item)) for item in section.items],
            )
            for section in sections
        ],
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        estimated_cost_eur=cost_eur,
        model_id=model_id,
        max_context_tokens=request_data.context_budget(),
        context_budget_auto=request_data.max_context_tokens is None,
        reasoning_effort=request_data.reasoning_effort,
        raw_prompt=prompt.full_prompt,
        structured_prompt=structured.model_dump() if structured is not None else None,
        abridged_fiches=cuts.abridged,
        removed_fiches=cuts.removed,
    )


@router.post(
    "/prompt-preview",
    response_model=PromptPreviewResponse,
    status_code=status.HTTP_200_OK,
)
async def prompt_preview(
    request_data: EstimateCostRequest,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
    request_id: Annotated[str, Depends(get_request_id)],
) -> PromptPreviewResponse:
    """Aperçu du prompt de la prochaine suite, par section (tiroir Contexte, story 20.25).

    Même construction que ``estimate-cost`` (donc que ``generate-node``), sans appel LLM.
    Refusé aux invités : ils ne génèrent pas.
    """
    require_non_guest(current_user)
    try:
        model_id, _provider = resolve_model_and_provider(request_data.llm_model_identifier)
        return await asyncio.to_thread(
            _preview_from_request,
            request_data,
            model_id,
            config_service=config_service,
            token_service=token_service,
            pricing_service=pricing_service,
            prompt_context_factory=prompt_context_factory,
            context_builder=context_builder,
        )
    except (AuthorFacingError, HTTPException):
        raise
    except Exception as e:
        logger.exception(
            "Erreur lors de l'aperçu du prompt (request_id: %s): %s",
            request_id,
            e,
        )
        raise InternalServerException(
            message="Aperçu du prompt indisponible",
            details={"error": str(e)},
            request_id=request_id,
        )
