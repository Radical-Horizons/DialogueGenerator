"""Router pour les endpoints de suivi d'utilisation LLM."""
import asyncio
import logging
from dataclasses import asdict
from datetime import date, datetime, tzinfo
from pathlib import Path
from typing import Annotated, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Response, status

from api.routers.auth import get_current_user

from api.dependencies import (
    get_config_service,
    get_document_persistence_service,
    get_llm_usage_service,
    get_request_id,
    require_non_guest,
)
from api.exceptions import (
    AuthorizationException,
    InternalServerException,
    NotFoundException,
    ValidationException,
)
from services.billable_user import get_billable_user_id
from api.schemas.llm_usage import (
    AllDialoguesCostResponse,
    ContextRelevanceHistoryEntry,
    ContextRelevanceHistoryResponse,
    ContextRelevanceReportResponse,
    ContextSectionUsageEntityGroup,
    ContextSectionUsageFlatItem,
    ContextSectionUsageItem,
    ContextSectionUsageReportResponse,
    DialogueCostResponse,
    DialogueCostSummaryEntry,
    GenerationLogEntry,
    GenerationLogsResponse,
    LLMUsageHistoryResponse,
    LLMUsageRecordResponse,
    LLMUsageStatisticsResponse,
    NodeCostEntry,
    OptionKeptRequest,
    OptionKeptResponse,
    RestoreNodeCallsRequest,
    UsageAccountOption,
    UsageDayResponse,
    UsageDurationGroupResponse,
    UsageModelCost,
    UsagePreviousPeriod,
    UsageReplyResponse,
)
from api.utils.dialogue_read_access import readable_dialogue_id
from services.context_relevance_scoring import extract_generated_plain_text
from services.configuration_service import ConfigurationService
from services.document_id_validation import validate_document_id
from services.dialogue_access import DialogueAccessDeniedError
from services.document_persistence_service import DocumentPersistenceService
from services.llm_usage_action import action_label
from services.llm_usage_export import usage_csv
from services.llm_usage_reply import UsageReply, UsageReplyResolver
from services.llm_usage_service import LLMUsageService
from services.llm_usage_stats import (
    UNKNOWN_ACCOUNT_KEY,
    DurationGroup,
    PeriodFigures,
    UsageCall,
    UsageDay,
    UsageSort,
    account_label,
    accounts_present,
    calls_in_period,
    filter_calls,
    groups_by_action,
    groups_by_model,
    models_present,
    period_figures,
    previous_period,
    sort_calls,
    usage_days,
)

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


def _context_section_usage_to_response(
    dialogue_id: str,
    node_id: str,
    raw: dict,
    generated_preview: str,
) -> ContextSectionUsageReportResponse:
    """Construit le schéma HTTP à partir du dict persisté / calculé."""
    groups = [
        ContextSectionUsageEntityGroup(
            entity_type=g["entity_type"],
            entity_label=g["entity_label"],
            sections=[ContextSectionUsageItem(**s) for s in g.get("sections", [])],
        )
        for g in raw.get("entity_groups", [])
    ]
    weak = [ContextSectionUsageFlatItem(**x) for x in raw.get("weak_sections", [])]
    refl = [ContextSectionUsageFlatItem(**x) for x in raw.get("reflected_sections", [])]
    return ContextSectionUsageReportResponse(
        record_present=True,
        dialogue_id=dialogue_id,
        node_id=node_id,
        request_id=raw.get("request_id"),
        method=str(raw.get("method", "unknown")),
        computation_ms=int(raw.get("computation_ms", 0)),
        computed_at=str(raw.get("computed_at", "")),
        reflected_threshold_percent=float(raw.get("reflected_threshold_percent", 40.0)),
        entity_groups=groups,
        weak_sections=weak,
        reflected_sections=refl,
        weak_section_count=int(raw.get("weak_section_count", len(weak))),
        reflected_section_count=int(raw.get("reflected_section_count", len(refl))),
        generated_plain_preview=generated_preview,
        parser_note=raw.get("parser_note"),
    )


def usage_zone(
    request_id: Annotated[str, Depends(get_request_id)],
    timezone: Annotated[
        str,
        Query(
            max_length=64,
            description="Fuseau IANA de l'auteur (ex. Europe/Paris) : chaque jour y va de minuit à minuit",
        ),
    ] = "UTC",
) -> tzinfo:
    """Fuseau où se comptent les jours de l'écran et de l'export.

    Raises:
        ValidationException: Si le fuseau est inconnu.
    """
    try:
        return ZoneInfo(timezone)
    except (KeyError, ValueError, OSError) as error:
        # Un nom de dossier (« Europe ») lève OSError, un chemin ValueError.
        raise ValidationException(
            message="Fuseau horaire inconnu",
            details={"timezone": timezone},
            request_id=request_id,
        ) from error


def _period_bounds(
    start_date: Optional[date], end_date: Optional[date], zone: tzinfo
) -> tuple[date, date]:
    """Bornes de la période, incluses : par défaut 30 jours, aujourd'hui compris."""
    end = end_date or datetime.now(zone).date()
    return start_date or date.fromordinal(max(end.toordinal() - 29, 1)), end


def _reply_resolver(
    persistence_service: DocumentPersistenceService,
    config_service: ConfigurationService,
    usage_service: LLMUsageService,
    current_user: dict[str, object],
) -> UsageReplyResolver:
    """Recherche des répliques écrites, dans les dossiers configurés (bloquant)."""
    base_dir = config_service.get_unity_dialogues_path()
    journal_dir = config_service.get_unity_journal_path()
    return UsageReplyResolver(
        persistence_service,
        Path(base_dir) if base_dir else None,
        Path(journal_dir) if isinstance(journal_dir, (str, Path)) else None,
        current_user,
        usage_service.get_kept_options(),
    )


def _reply_response(reply: Optional[UsageReply]) -> Optional[UsageReplyResponse]:
    """Réplique d'un appel, au format HTTP."""
    return None if reply is None else UsageReplyResponse(**asdict(reply))


def _call_response(
    call: UsageCall, reply: Optional[UsageReply], *, shows_error: bool
) -> LLMUsageRecordResponse:
    """Ligne d'historique d'un appel.

    ``shows_error`` : le message d'un échec peut citer la réponse du modèle, donc le texte d'une
    scène ; seuls l'auteur de l'appel et l'administrateur le lisent.
    """
    record = call.record
    return LLMUsageRecordResponse(
        request_id=record.request_id,
        timestamp=call.timestamp,
        model_name=record.model_name,
        prompt_tokens=call.prompt_tokens,
        completion_tokens=call.completion_tokens,
        total_tokens=call.total_tokens,
        estimated_cost=call.cost_usd,
        duration_ms=call.duration_ms,
        success=record.success,
        endpoint=record.endpoint,
        k_variants=record.k_variants,
        error_message=record.error_message if shows_error else None,
        action=call.action,
        action_label=action_label(call.action),
        account_label=account_label(call.account),
        outcome=call.outcome,
        reply=_reply_response(reply),
    )


def _group_response(group: DurationGroup) -> UsageDurationGroupResponse:
    """Durées d'un groupe, au format HTTP."""
    return UsageDurationGroupResponse(
        key=group.key,
        label=group.label,
        calls_count=group.figures.calls_count,
        median_duration_ms=group.figures.median_ms,
        p95_duration_ms=group.figures.p95_ms,
    )


def _day_response(day: UsageDay) -> UsageDayResponse:
    """Chiffres d'un jour, au format HTTP."""
    return UsageDayResponse(
        date=day.day.isoformat(),
        cost_by_model=[UsageModelCost(model=m, cost=c) for m, c in day.cost_by_model.items()],
        **_figures_fields(day.figures),
    )


def _figures_fields(figures: PeriodFigures) -> dict[str, float | int | None]:
    """Champs communs à un jour et à une période."""
    return {
        "calls_count": figures.durations.calls_count,
        "success_count": figures.durations.success_count,
        "error_count": figures.error_count,
        "interrupted_count": figures.interrupted_count,
        "median_duration_ms": figures.durations.median_ms,
        "total_cost": figures.cost_usd,
    }


@router.get(
    "/history",
    response_model=LLMUsageHistoryResponse,
    status_code=status.HTTP_200_OK
)
def get_usage_history(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)],
    zone: Annotated[tzinfo, Depends(usage_zone)],
    start_date: Optional[date] = Query(
        default=None,
        description="Premier jour (inclus), dans le fuseau demandé. Par défaut: 29 jours avant end_date, soit 30 jours en tout."
    ),
    end_date: Optional[date] = Query(
        default=None,
        description="Dernier jour (inclus), dans le fuseau demandé. Par défaut: aujourd'hui."
    ),
    model: Optional[str] = Query(
        default=None,
        alias="model",
        description="Filtrer par nom de modèle (ex: gpt-4o)"
    ),
    account: Optional[str] = Query(
        default=None, description="Compte, tel que `accounts[].value` des statistiques le donne"
    ),
    sort: UsageSort = Query(default="date_desc", description="Tri de toute la période, avant la pagination"),
    page: int = Query(default=1, ge=1, description="Numéro de page"),
    page_size: int = Query(default=50, ge=1, le=200, description="Taille de la page")
) -> LLMUsageHistoryResponse:
    """Appels d'une période, tous comptes confondus, triés puis paginés.

    Chaque compte voit les mêmes lignes ; seuls dépendent du lecteur la réplique (droit de lire sa
    scène) et le message d'un échec (auteur de l'appel).

    Args:
        current_user: Lecteur (droit d'ouvrir la scène d'une réplique).
        usage_service: Suivi d'usage.
        persistence_service: Lecture des scènes, droits compris.
        config_service: Dossier des scènes.
        request_id: ID de la requête.
        zone: Fuseau des jours.
        start_date: Date de début (optionnel).
        end_date: Date de fin (optionnel).
        model: Filtrer par modèle (optionnel).
        account: Filtrer par compte (optionnel).
        sort: Date ou durée, dans un sens ou l'autre.
        page: Numéro de page.
        page_size: Taille de la page.

    Raises:
        InternalServerException: Si la récupération échoue.
    """
    start, end = _period_bounds(start_date, end_date, zone)

    def read() -> LLMUsageHistoryResponse:
        """Lit les fichiers d'usage, puis les scènes de la seule page servie."""
        period_calls = usage_service.get_period_calls(start, end, zone)
        calls = sort_calls(filter_calls(period_calls, model, account), sort)
        served = calls[(page - 1) * page_size : page * page_size]
        replies = _reply_resolver(persistence_service, config_service, usage_service, current_user)
        reader = None if current_user.get("role") == "admin" else get_billable_user_id()
        return LLMUsageHistoryResponse(
            records=[
                _call_response(
                    call,
                    replies.resolve(call.record),
                    shows_error=reader is None or call.record.billable_user_id == reader,
                )
                for call in served
            ],
            total=len(calls),
            page=page,
            page_size=page_size,
            total_pages=(len(calls) + page_size - 1) // page_size,
        )

    try:
        return read()
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération de l'historique LLM (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération de l'historique d'utilisation LLM",
            details={"error": str(e)},
            request_id=request_id
        )


@router.get(
    "/dialogue/{dialogue_id}/costs",
    response_model=DialogueCostResponse,
    status_code=status.HTTP_200_OK,
)
def get_dialogue_costs(
    dialogue_id: Annotated[str, Depends(readable_dialogue_id)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> DialogueCostResponse:
    """Récupère le breakdown détaillé des coûts LLM pour un dialogue.

    Args:
        dialogue_id: Identifiant du dialogue (nom du fichier JSON Unity).
        usage_service: Service de tracking injecté.
        request_id: ID de la requête.

    Returns:
        Coût total, nombre de nœuds générés, coût moyen et détail par nœud.

    Raises:
        InternalServerException: Si la récupération échoue.
    """
    try:
        data = usage_service.get_dialogue_costs(dialogue_id)
        return DialogueCostResponse(
            dialogue_id=data["dialogue_id"],
            total_cost_eur=data["total_cost_eur"],
            node_count=data["node_count"],
            avg_cost_per_node_eur=data["avg_cost_per_node_eur"],
            breakdown=[NodeCostEntry(**entry) for entry in data["breakdown"]],
        )
    except Exception as e:
        logger.exception(
            f"Erreur lors de la récupération des coûts dialogue (dialogue_id: {dialogue_id}, "
            f"request_id: {request_id})"
        )
        raise InternalServerException(
            message="Erreur lors de la récupération des coûts du dialogue",
            details={"error": str(e), "dialogue_id": dialogue_id},
            request_id=request_id,
        )


@router.get(
    "/dialogue/{dialogue_id}/generation-logs",
    response_model=GenerationLogsResponse,
    status_code=status.HTTP_200_OK,
)
def get_generation_logs(
    dialogue_id: Annotated[str, Depends(readable_dialogue_id)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    request_id: Annotated[str, Depends(get_request_id)],
    start_date: Optional[date] = Query(default=None, description="Date de début (incluse)"),
    end_date: Optional[date] = Query(default=None, description="Date de fin (incluse)"),
    model_name: Optional[str] = Query(default=None, alias="model_name", description="Filtrer par modèle / provider"),
) -> GenerationLogsResponse:
    """Récupère les logs de génération pour un dialogue (Story 1.15).
    
    Liste chronologique (plus récent en premier) avec prompt, réponse, coût, tokens, statut.
    Filtres optionnels : période (start_date, end_date), provider (model_name).
    """
    try:
        data = usage_service.get_generation_logs(
            dialogue_id=dialogue_id,
            start_date=start_date,
            end_date=end_date,
            model_name=model_name,
        )
        return GenerationLogsResponse(
            entries=[GenerationLogEntry(**e) for e in data["entries"]],
            total_count=data["total_count"],
            total_cost_eur=data["total_cost_eur"],
        )
    except Exception as e:
        logger.exception(
            f"Erreur lors de la récupération des generation-logs (dialogue_id: {dialogue_id}, "
            f"request_id: {request_id})"
        )
        raise InternalServerException(
            message="Erreur lors de la récupération des logs de génération",
            details={"error": str(e), "dialogue_id": dialogue_id},
            request_id=request_id,
        )


@router.get(
    "/dialogue/{dialogue_id}/nodes/{node_id}/context-relevance",
    response_model=ContextRelevanceReportResponse,
    status_code=status.HTTP_200_OK,
)
def get_node_context_relevance(
    dialogue_id: Annotated[str, Depends(readable_dialogue_id)],
    node_id: str,
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> ContextRelevanceReportResponse:
    """Rapport de pertinence contexte GDD pour un nœud généré (Story 3.6)."""
    try:
        raw = usage_service.get_context_relevance_for_node(dialogue_id, node_id)
        if raw is None:
            return ContextRelevanceReportResponse(
                record_present=False,
                dialogue_id=dialogue_id,
                node_id=node_id,
                request_id=None,
                score_percent=0.0,
                breakdown_by_type={},
                reflected_types=[],
                weak_types=[],
                low_context_warning=False,
                low_threshold_percent=30.0,
                method="none",
                computation_ms=0,
                computed_at="",
                suggestions_hints=[],
            )
        return ContextRelevanceReportResponse(
            record_present=True,
            dialogue_id=dialogue_id,
            node_id=node_id,
            request_id=raw.get("request_id"),
            score_percent=float(raw["score_percent"]),
            breakdown_by_type=dict(raw.get("breakdown_by_type", {})),
            reflected_types=list(raw.get("reflected_types", [])),
            weak_types=list(raw.get("weak_types", [])),
            low_context_warning=bool(raw.get("low_context_warning", False)),
            low_threshold_percent=float(raw.get("low_threshold_percent", 30.0)),
            method=str(raw.get("method", "unknown")),
            computation_ms=int(raw.get("computation_ms", 0)),
            computed_at=str(raw.get("computed_at", "")),
            suggestions_hints=list(raw.get("suggestions_hints", [])),
        )
    except Exception as e:
        logger.exception(
            "Erreur context-relevance (dialogue_id=%s, node_id=%s, request_id=%s)",
            dialogue_id,
            node_id,
            request_id,
        )
        raise InternalServerException(
            message="Erreur lors de la récupération de la pertinence contexte",
            details={"error": str(e), "dialogue_id": dialogue_id, "node_id": node_id},
            request_id=request_id,
        )


@router.get(
    "/dialogue/{dialogue_id}/nodes/{node_id}/context-usage",
    response_model=ContextSectionUsageReportResponse,
    status_code=status.HTTP_200_OK,
)
def get_node_context_section_usage(
    dialogue_id: Annotated[str, Depends(readable_dialogue_id)],
    node_id: str,
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> ContextSectionUsageReportResponse:
    """Rapport d’usage des sections GDD injectées pour un nœud (Story 3.7, FR17)."""
    try:
        raw = usage_service.get_context_section_usage_for_node(dialogue_id, node_id)
        if raw is None:
            return ContextSectionUsageReportResponse(
                record_present=False,
                dialogue_id=dialogue_id,
                node_id=node_id,
                request_id=None,
                method="none",
                computation_ms=0,
                computed_at="",
                reflected_threshold_percent=40.0,
                entity_groups=[],
                weak_sections=[],
                reflected_sections=[],
                weak_section_count=0,
                reflected_section_count=0,
                generated_plain_preview="",
                parser_note=None,
            )
        record = usage_service.get_record_for_dialogue_node(dialogue_id, node_id)
        preview = ""
        if record and record.response:
            preview = extract_generated_plain_text(record.response)[:4000]
        return _context_section_usage_to_response(
            dialogue_id, node_id, raw, preview
        )
    except Exception as e:
        logger.exception(
            "Erreur context-usage (dialogue_id=%s, node_id=%s, request_id=%s)",
            dialogue_id,
            node_id,
            request_id,
        )
        raise InternalServerException(
            message="Erreur lors de la récupération de l’usage contexte par section",
            details={"error": str(e), "dialogue_id": dialogue_id, "node_id": node_id},
            request_id=request_id,
        )


@router.get(
    "/dialogue/{dialogue_id}/context-relevance-history",
    response_model=ContextRelevanceHistoryResponse,
    status_code=status.HTTP_200_OK,
)
def get_dialogue_context_relevance_history(
    dialogue_id: Annotated[str, Depends(readable_dialogue_id)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> ContextRelevanceHistoryResponse:
    """Historique des scores de pertinence pour un dialogue (Story 3.6)."""
    try:
        rows = usage_service.list_context_relevance_history(dialogue_id)
        entries = [
            ContextRelevanceHistoryEntry(
                request_id=r["request_id"],
                node_id=r.get("node_id"),
                timestamp=r["timestamp"],
                score_percent=float(r["score_percent"]),
                low_context_warning=bool(r.get("low_context_warning", False)),
                breakdown_by_type=dict(r.get("breakdown_by_type", {})),
            )
            for r in rows
        ]
        return ContextRelevanceHistoryResponse(
            dialogue_id=dialogue_id,
            entries=entries,
            total_count=len(entries),
        )
    except Exception as e:
        logger.exception(
            "Erreur context-relevance-history (dialogue_id=%s, request_id=%s)",
            dialogue_id,
            request_id,
        )
        raise InternalServerException(
            message="Erreur lors de la récupération de l’historique de pertinence",
            details={"error": str(e), "dialogue_id": dialogue_id},
            request_id=request_id,
        )


@router.get(
    "/dialogues/costs",
    response_model=AllDialoguesCostResponse,
    status_code=status.HTTP_200_OK,
)
def get_all_dialogues_costs(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    request_id: Annotated[str, Depends(get_request_id)],
) -> AllDialoguesCostResponse:
    """Coûts agrégés des dialogues que l'utilisateur peut lire, triés par coût décroissant (AC#3).

    Args:
        current_user: Lecteur ; un dialogue qui ne lui est pas ouvert n'est pas nommé.
        usage_service: Service de tracking injecté.
        persistence_service: Droits sur les dialogues.
        request_id: ID de la requête.

    Returns:
        Liste de résumés de coûts par dialogue, triés du plus coûteux au moins coûteux.

    Raises:
        InternalServerException: Si la récupération échoue.
    """
    try:
        summaries = [
            summary
            for summary in usage_service.get_all_dialogues_costs()
            if persistence_service.access.can_list(summary["dialogue_id"], current_user)
        ]
        return AllDialoguesCostResponse(
            dialogues=[DialogueCostSummaryEntry(**s) for s in summaries],
            total_dialogues=len(summaries),
        )
    except Exception as e:
        logger.exception(
            f"Erreur lors de la récupération des coûts multi-dialogues (request_id: {request_id})"
        )
        raise InternalServerException(
            message="Erreur lors de la récupération des coûts de tous les dialogues",
            details={"error": str(e)},
            request_id=request_id,
        )


def _editable_dialogue_id(
    dialogue_id: str,
    persistence_service: DocumentPersistenceService,
    current_user: dict[str, object],
    request_id: str,
) -> str:
    """Identifiant normalisé d'un dialogue que l'utilisateur peut écrire (bloquant).

    Raises:
        AuthorizationException: Identifiant invalide, dialogue inconnu ou d'un autre auteur.
    """
    try:
        document_id = validate_document_id(dialogue_id)
        persistence_service.access.require_edit(document_id, current_user)
    except (ValueError, DialogueAccessDeniedError) as exc:
        raise AuthorizationException(
            message="Dialogue non modifiable par cet utilisateur", request_id=request_id
        ) from exc
    return document_id


@router.post(
    "/nodes/{node_id}/mark-deleted",
    status_code=status.HTTP_200_OK,
)
def mark_node_deleted(
    node_id: str,
    dialogue_id: Annotated[str, Query(max_length=205)],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    request_id: Annotated[str, Depends(get_request_id)],
) -> dict:
    """Marque un nœud comme supprimé dans l'historique des coûts (AC#5).

    Appelé lors du rejet d'un nœud pour mettre à jour l'indicateur 'Nœud supprimé'
    dans le breakdown sans supprimer l'entrée de l'historique.

    Args:
        node_id: ID du nœud supprimé.
        dialogue_id: Dialogue du nœud ; un nœud homonyme d'un autre dialogue reste actif.
        current_user: Auteur, qui doit pouvoir écrire ce dialogue.
        usage_service: Service de tracking injecté.
        persistence_service: Droits sur les dialogues.
        request_id: ID de la requête.

    Returns:
        Confirmation avec found=True si un record a été mis à jour, et ``call_ids``, les appels
        marqués : ``restore-calls`` les rend actifs si le rejet est annulé.

    Raises:
        AuthorizationException: Dialogue non modifiable par l'auteur.
        InternalServerException: Si la mise à jour échoue.
    """
    document_id = _editable_dialogue_id(dialogue_id, persistence_service, current_user, request_id)
    try:
        marked = usage_service.mark_node_deleted(node_id, document_id)
        return {
            "success": True,
            "node_id": node_id,
            "found": bool(marked),
            "call_ids": [record.call_id for record in marked if record.call_id],
        }
    except Exception as e:
        logger.exception(
            f"Erreur lors du marquage nœud supprimé (node_id: {node_id}, "
            f"request_id: {request_id})"
        )
        raise InternalServerException(
            message="Erreur lors du marquage du nœud comme supprimé",
            details={"error": str(e), "node_id": node_id},
            request_id=request_id,
        )


@router.post("/nodes/{node_id}/restore-calls", status_code=status.HTTP_200_OK)
def restore_node_calls(
    node_id: str,
    dialogue_id: Annotated[str, Query(max_length=205)],
    request_data: RestoreNodeCallsRequest,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    request_id: Annotated[str, Depends(get_request_id)],
) -> dict:
    """Rejet annulé : les appels du nœud, marqués supprimés par ``mark-deleted``, redeviennent actifs.

    Args:
        node_id: ID du nœud revenu.
        dialogue_id: Dialogue du nœud.
        request_data: Appels à rendre actifs.
        current_user: Auteur, qui doit pouvoir écrire ce dialogue.
        usage_service: Service de tracking injecté.
        persistence_service: Droits sur les dialogues.
        request_id: ID de la requête.

    Returns:
        Nombre d'appels rendus actifs.

    Raises:
        AuthorizationException: Dialogue non modifiable par l'auteur.
    """
    document_id = _editable_dialogue_id(dialogue_id, persistence_service, current_user, request_id)
    return {"restored": usage_service.restore_node_calls(node_id, document_id, request_data.call_ids)}


@router.post(
    "/calls/{call_id}/option-kept",
    response_model=OptionKeptResponse,
    status_code=status.HTTP_200_OK,
)
async def record_option_kept(
    call_id: str,
    body: OptionKeptRequest,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    request_id: Annotated[str, Depends(get_request_id)],
) -> OptionKeptResponse:
    """Inscrit l'option gardée d'une réplique sur le record de son appel (story 20.11 lot C).

    Seul le propriétaire de l'appel (utilisateur facturé) peut l'inscrire, et seulement s'il
    peut éditer le dialogue : le record est aussi rattaché au nœud, ce que lisent coûts par
    nœud et conversations IA.

    Args:
        call_id: Appel dont sort l'option gardée (``call_id`` de l'événement ``complete``).
        body: Dialogue, nœud, rang et nombre d'options.
        current_user: Auteur (invité refusé).
        usage_service: Suivi d'usage.
        persistence_service: Droits sur les dialogues.
        request_id: ID de la requête.

    Returns:
        L'appel annoté, avec le rang et le nombre inscrits.

    Raises:
        NotFoundException: Appel introuvable, d'un autre utilisateur ou d'un autre dialogue.
        AuthorizationException: Dialogue non éditable par l'auteur.
    """
    require_non_guest(current_user)
    record = await asyncio.to_thread(usage_service.get_call, call_id)
    if record is None or record.billable_user_id != get_billable_user_id():
        # Un appel d'un autre utilisateur ne se distingue pas d'un appel absent.
        raise NotFoundException(resource_type="Appel LLM", resource_id=call_id, request_id=request_id)
    document_id = await asyncio.to_thread(
        _editable_dialogue_id, body.dialogue_id, persistence_service, current_user, request_id
    )
    if record.dialogue_id and record.dialogue_id != document_id:
        # Un appel rattaché à un autre dialogue ne se réattribue pas : les coûts par nœud
        # et les conversations IA de ce dialogue-là le perdraient.
        raise NotFoundException(resource_type="Appel LLM", resource_id=call_id, request_id=request_id)

    written = await asyncio.to_thread(
        usage_service.record_option_kept,
        call_id,
        document_id,
        body.node_id,
        body.option_rank,
        body.option_count,
    )
    if written is None:
        raise NotFoundException(resource_type="Appel LLM", resource_id=call_id, request_id=request_id)
    logger.info(
        "Option gardée : appel %s → %s/%s, option %d sur %d",
        call_id,
        document_id,
        body.node_id,
        body.option_rank,
        body.option_count,
    )
    return OptionKeptResponse(
        call_id=call_id, option_rank=body.option_rank, option_count=body.option_count
    )


@router.get(
    "/statistics",
    response_model=LLMUsageStatisticsResponse,
    status_code=status.HTTP_200_OK
)
def get_usage_statistics(
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    request_id: Annotated[str, Depends(get_request_id)],
    zone: Annotated[tzinfo, Depends(usage_zone)],
    start_date: Optional[date] = Query(
        default=None,
        description="Premier jour (inclus), dans le fuseau demandé. Par défaut: 29 jours avant end_date, soit 30 jours en tout."
    ),
    end_date: Optional[date] = Query(
        default=None,
        description="Dernier jour (inclus), dans le fuseau demandé. Par défaut: aujourd'hui."
    ),
    model: Optional[str] = Query(
        default=None,
        alias="model",
        description="Filtrer par nom de modèle (ex: gpt-4o)"
    ),
    account: Optional[str] = Query(
        default=None, description="Compte, tel que `accounts[].value` le donne"
    ),
) -> LLMUsageStatisticsResponse:
    """Chiffres et durées des appels que liste l'historique avec les mêmes filtres.

    Args:
        usage_service: Suivi d'usage.
        request_id: ID de la requête.
        zone: Fuseau des jours.
        start_date: Date de début (optionnel).
        end_date: Date de fin (optionnel).
        model: Filtrer par modèle (optionnel).
        account: Filtrer par compte (optionnel).

    Raises:
        InternalServerException: Si le calcul échoue.
    """
    start, end = _period_bounds(start_date, end_date, zone)

    def read() -> LLMUsageStatisticsResponse:
        """Lit les fichiers d'usage une seule fois, période d'avant comprise, et calcule les chiffres."""
        before = previous_period(start, end)
        read_calls = usage_service.get_period_calls(before[0] if before else start, end, zone)
        period_calls = calls_in_period(read_calls, start, end, zone)
        calls = filter_calls(period_calls, model, account)
        figures = period_figures(calls)
        overall = figures.durations
        previous: Optional[UsagePreviousPeriod] = None
        if before:
            past = period_figures(filter_calls(calls_in_period(read_calls, *before, zone), model, account))
            previous = UsagePreviousPeriod(
                start_date=before[0].isoformat(),
                end_date=before[1].isoformat(),
                p95_duration_ms=past.durations.p95_ms,
                **_figures_fields(past),
            )
        return LLMUsageStatisticsResponse(
            total_tokens=figures.total_tokens,
            total_prompt_tokens=sum(c.prompt_tokens for c in calls),
            total_completion_tokens=sum(c.completion_tokens for c in calls),
            total_cost=figures.cost_usd,
            calls_count=overall.calls_count,
            success_count=overall.success_count,
            error_count=figures.error_count,
            interrupted_count=figures.interrupted_count,
            success_rate=overall.success_count / overall.calls_count * 100 if calls else 0.0,
            median_duration_ms=overall.median_ms,
            p95_duration_ms=overall.p95_ms,
            by_action=[_group_response(g) for g in groups_by_action(calls)],
            by_model=[_group_response(g) for g in groups_by_model(calls)],
            models=models_present(period_calls),
            accounts=[
                UsageAccountOption(value=a or UNKNOWN_ACCOUNT_KEY, label=account_label(a))
                for a in accounts_present(period_calls)
            ],
            days=[_day_response(day) for day in usage_days(calls, zone)],
            previous=previous,
            start_date=start,
            end_date=end,
            model_name=model,
            account=account,
        )

    try:
        return read()
    except Exception as e:
        logger.exception(f"Erreur lors du calcul des statistiques LLM (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors du calcul des statistiques d'utilisation LLM",
            details={"error": str(e)},
            request_id=request_id
        )


@router.get("/export", response_class=Response, status_code=status.HTTP_200_OK)
def export_usage(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)],
    zone: Annotated[tzinfo, Depends(usage_zone)],
    start_date: Optional[date] = Query(
        default=None,
        description="Premier jour (inclus), dans le fuseau demandé. Par défaut: 29 jours avant end_date."
    ),
    end_date: Optional[date] = Query(
        default=None,
        description="Dernier jour (inclus), dans le fuseau demandé. Par défaut: aujourd'hui."
    ),
    model: Optional[str] = Query(default=None, description="Filtrer par nom de modèle"),
    account: Optional[str] = Query(
        default=None, description="Compte, tel que `accounts[].value` des statistiques le donne"
    ),
) -> Response:
    """Fichier CSV des appels que comptent les statistiques avec les mêmes filtres.

    Une ligne par appel, du plus récent au plus ancien ; le fichier est le même pour tous les comptes.

    Args:
        current_user: Compte qui exporte ; sans effet sur le contenu.
        usage_service: Suivi d'usage.
        persistence_service: Lecture des titres des scènes.
        config_service: Dossier des scènes.
        request_id: ID de la requête.
        zone: Fuseau des jours et des dates écrites.
        start_date: Date de début (optionnel).
        end_date: Date de fin (optionnel).
        model: Filtrer par modèle (optionnel).
        account: Filtrer par compte (optionnel).

    Raises:
        InternalServerException: Si l'export échoue.
    """
    start, end = _period_bounds(start_date, end_date, zone)
    try:
        calls = filter_calls(usage_service.get_period_calls(start, end, zone), model, account)
        replies = _reply_resolver(persistence_service, config_service, usage_service, current_user)
        content = usage_csv(sort_calls(calls, "date_desc"), lambda call: replies.titles(call.record), zone)
    except Exception as e:
        logger.exception(f"Erreur lors de l'export de l'usage LLM (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de l'export de l'usage LLM",
            details={"error": str(e)},
            request_id=request_id
        )
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="usage-ia_{start}_{end}.csv"'},
    )
