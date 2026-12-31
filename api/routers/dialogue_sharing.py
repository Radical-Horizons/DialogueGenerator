"""Routes d'ouverture d'une scène aux invités."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from api.authz import require_non_guest_user
from api.dependencies import (
    get_config_service,
    get_dialogue_sharing_service,
    get_request_id,
)
from api.routers.auth import get_current_user
from api.schemas.dialogue_permissions import (
    DialoguePermissionsResponse,
    GuestVisibilityRequest,
)
from api.utils.document_paths import resolve_document_base
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError
from services.dialogue_sharing_service import DialogueSharingService
from services.scene_files import DialogueNotFoundError

router = APIRouter(dependencies=[Depends(get_current_user)])


def _scene_path(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> Path:
    """Fichier de la scène demandée ; son nom sans extension est l'identifiant normalisé."""
    base_dir, resolved_id = resolve_document_base(document_id, config_service, request_id)
    return base_dir / f"{resolved_id}.json"


CurrentAccount = Annotated[dict[str, object], Depends(require_non_guest_user)]
ScenePath = Annotated[Path, Depends(_scene_path)]
SharingService = Annotated[DialogueSharingService, Depends(get_dialogue_sharing_service)]


@contextmanager
def _sharing_errors() -> Iterator[None]:
    """Traduit en réponse HTTP les refus du service."""
    try:
        yield
    except DialogueAccessDeniedError as exc:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except DialogueNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Scène introuvable.") from exc


@router.get(
    "/{document_id}/permissions",
    response_model=DialoguePermissionsResponse,
)
def get_dialogue_permissions(
    current_user: CurrentAccount,
    scene_path: ScenePath,
    sharing_service: SharingService,
) -> DialoguePermissionsResponse:
    """Dit à tout compte si la scène est ouverte aux invités, et s'il peut le changer."""
    with _sharing_errors():
        return DialoguePermissionsResponse.model_validate(
            sharing_service.get_permissions(scene_path.stem, current_user, scene_path),
            from_attributes=True,
        )


@router.put(
    "/{document_id}/guest-visibility",
    response_model=DialoguePermissionsResponse,
)
def put_guest_visibility(
    body: GuestVisibilityRequest,
    current_user: CurrentAccount,
    scene_path: ScenePath,
    sharing_service: SharingService,
) -> DialoguePermissionsResponse:
    """Ouvre la scène à tout visiteur du site, ou la referme (propriétaire ou administrateur)."""
    with _sharing_errors():
        return DialoguePermissionsResponse.model_validate(
            sharing_service.set_guest_visibility(
                scene_path.stem, body.visible, current_user, scene_path
            ),
            from_attributes=True,
        )
