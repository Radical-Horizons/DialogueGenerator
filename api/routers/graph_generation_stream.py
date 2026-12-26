"""Router API — génération diffusée d'une réplique (story 20.11 lot A) : suite ou ouverture.

    1. ``POST /generate-node/jobs`` (suite d'une réplique) ou ``POST /opening/jobs`` (première
       réplique d'une scène) : budget et forme de la demande contrôlés, job lancé.
    2. ``GET /generate-node/jobs/{id}/stream`` : flux SSE du journal du job, quelle que soit la demande.
    3. ``POST /generate-node/jobs/{id}/cancel`` : interruption, brouillon et coût engagé rendus.

Événements, chacun avec ``cost_engaged_usd`` et ``received_tokens`` : ``draft`` (instantané complet du nœud en
cours), ``trace`` (delta du résumé de raisonnement), puis un terminal : ``complete``
(``result`` a la forme de la réponse de ``POST /generate-node``), ``cancelled`` ou ``error``. Le job tourne
dans sa propre tâche : fermer le flux ne l'arrête pas, ``Last-Event-ID`` reprend la suite.

Seules les demandes à un appel LLM passent ici : « tous les choix » et un choix testé
sans issue choisie restent sur ``generate-node``.
"""

from __future__ import annotations

import asyncio
import logging
import numbers
from dataclasses import dataclass
from typing import Annotated, Any, AsyncGenerator, Dict, Mapping, Optional
from urllib.parse import quote_plus

from fastapi import APIRouter, Depends, Header, HTTPException, status
from fastapi.responses import StreamingResponse

from api.authz import require_non_guest_user
from api.dependencies import (
    get_auth_service,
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
from api.exceptions import NotFoundException, ValidationException
from api.middleware.billable_user_context import (
    get_billable_user_id,
    push_billable_user_id,
    reset_billable_user_id,
)
from api.routers.graph_generation import (
    GenerationRequest,
    execute_generate_node,
    generation_action,
)
from api.routers.graph_router_helpers import require_generation_rights
from api.schemas.dialogue import GenerateUnityDialogueRequest
from api.schemas.generation_jobs import GenerationJobResponse
from api.schemas.graph import (
    EstimateCostRequest,
    GenerateNodeJobCancelResponse,
    GenerateNodeRequest,
    GenerationDraft,
)
from api.services.auth_service import AuthService
from api.services.generation_job_manager import get_job_manager, has_terminal_event
from api.utils.graph_estimation import raise_if_opening_over_budget, raise_if_requests_over_budget
from api.utils.job_ownership import job_owner_key
from api.utils.sse_job_token import create_sse_job_token
from api.utils.sse_stream import (
    CANCEL_TIMEOUT_SECONDS,
    GENERATION_LOST_MESSAGE,
    SSE_HEARTBEAT,
    SSE_HEARTBEAT_SECONDS,
    SSEStreamAuth,
    authenticate_sse_stream,
    format_sse,
    job_ownership_disabled,
    parse_last_event_id,
)
from constants import Defaults
from core.context.context_builder import ContextBuilder
from core.llm.usage_recording import INTERRUPTED_MESSAGE
from models.llm_usage import OPENING_ENDPOINT
from services.configuration_service import ConfigurationService
from services.cost_governance_service import CostGovernanceService
from services.document_persistence_service import DocumentPersistenceService
from services.generation_stream import (
    SERVER_STOPPED_MESSAGE,
    GenerationStreamSink,
    describe_generation_error,
    empty_draft,
    record_interrupted_usage,
    stream_generation_to,
)
from services.graph_choice_slots import (
    TARGET_OUTCOME_WITHOUT_TEST,
    count_generation_calls,
    outcome_already_written,
)
from services.graph_node_orchestrator import GraphNodeOrchestrator, targets_tested_choice
from services.graph_prompt_context import GraphPromptContextFactory
from services.llm_cost_estimation import as_float
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_action import usage_action
from services.llm_usage_service import LLMUsageService
from services.token_estimation_service import TokenEstimationService

logger = logging.getLogger(__name__)

router = APIRouter()

CONTINUATION_ENDPOINT = "graph/generate-node"
JOBS_PATH = "/api/v1/unity-dialogues/graph/generate-node/jobs"

MULTI_CALL_ALL_CHOICES = (
    "« Tous les choix » écrit plusieurs nœuds : cette génération passe par generate-node."
)
MULTI_CALL_TESTED_CHOICE = (
    "Un choix testé sans issue choisie écrit plusieurs issues : choisissez l'issue à écrire "
    "(target_outcome) ou passez par generate-node."
)


@dataclass
class GenerationServices:
    """Services d'une génération diffusée, du contrôle du budget à l'annotation du nœud."""

    config_service: Annotated[ConfigurationService, Depends(get_config_service)]
    orchestrator: Annotated[GraphNodeOrchestrator, Depends(get_graph_node_orchestrator)]
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)]
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)]
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ]
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)]
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ]
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)]
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)]
    auth_service: Annotated[AuthService, Depends(get_auth_service)]


def _targets_tested_choice(request_data: GenerateNodeRequest) -> bool:
    """Vrai si la demande vise une barre de test ou un choix testé (même règle que l'orchestrateur)."""
    return targets_tested_choice(
        parent_node_id=request_data.parent_node_id,
        parent_node_content=request_data.parent_node_content,
        parent_choices=request_data.parent_node_content.get("choices") or [],
        target_choice_index=request_data.target_choice_index,
        generate_all_choices=False,
    )


def _reject_unless_single_call(request_data: GenerateNodeRequest, request_id: Optional[str]) -> None:
    """422 sans appel LLM pour toute demande qui n'écrit pas exactement un nœud."""
    if request_data.generate_all_choices:
        raise ValidationException(message=MULTI_CALL_ALL_CHOICES, request_id=request_id)
    tested = _targets_tested_choice(request_data)
    if request_data.target_outcome is None and tested:
        raise ValidationException(message=MULTI_CALL_TESTED_CHOICE, request_id=request_id)
    if request_data.target_outcome is not None and not tested:
        raise ValidationException(message=TARGET_OUTCOME_WITHOUT_TEST, request_id=request_id)
    calls = count_generation_calls(
        parent_node_id=request_data.parent_node_id,
        parent_node_content=request_data.parent_node_content,
        target_choice_index=request_data.target_choice_index,
        generate_all_choices=False,
        dialogue_nodes=request_data.dialogue_nodes,
        target_outcome=request_data.target_outcome,
    )
    if calls == 0 and request_data.target_outcome is not None:
        raise ValidationException(
            message=outcome_already_written(request_data.target_outcome),
            request_id=request_id,
        )


def _ensure_job_access(
    job: Mapping[str, Any],
    user: Mapping[str, object],
    *,
    via_sse_token: bool = False,
) -> None:
    """Propriétaire du job (ou admin) seulement ; le jeton SSE du job vaut accès."""
    if job_ownership_disabled() or via_sse_token:
        return
    owner = job.get("owner_username")
    if owner is None:
        return
    if job_owner_key(user) != owner and user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Accès réservé au propriétaire du job",
        )


def _as_int(value: Any) -> int:
    """Entier d'usage, 0 pour un mock ou une absence."""
    if isinstance(value, numbers.Real) and not isinstance(value, bool):
        return int(value)
    return 0


def _call_id_of(response: Any, provenance: Mapping[str, str]) -> Optional[str]:
    """``call_id`` de l'appel dont sort le nœud rendu (``None`` sans suivi d'usage).

    Le front le renvoie quand l'auteur garde une option (``option-kept``).
    """
    node = getattr(response, "node", None)
    node_id = node.get("id") if isinstance(node, Mapping) else None
    return provenance.get(str(node_id)) if node_id else None


def _sink_of(job: Optional[Mapping[str, Any]]) -> Optional[GenerationStreamSink]:
    """Puits de la génération du job, s'il a démarré."""
    sink = (job or {}).get("stream_sink")
    return sink if isinstance(sink, GenerationStreamSink) else None


def _cancelled_payload(sink: Optional[GenerationStreamSink]) -> Dict[str, Any]:
    """Événement ``cancelled`` : dernier brouillon et coût engagé."""
    return {
        "type": "cancelled",
        "draft": sink.draft if sink is not None else empty_draft(),
        "cost_engaged_usd": sink.cost_engaged_usd if sink is not None else 0.0,
        "received_tokens": sink.received_tokens if sink is not None else 0,
    }


async def run_graph_generation_job(
    job_id: str,
    *,
    request_data: GenerationRequest,
    current_user: Mapping[str, object],
    billable_user_id: str,
    services: GenerationServices,
) -> None:
    """Exécute la génération d'un job et écrit chaque événement dans son journal.

    Tourne dans sa propre tâche, indépendante des connexions SSE. Interruption ou erreur
    après le départ du prompt : une ligne d'usage ``success=False`` aux tokens estimés
    est inscrite, pour que le coût engagé compte au budget, sauf appel refusé par le
    fournisseur ou déjà inscrit par le client à ses tokens réels.

    Args:
        job_id: Job à exécuter.
        request_data: Suite ou ouverture (un seul appel).
        current_user: Auteur (annotation du dialogue).
        billable_user_id: Utilisateur facturé, lu à la création du job.
        services: Services de la génération.
    """
    manager = get_job_manager()
    model_id = request_data.llm_model_identifier or Defaults.MODEL_ID
    usage_endpoint = (
        OPENING_ENDPOINT
        if isinstance(request_data, GenerateUnityDialogueRequest)
        else CONTINUATION_ENDPOINT
    )
    sink = GenerationStreamSink(
        model_name=model_id,
        publish=lambda payload: manager.append_event(job_id, payload),
        stopped_by_author=lambda: manager.is_cancelled(job_id),
        pricing_service=services.pricing_service,
    )
    job = manager.get_job(job_id)
    if job is not None:
        job["stream_sink"] = sink
    clients: list[Any] = []

    def ask_for_trace(llm_client: Any) -> None:
        """Garde le client (coût réel à la fin) et lui demande le résumé de raisonnement."""
        clients.append(llm_client)
        llm_client.reasoning_summary = "auto"

    provenance: Dict[str, str] = {}
    billable_token = push_billable_user_id(billable_user_id)
    try:
        with stream_generation_to(sink):
            response = await execute_generate_node(
                request_data,
                current_user=current_user,
                config_service=services.config_service,
                orchestrator=services.orchestrator,
                usage_service=services.usage_service,
                context_builder=services.context_builder,
                persistence_service=services.persistence_service,
                request_id=job_id,
                configure_client=ask_for_trace,
                provenance_out=provenance,
            )
        llm_client = clients[0] if clients else None
        cost_usd = 0.0 if sink.simulated else as_float(llm_client.last_call_cost)
        completion_tokens = _as_int(llm_client.last_usage_completion_tokens)
        manager.append_event(
            job_id,
            {
                "type": "complete",
                "result": response.model_dump(mode="json"),
                "cost_usd": cost_usd,
                "prompt_tokens": _as_int(llm_client.last_usage_prompt_tokens),
                "completion_tokens": completion_tokens,
                "trace": sink.trace,
                "cost_engaged_usd": cost_usd,
                "received_tokens": completion_tokens or sink.received_tokens,
                "call_id": _call_id_of(response, provenance),
            },
        )
        manager.update_status(job_id, "completed")
    except asyncio.CancelledError:
        by_author = manager.is_cancelled(job_id)
        record_interrupted_usage(
            sink,
            services.usage_service,
            request_id=job_id,
            endpoint=usage_endpoint,
            error_message=INTERRUPTED_MESSAGE if by_author else SERVER_STOPPED_MESSAGE,
        )
        if not by_author:
            # Le journal se clôt comme une interruption.
            manager.append_event(job_id, _cancelled_payload(sink))
            manager.update_status(job_id, "error")
        raise
    except Exception as exc:  # noqa: BLE001 - toute erreur devient un événement du flux
        message, code = describe_generation_error(exc)
        if code == "internal":
            logger.exception("Génération diffusée %s en échec", job_id)
        else:
            logger.warning("Génération diffusée %s en échec (%s) : %s", job_id, code, exc)
        record_interrupted_usage(
            sink,
            services.usage_service,
            request_id=job_id,
            endpoint=usage_endpoint,
            error_message=message,
        )
        manager.append_event(
            job_id,
            {
                "type": "error",
                "message": message,
                "code": code,
                "draft": sink.draft,
                "cost_engaged_usd": sink.cost_engaged_usd,
                "received_tokens": sink.received_tokens,
            },
        )
        manager.update_status(job_id, "error")
    finally:
        try:
            reset_billable_user_id(billable_token)
        except ValueError:
            logger.debug("Job %s terminé hors de son contexte d'origine", job_id)
        if manager.get_task(job_id) is not None:
            manager.unregister_task(job_id)


@router.post(
    "/generate-node/jobs",
    response_model=GenerationJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_generate_node_job(
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_data: GenerateNodeRequest,
    services: Annotated[GenerationServices, Depends()],
    request_id: Annotated[str, Depends(get_request_id)],
) -> GenerationJobResponse:
    """Crée et lance un job de génération diffusée d'une suite (un seul appel LLM).

    Forme de la demande (422) et budget (429) sont contrôlés ici, avant toute création
    de job ou tout appel ; le job part aussitôt, son flux ne fait que suivre le journal.
    """
    _reject_unless_single_call(request_data, request_id)
    await require_generation_rights(
        services.persistence_service, current_user, request_data.dialogue_id, request_id
    )
    await raise_if_requests_over_budget(
        [
            EstimateCostRequest.model_validate(
                request_data.model_dump(include=set(EstimateCostRequest.model_fields))
            )
        ],
        request_data.llm_model_identifier,
        token_service=services.token_service,
        prompt_context_factory=services.prompt_context_factory,
        context_builder=services.context_builder,
        pricing_service=services.pricing_service,
        cost_service=services.cost_service,
        request_id=request_id,
    )
    return _launch_job(request_data, current_user, services, request_id)


@router.post(
    "/opening/jobs",
    response_model=GenerationJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_opening_job(
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_data: GenerateUnityDialogueRequest,
    services: Annotated[GenerationServices, Depends()],
    request_id: Annotated[str, Depends(get_request_id)],
) -> GenerationJobResponse:
    """Crée et lance un job de génération diffusée de la première réplique d'une scène.

    Droits (403) et budget (429, sur le prompt réel) contrôlés avant toute création de job ; flux,
    interruption et résultat sont ceux de ``generate-node/jobs``.
    """
    await require_generation_rights(
        services.persistence_service, current_user, request_data.dialogue_id, request_id
    )
    await raise_if_opening_over_budget(
        request_data,
        config_service=services.config_service,
        token_service=services.token_service,
        prompt_context_factory=services.prompt_context_factory,
        pricing_service=services.pricing_service,
        cost_service=services.cost_service,
        request_id=request_id,
    )
    return _launch_job(request_data, current_user, services, request_id)


def _launch_job(
    request_data: GenerationRequest,
    current_user: Mapping[str, object],
    services: GenerationServices,
    request_id: str,
) -> GenerationJobResponse:
    """Lance la génération tout de suite : le budget vient d'être contrôlé, pas à l'ouverture du flux."""
    manager = get_job_manager()
    owner = job_owner_key(current_user)
    job_id = manager.create_job(owner_username=owner)
    # La tâche copie le contexte à sa création : le type couvre aussi la ligne d'un arrêt.
    with usage_action(generation_action(request_data)):
        task = asyncio.create_task(
            run_graph_generation_job(
                job_id,
                request_data=request_data,
                current_user=current_user,
                billable_user_id=get_billable_user_id(),
                services=services,
            )
        )
    manager.register_task(job_id, task)

    sse_token = create_sse_job_token(
        job_id=job_id, username=owner, auth_service=services.auth_service
    )
    logger.info("Job de génération diffusée %s créé (request_id: %s)", job_id, request_id)
    return GenerationJobResponse(
        job_id=job_id,
        stream_url=f"{JOBS_PATH}/{job_id}/stream?sse_token={quote_plus(sse_token)}",
    )


async def stream_graph_generation(
    job_id: str,
    last_event_id: Optional[int] = None,
) -> AsyncGenerator[str, None]:
    """Flux SSE d'un job : suit son journal (la génération tourne depuis le POST).

    Le journal est rejoué depuis ``last_event_id`` + 1 (ou depuis le début) : un client
    reconnecté reçoit la suite sans doublon, sans relancer l'appel LLM.

    Args:
        job_id: Job à suivre.
        last_event_id: Dernier événement reçu (en-tête ``Last-Event-ID``).

    Yields:
        Événements SSE ``id: N`` / ``data: {...}``, et un battement en cas de silence.
    """
    manager = get_job_manager()
    job = manager.get_job(job_id)
    if not job:
        yield format_sse({"type": "error", "message": GENERATION_LOST_MESSAGE, "code": "not_found"})
        return

    start_index = 0 if last_event_id is None else last_event_id + 1
    async for item in manager.follow_events(job_id, start_index, idle_timeout=SSE_HEARTBEAT_SECONDS):
        if item is None:
            yield SSE_HEARTBEAT
            continue
        index, payload = item
        yield format_sse(payload, index)

    job_now = manager.get_job(job_id)
    if job_now is not None and not has_terminal_event(job_now):
        status_now = job_now.get("status")
        message = job_now.get("error") or f"Job en état terminal: {status_now}"
        yield format_sse({"type": "error", "message": message, "code": status_now})


@router.get("/generate-node/jobs/{job_id}/stream", response_class=StreamingResponse)
async def stream_generate_node_job(
    job_id: str,
    stream_auth: Annotated[SSEStreamAuth, Depends(authenticate_sse_stream)],
    last_event_id: Annotated[Optional[str], Header(alias="Last-Event-ID")] = None,
) -> StreamingResponse:
    """Flux SSE d'une génération diffusée (``sse_token`` ou Bearer du propriétaire).

    Un job inconnu répond en SSE par un ``error`` : ``EventSource`` ne lit pas un 404.
    """
    job = get_job_manager().get_job(job_id)
    if job:
        _ensure_job_access(
            job, stream_auth.user, via_sse_token=stream_auth.authenticated_via_sse_token
        )
    return StreamingResponse(
        stream_graph_generation(job_id, parse_last_event_id(last_event_id)),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/generate-node/jobs/{job_id}/cancel",
    response_model=GenerateNodeJobCancelResponse,
)
async def cancel_generate_node_job(
    job_id: str,
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> GenerateNodeJobCancelResponse:
    """Interrompt une génération diffusée : rend le dernier brouillon et le coût engagé.

    Job déjà fini, ou appel LLM déjà terminé (le nœud payé s'achève) : ``success`` faux,
    brouillon et coût tels qu'ils étaient.
    """
    manager = get_job_manager()
    job = manager.get_job(job_id)
    if job is None:
        raise NotFoundException(
            resource_type="GenerateNodeJob",
            resource_id=job_id,
            request_id=request_id,
        )
    _ensure_job_access(job, current_user)
    sink = _sink_of(job)
    payload = _cancelled_payload(sink)
    if sink is not None and sink.completed:
        # Appel LLM terminé (donc payé) : le nœud s'achève et sera publié par `complete`.
        return GenerateNodeJobCancelResponse(
            success=False,
            draft=GenerationDraft(**payload["draft"]),
            cost_engaged_usd=payload["cost_engaged_usd"],
        )
    task = manager.get_task(job_id)
    success = manager.cancel_job(job_id, cancelled_payload=payload)
    if success and task is not None and not task.done():
        # Laisse la tâche inscrire l'usage de l'appel interrompu avant de répondre.
        await asyncio.wait({task}, timeout=CANCEL_TIMEOUT_SECONDS)
    return GenerateNodeJobCancelResponse(
        success=success,
        draft=GenerationDraft(**payload["draft"]),
        cost_engaged_usd=payload["cost_engaged_usd"],
    )
