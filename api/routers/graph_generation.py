"""Router API — génération de nœuds dans le graphe."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import asdict
from typing import Annotated, Any, Callable, Dict, List, Mapping, Optional, Union

from fastapi import APIRouter, Depends, status

from constants import ModelNames
from api.authz import require_non_guest_user
from api.dependencies import (
    get_batch_node_generation_job_manager,
    get_batch_node_generation_service,
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_document_persistence_service,
    get_graph_node_orchestrator,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_request_id,
    get_token_estimation_service,
)
from api.exceptions import (
    InternalServerException,
    NotFoundException,
    ValidationException,
)
from core.errors import AuthorFacingError, public_error_message
from api.routers.auth import get_current_user
from api.routers.graph_router_helpers import (
    annotate_generated_nodes,
    apply_max_completion_tokens,
    apply_reasoning_effort,
    create_llm_client_for_router,
    note_gdd_context_safe,
    require_generation_rights,
    resolve_and_enrich_graph_context,
)
from api.schemas.batch_node_generation import (
    BatchGenerateFromNodesJobRequest,
    BatchGenerateFromNodesReport,
    BatchGenerateJobCreateResponse,
    BatchGenerateJobStatusResponse,
    BatchGenerateParentItemResponse,
    SuggestedConnectionPayload,
)
from services.opening_request import GenerateUnityDialogueRequest
from api.schemas.graph import (
    EstimateCostRequest,
    GenerateNodeRequest,
    GenerateNodeResponse,
    SuggestedConnection,
)
from api.services.batch_node_generation_job_manager import BatchNodeGenerationJobManager
from api.utils.batch_job_resume import resolve_resume_job_id
from api.utils.graph_estimation import raise_if_requests_over_budget
from services.job_ownership import job_owner_key
from core.context.context_builder import ContextBuilder
from core.llm.llm_client import ILLMClient
from models.llm_usage import OPENING_ENDPOINT
from services.batch_node_generation_service import (
    BATCH_GENERATE_HARD_MAX,
    BATCH_GENERATE_JOB_MIN,
    BatchNodeGenerationReport,
    BatchNodeGenerationService,
    BatchParentInput,
    BatchParentResult,
)
from services.configuration_service import ConfigurationService
from services.cost_governance_service import CostGovernanceService
from services.document_persistence_service import DocumentPersistenceService
from services.generation_stream import describe_generation_error
from services.graph_choice_slots import NothingToGenerateError
from services.graph_node_orchestrator import GenerationResult, GraphNodeOrchestrator
from services.graph_prompt_context import GraphPromptContextFactory
from services.gdd_context_fingerprint import NotedGddContext
from services.generation_intention import intent_notes, resolve_intent_notes
from services.llm_call_provenance import collect_node_provenance
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_action import UsageAction, usage_action
from services.llm_usage_service import LLMUsageService
from services.token_estimation_service import TokenEstimationService

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


def _owner_key(current_user: dict[str, object]) -> str:
    """Identifiant propriétaire pour les jobs en mémoire."""
    return job_owner_key(current_user)


def _report_to_response(report: BatchNodeGenerationReport) -> BatchGenerateFromNodesReport:
    """Mappe le rapport métier vers le schéma HTTP."""
    items: list[BatchGenerateParentItemResponse] = []
    for item in report.items:
        connections: list[SuggestedConnectionPayload] = []
        for conn in item.suggested_connections:
            from_id = conn.get("from") or conn.get("from_node") or ""
            to_id = conn.get("to") or conn.get("to_node") or ""
            connections.append(
                SuggestedConnectionPayload(
                    **{
                        "from": str(from_id),
                        "to": str(to_id),
                        "via_choice_index": conn.get("via_choice_index"),
                        "connection_type": conn.get("connection_type") or "choice",
                    }
                )
            )
        items.append(
            BatchGenerateParentItemResponse(
                parent_node_id=item.parent_node_id,
                status=item.status,
                nodes=item.nodes,
                suggested_connections=connections,
                error=item.error,
                warning=item.warning,
                generated_choices_count=item.generated_choices_count,
                connected_choices_count=item.connected_choices_count,
                failed_choices_count=item.failed_choices_count,
                total_choices_count=item.total_choices_count,
                context_gdd_content_fingerprint=item.context_gdd_content_fingerprint,
                context_gdd_selections=item.context_gdd_selections,
            )
        )
    return BatchGenerateFromNodesReport(
        items=items,
        cancelled=report.cancelled,
        started_at=report.started_at,
        finished_at=report.finished_at,
        ok_count=report.ok_count,
        error_count=report.error_count,
        skipped_count=report.skipped_count,
        total_nodes_generated=report.total_nodes_generated,
    )


def _checkpoint_report(job: dict[str, Any]) -> BatchGenerateFromNodesReport:
    """Rapport partiel d'un job coupé avant sa fin : acquis + non traités."""
    cancelled = job.get("status") == "cancelled"
    untreated = {
        "cancelled": "Annulé avant traitement",
        "error": "Non traité : le lot s'est arrêté sur une erreur",
    }.get(str(job.get("status")), "Non traité : lot interrompu par un redémarrage du serveur")
    checkpoints = job.get("items") or {}
    items: list[BatchParentResult] = []
    for parent_id in job.get("parent_ids") or []:
        raw = checkpoints.get(parent_id)
        if isinstance(raw, dict):
            items.append(BatchParentResult(**raw))
        else:
            items.append(
                BatchParentResult(
                    parent_node_id=parent_id,
                    status="cancelled",
                    warning=untreated,
                )
            )
    return _report_to_response(
        BatchNodeGenerationReport(
            items=items,
            cancelled=cancelled,
            started_at=str(job.get("created_at") or ""),
            finished_at="",
        )
    )


def _assert_job_owner(
    job: dict[str, Any],
    current_user: dict[str, object],
    job_id: str,
    request_id: Optional[str],
) -> None:
    """Refuse l'accès cross-user (sauf admin)."""
    owner = str(job.get("owner_username") or "")
    if owner != _owner_key(current_user) and current_user.get("role") != "admin":
        raise NotFoundException(
            resource_type="Lot de génération",
            resource_id=job_id,
            request_id=request_id,
        )


#: Suite d'une réplique, ou ouverture d'une scène (sans parent).
GenerationRequest = Union[GenerateNodeRequest, GenerateUnityDialogueRequest]


def generation_action(request_data: GenerationRequest) -> UsageAction:
    """Type d'action d'une génération de réplique au suivi d'usage."""
    if isinstance(request_data, GenerateUnityDialogueRequest):
        return "variant" if request_data.variant else "opening"
    return "variant" if request_data.variant_of else "continuation"


async def execute_generate_node(
    request_data: GenerationRequest,
    *,
    current_user: Mapping[str, object],
    config_service: ConfigurationService,
    orchestrator: GraphNodeOrchestrator,
    usage_service: LLMUsageService,
    context_builder: ContextBuilder,
    persistence_service: DocumentPersistenceService,
    request_id: Optional[str],
    configure_client: Optional[Callable[[Any], None]] = None,
    provenance_out: Optional[Dict[str, str]] = None,
) -> GenerateNodeResponse:
    """Génère le(s) nœud(s) d'une suite, ou la première réplique d'une scène (budget déjà contrôlé).

    Partagé par ``POST /generate-node``, les jobs diffusés (story 20.11) et le lot de scène : même
    client, même provenance et même réponse. Les exceptions remontent telles quelles ; chaque
    route les traduit.

    Args:
        request_data: Demande de génération.
        current_user: Auteur de la demande (droit d'annoter le dialogue).
        config_service: Configuration LLM.
        orchestrator: Orchestrateur du graphe.
        usage_service: Suivi d'usage.
        context_builder: Contexte GDD.
        persistence_service: Accès aux dialogues (annotation).
        request_id: Requête (ou job) de la génération.
        configure_client: Réglage supplémentaire du client avant l'appel (job : trace).
        provenance_out: Reçoit la table ``node_id → call_id`` de la génération (job :
            ``call_id`` publié dans ``complete``, suivi de l'option gardée).

    Returns:
        La réponse HTTP de ``generate-node``.
    """
    llm_client = create_llm_client_for_router(
        request_data.llm_model_identifier or ModelNames.STANDARD,
        config_service,
        usage_service,
        request_id,
        endpoint=OPENING_ENDPOINT if isinstance(request_data, GenerateUnityDialogueRequest) else None,
    )
    apply_reasoning_effort(llm_client, request_data.reasoning_effort)
    apply_max_completion_tokens(llm_client, request_data.max_completion_tokens)
    if configure_client is not None:
        configure_client(llm_client)

    intentions: Mapping[str, str] = {}
    attachment: Dict[str, Optional[str]] = {}
    with collect_node_provenance() as provenance:
        if isinstance(request_data, GenerateUnityDialogueRequest):
            result = await orchestrator.generate_opening(request_data, llm_client)
        else:
            with intent_notes(
                resolve_intent_notes(request_data.intent_notes, config_service)
            ) as intentions:
                result = await _generate_continuation(
                    request_data, llm_client, orchestrator, context_builder
                )
            attachment = {
                "template_id": request_data.template_id,
                "template_name": request_data.template_name,
                "variant_of": request_data.variant_of,
            }
    if provenance_out is not None:
        provenance_out.update(provenance)
    noted = await asyncio.to_thread(
        note_gdd_context_safe, context_builder, _sent_selections(request_data)
    )

    logger.info(
        "Génération terminée: %d nœud(s), parent: %s (request_id: %s)",
        len(result.nodes),
        result.parent_node_id or "aucun (ouverture)",
        request_id,
    )

    if request_data.dialogue_id and result.nodes:
        await asyncio.to_thread(
            annotate_generated_nodes,
            usage_service,
            persistence_service,
            current_user,
            provenance,
            result.nodes,
            request_data.dialogue_id,
            compute_relevance=True,
            **attachment,
        )

    return GenerateNodeResponse(
        node=result.nodes[0] if result.nodes else None,
        nodes=result.nodes if len(result.nodes) > 1 else None,
        suggested_connections=[SuggestedConnection(**conn) for conn in result.suggested_connections],
        parent_node_id=result.parent_node_id,
        batch_count=result.batch_count,
        generated_choices_count=result.generated_choices_count,
        connected_choices_count=result.connected_choices_count,
        failed_choices_count=result.failed_choices_count,
        total_choices_count=result.total_choices_count,
        context_gdd_content_fingerprint=noted.fingerprint if noted else None,
        context_gdd_selections=noted.selections if noted else None,
        warnings=result.warnings or None,
        intentions=_intentions_of(result.nodes, intentions),
    )


def _sent_selections(request_data: GenerationRequest) -> Dict[str, Any]:
    """Sélection telle que le front l'a envoyée, pour une suite comme pour une ouverture."""
    if isinstance(request_data, GenerateUnityDialogueRequest):
        return request_data.context_selections.model_dump(mode="json", exclude_unset=True, exclude_none=True)
    return request_data.context_selections


async def _generate_continuation(
    request_data: GenerateNodeRequest,
    llm_client: ILLMClient,
    orchestrator: GraphNodeOrchestrator,
    context_builder: ContextBuilder,
) -> GenerationResult:
    """Suite(s) d'une réplique, sur le contexte enrichi de la scène."""
    dramatis, enriched_context = resolve_and_enrich_graph_context(
        request_data.context_selections,
        player_character_id=request_data.player_character_id,
        npc_speaker_id=request_data.npc_speaker_id,
        context_builder=context_builder,
    )

    return await orchestrator.generate(
        llm_client=llm_client,
        parent_node_id=request_data.parent_node_id,
        parent_node_content=request_data.parent_node_content,
        user_instructions=request_data.user_instructions,
        context_selections=enriched_context,
        system_prompt_override=request_data.system_prompt_override,
        max_choices=request_data.max_choices,
        target_choice_index=request_data.target_choice_index,
        generate_all_choices=request_data.generate_all_choices,
        dialogue_nodes=request_data.dialogue_nodes,
        player_character_id=dramatis.player_character_id,
        choices_mode=request_data.choices_mode,
        npc_speaker_id=dramatis.npc_speaker_id,
        narrative_tags=request_data.narrative_tags,
        author_profile=request_data.author_profile,
        llm_model_identifier=request_data.llm_model_identifier,
        max_context_tokens=request_data.max_context_tokens,
        target_outcome=request_data.target_outcome,
        game_rules=request_data.game_rules,
        prompt_settings=request_data.prompt_settings(),
    )


def _intentions_of(
    nodes: List[Dict[str, Any]], intentions: Mapping[str, str]
) -> Optional[Dict[str, str]]:
    """Intentions des nœuds rendus, ``None`` s'il n'y en a aucune (interrupteur coupé)."""
    node_ids = {str(node.get("id")) for node in nodes if isinstance(node, dict)}
    kept = {node_id: text for node_id, text in intentions.items() if node_id in node_ids}
    return kept or None


@router.post(
    "/generate-node",
    response_model=GenerateNodeResponse,
    status_code=status.HTTP_200_OK,
)
async def generate_node(
    _current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_data: GenerateNodeRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    orchestrator: Annotated[GraphNodeOrchestrator, Depends(get_graph_node_orchestrator)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> GenerateNodeResponse:
    """Génère un nœud en contexte.

    Délègue la logique métier à ``GraphNodeOrchestrator`` et se limite à :
    1. Instancier le client LLM
    2. Appeler l'orchestrateur
    3. Mapper le résultat vers le schéma HTTP
    """
    try:
        await require_generation_rights(
            persistence_service, _current_user, request_data.dialogue_id, request_id
        )
        await raise_if_requests_over_budget(
            [
                EstimateCostRequest.model_validate(
                    request_data.model_dump(include=set(EstimateCostRequest.model_fields))
                )
            ],
            request_data.llm_model_identifier,
            config_service=config_service,
            token_service=token_service,
            prompt_context_factory=prompt_context_factory,
            context_builder=context_builder,
            pricing_service=pricing_service,
            cost_service=cost_service,
            request_id=request_id,
        )

        with usage_action(generation_action(request_data)):
            return await execute_generate_node(
                request_data,
                current_user=_current_user,
                config_service=config_service,
                orchestrator=orchestrator,
                usage_service=usage_service,
                context_builder=context_builder,
                persistence_service=persistence_service,
                request_id=request_id,
            )

    except NothingToGenerateError as e:
        logger.info("Rien à générer (request_id: %s) : %s", request_id, e)
        raise ValidationException(message=str(e), code=e.code, request_id=request_id) from e
    except ValueError as e:
        logger.warning("Validation error lors de generate-node (request_id: %s): %s", request_id, e)
        raise ValidationException(
            message=describe_generation_error(e)[0],
            request_id=request_id,
        ) from e
    except AuthorFacingError:
        raise
    except Exception as e:
        logger.exception("Erreur lors de la génération de nœud (request_id: %s)", request_id)
        raise InternalServerException(
            message="Erreur lors de la génération de la réplique",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.post(
    "/batch-generate-from-nodes/jobs",
    response_model=BatchGenerateJobCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_batch_generate_from_nodes_job(
    _current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_data: BatchGenerateFromNodesJobRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    batch_service: Annotated[
        BatchNodeGenerationService, Depends(get_batch_node_generation_service)
    ],
    job_manager: Annotated[
        BatchNodeGenerationJobManager, Depends(get_batch_node_generation_job_manager)
    ],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchGenerateJobCreateResponse:
    """Lance un job async de génération multi-parents (N ≥ 10) — Story 8.9 / FR88."""
    await require_generation_rights(
        persistence_service, current_user, request_data.document_id, request_id
    )
    parent_count = len(request_data.parents)
    if parent_count < BATCH_GENERATE_JOB_MIN:
        raise ValidationException(
            message=(
                "Lot trop petit pour ce mode."
            ),
            details={"count": parent_count},
            request_id=request_id,
        )
    if parent_count > BATCH_GENERATE_HARD_MAX:
        raise ValidationException(
            message=f"Lot trop grand : {BATCH_GENERATE_HARD_MAX} répliques de départ au plus.",
            details={"count": parent_count},
            request_id=request_id,
        )
    parent_ids = [p.parent_node_id for p in request_data.parents]
    resumed_job_id = resolve_resume_job_id(
        job_manager,
        resume_job_id=request_data.resume_job_id,
        item_ids=parent_ids,
        current_user=current_user,
        resource_type="Lot de génération",
        request_id=request_id,
    )
    # Seuls les succès sont acquis : erreurs et skips repassent à la reprise.
    done: Dict[str, BatchParentResult] = {}
    if resumed_job_id:
        for parent_id, raw in job_manager.checkpointed_items(resumed_job_id).items():
            if raw.get("status") == "ok" and parent_id in parent_ids:
                done[parent_id] = BatchParentResult(**raw)

    parents = [
        BatchParentInput(
            parent_node_id=p.parent_node_id,
            parent_node_content=p.parent_node_content,
            context_selections=p.context_selections,
            user_instructions=p.user_instructions,
            npc_speaker_id=p.npc_speaker_id,
            player_character_id=p.player_character_id,
        )
        for p in request_data.parents
        if p.parent_node_id not in done
    ]
    if parents:
        await raise_if_requests_over_budget(
            [
                EstimateCostRequest(
                    parent_node_id=p.parent_node_id,
                    parent_node_content=p.parent_node_content,
                    user_instructions=p.user_instructions,
                    context_selections=p.context_selections,
                    npc_speaker_id=p.npc_speaker_id,
                    player_character_id=p.player_character_id,
                    dialogue_nodes=request_data.dialogue_nodes,
                    narrative_tags=request_data.narrative_tags,
                    author_profile=request_data.author_profile,
                    max_choices=request_data.max_choices,
                    choices_mode=request_data.choices_mode,
                    generate_all_choices=True,
                    max_context_tokens=request_data.max_context_tokens,
                    reasoning_effort=request_data.reasoning_effort,
                    system_prompt_override=request_data.system_prompt_override,
                    game_rules=request_data.game_rules,
                    **request_data.prompt_settings().model_dump(),
                    max_completion_tokens=request_data.max_completion_tokens,
                    # Ce lot n'écrit jamais d'intention, même ouverte par défaut au serveur.
                    intent_notes=False,
                )
                for p in parents
            ],
            request_data.llm_model_identifier,
            config_service=config_service,
            token_service=token_service,
            prompt_context_factory=prompt_context_factory,
            context_builder=context_builder,
            pricing_service=pricing_service,
            cost_service=cost_service,
            request_id=request_id,
        )

    if resumed_job_id:
        job_id = resumed_job_id
        job_manager.prepare_resume(job_id, parent_ids)
        logger.info(
            "Reprise du job batch-generate %s : %d parent(s) acquis, %d restant(s)",
            job_id,
            len(done),
            len(parents),
        )
    else:
        job_id = job_manager.create_job(parent_ids, _owner_key(current_user))

    model_id = request_data.llm_model_identifier or ModelNames.STANDARD
    dialogue_nodes = request_data.dialogue_nodes
    system_prompt_override = request_data.system_prompt_override
    narrative_tags = request_data.narrative_tags
    author_profile = request_data.author_profile
    max_choices = request_data.max_choices
    choices_mode = request_data.choices_mode
    document_id = request_data.document_id
    max_context_tokens = request_data.max_context_tokens
    reasoning_effort = request_data.reasoning_effort
    game_rules = request_data.game_rules
    prompt_settings = request_data.prompt_settings()
    max_completion_tokens = request_data.max_completion_tokens

    async def _runner() -> None:
        try:
            llm_client = create_llm_client_for_router(
                model_id,
                config_service,
                usage_service,
                request_id,
            )
            apply_reasoning_effort(llm_client, reasoning_effort)
            apply_max_completion_tokens(llm_client, max_completion_tokens)

            # Index inutilisé : enrichissement lié au parent passé au callback.
            def enrich_context(
                parent: BatchParentInput, raw: Dict[str, Any]
            ) -> Dict[str, Any]:
                _dramatis, enriched = resolve_and_enrich_graph_context(
                    raw,
                    player_character_id=parent.player_character_id,
                    npc_speaker_id=parent.npc_speaker_id,
                    context_builder=context_builder,
                )
                return enriched

            def note_context(selections: Dict[str, Any]) -> Optional[NotedGddContext]:
                return note_gdd_context_safe(context_builder, selections)

            offset = len(done)
            # Posé dans la tâche du job (et non dans la requête qui l'a créée).
            with usage_action("lot"), collect_node_provenance() as provenance:

                async def on_item(item: BatchParentResult) -> None:
                    """Point de reprise, puis annotation des nœuds de ce parent.

                    Annoter parent par parent : un job coupé (erreur, redémarrage) garde
                    le lien nœud → appel de tout ce qu'il a déjà livré.
                    """
                    job_manager.record_item(job_id, item.parent_node_id, asdict(item))
                    if document_id and item.status == "ok" and item.nodes:
                        await asyncio.to_thread(
                            annotate_generated_nodes,
                            usage_service,
                            persistence_service,
                            current_user,
                            provenance,
                            item.nodes,
                            document_id,
                        )

                run = await batch_service.generate_batch(
                    parents,
                    llm_client=llm_client,
                    dialogue_nodes=dialogue_nodes,
                    system_prompt_override=system_prompt_override,
                    max_choices=max_choices,
                    choices_mode=choices_mode,
                    enrich_context=enrich_context,
                    note_context=note_context,
                    should_cancel=lambda: job_manager.is_cancelled(job_id),
                    on_progress=lambda current, _total, detail: job_manager.set_progress(
                        job_id, current + offset, detail
                    ),
                    on_item=on_item,
                    label_offset=offset,
                    label_total=len(parent_ids),
                    narrative_tags=narrative_tags,
                    author_profile=author_profile,
                    max_context_tokens=max_context_tokens,
                    game_rules=game_rules,
                    prompt_settings=prompt_settings,
                )
            fresh = {item.parent_node_id: item for item in run.items}
            merged = [
                done.get(pid) or fresh[pid]
                for pid in parent_ids
                if pid in done or pid in fresh
            ]
            report = BatchNodeGenerationReport(
                items=merged,
                cancelled=run.cancelled,
                started_at=run.started_at,
                finished_at=run.finished_at,
            )
            payload = _report_to_response(report).model_dump(by_alias=True)
            job_manager.complete(
                job_id, status="cancelled" if report.cancelled else "completed", report=payload
            )
        except Exception as exc:  # noqa: BLE001
            logger.exception(
                "Job batch-generate-from-nodes %s échoué (request_id: %s)",
                job_id,
                request_id,
            )
            job_manager.complete(job_id, status="error", error=public_error_message(exc))

    task = asyncio.create_task(_runner())
    job_manager.register_task(job_id, task)
    return BatchGenerateJobCreateResponse(
        job_id=job_id,
        status="queued",
        total=parent_count,
    )


@router.get(
    "/batch-generate-from-nodes/jobs/{job_id}",
    response_model=BatchGenerateJobStatusResponse,
)
async def get_batch_generate_from_nodes_job(
    job_id: str,
    job_manager: Annotated[
        BatchNodeGenerationJobManager, Depends(get_batch_node_generation_job_manager)
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchGenerateJobStatusResponse:
    """Retourne l'état / le rapport d'un job de génération batch."""
    job = job_manager.get_job(job_id)
    if job is None:
        raise NotFoundException(
            resource_type="Lot de génération",
            resource_id=job_id,
            request_id=request_id,
        )
    _assert_job_owner(job, current_user, job_id, request_id)
    report_payload = job.get("report")
    if isinstance(report_payload, dict):
        report: Optional[BatchGenerateFromNodesReport] = BatchGenerateFromNodesReport(
            **report_payload
        )
    elif job["status"] in ("interrupted", "error") or (
        # Annulé puis redémarrage : plus personne n'écrira le rapport final.
        job["status"] == "cancelled" and not job_manager.has_live_task(job_id)
    ):
        report = _checkpoint_report(job)
    else:
        report = None
    return BatchGenerateJobStatusResponse(
        job_id=job_id,
        status=job["status"],
        current=int(job.get("current") or 0),
        total=int(job.get("total") or 0),
        detail=str(job.get("detail") or ""),
        cancelled=bool(job.get("cancelled")),
        error=job.get("error"),
        report=report,
    )


@router.post(
    "/batch-generate-from-nodes/jobs/{job_id}/cancel",
    response_model=BatchGenerateJobStatusResponse,
)
async def cancel_batch_generate_from_nodes_job(
    job_id: str,
    job_manager: Annotated[
        BatchNodeGenerationJobManager, Depends(get_batch_node_generation_job_manager)
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchGenerateJobStatusResponse:
    """Annule un job de génération batch en cours."""
    job = job_manager.get_job(job_id)
    if job is None:
        raise NotFoundException(
            resource_type="Lot de génération",
            resource_id=job_id,
            request_id=request_id,
        )
    _assert_job_owner(job, current_user, job_id, request_id)
    job_manager.cancel_job(job_id)
    return await get_batch_generate_from_nodes_job(
        job_id, job_manager, current_user, request_id
    )
