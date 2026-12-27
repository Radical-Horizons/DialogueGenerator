"""Routes de partage d'une scène : co-éditeurs (Story 7.6 / FR69) et ouverture aux invités."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from api.dependencies import (
    get_config_service,
    get_dialogue_sharing_service,
    get_request_id,
)
from api.routers.auth import get_current_user
from api.authz import require_non_guest_user
from api.schemas.dialogue_permissions import (
    DialoguePermissionsResponse,
    DialoguePermissionUserResponse,
    GuestVisibilityRequest,
)
from api.schemas.dialogue_shares import (
    DialogueShareCreateRequest,
    DialogueShareResponse,
)
from api.utils.document_paths import resolve_document_base
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError
from services.dialogue_sharing_service import (
    DialoguePermissionsView,
    DialogueShareConflictError,
    DialogueShareNotFoundError,
    DialogueShareSelfShareError,
    DialogueShareView,
    DialogueSharingService,
)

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
    """Traduit en réponse HTTP les refus du service de partage, dont chaque texte est écrit pour l'écran."""
    try:
        yield
    except DialogueAccessDeniedError as exc:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except DialogueShareNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DialogueShareSelfShareError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except DialogueShareConflictError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc


def _to_response(share: DialogueShareView) -> DialogueShareResponse:
    """Mappe une vue service vers le schéma API."""
    return DialogueShareResponse(
        document_id=share.document_id,
        user_id=share.user_id,
        username=share.username,
        permission=share.permission,
        created_at=share.created_at,
    )


def _permissions_to_response(
    permissions: DialoguePermissionsView,
) -> DialoguePermissionsResponse:
    """Mappe l'agrégat service vers le contrat public."""
    return DialoguePermissionsResponse(
        owner=DialoguePermissionUserResponse(
            user_id=permissions.owner.user_id,
            username=permissions.owner.username,
        ),
        co_editors=[_to_response(share) for share in permissions.co_editors],
        can_manage=permissions.can_manage,
        guest_visible=permissions.guest_visible,
    )


@router.get(
    "/{document_id}/permissions",
    response_model=DialoguePermissionsResponse,
)
def get_dialogue_permissions(
    current_user: CurrentAccount,
    scene_path: ScenePath,
    sharing_service: SharingService,
) -> DialoguePermissionsResponse:
    """Expose propriétaire, co-éditeurs et ouverture aux invités à tout compte qui lit la scène."""
    with _sharing_errors():
        return _permissions_to_response(
            sharing_service.get_permissions(scene_path.stem, current_user, scene_path)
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
        return _permissions_to_response(
            sharing_service.set_guest_visibility(
                scene_path.stem, body.visible, current_user, scene_path
            )
        )


@router.get(
    "/{document_id}/shares",
    response_model=list[DialogueShareResponse],
)
def list_dialogue_shares(
    current_user: CurrentAccount,
    scene_path: ScenePath,
    sharing_service: SharingService,
) -> list[DialogueShareResponse]:
    """Liste les co-éditeurs d'un dialogue (owner/admin)."""
    with _sharing_errors():
        shares = sharing_service.list_shares(scene_path.stem, current_user, scene_path)
    return [_to_response(share) for share in shares]


@router.post(
    "/{document_id}/shares",
    response_model=DialogueShareResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_dialogue_share(
    body: DialogueShareCreateRequest,
    current_user: CurrentAccount,
    scene_path: ScenePath,
    sharing_service: SharingService,
) -> DialogueShareResponse:
    """Invite un writer actif à co-éditer le dialogue."""
    try:
        username = body.normalized_username()
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    with _sharing_errors():
        share = sharing_service.grant_share(scene_path.stem, username, current_user, scene_path)
    return _to_response(share)


@router.delete(
    "/{document_id}/shares/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_dialogue_share(
    user_id: str,
    current_user: CurrentAccount,
    scene_path: ScenePath,
    sharing_service: SharingService,
) -> None:
    """Révoque le partage d'un co-éditeur."""
    with _sharing_errors():
        sharing_service.revoke_share(scene_path.stem, user_id, current_user, scene_path)
