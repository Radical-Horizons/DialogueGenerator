"""Router API — réécrire une sélection d'une réplique ou d'une réponse (story 20.13, A5).

``POST /rewrite-span/estimate`` : tokens et coût, sans appel LLM.
``POST /rewrite-span`` : trois remplacements de la plage, un seul appel LLM.

Le serveur ne touche jamais au document : il renvoie du texte, le front pose ce que l'auteur
accepte. Invité refusé (403), droit d'édition du dialogue exigé (403
``dialogue_access_denied``), budget contrôlé sur l'estimation (429), plage invalide (422,
aucun appel), réponse du modèle inutilisable ou erreur du fournisseur (502 générique : le
détail reste dans les logs).
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from typing import Annotated, Any, Mapping, Optional

from fastapi import APIRouter, Depends, status

from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_document_persistence_service,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_request_id,
    get_token_estimation_service,
    require_non_guest,
)
from api.exceptions import APIException
from api.middleware.billable_user_context import get_billable_user_id
from api.routers.auth import get_current_user
from api.routers.graph_cost import _resolve_model_and_provider
from api.routers.graph_router_helpers import (
    apply_max_completion_tokens,
    apply_reasoning_effort,
    create_llm_client_for_router,
    resolve_and_enrich_graph_context,
)
from api.schemas.graph_rewrite import (
    RewriteSpanEstimate,
    RewriteSpanRequest,
    RewriteSpanResponse,
)
from core.context.context_builder import ContextBuilder
from services.configuration_service import ConfigurationService
from services.cost_governance_service import CostGovernanceService
from services.document_id_validation import validate_document_id
from services.document_persistence_service import (
    DialogueAccessDeniedError,
    DocumentPersistenceService,
)
from services.generation_stream import is_simulated_client
from services.graph_prompt_context import GraphPromptContextFactory
from services.graph_rewrite_span import (
    REWRITE_USAGE_ENDPOINT,
    REWRITE_VARIANT_COUNT,
    RewriteSpanInput,
    RewriteSpanLLMResponse,
    RewriteSpanUnusableError,
    build_rewrite_body,
    variants_of_response,
)
from services.llm_call_provenance import capture_llm_calls
from services.llm_cost_estimation import USD_TO_EUR_RATE
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.token_estimation_service import TokenEstimationService

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])

REWRITE_COMPLETION_OVERHEAD_TOKENS = 150
"""Enveloppe JSON des trois propositions, en plus de leur texte."""

LLM_ERROR_MESSAGE = "Le modèle n'a pas produit de réécriture utilisable."


def _reject_guest_user(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
) -> dict[str, object]:
    """Refuse les sessions invitées avant le corps métier."""
    return require_non_guest(current_user)


def _require_edit(
    persistence_service: DocumentPersistenceService,
    current_user: Mapping[str, object],
    dialogue_id: str,
    request_id: Optional[str],
) -> None:
    """403 ``dialogue_access_denied`` sans droit d'édition du dialogue (bloquant)."""
    try:
        persistence_service.require_edit(validate_document_id(dialogue_id), current_user)
    except (ValueError, DialogueAccessDeniedError) as exc:
        raise APIException(
            status_code=status.HTTP_403_FORBIDDEN,
            code="dialogue_access_denied",
            message="Réécriture refusée : ce dialogue ne vous est pas ouvert en écriture.",
            request_id=request_id,
        ) from exc


@dataclass(frozen=True)
class _RewritePrompt:
    """Prompt d'une réécriture et son estimation."""

    system_prompt: str
    prompt: str
    span: str
    model_id: str
    prompt_tokens: int
    completion_tokens: int


def _build_rewrite_prompt(
    body: RewriteSpanRequest,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    prompt_context_factory: GraphPromptContextFactory,
    context_builder: ContextBuilder,
) -> _RewritePrompt:
    """Construit le prompt envoyé et l'estime (bloquant : contexte GDD, comptage)."""
    model_id, _provider = _resolve_model_and_provider(body.llm_model_identifier, config_service)
    dramatis, enriched = resolve_and_enrich_graph_context(
        body.context_selections or {},
        player_character_id=body.player_character_id,
        npc_speaker_id=body.npc_speaker_id,
        context_builder=context_builder,
    )
    start, end = body.span_indices()
    data = RewriteSpanInput(
        node_id=body.node_id,
        field=body.field,
        text=body.text,
        start=start,
        end=end,
        instruction=body.instruction,
        dialogue_nodes=body.dialogue_nodes,
        choice_id=body.choice_id,
        player_label=dramatis.player_character_id,
    )
    prompt_context = prompt_context_factory.build(
        enriched,
        npc_speaker_id=dramatis.npc_speaker_id,
        player_character_id=dramatis.player_character_id,
        scene_instruction=data.effective_instruction,
        narrative_tags=body.narrative_tags,
        author_profile=body.author_profile,
        game_rules=body.game_rules,
        llm_model_identifier=model_id,
        max_context_tokens=body.context_budget(),
    )
    prompt = prompt_context.render(build_rewrite_body(data), 0)
    system_prompt = (
        body.system_prompt_override
        if body.system_prompt_override and body.system_prompt_override.strip()
        else prompt_context_factory.default_system_prompt()
    )
    prompt_tokens, _default_completion = token_service.estimate_tokens(
        f"{system_prompt}\n\n{prompt}", model_id
    )
    span_tokens, _ = token_service.estimate_tokens(data.span, model_id)
    completion_tokens = span_tokens * REWRITE_VARIANT_COUNT + REWRITE_COMPLETION_OVERHEAD_TOKENS
    # La longueur maximale des Réglages plafonne la réponse : elle borne aussi l'estimation.
    if body.max_completion_tokens:
        completion_tokens = min(completion_tokens, body.max_completion_tokens)
    return _RewritePrompt(
        system_prompt=system_prompt,
        prompt=prompt,
        span=data.span,
        model_id=model_id,
        prompt_tokens=int(prompt_tokens),
        completion_tokens=int(completion_tokens),
    )


def _cost_usd(pricing_service: LLMPricingService, built: _RewritePrompt) -> float:
    """Coût estimé de l'appel, en dollars."""
    return float(
        pricing_service.calculate_cost(
            model_name=built.model_id,
            prompt_tokens=built.prompt_tokens,
            completion_tokens=built.completion_tokens,
        )
    )


def _to_eur(cost_usd: float) -> float:
    return round(cost_usd * USD_TO_EUR_RATE, 6)


def _as_float(value: Any) -> float:
    """Coût numérique, 0 pour tout ce qui n'en est pas un (mocks compris)."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    return 0.0


@router.post(
    "/rewrite-span/estimate",
    response_model=RewriteSpanEstimate,
    status_code=status.HTTP_200_OK,
)
async def estimate_rewrite_span(
    current_user: Annotated[dict[str, object], Depends(_reject_guest_user)],
    body: RewriteSpanRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    request_id: Annotated[str, Depends(get_request_id)] = None,
) -> RewriteSpanEstimate:
    """Estime une réécriture (prompt réellement envoyé, réponse bornée), sans appel LLM."""
    await asyncio.to_thread(_require_edit, persistence_service, current_user, body.dialogue_id, request_id)
    built = await asyncio.to_thread(
        _build_rewrite_prompt,
        body,
        config_service=config_service,
        token_service=token_service,
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
    )
    cost_usd = _cost_usd(pricing_service, built)
    return RewriteSpanEstimate(
        prompt_tokens=built.prompt_tokens,
        completion_tokens=built.completion_tokens,
        estimated_cost_usd=cost_usd,
        estimated_cost_eur=_to_eur(cost_usd),
        model_id=built.model_id,
    )


@router.post(
    "/rewrite-span",
    response_model=RewriteSpanResponse,
    status_code=status.HTTP_200_OK,
)
async def rewrite_span(
    current_user: Annotated[dict[str, object], Depends(_reject_guest_user)],
    body: RewriteSpanRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    request_id: Annotated[str, Depends(get_request_id)] = None,
) -> RewriteSpanResponse:
    """Trois remplacements de la plage : budget, appel unique, provenance de l'appel."""
    await asyncio.to_thread(_require_edit, persistence_service, current_user, body.dialogue_id, request_id)
    built = await asyncio.to_thread(
        _build_rewrite_prompt,
        body,
        config_service=config_service,
        token_service=token_service,
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
    )
    estimated_cost = _cost_usd(pricing_service, built)
    budget = cost_service.check_budget(user_id=get_billable_user_id(), estimated_cost=estimated_cost)
    if not budget["allowed"]:
        raise APIException(
            status_code=429,
            code="QUOTA_EXCEEDED",
            message=budget.get("warning", "Monthly quota reached"),
            details={"percentage": budget["percentage"], "estimated_cost": estimated_cost},
            request_id=request_id,
        )

    try:
        llm_client = create_llm_client_for_router(
            built.model_id,
            config_service,
            usage_service,
            request_id,
            endpoint=REWRITE_USAGE_ENDPOINT,
        )
        apply_reasoning_effort(llm_client, body.reasoning_effort)
        apply_max_completion_tokens(llm_client, body.max_completion_tokens)
        with capture_llm_calls() as llm_calls:
            results = await llm_client.generate_variants(
                prompt=built.prompt,
                k=1,
                response_model=RewriteSpanLLMResponse,
                user_system_prompt_override=built.system_prompt,
            )
        variants = variants_of_response(results[0] if results else None, built.span)
    except RewriteSpanUnusableError as exc:
        logger.error("rewrite-span : réponse inutilisable (request_id=%s) : %s", request_id, exc)
        raise APIException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="llm_error",
            message=LLM_ERROR_MESSAGE,
            request_id=request_id,
        ) from exc
    except Exception as exc:
        # Le détail (fournisseur, identifiants de requête) reste dans les logs.
        logger.error("rewrite-span : appel LLM en échec (request_id=%s) : %s", request_id, exc, exc_info=True)
        raise APIException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="llm_error",
            message=LLM_ERROR_MESSAGE,
            request_id=request_id,
        ) from exc

    call_id = llm_calls[-1] if llm_calls else None
    if call_id:
        await asyncio.to_thread(usage_service.annotate_call, call_id, body.dialogue_id, body.node_id)
    cost_usd = 0.0 if is_simulated_client(llm_client) else _as_float(getattr(llm_client, "last_call_cost", 0.0))
    logger.info(
        "rewrite-span : %d proposition(s), nœud %s (request_id=%s)",
        len(variants),
        body.node_id,
        request_id,
    )
    return RewriteSpanResponse(
        variants=variants,
        call_id=call_id,
        cost_usd=cost_usd,
        cost_eur=_to_eur(cost_usd),
        model_id=built.model_id,
    )
