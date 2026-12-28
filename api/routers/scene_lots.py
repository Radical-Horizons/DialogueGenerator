"""Router API — lot par emplacement d'une scène (story 20.12 lot A).

Aperçu (portées, exclusions, coût estimé, aucun appel LLM) et job de lot persisté qui écrit
un emplacement par appel (``execute_generate_node`` avec ``target_choice_index`` /
``target_outcome``). Le serveur n'écrit jamais dans le document : chaque résultat reste dans
le fichier du job, le front le pose (``applyGenerateNodeResponse``, lot B).

Le job FR88 (``batch-generate-from-nodes/jobs``, par parent) reste celui de la sélection
multiple ; ce router a son propre contrat. Hors du pré-filtre forfaitaire du middleware de
coût : son contrôle est l'estimation calculée ici, avant tout appel.
"""

from __future__ import annotations

import asyncio
import copy
import logging
from dataclasses import replace
from datetime import datetime, timezone
from typing import (
    AbstractSet,
    Annotated,
    Any,
    Dict,
    List,
    Mapping,
    Optional,
    Sequence,
    Set,
    Tuple,
)

from fastapi import APIRouter, Depends, Query, status

from api.authz import require_non_guest_user
from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_document_persistence_service,
    get_graph_node_orchestrator,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_request_id,
    get_scene_lot_job_manager,
    get_token_estimation_service,
)
from api.exceptions import (
    APIException,
    NotFoundException,
    ValidationException,
)
from services.billable_user import get_billable_user_id, push_billable_user_id, reset_billable_user_id
from api.routers.auth import get_current_user
from api.routers.graph_generation import execute_generate_node
from api.routers.graph_router_helpers import raise_if_over_budget, require_generation_rights
from api.schemas.batch_node_generation import BatchGenerateParentSpec
from api.schemas.graph import EstimateCostRequest, GenerateNodeRequest
from api.schemas.scene_lot import (
    SceneLotAppliedRequest,
    SceneLotCreateRequest,
    SceneLotGeneration,
    SceneLotJobResponse,
    SceneLotListResponse,
    SceneLotParentEstimate,
    SceneLotPreviewRequest,
    SceneLotPreviewResponse,
    SceneLotScopeCounts,
    SceneLotSlotResult,
    SceneSlotPayload,
)
from api.services.scene_lot_job_manager import BLOCKING_STATUSES, SceneLotJobManager
from api.services.in_memory_batch_job_manager import ACTIVE_STATUSES
from api.utils.graph_estimation import estimate_tokens_per_node, resolve_model_and_provider
from services.job_ownership import job_owner_key
from core.context.context_builder import ContextBuilder
from services.configuration_service import ConfigurationService
from services.cost_governance_service import CostGovernanceService
from services.document_persistence_service import DocumentPersistenceService
from services.generation_stream import describe_generation_error
from services.graph_choice_slots import TEST_OUTCOMES
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.graph_prompt_context import GraphPromptContextFactory, MemoizedPromptContextFactory
from services.llm_call_provenance import BilledCall, capture_llm_cost
from services.llm_cost_estimation import usd_to_eur
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_action import usage_action
from services.llm_usage_service import LLMUsageService
from services.scene_slots import (
    SCENE_LOT_HARD_MAX,
    SceneSlot,
    SlotFilters,
    SlotIdentity,
    SlotScope,
    choice_key_of,
    enumerate_scene_slots,
    select_scene_slots,
)
from services.token_estimation_service import TokenEstimationService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/scene-lots", dependencies=[Depends(get_current_user)])

_RESOURCE = "Lot"

_SLOTS_CHANGED = (
    "Des suites ont été écrites entre-temps. Le compte est refait : relancer le lot."
)

# Raisons d'un emplacement ignoré à la reprise : aucun appel, donc rien de facturé.
_SKIPPED_ALREADY_WRITTEN = "Emplacement déjà écrit depuis le lancement."
_SKIPPED_CHOICE_GONE = "Réponse supprimée depuis le lancement."
_SKIPPED_BUSY = "Suite déjà en cours de génération hors du lot."

# Champ de la cible d'un emplacement : ``targetNode`` sans test, sinon le champ de l'issue.
_OUTCOME_FIELDS: tuple[str, ...] = tuple(field for field, _name in TEST_OUTCOMES)


def _now() -> str:
    """Horodatage ISO UTC."""
    return datetime.now(timezone.utc).isoformat()


# --- emplacements et requêtes par parent -------------------------------------------------


def _counts(scope: SlotScope, selection: Any) -> SceneLotScopeCounts:
    """Comptes HTTP d'une sélection."""
    return SceneLotScopeCounts(
        scope=scope,
        slot_count=len(selection.slots),
        raw_count=selection.raw_count,
        removed_empty=selection.removed_empty,
        removed_unreached=selection.removed_unreached,
        removed_both=selection.removed_both,
        removed_depth=selection.removed_depth,
        removed_busy=selection.removed_busy,
    )


def _parent_spec(
    request_data: SceneLotGeneration, parent_node_id: str, *, required: bool
) -> Optional[BatchGenerateParentSpec]:
    """Requête de génération d'un parent : celle du front, sinon les défauts + son contenu.

    Args:
        request_data: Corps reçu.
        parent_node_id: Parent cherché.
        required: Au lancement, un parent sans requête ni défauts est refusé (``None``).
    """
    for spec in request_data.parents:
        if spec.parent_node_id == parent_node_id:
            return spec
    defaults = request_data.parent_defaults
    if defaults is None and required:
        return None
    content = next(
        (n for n in request_data.dialogue_nodes if isinstance(n, dict) and n.get("id") == parent_node_id),
        None,
    )
    if content is None:
        return None
    return BatchGenerateParentSpec(
        parent_node_id=parent_node_id,
        parent_node_content=content,
        context_selections=defaults.context_selections if defaults else {},
        user_instructions=defaults.user_instructions if defaults else "",
        npc_speaker_id=defaults.npc_speaker_id if defaults else None,
        player_character_id=defaults.player_character_id if defaults else None,
    )


def _settings_fields(request_data: SceneLotGeneration) -> Dict[str, Any]:
    """Réglages communs passés à chaque requête de génération ou d'estimation."""
    return {
        "dialogue_nodes": request_data.dialogue_nodes,
        "llm_model_identifier": request_data.llm_model_identifier,
        "narrative_tags": request_data.narrative_tags,
        "author_profile": request_data.author_profile,
        "max_choices": request_data.max_choices,
        "max_context_tokens": request_data.max_context_tokens,
        "reasoning_effort": request_data.reasoning_effort,
        "system_prompt_override": request_data.system_prompt_override,
        "game_rules": request_data.game_rules,
        **request_data.prompt_settings().model_dump(),
        "max_completion_tokens": request_data.max_completion_tokens,
        "intent_notes": request_data.intent_notes,
    }


def _spec_fields(spec: BatchGenerateParentSpec) -> Dict[str, Any]:
    """Champs d'un parent dans une requête ``generate-node`` / ``estimate-cost``."""
    return {
        "parent_node_id": spec.parent_node_id,
        "parent_node_content": spec.parent_node_content,
        "context_selections": spec.context_selections,
        "user_instructions": spec.user_instructions,
        "npc_speaker_id": spec.npc_speaker_id,
        "player_character_id": spec.player_character_id,
    }


def _busy_identities(request_data: SceneLotGeneration) -> Set[SlotIdentity]:
    """Suites qu'une génération isolée écrit déjà : les refaire les paierait deux fois."""
    return {
        (ref.parent_node_id, ref.choice_key, ref.outcome_rank) for ref in request_data.busy_slots
    }


def _choice_exists(nodes: Sequence[Any], parent_node_id: str, choice_key: str) -> bool:
    """La réponse visée est-elle encore dans la scène ?"""
    for node in nodes:
        if not isinstance(node, dict) or node.get("id") != parent_node_id:
            continue
        choices = node.get("choices")
        return isinstance(choices, list) and any(
            isinstance(choice, dict) and choice_key_of(choice, index) == choice_key
            for index, choice in enumerate(choices)
        )
    return False


def _match_remaining_slots(
    job: Mapping[str, Any],
    ok_keys: AbstractSet[str],
    dialogue_nodes: Sequence[Any],
    busy: AbstractSet[SlotIdentity],
) -> Tuple[List[SceneSlot], Dict[str, str]]:
    """Suites restantes d'un lot, retrouvées par leur réponse dans la scène actuelle.

    La clé d'un emplacement est positionnelle : après la suppression d'une réponse, elle en
    désigne une autre. L'emplacement rendu porte donc l'index actuel et garde la clé du job,
    sous laquelle ses résultats sont rangés. Un job antérieur à ``choice_key`` n'a que sa clé.

    Args:
        job: Lot à reprendre.
        ok_keys: Emplacements déjà écrits.
        dialogue_nodes: Scène actuelle.
        busy: Suites en génération hors du lot.

    Returns:
        Emplacements à écrire, puis raison de chaque emplacement ignoré (par clé du job).
    """
    slots = enumerate_scene_slots(dialogue_nodes)
    by_identity = {slot.identity: slot for slot in slots}
    by_key = {slot.key: slot for slot in slots}
    to_run: List[SceneSlot] = []
    skipped: Dict[str, str] = {}
    for raw in job.get("slots") or []:
        key = str(raw["key"])
        if key in ok_keys:
            continue
        parent_id = str(raw.get("parent_node_id") or "")
        choice_key = str(raw.get("choice_key") or "")
        current = (
            by_identity.get((parent_id, choice_key, raw.get("outcome_rank")))
            if choice_key
            else by_key.get(key)
        )
        if current is None:
            gone = bool(choice_key) and not _choice_exists(dialogue_nodes, parent_id, choice_key)
            skipped[key] = _SKIPPED_CHOICE_GONE if gone else _SKIPPED_ALREADY_WRITTEN
        elif current.identity in busy:
            skipped[key] = _SKIPPED_BUSY
        else:
            to_run.append(replace(current, key=key))
    return to_run, skipped


def _group_by_parent(slots: Sequence[SceneSlot]) -> Dict[str, List[SceneSlot]]:
    """Emplacements par parent, dans l'ordre de première apparition."""
    grouped: Dict[str, List[SceneSlot]] = {}
    for slot in slots:
        grouped.setdefault(slot.parent_node_id, []).append(slot)
    return grouped


def _estimate_slots(
    request_data: SceneLotGeneration,
    slots: Sequence[SceneSlot],
    model_id: str,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    prompt_context_factory: GraphPromptContextFactory,
    context_builder: ContextBuilder,
) -> List[SceneLotParentEstimate]:
    """Estimation d'``estimate-cost`` calculée une fois par parent, × ses emplacements (bloquant).

    Un emplacement = un appel LLM avec le prompt complet ; le prompt d'un parent est celui de
    son premier emplacement retenu (même historique, même fiche pour les autres).
    """
    factory = MemoizedPromptContextFactory(prompt_context_factory)
    settings = _settings_fields(request_data)
    estimates: List[SceneLotParentEstimate] = []
    for parent_id, parent_slots in _group_by_parent(slots).items():
        spec = _parent_spec(request_data, parent_id, required=False)
        if spec is None:
            continue
        first = parent_slots[0]
        estimate_request = EstimateCostRequest(
            **_spec_fields(spec),
            **settings,
            target_choice_index=first.choice_index,
            target_outcome=first.outcome,
            generate_all_choices=False,
        )
        prompt_tokens, completion_tokens = estimate_tokens_per_node(
            estimate_request,
            model_id,
            config_service=config_service,
            token_service=token_service,
            prompt_context_factory=factory,
            context_builder=context_builder,
        )
        estimates.append(
            SceneLotParentEstimate(
                parent_node_id=parent_id,
                slot_count=len(parent_slots),
                prompt_tokens_per_slot=prompt_tokens,
                completion_tokens_per_slot=completion_tokens,
            )
        )
    return estimates


def _totals(estimates: Sequence[SceneLotParentEstimate]) -> tuple[int, int, int]:
    """(prompt, réponse, emplacements) totaux des estimations."""
    prompt = sum(e.prompt_tokens_per_slot * e.slot_count for e in estimates)
    completion = sum(e.completion_tokens_per_slot * e.slot_count for e in estimates)
    return prompt, completion, sum(e.slot_count for e in estimates)


def _open_target_copy(content: Mapping[str, Any], slot: SceneSlot) -> Dict[str, Any]:
    """Copie du parent où la cible de l'emplacement est vidée si elle désigne un nœud absent.

    L'énumérateur compte ouverte une cible qui désigne un nœud absent (``listOpenSlots``) ;
    l'orchestrateur, lui, ne réécrit qu'une cible vide ou ``END``.
    """
    parent = copy.deepcopy(dict(content))
    choices = parent.get("choices")
    if not isinstance(choices, list) or not (0 <= slot.choice_index < len(choices)):
        return parent
    choice = choices[slot.choice_index]
    if not isinstance(choice, dict):
        return parent
    field = "targetNode" if slot.outcome_rank is None else _OUTCOME_FIELDS[slot.outcome_rank]
    if choice.get(field) and choice.get(field) != "END":
        choice[field] = None
    return parent


# --- lecture d'un job -------------------------------------------------------------------


def _job_response(job: Mapping[str, Any], busy: bool = False) -> SceneLotJobResponse:
    """État HTTP d'un job.

    Args:
        job: Job du magasin.
        busy: Vrai si sa tâche tourne encore (``has_live_task``).
    """
    results = {
        key: SceneLotSlotResult(**raw)
        for key, raw in (job.get("items") or {}).items()
        if isinstance(raw, dict)
    }
    return SceneLotJobResponse(
        job_id=str(job["job_id"]),
        dialogue_id=str(job.get("dialogue_id") or ""),
        status=job["status"],
        current=int(job.get("current") or 0),
        total=int(job.get("total") or 0),
        detail=str(job.get("detail") or ""),
        cancelled=bool(job.get("cancelled")),
        busy=busy,
        error=job.get("error"),
        model_id=job.get("model_id"),
        created_at=str(job.get("created_at") or ""),
        stopped_at=job.get("stopped_at") or None,
        slots=[SceneSlotPayload(**slot) for slot in job.get("slots") or []],
        results=results,
        prompt_tokens=int(job.get("prompt_tokens") or 0),
        completion_tokens=int(job.get("completion_tokens") or 0),
        estimated_cost_eur=float(job.get("estimated_cost_eur") or 0.0),
        spent_tokens=job.get("retried_tokens", 0) + sum(result.spent_tokens for result in results.values()),
        spent_cost_eur=usd_to_eur(
            job.get("retried_cost_usd", 0.0) + sum(result.cost_usd for result in results.values())
        ),
    )


def _visible_lots_of(current_user: Mapping[str, object]) -> Optional[str]:
    """Propriétaire dont l'appelant voit les lots ; ``None`` pour un administrateur, qui les voit tous."""
    return None if current_user.get("role") == "admin" else job_owner_key(current_user)


def _owned_job(
    job_manager: SceneLotJobManager,
    job_id: str,
    current_user: Mapping[str, object],
    request_id: Optional[str],
) -> Dict[str, Any]:
    """Job de l'appelant (admin compris) ; inconnu ou d'un autre : 404 (pas d'oracle)."""
    job = job_manager.get_job(job_id)
    if job is None or (
        job.get("owner_username") != job_owner_key(current_user)
        and current_user.get("role") != "admin"
    ):
        raise NotFoundException(resource_type=_RESOURCE, resource_id=job_id, request_id=request_id)
    return job


def _refuse_if_lot_busy(
    job_manager: SceneLotJobManager, job: Mapping[str, Any], request_id: Optional[str]
) -> None:
    """409 si le lot tourne encore : actif, ou interrompu mais son appel en cours pas fini.

    Reprendre alors lancerait une seconde tâche sur les mêmes emplacements (appels et
    facturation en double).
    """
    if job.get("status") in ACTIVE_STATUSES or job_manager.has_live_task(str(job["job_id"])):
        raise APIException(
            status_code=409,
            code="JOB_ALREADY_RUNNING",
            message="Ce lot est déjà en cours de traitement",
            details={"job_id": job["job_id"]},
            request_id=request_id,
        )


def _refuse_if_another_lot_writes(
    job_manager: SceneLotJobManager, dialogue_id: str, request_id: Optional[str]
) -> None:
    """409 si le lot d'un autre auteur écrit en ce moment dans ce dialogue.

    Arrêté, il n'arrête que lui : personne d'autre ne pourrait le reprendre ni l'abandonner.
    """
    if job_manager.is_writing(dialogue_id):
        raise APIException(
            status_code=409,
            code="SCENE_LOT_BUSY",
            message="Un autre auteur a un lot en cours sur cette scène : attendez qu'il finisse.",
            request_id=request_id,
        )


def _refuse_if_dialogue_has_lot(
    job_manager: SceneLotJobManager,
    dialogue_id: str,
    current_user: Mapping[str, object],
    request_id: Optional[str],
) -> None:
    """409 avec l'id du lot si l'appelant en a déjà un ouvert ici (à reprendre ou abandonner)."""
    existing = job_manager.find_for_dialogue(dialogue_id, _visible_lots_of(current_user))
    if existing is not None and existing.get("status") in BLOCKING_STATUSES:
        raise APIException(
            status_code=409,
            code="SCENE_LOT_EXISTS",
            message="Cette scène a déjà un lot : reprenez-le ou abandonnez-le.",
            details={"job_id": existing["job_id"], "status": existing.get("status")},
            request_id=request_id,
        )
    _refuse_if_another_lot_writes(job_manager, dialogue_id, request_id)


# --- exécution --------------------------------------------------------------------------


async def _run_scene_lot(
    job_id: str,
    *,
    slots: List[SceneSlot],
    requests: Dict[str, GenerateNodeRequest],
    done_count: int,
    job_manager: SceneLotJobManager,
    current_user: Mapping[str, object],
    billable_user_id: str,
    config_service: ConfigurationService,
    orchestrator: GraphNodeOrchestrator,
    usage_service: LLMUsageService,
    context_builder: ContextBuilder,
    persistence_service: DocumentPersistenceService,
) -> None:
    """Écrit les emplacements un par un ; chaque résultat est enregistré dès qu'il arrive.

    Un échec d'emplacement devient un résultat ``error`` et le lot continue. Interrompre ou
    abandonner prend effet entre deux emplacements (l'appel en cours va à son terme et son
    résultat est gardé).
    """
    token = push_billable_user_id(billable_user_id)
    try:
        current = done_count
        for slot in slots:
            if job_manager.is_cancelled(job_id):
                break
            job_manager.set_progress(job_id, current, slot.key)
            provenance: Dict[str, str] = {}
            billed: List[BilledCall] = []
            result: Dict[str, Any] = {"key": slot.key}
            try:
                with usage_action("lot"), capture_llm_cost() as billed:
                    response = await execute_generate_node(
                        requests[slot.key],
                        current_user=current_user,
                        config_service=config_service,
                        orchestrator=orchestrator,
                        usage_service=usage_service,
                        context_builder=context_builder,
                        persistence_service=persistence_service,
                        request_id=f"{job_id}:{slot.key}",
                        provenance_out=provenance,
                    )
                node = response.node or {}
                node_id = node.get("id") if isinstance(node, dict) else None
                result.update(
                    status="ok",
                    response=response.model_dump(mode="json", by_alias=True),
                    call_id=provenance.get(str(node_id)) if node_id else None,
                )
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - un emplacement en échec n'arrête pas le lot
                message = describe_generation_error(exc)[0]
                logger.warning("Lot %s : emplacement %s en échec : %s", job_id, slot.key, exc, exc_info=True)
                result.update(status="error", error=message or type(exc).__name__)
            result.update(
                cost_usd=sum(call.cost_usd for call in billed),
                spent_tokens=sum(call.prompt_tokens + call.completion_tokens for call in billed),
                finished_at=_now(),
            )
            job_manager.record_item(job_id, slot.key, result)
            current += 1
            job_manager.set_progress(job_id, current, "")
        cancelled = job_manager.is_cancelled(job_id)
        job_manager.complete(job_id, status="cancelled" if cancelled else "completed")
    except asyncio.CancelledError:
        # Arrêt du process : le fichier relu au démarrage passera le job en ``interrupted``.
        raise
    except Exception as exc:  # noqa: BLE001
        logger.exception("Lot de scène %s échoué", job_id)
        job_manager.complete(job_id, status="error", error=describe_generation_error(exc)[0])
    finally:
        reset_billable_user_id(token)


# --- routes ------------------------------------------------------------------------------


@router.post("/preview", response_model=SceneLotPreviewResponse, status_code=status.HTTP_200_OK)
async def preview_scene_lot(
    _current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_data: SceneLotPreviewRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    token_service: Annotated[TokenEstimationService, Depends(get_token_estimation_service)],
    pricing_service: Annotated[LLMPricingService, Depends(get_llm_pricing_service)],
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    prompt_context_factory: Annotated[
        GraphPromptContextFactory, Depends(get_graph_prompt_context_factory)
    ],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SceneLotPreviewResponse:
    """Comptes de chaque portée, emplacements retenus et coût total estimé, sans appel LLM."""
    if request_data.scope in ("choice", "node") and not request_data.parent_node_id:
        raise ValidationException(
            message="Choisir une réplique pour cette portée.",
            request_id=request_id,
        )
    if request_data.scope == "choice" and request_data.choice_index is None:
        raise ValidationException(
            message="Choisir une réponse pour cette portée.",
            request_id=request_id,
        )
    f = request_data.filters
    filters = SlotFilters(
        skip_empty_responses=f.skip_empty_responses,
        skip_unreached=f.skip_unreached,
        max_depth=f.max_depth,
    )
    slots = enumerate_scene_slots(request_data.dialogue_nodes)
    busy = _busy_identities(request_data)
    scopes: List[SceneLotScopeCounts] = []
    selected = None
    for scope in ("choice", "node", "level", "scene"):
        if scope in ("choice", "node") and not request_data.parent_node_id:
            continue
        if scope == "choice" and request_data.choice_index is None:
            continue
        selection = select_scene_slots(
            slots,
            scope,
            filters,
            parent_node_id=request_data.parent_node_id,
            choice_index=request_data.choice_index,
            busy=busy,
        )
        scopes.append(_counts(scope, selection))
        if scope == request_data.scope:
            selected = selection
    assert selected is not None
    model_id, _provider = resolve_model_and_provider(request_data.llm_model_identifier)
    estimates = await asyncio.to_thread(
        _estimate_slots,
        request_data,
        selected.slots,
        model_id,
        config_service=config_service,
        token_service=token_service,
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
    )
    prompt_tokens, completion_tokens, _count = _totals(estimates)
    cost_usd = (
        pricing_service.calculate_cost(model_id, prompt_tokens, completion_tokens)
        if estimates
        else 0.0
    )
    return SceneLotPreviewResponse(
        counts=_counts(request_data.scope, selected),
        scopes=scopes,
        slots=[SceneSlotPayload(**slot.as_dict()) for slot in selected.slots],
        parents=estimates,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        estimated_cost_usd=cost_usd,
        estimated_cost_eur=usd_to_eur(cost_usd),
        model_id=model_id,
    )


@router.post("", response_model=SceneLotJobResponse, status_code=status.HTTP_202_ACCEPTED)
async def start_scene_lot(
    _current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_data: SceneLotCreateRequest,
    job_manager: Annotated[SceneLotJobManager, Depends(get_scene_lot_job_manager)],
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
) -> SceneLotJobResponse:
    """Lance un lot (ou reprend ``resume_job_id``) : budget sur l'estimation, puis tâche en série.

    Refus avant tout appel : 403 (dialogue d'un autre auteur), 422 (emplacement fermé ou inconnu, parent sans requête, plafond),
    409 (lot déjà ouvert par l'appelant, lot abandonné, lot en cours, le sien ou celui d'un autre), 429 (budget).
    """
    await require_generation_rights(
        persistence_service, _current_user, request_data.dialogue_id, request_id
    )
    owner = job_owner_key(_current_user)
    busy = _busy_identities(request_data)
    skipped: Dict[str, str] = {}

    if request_data.resume_job_id:
        job = _owned_job(job_manager, request_data.resume_job_id, _current_user, request_id)
        if job.get("status") == "abandoned":
            raise APIException(
                status_code=409,
                code="SCENE_LOT_ABANDONED",
                message="Ce lot a été abandonné : il ne se reprend plus.",
                details={"job_id": job["job_id"]},
                request_id=request_id,
            )
        _refuse_if_lot_busy(job_manager, job, request_id)
        if job.get("dialogue_id") != request_data.dialogue_id:
            raise ValidationException(
                message="Ce lot appartient à un autre dialogue.",
                details={"job_id": job["job_id"], "dialogue_id": job.get("dialogue_id")},
                request_id=request_id,
            )
        _refuse_if_another_lot_writes(job_manager, request_data.dialogue_id, request_id)
        ok = {
            key
            for key, item in (job.get("items") or {}).items()
            if isinstance(item, dict) and item.get("status") == "ok"
        }
        # Fermé depuis (écrit à la main, posé par le front, réponse supprimée) : marqué, pas rappelé.
        to_run, skipped = _match_remaining_slots(job, ok, request_data.dialogue_nodes, busy)
        done_count = len(ok)
    else:
        _refuse_if_dialogue_has_lot(job_manager, request_data.dialogue_id, _current_user, request_id)
        keys = list(dict.fromkeys(request_data.slot_keys))
        if not keys:
            raise ValidationException(message="Aucun emplacement à écrire.", request_id=request_id)
        if len(keys) > SCENE_LOT_HARD_MAX:
            raise ValidationException(
                message=(
                    f"Lot trop grand : {SCENE_LOT_HARD_MAX} suites au plus. "
                    "Réduire la portée ou la profondeur."
                ),
                details={"count": len(keys)},
                request_id=request_id,
            )
        current = {slot.key: slot for slot in enumerate_scene_slots(request_data.dialogue_nodes)}
        closed = [key for key in keys if key not in current]
        if closed:
            raise ValidationException(
                message=_SLOTS_CHANGED,
                details={"closed_keys": closed},
                request_id=request_id,
            )
        to_run = [current[key] for key in keys if current[key].identity not in busy]
        if not to_run:
            raise ValidationException(
                message=_SLOTS_CHANGED,
                request_id=request_id,
            )
        done_count = 0

    specs: Dict[str, BatchGenerateParentSpec] = {}
    for parent_id in _group_by_parent(to_run):
        spec = _parent_spec(request_data, parent_id, required=True)
        if spec is None:
            raise ValidationException(
                message="Le lot n'a pas pu être préparé. Relancer l'estimation.",
                details={"parent_node_id": parent_id},
                request_id=request_id,
            )
        specs[parent_id] = spec

    model_id, _provider = resolve_model_and_provider(request_data.llm_model_identifier)
    prompt_tokens = completion_tokens = 0
    estimated_cost = 0.0
    if to_run:
        estimates = await asyncio.to_thread(
            _estimate_slots,
            request_data,
            to_run,
            model_id,
            config_service=config_service,
            token_service=token_service,
            prompt_context_factory=prompt_context_factory,
            context_builder=context_builder,
        )
        prompt_tokens, completion_tokens, slot_count = _totals(estimates)
        estimated_cost = pricing_service.calculate_cost(model_id, prompt_tokens, completion_tokens)
        raise_if_over_budget(
            cost_service,
            estimated_cost,
            request_id,
            parent_count=len(specs),
            slot_count=slot_count,
        )

    settings = _settings_fields(request_data)
    requests = {
        slot.key: GenerateNodeRequest(
            **{
                **_spec_fields(specs[slot.parent_node_id]),
                "parent_node_content": _open_target_copy(
                    specs[slot.parent_node_id].parent_node_content, slot
                ),
            },
            **settings,
            choices_mode=request_data.choices_mode,
            dialogue_id=request_data.dialogue_id,
            target_choice_index=slot.choice_index,
            target_outcome=slot.outcome,
            generate_all_choices=False,
        )
        for slot in to_run
    }

    if request_data.resume_job_id:
        job_id = request_data.resume_job_id
        # Revérifié après l'estimation (``to_thread``) : deux reprises simultanées.
        _refuse_if_lot_busy(
            job_manager, _owned_job(job_manager, job_id, _current_user, request_id), request_id
        )
        _refuse_if_another_lot_writes(job_manager, request_data.dialogue_id, request_id)
        job_manager.prepare_resume(job_id, [])
        for key, reason in skipped.items():
            job_manager.record_item(
                job_id,
                key,
                {
                    "key": key,
                    "status": "skipped",
                    "error": reason,
                    "finished_at": _now(),
                },
            )
        done_count += len(skipped)
        logger.info("Reprise du lot %s : %d emplacement(s) restant(s)", job_id, len(to_run))
    else:
        # Revérifié après l'estimation (``to_thread``) : deux lancements simultanés.
        _refuse_if_dialogue_has_lot(job_manager, request_data.dialogue_id, _current_user, request_id)
        job_id = job_manager.create_job(
            dialogue_id=request_data.dialogue_id,
            owner_username=owner,
            slots=[slot.as_dict() for slot in to_run],
            model_id=model_id,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            estimated_cost_eur=usd_to_eur(estimated_cost),
        )

    task = asyncio.create_task(
        _run_scene_lot(
            job_id,
            slots=to_run,
            requests=requests,
            done_count=done_count,
            job_manager=job_manager,
            current_user=_current_user,
            billable_user_id=get_billable_user_id(),
            config_service=config_service,
            orchestrator=orchestrator,
            usage_service=usage_service,
            context_builder=context_builder,
            persistence_service=persistence_service,
        )
    )
    job_manager.register_task(job_id, task)
    started = job_manager.get_job(job_id)
    assert started is not None
    return _job_response(started, busy=job_manager.has_live_task(job_id))


@router.get("", response_model=SceneLotListResponse)
async def get_scene_lot_for_dialogue(
    dialogue_id: Annotated[str, Query(min_length=1)],
    job_manager: Annotated[SceneLotJobManager, Depends(get_scene_lot_job_manager)],
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
) -> SceneLotListResponse:
    """Lot de l'appelant sur ce dialogue : l'ouvert, sinon le dernier (``job`` nul sinon)."""
    job = job_manager.find_for_dialogue(dialogue_id, _visible_lots_of(current_user))
    return SceneLotListResponse(
        job=_job_response(job, busy=job_manager.has_live_task(str(job["job_id"]))) if job else None
    )


@router.get("/{job_id}", response_model=SceneLotJobResponse)
async def get_scene_lot(
    job_id: str,
    job_manager: Annotated[SceneLotJobManager, Depends(get_scene_lot_job_manager)],
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SceneLotJobResponse:
    """État du lot et résultats déjà écrits, par clé d'emplacement."""
    job = _owned_job(job_manager, job_id, current_user, request_id)
    return _job_response(job, busy=job_manager.has_live_task(job_id))


@router.post("/{job_id}/cancel", response_model=SceneLotJobResponse)
async def cancel_scene_lot(
    job_id: str,
    job_manager: Annotated[SceneLotJobManager, Depends(get_scene_lot_job_manager)],
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SceneLotJobResponse:
    """Interrompt le lot après l'emplacement en cours ; il se reprend (``resume_job_id``)."""
    job = _owned_job(job_manager, job_id, current_user, request_id)
    if job.get("status") != "abandoned":
        job_manager.cancel_job(job_id)
    return _job_response(job, busy=job_manager.has_live_task(job_id))


@router.post("/{job_id}/abandon", response_model=SceneLotJobResponse)
async def abandon_scene_lot(
    job_id: str,
    job_manager: Annotated[SceneLotJobManager, Depends(get_scene_lot_job_manager)],
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SceneLotJobResponse:
    """Abandonne le lot : statut terminal, plus de reprise ; ses résultats restent lisibles.

    Le front n'offre pas l'abandon tant que ``busy`` : le résultat payé de l'appel en cours arrive.
    """
    job = _owned_job(job_manager, job_id, current_user, request_id)
    job_manager.abandon(job_id)
    return _job_response(job)


@router.post("/{job_id}/applied", response_model=SceneLotJobResponse)
async def acknowledge_scene_lot_results(
    job_id: str,
    body: SceneLotAppliedRequest,
    job_manager: Annotated[SceneLotJobManager, Depends(get_scene_lot_job_manager)],
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SceneLotJobResponse:
    """Note les résultats traités par le front : ils ne seront plus reposés (rejet, undo)."""
    job = _owned_job(job_manager, job_id, current_user, request_id)
    job_manager.mark_applied(job_id, body.keys)
    return _job_response(job, busy=job_manager.has_live_task(job_id))
