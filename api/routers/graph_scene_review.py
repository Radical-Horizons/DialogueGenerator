"""Router API — relire la scène (story 20.14 lot B, board `Problemes`).

``POST /scene-review/estimate`` : tokens et coût de la passe, sans appel LLM.
``POST /scene-review`` : un seul appel LLM, notes ancrées sur le texte, slop heuristique joint.

Le serveur ne touche jamais au document et ne garde pas les notes. Invité refusé (403), droit
d'édition du dialogue exigé (403 ``dialogue_access_denied``), budget contrôlé sur l'estimation
(429), réponse du modèle inutilisable ou erreur du fournisseur (502 générique).
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated, List, Mapping, Optional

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
)
from api.exceptions import APIException
from api.middleware.billable_user_context import get_billable_user_id
from api.routers.graph_cost import _resolve_model_and_provider
from api.routers.graph_rewrite import _as_float, _reject_guest_user, _to_eur
from api.routers.graph_router_helpers import (
    apply_reasoning_effort,
    create_llm_client_for_router,
    resolve_and_enrich_graph_context,
)
from api.schemas.scene_review import (
    SceneReviewEstimate,
    SceneReviewNote,
    SceneReviewRequest,
    SceneReviewResponse,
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
from services.llm_call_provenance import capture_llm_calls
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.scene_review import (
    REVIEW_COMPLETION_TOKENS,
    REVIEW_INSTRUCTION,
    SCENE_REVIEW_USAGE_ENDPOINT,
    ReviewField,
    SceneReviewLLMResponse,
    SceneReviewUnusableError,
    build_review_body,
    notes_of_response,
    review_fields,
    slop_notes,
)
from services.token_estimation_service import TokenEstimationService

logger = logging.getLogger(__name__)

router = APIRouter()

LLM_ERROR_MESSAGE = "Le modèle n'a pas produit de relecture utilisable."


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
            message="Relecture refusée : ce dialogue ne vous est pas ouvert en écriture.",
            request_id=request_id,
        ) from exc


SCENE_EMPTY_MESSAGE = "Scène vide : rien à relire."


def _require_text(body: SceneReviewRequest, request_id: Optional[str]) -> None:
    """422 ``scene_empty`` quand aucune réplique ni réponse n'a de texte (aucun appel facturé)."""
    if not review_fields(body.dialogue_nodes):
        raise APIException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="scene_empty",
            message=SCENE_EMPTY_MESSAGE,
            request_id=request_id,
        )


@dataclass(frozen=True)
class _ReviewPrompt:
    """Prompt d'une passe et son estimation."""

    system_prompt: str
    prompt: str
    fields: List[ReviewField]
    model_id: str
    prompt_tokens: int
    completion_tokens: int


def _build_review_prompt(
    body: SceneReviewRequest,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    prompt_context_factory: GraphPromptContextFactory,
    context_builder: ContextBuilder,
) -> _ReviewPrompt:
    """Construit le prompt envoyé et l'estime (bloquant : contexte GDD, comptage)."""
    model_id, _provider = _resolve_model_and_provider(body.llm_model_identifier, config_service)
    dramatis, enriched = resolve_and_enrich_graph_context(
        body.context_selections or {},
        player_character_id=body.player_character_id,
        npc_speaker_id=body.npc_speaker_id,
        context_builder=context_builder,
    )
    fields = review_fields(body.dialogue_nodes)
    prompt_context = prompt_context_factory.build(
        enriched,
        npc_speaker_id=dramatis.npc_speaker_id,
        player_character_id=dramatis.player_character_id,
        scene_instruction=REVIEW_INSTRUCTION,
        narrative_tags=body.narrative_tags,
        author_profile=body.author_profile,
        game_rules=body.game_rules,
        llm_model_identifier=model_id,
        max_context_tokens=body.context_budget(),
    )
    prompt = prompt_context.render(build_review_body(fields, dramatis.player_character_id or "PJ"), 0)
    system_prompt = (
        body.system_prompt_override
        if body.system_prompt_override and body.system_prompt_override.strip()
        else prompt_context_factory.default_system_prompt()
    )
    prompt_tokens, _default_completion = token_service.estimate_tokens(f"{system_prompt}\n\n{prompt}", model_id)
    # La « longueur maximale » des réglages borne une réplique, pas une passe de 30 notes : la
    # relecture garde sa propre réponse, sinon le JSON tronqué tournait en 502.
    completion_tokens = REVIEW_COMPLETION_TOKENS
    return _ReviewPrompt(
        system_prompt=system_prompt,
        prompt=prompt,
        fields=fields,
        model_id=model_id,
        prompt_tokens=int(prompt_tokens),
        completion_tokens=int(completion_tokens),
    )


def _cost_usd(pricing_service: LLMPricingService, built: _ReviewPrompt) -> float:
    """Coût estimé de la passe, en dollars."""
    return float(
        pricing_service.calculate_cost(
            model_name=built.model_id,
            prompt_tokens=built.prompt_tokens,
            completion_tokens=built.completion_tokens,
        )
    )


@router.post(
    "/scene-review/estimate",
    response_model=SceneReviewEstimate,
    status_code=status.HTTP_200_OK,
)
async def estimate_scene_review(
    current_user: Annotated[dict[str, object], Depends(_reject_guest_user)],
    body: SceneReviewRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    prompt_context_factory: Annotated[GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)],
    persistence_service: Annotated[DocumentPersistenceService, Depends(get_document_persistence_service)],
    request_id: Annotated[str, Depends(get_request_id)] = None,
) -> SceneReviewEstimate:
    """Estime une passe (prompt réellement envoyé, réponse bornée), sans appel LLM."""
    await asyncio.to_thread(_require_edit, persistence_service, current_user, body.dialogue_id, request_id)
    _require_text(body, request_id)
    built = await asyncio.to_thread(
        _build_review_prompt,
        body,
        config_service=config_service,
        token_service=token_service,
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
    )
    cost_usd = _cost_usd(pricing_service, built)
    return SceneReviewEstimate(
        prompt_tokens=built.prompt_tokens,
        completion_tokens=built.completion_tokens,
        estimated_cost_usd=cost_usd,
        estimated_cost_eur=_to_eur(cost_usd),
        model_id=built.model_id,
    )


@router.post(
    "/scene-review",
    response_model=SceneReviewResponse,
    status_code=status.HTTP_200_OK,
)
async def review_scene(
    current_user: Annotated[dict[str, object], Depends(_reject_guest_user)],
    body: SceneReviewRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    prompt_context_factory: Annotated[GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)],
    persistence_service: Annotated[DocumentPersistenceService, Depends(get_document_persistence_service)],
    request_id: Annotated[str, Depends(get_request_id)] = None,
) -> SceneReviewResponse:
    """Une passe de relecture : budget, appel unique, ancrage, slop joint, provenance de l'appel."""
    await asyncio.to_thread(_require_edit, persistence_service, current_user, body.dialogue_id, request_id)
    _require_text(body, request_id)
    built = await asyncio.to_thread(
        _build_review_prompt,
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
            endpoint=SCENE_REVIEW_USAGE_ENDPOINT,
        )
        apply_reasoning_effort(llm_client, body.reasoning_effort)
        with capture_llm_calls() as llm_calls:
            results = await llm_client.generate_variants(
                prompt=built.prompt,
                k=1,
                response_model=SceneReviewLLMResponse,
                user_system_prompt_override=built.system_prompt,
            )
        llm_notes = notes_of_response(results[0] if results else None, built.fields)
    except SceneReviewUnusableError as exc:
        logger.error("scene-review : réponse inutilisable (request_id=%s) : %s", request_id, exc)
        raise APIException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="llm_error",
            message=LLM_ERROR_MESSAGE,
            request_id=request_id,
        ) from exc
    except Exception as exc:
        # Le détail (fournisseur, identifiants de requête) reste dans les logs.
        logger.error("scene-review : appel LLM en échec (request_id=%s) : %s", request_id, exc, exc_info=True)
        raise APIException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="llm_error",
            message=LLM_ERROR_MESSAGE,
            request_id=request_id,
        ) from exc

    call_id = llm_calls[-1] if llm_calls else None
    if call_id:
        await asyncio.to_thread(usage_service.annotate_call, call_id, body.dialogue_id, None)
    heuristic: List[SceneReviewNote] = await asyncio.to_thread(slop_notes, body.dialogue_nodes)
    seen = {note.id for note in llm_notes}
    notes = llm_notes + [note for note in heuristic if note.id not in seen]
    cost_usd = 0.0 if is_simulated_client(llm_client) else _as_float(getattr(llm_client, "last_call_cost", 0.0))
    logger.info(
        "scene-review : %d note(s) du modèle, %d relevée(s) par l'heuristique, dialogue %s (request_id=%s)",
        len(llm_notes),
        len(notes) - len(llm_notes),
        body.dialogue_id,
        request_id,
    )
    return SceneReviewResponse(
        notes=notes,
        reviewed_at=datetime.now(UTC).isoformat(),
        call_id=call_id,
        cost_usd=cost_usd,
        cost_eur=_to_eur(cost_usd),
        model_id=built.model_id,
    )
