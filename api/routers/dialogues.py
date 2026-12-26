"""Router des métadonnées d'un dialogue."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, status

from api.dependencies import (
    get_config_service,
    get_dialogue_metadata_service,
    get_document_persistence_service,
    get_request_id,
    is_guest,
)
from api.exceptions import NotFoundException
from api.routers.auth import get_current_user
from api.schemas.dialogue import DialogueMetadataResponse
from api.utils.dialogue_read_access import require_dialogue_read
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError
from services.dialogue_metadata_service import (
    DialogueMetadataNotFoundError,
    DialogueMetadataService,
)
from services.document_persistence_service import DocumentPersistenceService

router = APIRouter(dependencies=[Depends(get_current_user)])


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
        resolved_id = require_dialogue_read(
            document_id, persistence_service, current_user, config_service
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
