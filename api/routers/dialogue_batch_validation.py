"""Router de la validation de dialogues par lot : petit lot dans la requête, grand lot en job."""

from __future__ import annotations

import asyncio
import logging
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, status

from api.dependencies import (
    get_batch_validation_job_manager,
    get_batch_validation_service,
    get_config_service,
    get_document_persistence_service,
    get_request_id,
)
from api.exceptions import NotFoundException, ValidationException
from api.routers.auth import get_current_user
from api.schemas.batch_validation import (
    BatchValidateJobCreateResponse,
    BatchValidateJobRequest,
    BatchValidateJobStatusResponse,
    BatchValidateRequest,
    BatchValidateResponse,
    BatchValidationIssueResponse,
    BatchValidationItemResponse,
)
from api.services.batch_validation_job_manager import BatchValidationJobManager
from api.utils.batch_job_resume import resolve_resume_job_id
from api.utils.dialogue_read_access import require_dialogue_read
from core.errors import public_error_message
from services.batch_validation_service import (
    BATCH_VALIDATE_JOB_MIN,
    BatchValidationItem,
    BatchValidationReport,
    BatchValidationService,
)
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError, refuse_sample_scene
from services.document_persistence_service import DocumentPersistenceService
from services.job_ownership import job_owner_key

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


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
    les classera en ``skipped``. La scène d'exemple se lit, mais ne se valide pas.
    """
    try:
        refuse_sample_scene(document_id)
        require_dialogue_read(document_id, persistence_service, current_user, config_service)
    except DialogueAccessDeniedError:
        return False
    except ValueError:
        return True
    return True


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
        resource_type="Vérification de l'export Unity",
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
            resource_type="Vérification de l'export Unity",
            resource_id=job_id,
            request_id=request_id,
        )
    owner = job_owner_key(current_user)
    if job.get("owner_username") != owner and current_user.get("role") != "admin":
        raise NotFoundException(
            resource_type="Vérification de l'export Unity",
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
            resource_type="Vérification de l'export Unity",
            resource_id=job_id,
            request_id=request_id,
        )
    owner = job_owner_key(current_user)
    if job.get("owner_username") != owner and current_user.get("role") != "admin":
        raise NotFoundException(
            resource_type="Vérification de l'export Unity",
            resource_id=job_id,
            request_id=request_id,
        )
    job_manager.cancel_job(job_id)
    return await get_batch_validate_job(
        job_id, job_manager, current_user, request_id
    )
