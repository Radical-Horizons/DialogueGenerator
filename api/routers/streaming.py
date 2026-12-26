"""Router pour le streaming SSE des générations de dialogues avec job flow.

Architecture :
    1. POST /generate/jobs → crée un job, retourne job_id + stream_url
    2. GET /generate/jobs/{job_id}/stream → EventSource SSE pour suivre la progression
    3. POST /generate/jobs/{job_id}/cancel → annule le job en cours

Format SSE strict :
    data: {"type": "chunk", "content": "..."}\n\n

Types d'événements :
    - chunk : Texte streaming (caractère par caractère)
    - metadata : Tokens, coût
    - step : Étape progression (Prompting → Generating → Validating → Complete)
    - complete : Fin de génération (+ résultat Unity JSON si configuré)
    - error : Erreur survenue
"""
import logging
import asyncio
from contextlib import aclosing
from typing import Annotated, AsyncGenerator, Dict, Any, Mapping, Optional
from urllib.parse import quote_plus

from fastapi import APIRouter, Depends, Header, Request, HTTPException, status
from fastapi.responses import StreamingResponse

from api.routers.auth import get_current_user
from api.schemas.generation_jobs import GenerationJobCreate, GenerationJobResponse
from api.services.generation_job_manager import (
    CANCELLED_EVENT,
    get_job_manager,
    has_terminal_event,
)
from api.services.auth_service import AuthService
from services.unity_dialogue_orchestrator import UnityDialogueOrchestrator
from api.dependencies import (
    get_auth_service,
    get_cost_governance_service,
    get_document_persistence_service,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_request_id,
    get_token_estimation_service,
    get_unity_dialogue_orchestrator,
    require_non_guest,
)
from core.llm.usage_recording import INTERRUPTED_MESSAGE
from services.document_persistence_service import DocumentPersistenceService
from models.llm_usage import OPENING_ENDPOINT
from services.llm_usage_service import LLMUsageService
from api.exceptions import public_error_message
from api.utils.opening_estimation import raise_if_opening_over_budget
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
from api.middleware.billable_user_context import push_billable_user_id, reset_billable_user_id
from api.utils.job_ownership import job_owner_key
from services.generation_stream import (
    SERVER_STOPPED_MESSAGE,
    GenerationStreamSink,
    empty_draft,
    record_interrupted_usage,
    stream_generation_to,
)
from services.cost_governance_service import CostGovernanceService
from services.llm_call_provenance import collect_node_provenance
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_action import usage_action
from services.token_estimation_service import TokenEstimationService

logger = logging.getLogger(__name__)

router = APIRouter()


def _job_owner_label(user: dict) -> str:
    """Clé alignée sur ``owner_username`` stocké à la création du job."""
    return job_owner_key(user)


def _ensure_job_owned_by(job: Dict[str, Any], user: dict) -> None:
    """Vérifie que l'utilisateur est le propriétaire du job (routes REST)."""
    if job_ownership_disabled():
        return
    owner = job.get("owner_username")
    if owner is None:
        return
    if _job_owner_label(user) != owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Accès réservé au propriétaire du job",
        )


def _ensure_stream_allowed_for_job(job: Dict[str, Any], stream_auth: SSEStreamAuth) -> None:
    """SSE : jeton ``sse_token`` OK ; Bearer exige même utilisateur que ``owner_username``."""
    if job_ownership_disabled():
        return
    if stream_auth.authenticated_via_sse_token:
        return
    owner = job.get("owner_username")
    if owner is None:
        return
    if _job_owner_label(stream_auth.user) != owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Accès réservé au propriétaire du job",
        )


def _calculate_duration(job: Dict[str, Any]) -> float:
    """Calcule la durée d'un job en secondes.
    
    Helper function pour éviter duplication de code et gérer les erreurs de format de date.
    
    Args:
        job: Dictionnaire du job avec 'created_at'.
        
    Returns:
        Durée en secondes, ou 0.0 si format de date invalide.
    """
    from datetime import datetime, timezone
    
    try:
        created_at = datetime.fromisoformat(job['created_at'])
        now = datetime.now(timezone.utc)
        return (now - created_at).total_seconds()
    except (ValueError, TypeError, KeyError) as e:
        logger.warning(
            f"Invalid date format for job {job.get('job_id', 'unknown')}: {job.get('created_at')}, "
            f"using 0.0s duration",
            extra={'job_id': job.get('job_id'), 'error': str(e)}
        )
        return 0.0


GENERATE_USAGE_ENDPOINT = OPENING_ENDPOINT


def _generation_sink(job_id: str, orchestrator: UnityDialogueOrchestrator, model_name: str) -> GenerationStreamSink:
    """Puits de diffusion d'un job de la page Générer (brouillon, trace, coût engagé)."""
    job_manager = get_job_manager()
    usage_service = getattr(orchestrator, "usage_service", None)
    return GenerationStreamSink(
        model_name=model_name,
        publish=lambda payload: job_manager.append_event(job_id, payload),
        stopped_by_author=lambda: job_manager.is_cancelled(job_id),
        pricing_service=getattr(usage_service, "pricing_service", None),
    )


def _sink_state(job: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Dernier brouillon et coût engagé d'un job (vides s'il n'a pas démarré)."""
    sink = (job or {}).get("stream_sink")
    if isinstance(sink, GenerationStreamSink):
        return {"draft": sink.draft, "cost_engaged_usd": sink.cost_engaged_usd}
    return {"draft": empty_draft(), "cost_engaged_usd": 0.0}


def _record_interrupted(job_id: str, orchestrator: UnityDialogueOrchestrator, message: str) -> None:
    """Inscrit l'usage estimé d'un appel interrompu ou en erreur (aucun pour le client factice)."""
    job = get_job_manager().get_job(job_id)
    sink = (job or {}).get("stream_sink")
    usage_service = getattr(orchestrator, "usage_service", None)
    if isinstance(sink, GenerationStreamSink) and usage_service is not None:
        record_interrupted_usage(
            sink,
            usage_service,
            request_id=job_id,
            endpoint=GENERATE_USAGE_ENDPOINT,
            error_message=message,
        )


def _annotate_opening(job: Dict[str, Any], provenance: Dict[str, str], result: Any) -> None:
    """Rattache le nœud créé à son appel si la demande nomme un dialogue (bloquant)."""
    from api.routers.graph_router_helpers import annotate_opening_nodes

    dialogue_id = (job.get("params") or {}).get("dialogue_id")
    context = job.get("annotation_context")
    if not dialogue_id or not context or not isinstance(result, dict):
        return
    usage_service, persistence_service, current_user = context
    annotate_opening_nodes(
        usage_service,
        persistence_service,
        current_user,
        provenance,
        str(result.get("json_content") or ""),
        dialogue_id,
    )


def _opening_call_id(provenance: Mapping[str, str], result: Any) -> Optional[str]:
    """``call_id`` de l'appel dont sort la première réplique (``None`` sans suivi d'usage)."""
    from api.routers.graph_router_helpers import nodes_of_unity_json

    if not isinstance(result, dict):
        return None
    for node in nodes_of_unity_json(str(result.get("json_content") or "")):
        node_id = node.get("id") if isinstance(node, Mapping) else None
        if node_id and provenance.get(str(node_id)):
            return provenance[str(node_id)]
    return None


async def run_generation(job_id: str, orchestrator: UnityDialogueOrchestrator) -> None:
    """Exécute la génération d'un job et écrit chaque événement dans son journal.

    Tourne dans sa propre tâche, indépendante des connexions SSE : un rechargement de
    page ferme le flux, pas la génération. Seule l'annulation explicite l'arrête.

    Args:
        job_id: ID du job à exécuter.
        orchestrator: Orchestrateur Unity injecté via dépendance.
    """
    from datetime import datetime, timezone
    from api.schemas.dialogue import GenerateUnityDialogueRequest

    job_manager = get_job_manager()
    job = job_manager.get_job(job_id)
    if not job:
        return

    job["current_step"] = "queued"
    try:
        request_data = GenerateUnityDialogueRequest(**job['params'])
        sink = _generation_sink(job_id, orchestrator, request_data.llm_model_identifier)
        job["stream_sink"] = sink
        with stream_generation_to(sink), collect_node_provenance() as provenance:
            # aclosing : le flux quitté sur un événement terminal se referme ici, dans le
            # contexte de facturation, et non à sa collecte dans une autre tâche.
            async with aclosing(orchestrator.generate_with_events(
                request_data,
                check_cancelled=lambda: job_manager.is_cancelled(job_id)
            )) as events:
                async for event in events:
                    if event.type == 'error':
                        reason = event.error or event.data.get("message", "")
                        _record_interrupted(job_id, orchestrator, str(reason))
                    if await _handle_generation_event(job_id, job, event, provenance):
                        return

        if not has_terminal_event(job):
            job_manager.update_status(job_id, "error", error="Génération terminée sans résultat")
            job_manager.append_event(
                job_id, {"type": "error", "message": "Génération terminée sans résultat"}
            )

    except asyncio.CancelledError:
        duration_seconds = _calculate_duration(job)
        now = datetime.now(timezone.utc)

        message = INTERRUPTED_MESSAGE if job_manager.is_cancelled(job_id) else SERVER_STOPPED_MESSAGE
        _record_interrupted(job_id, orchestrator, message)
        job_manager.update_status(job_id, "cancelled", error=message)
        job_manager.append_event(job_id, {**CANCELLED_EVENT, "message": message, **_sink_state(job)})

        logger.info(
            f"{message} - job_id: {job_id}, durée: {duration_seconds:.2f}s, "
            f"étape: {job.get('current_step') or 'unknown'}, timestamp: {now.isoformat()}",
            extra={
                'job_id': job_id,
                'duration_seconds': duration_seconds,
                'step': job.get('current_step') or 'unknown',
                'timestamp': now.isoformat(),
                'status': 'cancelled'
            }
        )
        raise
    except Exception as e:
        logger.exception(f"Error streaming job {job_id}: {e}")
        _record_interrupted(job_id, orchestrator, str(e))
        message = public_error_message(e)
        job_manager.update_status(job_id, "error", error=message)
        job_manager.append_event(job_id, {"type": "error", "message": message, **_sink_state(job)})
    finally:
        if job_id in job_manager._tasks:
            job_manager.unregister_task(job_id)


async def _handle_generation_event(
    job_id: str,
    job: Dict[str, Any],
    event: Any,
    provenance: Dict[str, str],
) -> bool:
    """Écrit un événement de l'orchestrateur dans le journal du job.

    Args:
        job_id: Job en cours.
        job: État du job (l'étape courante y est notée pour le journal d'annulation).
        event: Événement ``GenerationEvent`` de l'orchestrateur.
        provenance: Table ``node_id → call_id`` de la génération (annotation à la fin).

    Returns:
        True si l'événement clôt le job (``complete`` ou ``error``).
    """
    from datetime import datetime, timezone

    job_manager = get_job_manager()
    if event.type == 'chunk':
        payload: Dict[str, Any] = {"type": "chunk", "content": event.data.get("content", "")}
        chunk_sequence = event.data.get("sequence", None)
        if chunk_sequence is not None:
            payload["sequence"] = chunk_sequence
        job_manager.append_event(job_id, payload)
        await asyncio.sleep(0)
        return False
    if event.type == 'step':
        job["current_step"] = event.data.get("step", "unknown")
        job_manager.append_event(job_id, {"type": "step", "step": job["current_step"]})
        return False
    if event.type == 'metadata':
        meta: Dict[str, Any] = {"type": "metadata", **event.data}
        if event.data.get("used_fallback"):
            meta["used_fallback"] = True
            meta["fallback_from"] = event.data.get("fallback_from", "")
            meta["fallback_to"] = event.data.get("fallback_to", "")
        job_manager.append_event(job_id, meta)
        return False
    if event.type == 'complete':
        result = event.data['result']
        try:
            await asyncio.to_thread(_annotate_opening, job, dict(provenance), result)
        except Exception:  # noqa: BLE001 - l'annotation ne doit jamais perdre le nœud généré
            logger.exception("Annotation du nœud généré impossible (job %s)", job_id)
        job_manager.update_status(job_id, "completed", result=result)
        job_manager.append_event(
            job_id,
            {"type": "complete", "result": result, "call_id": _opening_call_id(provenance, result)},
        )

        duration_seconds = _calculate_duration(job)
        now = datetime.now(timezone.utc)
        logger.info(
            f"Génération terminée, cleanup automatique - job_id: {job_id}, durée: {duration_seconds:.2f}s, "
            f"timestamp: {now.isoformat()}",
            extra={
                'job_id': job_id,
                'duration_seconds': duration_seconds,
                'timestamp': now.isoformat(),
                'status': 'completed'
            }
        )
        # Une seule génération par job (génération multiple repoussée).
        return True
    if event.type == 'error':
        error_code = event.data.get("code")
        if error_code == "cancelled" or job_manager.is_cancelled(job_id):
            job_manager.update_status(job_id, "cancelled", error=event.data['message'])
        else:
            job_manager.update_status(job_id, "error", error=event.data['message'])
        error_payload: Dict[str, Any] = {
            "type": "error",
            "message": event.data["message"],
            **_sink_state(job),
        }
        if error_code:
            error_payload["code"] = error_code
        job_manager.append_event(job_id, error_payload)
        return True
    return False


async def stream_generation(
    job_id: str,
    orchestrator: UnityDialogueOrchestrator,
    last_event_id: Optional[int] = None,
) -> AsyncGenerator[str, None]:
    """Flux SSE d'un job : démarre la génération au premier abonné, puis suit son journal.

    Le journal est rejoué depuis le début (ou depuis ``last_event_id`` + 1 quand
    ``EventSource`` se reconnecte), si bien qu'un client revenu après un F5 retrouve
    le texte déjà produit puis la suite, ou le résultat si le job a fini entre-temps.
    Fermer ce flux n'arrête pas la génération.

    Args:
        job_id: ID du job à streamer.
        orchestrator: Orchestrateur Unity injecté via dépendance.
        last_event_id: Dernier événement reçu par le client (en-tête ``Last-Event-ID``).

    Yields:
        Chunks SSE au format ``id: N`` puis ``data: {...}``.
    """
    job_manager = get_job_manager()
    job = job_manager.get_job(job_id)

    if not job:
        yield format_sse({"type": "error", "message": GENERATION_LOST_MESSAGE, "code": "not_found"})
        return

    if job.get("status") == "queued":
        claimed = await job_manager.try_claim_stream_job(job_id)
        if claimed:
            is_variant = (job.get("params") or {}).get("variant") is True
            # La tâche copie le contexte à sa création : le type vaut pour l'appel et pour sa ligne d'arrêt.
            with usage_action("variant" if is_variant else "opening"):
                task = asyncio.create_task(run_generation(job_id, orchestrator))
            job_manager.register_task(job_id, task)
        elif job.get("status") == "queued":
            logger.warning(
                "Stream non réservé pour job %s (statut=%s)",
                job_id,
                job.get("status"),
                extra={"job_id": job_id, "status": job.get("status")},
            )
            yield format_sse({"type": "error", "message": "Impossible de démarrer le flux pour ce job"})
            return

    start_index = 0 if last_event_id is None else last_event_id + 1
    async for item in job_manager.follow_events(
        job_id, start_index, idle_timeout=SSE_HEARTBEAT_SECONDS
    ):
        if item is None:
            yield SSE_HEARTBEAT
            continue
        index, payload = item
        yield format_sse(payload, index)

    job_now = job_manager.get_job(job_id)
    if job_now is not None and not has_terminal_event(job_now):
        status_now = job_now.get("status")
        message = job_now.get("error") or f"Job en état terminal: {status_now}"
        yield format_sse({"type": "error", "message": message, "code": status_now})


async def stream_generation_with_billable_user(
    job_id: str,
    orchestrator: UnityDialogueOrchestrator,
    billable_user_id: str,
    last_event_id: Optional[int] = None,
) -> AsyncGenerator[str, None]:
    """Enveloppe ``stream_generation`` avec le bon ``get_billable_user_id()`` pour le flux SSE.

    Le middleware ne voit pas de Bearer sur les requêtes ``EventSource`` ; sans cette
    enveloppe, l'usage LLM serait attribué à ``default_user`` au lieu du propriétaire du job.

    Args:
        job_id: Identifiant du job.
        orchestrator: Orchestrateur Unity.
        billable_user_id: Même identifiant que pour la création du job (username ou id).
        last_event_id: Dernier événement reçu par le client, pour la reprise.

    Yields:
        Chunks SSE identiques à ``stream_generation``.
    """
    var_token = push_billable_user_id(billable_user_id)
    try:
        async for chunk in stream_generation(job_id, orchestrator, last_event_id):
            yield chunk
    finally:
        try:
            reset_billable_user_id(var_token)
        except ValueError:
            # Client parti (F5, onglet fermé) : le générateur est finalisé dans un autre
            # contexte, que le jeton ne peut pas restaurer. Ce contexte-là est abandonné,
            # il n'y a rien à remettre en place.
            logger.debug("Flux SSE %s fermé hors de son contexte d'origine", job_id)


@router.post(
    "/generate/jobs",
    response_model=GenerationJobResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_generation_job(
    job_data: GenerationJobCreate,
    request: Request,
    current_user: Annotated[dict, Depends(get_current_user)],
    auth_service: Annotated[AuthService, Depends(get_auth_service)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    orchestrator: Annotated[UnityDialogueOrchestrator, Depends(get_unity_dialogue_orchestrator)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    cost_service: Annotated[CostGovernanceService, Depends(get_cost_governance_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> GenerationJobResponse:
    """Crée un job de génération Unity Dialogue, une fois ses droits et son budget vérifiés.
    
    Args:
        job_data: Paramètres de génération (identiques à l'endpoint REST).
        request: Requête HTTP (pour construire l'URL de streaming).
        current_user: Utilisateur authentifié (émission du jeton SSE).
        auth_service: Émission du jeton SSE.
        usage_service: Annotation du nœud créé (``dialogue_id``).
        persistence_service: Droit d'édition du dialogue nommé.
        orchestrator: Construction du prompt estimé, la même que celle du job.
        token_service: Compte des tokens du prompt.
        pricing_service: Tarif du modèle demandé.
        cost_service: Budget mensuel de l'auteur.
        request_id: Identifiant de la requête.
        
    Returns:
        Job créé avec job_id et stream_url.
    """
    from api.routers.graph_router_helpers import require_generation_rights

    require_non_guest(current_user)
    await require_generation_rights(
        persistence_service, current_user, job_data.dialogue_id, None
    )
    await raise_if_opening_over_budget(
        job_data,
        orchestrator=orchestrator,
        token_service=token_service,
        pricing_service=pricing_service,
        cost_service=cost_service,
        request_id=request_id,
    )
    job_manager = get_job_manager()

    owner_username = _job_owner_label(current_user)
    job_id = job_manager.create_job(
        job_data.model_dump(mode='json'),
        owner_username=owner_username,
    )
    if job_data.dialogue_id:
        job = job_manager.get_job(job_id)
        if job is not None:
            # Le flux s'ouvre sans Bearer : l'auteur et ses droits sont lus ici.
            job["annotation_context"] = (usage_service, persistence_service, current_user)

    sse_token = create_sse_job_token(
        job_id=job_id,
        username=owner_username,
        auth_service=auth_service,
    )
    stream_url = (
        f"/api/v1/dialogues/generate/jobs/{job_id}/stream?sse_token={quote_plus(sse_token)}"
    )
    
    logger.info(f"Created generation job {job_id}", extra={'job_id': job_id})
    
    return GenerationJobResponse(
        job_id=job_id,
        stream_url=stream_url,
        status="queued",
    )


def _get_stream_orchestrator(
    request: Request,
    job_id: str,
) -> UnityDialogueOrchestrator:
    """Fournit un orchestrateur Unity configuré pour le job SSE."""
    # Conserver le job_id comme request_id pour la traçabilité.
    return get_unity_dialogue_orchestrator(request=request, request_id=job_id)


@router.get("/generate/jobs/{job_id}/stream", response_class=StreamingResponse)
async def stream_job(
    job_id: str,
    stream_auth: Annotated[SSEStreamAuth, Depends(authenticate_sse_stream)],
    orchestrator: Annotated[UnityDialogueOrchestrator, Depends(_get_stream_orchestrator)],
    last_event_id: Annotated[Optional[str], Header(alias="Last-Event-ID")] = None,
) -> StreamingResponse:
    """Endpoint SSE pour streamer la génération d'un job.

    Un job inconnu répond quand même en SSE, par un événement ``error`` : un
    ``EventSource`` ne lit pas le corps d'un 404, et l'utilisateur doit savoir que
    sa génération a été perdue (redémarrage du serveur) plutôt que voir un échec muet.

    Args:
        job_id: ID du job à streamer.
        last_event_id: En-tête envoyé par ``EventSource`` à la reconnexion.

    Returns:
        StreamingResponse avec chunks SSE.
    """
    job_manager = get_job_manager()
    job = job_manager.get_job(job_id)

    if job:
        _ensure_stream_allowed_for_job(job, stream_auth)

    billable_uid = _job_owner_label(stream_auth.user) or "user"

    return StreamingResponse(
        stream_generation_with_billable_user(
            job_id, orchestrator, billable_uid, parse_last_event_id(last_event_id)
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",  # Désactiver le buffering nginx
        },
    )


@router.post("/generate/jobs/{job_id}/cancel")
async def cancel_job(
    job_id: str,
    _user: Annotated[dict, Depends(get_current_user)],
) -> Dict[str, Any]:
    """Annule un job de génération en cours.
    
    Args:
        job_id: ID du job à annuler.
        
    Returns:
        Statut de l'annulation.
    """
    job_manager = get_job_manager()
    
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found")

    _ensure_job_owned_by(job, _user)

    state = _sink_state(job)
    success = job_manager.cancel_job(job_id, cancelled_payload={**CANCELLED_EVENT, **state})
    
    if not success:
        return {
            "success": False,
            "message": "Job already finished or cancelled",
            "job_id": job_id,
            **state,
        }
    
    # Attendre la fin (cleanup) avec timeout max 10s (Story 0.8 - AC #1)
    await job_manager.wait_for_completion(job_id, timeout_seconds=CANCEL_TIMEOUT_SECONDS)
    
    logger.info(f"Job {job_id} cancelled", extra={'job_id': job_id})
    
    return {
        "success": True,
        "message": "Job cancelled successfully",
        "job_id": job_id,
        **state,
    }
