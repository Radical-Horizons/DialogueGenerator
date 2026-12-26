"""Router pour la génération de dialogues."""
import asyncio
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Annotated, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response

from api.routers.auth import get_current_user
from api.utils.batch_job_resume import resolve_resume_job_id
from services.job_ownership import job_owner_key
from api.schemas.dialogue import (
    BatchExportRequest,
    BatchExportResponse,
    BatchExportFailedItemResponse,
    BatchDownloadRequest,
    BatchExportPreviewRequest,
    DialogueMetadataResponse,
)
from api.schemas.batch_validation import (
    BatchValidateJobCreateResponse,
    BatchValidateJobRequest,
    BatchValidateJobStatusResponse,
    BatchValidateRequest,
    BatchValidateResponse,
    BatchValidationIssueResponse,
    BatchValidationItemResponse,
)
from api.dependencies import (
    is_guest,
    get_request_id,
    get_config_service,
    get_export_log_service,
    get_document_persistence_service,
    get_dialogue_metadata_service,
    get_batch_validation_service,
    get_batch_validation_job_manager,
    get_llm_usage_service,
)
from api.exceptions import InternalServerException, NotFoundException, ValidationException
from core.errors import AuthorFacingError, public_error_message
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError
from services.document_persistence_service import DocumentPersistenceService
from services.document_id_validation import validate_document_id
from services.batch_export_service import batch_export_documents
from services.batch_validation_service import (
    BATCH_VALIDATE_JOB_MIN,
    BatchValidationItem,
    BatchValidationReport,
    BatchValidationService,
)
from api.services.batch_validation_job_manager import BatchValidationJobManager
from services.export_log_service import ExportLogService
from services.llm_usage_service import LLMUsageService
from services.dialogue_metadata_service import (
    DialogueMetadataNotFoundError,
    DialogueMetadataService,
)
from services.unity_dialogue_download_service import (
    build_batch_download_zip,
    content_disposition_attachment,
    safe_export_filename,
)
from services.unity_export_rendering import (
    UnityExportRefusedError,
    render_deliverable_export,
    render_persisted_export,
)
from api.schemas.unity_export import (
    BatchExportPreviewItemResponse,
    BatchExportPreviewResponse,
    ExportPreviewResponse,
    ValidateSchemaResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])

#: Un lot en compte jusqu'à 100 : l'aperçu d'un dialogue long y est coupé.
BATCH_PREVIEW_MAX_BYTES = 32 * 1024


def _require_dialogue_access(
    document_id: str,
    persistence_service: DocumentPersistenceService,
    current_user: dict[str, object],
    config_service: ConfigurationService,
) -> None:
    """Refuse toute lecture/export hors propriétaire ou administrateur."""
    try:
        resolved_id = validate_document_id(document_id)
        configured_path = config_service.get_unity_dialogues_path()
        persistence_service.access.require_access(
            resolved_id,
            current_user,
            (
                Path(configured_path) / f"{resolved_id}.json"
                if configured_path
                else None
            ),
        )
    except (DialogueAccessDeniedError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "dialogue_access_denied"},
        ) from exc


@contextmanager
def _unity_export_errors(request_id: str, subject: str) -> Iterator[None]:
    """Traduit en réponses HTTP ce qu'un rendu d'export peut lever.

    Args:
        request_id: ID de la requête.
        subject: Dialogue ou lot demandé, nommé dans la réponse et le journal.
    """
    try:
        yield
    except (AuthorFacingError, HTTPException):
        raise
    except FileNotFoundError as exc:
        raise NotFoundException(
            resource_type="Scène", resource_id=subject, request_id=request_id
        ) from exc
    except UnityExportRefusedError as exc:
        raise ValidationException(
            message=str(exc),
            details={"validation_errors": exc.errors},
            request_id=request_id,
        ) from exc
    except ValueError as exc:
        raise ValidationException(
            message=str(exc), details={"document_id": subject}, request_id=request_id
        ) from exc
    except Exception as exc:
        logger.exception("Erreur export Unity %s (request_id: %s)", subject, request_id)
        raise InternalServerException(
            message="Erreur lors de l'export Unity", request_id=request_id
        ) from exc


@router.get(
    "/{document_id}/metadata",
    response_model=DialogueMetadataResponse,
    status_code=status.HTTP_200_OK,
)
def get_dialogue_metadata(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    metadata_service: Annotated[
        DialogueMetadataService,
        Depends(get_dialogue_metadata_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> DialogueMetadataResponse:
    """Retourne les métadonnées FR86 sans divulguer les dialogues inaccessibles."""
    try:
        resolved_id = validate_document_id(document_id)
        configured_path = config_service.get_unity_dialogues_path()
        persistence_service.access.require_access(
            resolved_id,
            current_user,
            (
                Path(configured_path) / f"{resolved_id}.json"
                if configured_path
                else None
            ),
        )
        metadata = metadata_service.get_dialogue_metadata(resolved_id)
        return DialogueMetadataResponse(
            document_id=metadata.document_id,
            name=metadata.name,
            owner_id=metadata.owner_id,
            owner_username=metadata.owner_username,
            last_modified_by=metadata.last_modified_by,
            last_modified_by_username=metadata.last_modified_by_username,
            created_at=metadata.created_at,
            updated_at=metadata.updated_at,
            node_count=metadata.node_count,
            total_cost_eur=None if is_guest(current_user) else metadata.total_cost_eur,
            cost_per_node_eur=None if is_guest(current_user) else metadata.cost_per_node_eur,
        )
    except (
        DialogueAccessDeniedError,
        DialogueMetadataNotFoundError,
        ValueError,
    ) as exc:
        raise NotFoundException(
            resource_type="Scène",
            resource_id=document_id,
            request_id=request_id,
        ) from exc


@router.post(
    "/batch-export",
    response_model=BatchExportResponse,
    status_code=status.HTTP_200_OK,
)
def batch_export_unity_dialogues(
    request_data: BatchExportRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    export_log_service: Annotated[ExportLogService, Depends(get_export_log_service)],
    llm_usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchExportResponse:
    """Contrôle des dialogues persistés avant téléchargement, sans les réécrire (FR50)."""
    with _unity_export_errors(request_id, "lot"):
        for document_id in request_data.document_ids:
            _require_dialogue_access(
                document_id,
                persistence_service,
                current_user,
                config_service,
            )
        result = batch_export_documents(
            config_service,
            request_data.document_ids,
            request_id=request_id,
            export_log_service=export_log_service,
            llm_usage_service=llm_usage_service,
        )
    return BatchExportResponse(
        exported=result.exported,
        failed=[
            BatchExportFailedItemResponse(id=item.id, errors=item.errors)
            for item in result.failed
        ],
        cancelled=result.cancelled,
        success=len(result.exported) > 0 or len(result.failed) == 0,
    )


def _batch_item_to_response(item: BatchValidationItem) -> BatchValidationItemResponse:
    """Convertit un résultat de validation en schéma HTTP."""
    return BatchValidationItemResponse(
        document_id=item.document_id,
        status=item.status,
        issues=[
            BatchValidationIssueResponse(
                type=issue.type,
                message=issue.message,
                severity=issue.severity,
                source=issue.source,
                node_id=issue.node_id,
            )
            for issue in item.issues
        ],
        validated_at=item.validated_at,
    )


def _merge_validation_report(
    items: list[BatchValidationItemResponse],
    cancelled: bool,
    started_at: str,
    finished_at: str,
) -> BatchValidateResponse:
    """Rapport HTTP à partir d'items déjà convertis (lot complet, repris ou interrompu)."""
    return BatchValidateResponse(
        items=items,
        cancelled=cancelled,
        started_at=started_at,
        finished_at=finished_at,
        valid_count=sum(1 for i in items if i.status == "valid"),
        invalid_count=sum(1 for i in items if i.status == "invalid"),
        skipped_count=sum(
            1 for i in items if i.status in ("skipped", "cancelled", "denied")
        ),
    )


def _batch_report_to_response(report: BatchValidationReport) -> BatchValidateResponse:
    """Convertit le rapport métier en schéma HTTP."""
    return _merge_validation_report(
        [_batch_item_to_response(item) for item in report.items],
        report.cancelled,
        report.started_at,
        report.finished_at,
    )


def _can_access_document(
    document_id: str,
    persistence_service: DocumentPersistenceService,
    current_user: dict[str, object],
    config_service: ConfigurationService,
) -> bool:
    """Indique si l'utilisateur peut lire le dialogue (sans lever 403).

    Les IDs invalides ne sont pas traités comme un refus RBAC : le service
    les classera en ``skipped``.
    """
    try:
        resolved_id = validate_document_id(document_id)
    except ValueError:
        return True
    try:
        configured_path = config_service.get_unity_dialogues_path()
        persistence_service.access.require_access(
            resolved_id,
            current_user,
            (
                Path(configured_path) / f"{resolved_id}.json"
                if configured_path
                else None
            ),
        )
        return True
    except DialogueAccessDeniedError:
        return False


@router.post(
    "/batch-validate",
    response_model=BatchValidateResponse,
    status_code=status.HTTP_200_OK,
)
def batch_validate_dialogues(
    request_data: BatchValidateRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    batch_service: Annotated[
        BatchValidationService,
        Depends(get_batch_validation_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchValidateResponse:
    """Valide synchrone un petit lot (N < 20) — Story 8.8 / FR87."""
    if len(request_data.document_ids) >= BATCH_VALIDATE_JOB_MIN:
        raise ValidationException(
            message=(
                f"Utilisez POST /batch-validate/jobs pour N ≥ {BATCH_VALIDATE_JOB_MIN}"
            ),
            details={"count": len(request_data.document_ids)},
            request_id=request_id,
        )
    report = batch_service.validate_batch(
        request_data.document_ids,
        can_access=lambda doc_id: _can_access_document(
            doc_id,
            persistence_service,
            current_user,
            config_service,
        ),
    )
    return _batch_report_to_response(report)


@router.post(
    "/batch-validate/jobs",
    response_model=BatchValidateJobCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_batch_validate_job(
    request_data: BatchValidateJobRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    batch_service: Annotated[
        BatchValidationService,
        Depends(get_batch_validation_service),
    ],
    job_manager: Annotated[
        BatchValidationJobManager,
        Depends(get_batch_validation_job_manager),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchValidateJobCreateResponse:
    """Lance un job async de validation batch (N ≥ 20)."""

    owner = job_owner_key(current_user)
    document_ids = list(request_data.document_ids)
    resumed_job_id = resolve_resume_job_id(
        job_manager,
        resume_job_id=request_data.resume_job_id,
        item_ids=document_ids,
        current_user=current_user,
        resource_type="Validation par lot",
        request_id=request_id,
    )
    done: dict[str, BatchValidationItemResponse] = {}
    if resumed_job_id:
        for doc_id, raw in job_manager.checkpointed_items(resumed_job_id).items():
            if raw.get("status") in ("valid", "invalid") and doc_id in document_ids:
                done[doc_id] = BatchValidationItemResponse(**raw)
        job_id = resumed_job_id
        job_manager.prepare_resume(job_id, document_ids)
    else:
        job_id = job_manager.create_job(document_ids, owner)
    remaining = [doc_id for doc_id in document_ids if doc_id not in done]

    def _run() -> None:
        try:
            run = batch_service.validate_batch(
                remaining,
                can_access=lambda doc_id: _can_access_document(
                    doc_id,
                    persistence_service,
                    current_user,
                    config_service,
                ),
                should_cancel=lambda: job_manager.is_cancelled(job_id),
                on_progress=lambda current, _total, _item: job_manager.set_progress(
                    job_id, current + len(done)
                ),
                on_item=lambda item: job_manager.record_item(
                    job_id,
                    item.document_id,
                    _batch_item_to_response(item).model_dump(),
                ),
            )
            fresh = {
                item.document_id: _batch_item_to_response(item) for item in run.items
            }
            merged = [
                done.get(doc_id) or fresh[doc_id]
                for doc_id in document_ids
                if doc_id in done or doc_id in fresh
            ]
            payload = _merge_validation_report(
                merged, run.cancelled, run.started_at, run.finished_at
            ).model_dump()
            job_manager.complete(
                job_id, status="cancelled" if run.cancelled else "completed", report=payload
            )
        except Exception as exc:  # noqa: BLE001
            logger.exception(
                "Job batch-validate %s échoué (request_id: %s)", job_id, request_id
            )
            job_manager.complete(job_id, status="error", error=public_error_message(exc))

    async def _runner() -> None:
        await asyncio.to_thread(_run)

    task = asyncio.create_task(_runner())
    job_manager.register_task(job_id, task)
    return BatchValidateJobCreateResponse(
        job_id=job_id,
        status="queued",
        total=len(request_data.document_ids),
    )


@router.get(
    "/batch-validate/jobs/{job_id}",
    response_model=BatchValidateJobStatusResponse,
)
async def get_batch_validate_job(
    job_id: str,
    job_manager: Annotated[
        BatchValidationJobManager,
        Depends(get_batch_validation_job_manager),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchValidateJobStatusResponse:
    """Retourne l'état / le rapport d'un job de validation batch."""
    job = job_manager.get_job(job_id)
    if job is None:
        raise NotFoundException(
            resource_type="Validation par lot",
            resource_id=job_id,
            request_id=request_id,
        )
    owner = job_owner_key(current_user)
    if job.get("owner_username") != owner and current_user.get("role") != "admin":
        raise NotFoundException(
            resource_type="Validation par lot",
            resource_id=job_id,
            request_id=request_id,
        )
    report_payload = job.get("report")
    if isinstance(report_payload, dict):
        report: Optional[BatchValidateResponse] = BatchValidateResponse(**report_payload)
    elif job["status"] == "interrupted":
        checkpoints = job.get("items") or {}
        report = _merge_validation_report(
            [
                BatchValidationItemResponse(**checkpoints[doc_id])
                if isinstance(checkpoints.get(doc_id), dict)
                else BatchValidationItemResponse(document_id=doc_id, status="cancelled")
                for doc_id in job.get("document_ids") or []
            ],
            False,
            str(job.get("created_at") or ""),
            "",
        )
    else:
        report = None
    return BatchValidateJobStatusResponse(
        job_id=job_id,
        status=job["status"],
        current=int(job.get("current") or 0),
        total=int(job.get("total") or 0),
        cancelled=bool(job.get("cancelled")),
        error=job.get("error"),
        report=report,
    )


@router.post(
    "/batch-validate/jobs/{job_id}/cancel",
    response_model=BatchValidateJobStatusResponse,
)
async def cancel_batch_validate_job(
    job_id: str,
    job_manager: Annotated[
        BatchValidationJobManager,
        Depends(get_batch_validation_job_manager),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchValidateJobStatusResponse:
    """Annule un job de validation batch en cours."""
    job = job_manager.get_job(job_id)
    if job is None:
        raise NotFoundException(
            resource_type="Validation par lot",
            resource_id=job_id,
            request_id=request_id,
        )
    owner = job_owner_key(current_user)
    if job.get("owner_username") != owner and current_user.get("role") != "admin":
        raise NotFoundException(
            resource_type="Validation par lot",
            resource_id=job_id,
            request_id=request_id,
        )
    job_manager.cancel_job(job_id)
    return await get_batch_validate_job(
        job_id, job_manager, current_user, request_id
    )


@router.get("/{document_id}/preview-export", response_model=ExportPreviewResponse)
def preview_unity_dialogue_export(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> ExportPreviewResponse:
    """Copie d'export et verdict du schéma : ce que l'app montre avant de livrer (FR53)."""
    with _unity_export_errors(request_id, document_id):
        _require_dialogue_access(
            document_id,
            persistence_service,
            current_user,
            config_service,
        )
        export = render_persisted_export(config_service, document_id, request_id)
    return ExportPreviewResponse(
        json_content=export.json_content,
        size_bytes=export.size_bytes,
        node_count=export.node_count,
        filename=export.filename,
        validation=ValidateSchemaResponse.from_result(export.validation),
    )


@router.get("/{document_id}/download")
def download_unity_dialogue(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> Response:
    """Livre la copie d'export d'un dialogue (FR52) ; 422 avec les erreurs si le schéma la refuse."""
    with _unity_export_errors(request_id, document_id):
        _require_dialogue_access(
            document_id,
            persistence_service,
            current_user,
            config_service,
        )
        export = render_deliverable_export(config_service, document_id, request_id)
    return Response(
        content=export.json_content.encode("utf-8"),
        media_type="application/json;charset=utf-8",
        headers={"Content-Disposition": content_disposition_attachment(export.filename)},
    )


def _truncated_preview(json_content: str) -> tuple[str, bool]:
    """Aperçu coupé à ``BATCH_PREVIEW_MAX_BYTES``, et s'il l'a été."""
    encoded = json_content.encode("utf-8")
    if len(encoded) <= BATCH_PREVIEW_MAX_BYTES:
        return json_content, False
    kept = encoded[:BATCH_PREVIEW_MAX_BYTES].decode("utf-8", errors="ignore")
    return f"{kept}\n… (aperçu tronqué)", True


@router.post("/batch-preview-export", response_model=BatchExportPreviewResponse)
def batch_preview_unity_dialogue_export(
    request_data: BatchExportPreviewRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> BatchExportPreviewResponse:
    """Copies d'export d'un lot, chacune avec son verdict (Story 5.5 / FR53)."""
    items: list[BatchExportPreviewItemResponse] = []
    for document_id in request_data.document_ids:
        with _unity_export_errors(request_id, document_id):
            _require_dialogue_access(
                document_id,
                persistence_service,
                current_user,
                config_service,
            )
            export = render_persisted_export(config_service, document_id, request_id)
        json_preview, truncated = _truncated_preview(export.json_content)
        items.append(
            BatchExportPreviewItemResponse(
                document_id=export.document_id,
                filename=export.filename,
                size_bytes=export.size_bytes,
                node_count=export.node_count,
                json_preview=json_preview,
                json_preview_truncated=truncated,
                validation=ValidateSchemaResponse.from_result(export.validation),
            )
        )
    return BatchExportPreviewResponse(
        items=items,
        total_size_bytes=sum(item.size_bytes for item in items),
        dialogue_count=len(items),
    )


@router.post("/batch-download")
def batch_download_unity_dialogues(
    request_data: BatchDownloadRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> Response:
    """Livre une archive ZIP de copies d'export (FR52) ; 422 si l'une est refusée par le schéma."""
    with _unity_export_errors(request_id, "lot"):
        for filename in request_data.filenames:
            _require_dialogue_access(
                safe_export_filename(filename),
                persistence_service,
                current_user,
                config_service,
            )
        zip_bytes, zip_name = build_batch_download_zip(
            config_service,
            request_data.filenames,
            compression=request_data.compression,
            request_id=request_id,
            filename_strategy=request_data.filename_strategy,
        )
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{zip_name}"'},
    )


@router.post(
    "/{document_id}/validate-schema",
    response_model=ValidateSchemaResponse,
    status_code=status.HTTP_200_OK,
)
def validate_document_schema(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> ValidateSchemaResponse:
    """Verdict du schéma Unity sur la copie d'export d'un dialogue (Story 5.3 / FR51)."""
    with _unity_export_errors(request_id, document_id):
        _require_dialogue_access(
            document_id,
            persistence_service,
            current_user,
            config_service,
        )
        export = render_persisted_export(config_service, document_id, request_id)
    return ValidateSchemaResponse.from_result(export.validation)
