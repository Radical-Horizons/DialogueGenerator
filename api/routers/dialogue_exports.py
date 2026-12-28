"""Router des exports Unity : contrôle, aperçu, téléchargement, verdict du schéma, seul ou par lot."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response

from api.dependencies import (
    get_config_service,
    get_document_persistence_service,
    get_export_log_service,
    get_llm_usage_service,
    get_request_id,
)
from api.exceptions import InternalServerException, NotFoundException, ValidationException
from api.routers.auth import get_current_user
from api.schemas.dialogue import (
    BatchDownloadRequest,
    BatchExportFailedItemResponse,
    BatchExportPreviewRequest,
    BatchExportRequest,
    BatchExportResponse,
)
from api.schemas.unity_export import (
    BatchExportPreviewItemResponse,
    BatchExportPreviewResponse,
    ExportErrorDetail,
    ExportPreviewResponse,
    ValidateSchemaResponse,
)
from api.utils.dialogue_read_access import require_dialogue_read
from core.errors import AuthorFacingError
from services.batch_export_service import batch_export_documents
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError, refuse_sample_scene
from services.document_id_validation import validate_document_id
from services.document_persistence_service import DocumentPersistenceService
from services.export_log_service import ExportLogService
from services.llm_usage_service import LLMUsageService
from services.unity_dialogue_download_service import (
    build_batch_download_zip,
    content_disposition_attachment,
)
from services.unity_export_rendering import (
    UnityExportRefusedError,
    render_deliverable_export,
    render_persisted_export,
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
    """Refuse toute lecture/export hors propriétaire ou administrateur, et l'exemple à tous."""
    try:
        refuse_sample_scene(document_id)
        require_dialogue_read(document_id, persistence_service, current_user, config_service)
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
            details={"validation_errors": exc.errors, "structured_errors": exc.structured_errors},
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
            BatchExportFailedItemResponse(
                id=item.id,
                errors=item.errors,
                structured_errors=[ExportErrorDetail(**error) for error in item.structured_errors],
            )
            for item in result.failed
        ],
        cancelled=result.cancelled,
        success=len(result.exported) > 0 or len(result.failed) == 0,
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
                validate_document_id(filename),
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
