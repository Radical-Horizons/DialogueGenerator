"""Router API — expansion BFS d'un dialogue complet."""

from __future__ import annotations

import asyncio
import logging
import re
from copy import deepcopy
from datetime import datetime, timezone
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, status

from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_dialogue_tree_expansion_service,
    get_document_persistence_service,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_request_id,
    get_token_estimation_service,
    require_non_guest,
)
from api.exceptions import InternalServerException, ValidationException
from api.routers.auth import get_current_user
from api.routers.graph_router_helpers import (
    annotate_generated_nodes,
    apply_max_completion_tokens,
    apply_reasoning_effort,
    create_llm_client_for_router,
    raise_if_over_budget,
)
from api.schemas.graph import (
    ExpandTreeParentFailureDetail,
    ExpandTreeRequest,
    ExpandTreeResponse,
)
from api.schemas.unity_export import SchemaValidationIssueDetail
from api.utils.document_paths import resolve_document_base
from api.utils.graph_estimation import (
    REPRESENTATIVE_PARENT,
    opening_system_prompt,
    representative_prompt_for_estimate,
)
from constants import PlayableCharacters
from core.context.context_builder import ContextBuilder
from core.errors import AuthorFacingError
from services.configuration_service import ConfigurationService
from services.cost_governance_service import CostGovernanceService
from services.graph_prompt_context import GraphPromptContextFactory
from services.dialogue_tree_expansion_service import (
    DialogueTreeExpansionService,
    TreeExpansionError,
    TreeExpansionResult,
    estimate_tree_llm_calls,
)
from services.dialogue_access import DialogueAccessDeniedError, refuse_sample_scene
from services.document_persistence_service import DocumentPersistenceService
from services.scene_files import DialogueRevisionConflictError
from services.llm_call_provenance import collect_node_provenance
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_action import usage_action
from services.llm_usage_service import LLMUsageService
from services.token_estimation_service import TokenEstimationService, expected_completion_tokens
from services.unity_document_format import empty_document
from services.unity_export_validation_service import validate_unity_export_document
from services.json_renderer.unity_json_renderer import UnityJsonRenderer

logger = logging.getLogger(__name__)

router = APIRouter()

#: Appels au modèle d'une expansion, au plus : laisse passer 4 niveaux de 4 choix (341).
#: Profondeur 6 à 8 choix, que le schéma accepte, en demandait près de 300 000.
MAX_TREE_LLM_CALLS = 500


def _sanitize_document_id(title: str) -> str:
    """Produit un identifiant document sûr à partir du titre."""
    sanitized = re.sub(r"[^\w\s-]", "", title)
    slug = re.sub(r"[-\s]+", "_", sanitized).strip("_").lower()
    if not slug:
        slug = "dialogue_auto"
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    return f"{slug}_{timestamp}"


def _estimate_tree_cost_usd(
    *,
    request_data: ExpandTreeRequest,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    pricing_service: LLMPricingService,
    prompt_context_factory: Optional[GraphPromptContextFactory] = None,
    context_builder: Optional[ContextBuilder] = None,
) -> float:
    """Estime le coût USD total pour une expansion complète.

    Chaque appel enfant porte le contexte GDD et les catalogues : le prompt
    représentatif est construit comme celui de ``generate-node``.
    """
    model_id = request_data.llm_model_identifier
    opening_system_prompt(request_data.system_prompt_override, config_service)
    representative_prompt = representative_prompt_for_estimate(
        REPRESENTATIVE_PARENT,
        request_data.user_instructions,
        request_data.context_selections.model_dump(),
        player_choice_label=(
            request_data.player_character_id or PlayableCharacters.DEFAULT_PLAYER
        ),
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
        npc_speaker_id=request_data.npc_speaker_id,
        model_id=model_id,
        max_choices=request_data.max_choices,
        max_depth=request_data.max_depth,
        max_context_tokens=request_data.max_context_tokens,
        system_prompt_override=request_data.system_prompt_override,
        game_rules=request_data.game_rules,
        prompt_settings=request_data.prompt_settings(),
    )
    prompt_tokens, written_tokens = token_service.estimate_tokens(representative_prompt, model_id)
    completion_tokens_per_node = expected_completion_tokens(
        written_tokens,
        model_id,
        reasoning_effort=request_data.reasoning_effort,
        max_completion_tokens=request_data.max_completion_tokens,
    )
    total_calls = estimate_tree_llm_calls(request_data.max_depth, request_data.max_choices)
    return pricing_service.calculate_cost(
        model_id,
        prompt_tokens * total_calls,
        completion_tokens_per_node * total_calls,
    )


def _assert_export_document_valid(
    document: dict,
    *,
    request_id: str | None,
) -> list[SchemaValidationIssueDetail]:
    """Valide le document final (schéma Unity FR51). Lève si bloquant.

    Returns:
        Avertissements non bloquants pour la réponse API.
    """
    # Sur une copie : la validation retire ce qui ne part pas dans le jeu, l'arbre s'enregistre entier.
    validation = validate_unity_export_document(deepcopy(document))
    if not validation.is_valid:
        raise ValidationException(
            message="Document généré invalide (schéma Unity)",
            details={
                "validation_errors": validation.errors,
                "structured_errors": validation.errors_structured,
            },
            request_id=request_id,
        )

    nodes = document.get("nodes")
    if isinstance(nodes, list):
        refs_ok, ref_errors = UnityJsonRenderer().validate_nodes(nodes)
        if not refs_ok:
            raise ValidationException(
                message="Document généré invalide (références nœuds)",
                details={"validation_errors": ref_errors},
                request_id=request_id,
            )

    return [
        SchemaValidationIssueDetail(**warning)
        for warning in validation.warnings
    ]


def _expand_tree_response_from_result(
    result: TreeExpansionResult,
    *,
    document_id: str,
    llm_model: str,
    cost_usd: float | None,
    validation_warnings: list[SchemaValidationIssueDetail],
) -> ExpandTreeResponse:
    """Mappe un ``TreeExpansionResult`` vers le schéma HTTP."""
    return ExpandTreeResponse(
        document=result.document,
        node_count=result.node_count,
        llm_calls_estimated=result.llm_calls,
        levels_expanded=result.levels_expanded,
        document_id=document_id,
        failed_parents=result.failed_parents,
        failed_parent_details=[
            ExpandTreeParentFailureDetail(
                parent_id=f.parent_id,
                round_num=f.round_num,
                error=f.error,
                error_code=f.error_code,
            )
            for f in result.failed_parent_details
        ],
        expansion_status=result.expansion_status,
        validation_warnings=validation_warnings,
        cost_usd=cost_usd,
        llm_model_identifier=llm_model,
    )


@router.post(
    "/expand-tree",
    response_model=ExpandTreeResponse,
    status_code=status.HTTP_200_OK,
)
async def expand_tree(
    request_data: ExpandTreeRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    expansion_service: Annotated[DialogueTreeExpansionService, Depends(get_dialogue_tree_expansion_service)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> ExpandTreeResponse:
    """Génère un dialogue complet par expansion BFS (START + choix PJ récursifs)."""
    require_non_guest(current_user)
    try:
        if not request_data.context_selections.characters_full and not request_data.context_selections.characters_excerpt:
            raise ValidationException(
                message="Au moins un personnage est requis dans context_selections.",
                request_id=request_id,
            )

        document_id = request_data.document_id or _sanitize_document_id(request_data.title)
        try:
            refuse_sample_scene(document_id)
        except DialogueAccessDeniedError as exc:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "dialogue_access_denied", "message": str(exc)},
            ) from exc
        llm_model = request_data.llm_model_identifier
        estimated_calls = estimate_tree_llm_calls(request_data.max_depth, request_data.max_choices)
        if estimated_calls > MAX_TREE_LLM_CALLS:
            raise ValidationException(
                message=(
                    f"Expansion trop grande : {estimated_calls} appels au modèle, "
                    f"{MAX_TREE_LLM_CALLS} au plus. Réduisez la profondeur ou le nombre de choix."
                ),
                details={"llm_calls": estimated_calls, "max_llm_calls": MAX_TREE_LLM_CALLS},
                request_id=request_id,
            )
        if request_data.persist and not request_data.dry_run:
            existing_base, existing_id = resolve_document_base(
                document_id,
                config_service,
                request_id,
            )
            if (existing_base / f"{existing_id}.json").exists():
                try:
                    persistence_service.access.require_edit(
                        existing_id,
                        current_user,
                        existing_base / f"{existing_id}.json",
                    )
                except DialogueAccessDeniedError as exc:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail={"code": "dialogue_access_denied"},
                    ) from exc
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={"code": "canonical_revision_required"},
                )

        cost_usd = await asyncio.to_thread(
            _estimate_tree_cost_usd,
            request_data=request_data,
            config_service=config_service,
            token_service=token_service,
            pricing_service=pricing_service,
            prompt_context_factory=prompt_context_factory,
            context_builder=context_builder,
        )
        if request_data.dry_run:
            return ExpandTreeResponse(
                document=empty_document(),
                node_count=0,
                llm_calls_estimated=estimated_calls,
                levels_expanded=0,
                document_id=document_id,
                failed_parents=[],
                failed_parent_details=[],
                expansion_status="complete",
                validation_warnings=[],
                cost_usd=cost_usd,
                llm_model_identifier=llm_model,
            )

        raise_if_over_budget(cost_service, cost_usd, request_id, llm_calls=estimated_calls)
        llm_client = create_llm_client_for_router(
            llm_model,
            config_service,
            usage_service,
            request_id,
        )
        apply_reasoning_effort(llm_client, request_data.reasoning_effort)
        apply_max_completion_tokens(llm_client, request_data.max_completion_tokens)

        try:
            with usage_action("lot"), collect_node_provenance() as provenance:
                result = await expansion_service.expand(
                    llm_client=llm_client,
                    user_instructions=request_data.user_instructions,
                    context_selections=request_data.context_selections,
                    max_depth=request_data.max_depth,
                    max_choices=request_data.max_choices,
                    npc_speaker_id=request_data.npc_speaker_id,
                    player_character_id=request_data.player_character_id,
                    llm_model_identifier=llm_model,
                    scene_type=request_data.scene_type,
                    prompt_settings=request_data.prompt_settings(),
                    max_context_tokens=request_data.max_context_tokens,
                    choices_mode=request_data.choices_mode,
                    allow_partial=request_data.allow_partial,
                    system_prompt_override=request_data.system_prompt_override,
                    game_rules=request_data.game_rules,
                    max_llm_calls=MAX_TREE_LLM_CALLS,
                )
        except TreeExpansionError as exc:
            details: dict = {
                "failed_parent_details": [
                    {
                        "parent_id": f.parent_id,
                        "round_num": f.round_num,
                        "error": f.error,
                        "error_code": f.error_code,
                    }
                    for f in exc.failed_parent_details
                ],
            }
            raise ValidationException(
                message=str(exc),
                details=details,
                request_id=request_id,
            ) from exc

        validation_warnings = _assert_export_document_valid(
            result.document,
            request_id=request_id,
        )

        annotated_dialogue_id = document_id
        if request_data.persist:
            base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
            annotated_dialogue_id = doc_id
            try:
                await asyncio.to_thread(
                    persistence_service.write_document,
                    base_dir,
                    doc_id,
                    result.document,
                    1,
                    current_user,
                    create_only=True,
                )
            except (DialogueRevisionConflictError, DialogueAccessDeniedError) as exc:
                # Nom pris pendant la génération : l'arbre, déjà payé, part avec le refus.
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "code": "canonical_revision_required",
                        "message": "Un dialogue avec ce nom a été créé pendant la génération.",
                        "document": result.document,
                    },
                ) from exc

        await asyncio.to_thread(
            annotate_generated_nodes,
            usage_service,
            persistence_service,
            current_user,
            provenance,
            result.document.get("nodes") or [],
            annotated_dialogue_id,
        )

        logger.info(
            "expand-tree terminé: %s nœuds, %s appels LLM, doc=%s (request_id=%s)",
            result.node_count,
            result.llm_calls,
            document_id,
            request_id,
        )

        return _expand_tree_response_from_result(
            result,
            document_id=document_id,
            llm_model=llm_model,
            cost_usd=None,
            validation_warnings=validation_warnings,
        )

    except (AuthorFacingError, HTTPException):
        raise
    except Exception as exc:
        logger.exception("Erreur expand-tree (request_id: %s)", request_id)
        raise InternalServerException(
            message="L'arbre n'a pas pu être généré. Réessayer.",
            details={"error": str(exc)},
            request_id=request_id,
        ) from exc
