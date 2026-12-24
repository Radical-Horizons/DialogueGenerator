"""Router — sauvegardes de toutes les scènes (story 10.3, R4).

Tout compte non invité liste, crée, télécharge et récupère ; l'invité reçoit 403 partout.
Récupérer ne remplace jamais une scène présente : le serveur répond ce qu'il a fait.
"""

from __future__ import annotations

import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.responses import FileResponse

from api.dependencies import get_scene_backup_service, require_non_guest
from api.exceptions import APIException, NotFoundException, ValidationException
from api.routers.auth import get_current_user
from api.schemas.scene_backups import (
    ArchivedSceneItem,
    ArchivedScenesResponse,
    SceneArchiveItem,
    SceneBackupRemoteStatus,
    SceneBackupsResponse,
    SceneRecoveryResponse,
)
from services.document_persistence_service import SceneContentUnreadableError
from services.scene_backup_archive import SceneArchiveUnreadableError
from services.scene_backup_service import (
    SceneArchive,
    SceneArchiveNotFoundError,
    SceneBackupError,
    SceneBackupService,
)


def _non_guest(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
) -> dict[str, object]:
    """Refuse l'invité (403) : une archive porte les scènes de tout le monde."""
    return require_non_guest(current_user)


router = APIRouter(
    prefix="/api/v1/scene-backups",
    tags=["Scene backups"],
    dependencies=[Depends(_non_guest)],
)

Service = Annotated[SceneBackupService, Depends(get_scene_backup_service)]


def _item(archive: SceneArchive) -> SceneArchiveItem:
    manifest = archive.manifest
    return SceneArchiveItem(
        id=archive.id,
        created_at=archive.created_at,
        size_bytes=archive.size,
        readable=manifest is not None,
        scene_count=len(manifest.scenes) if manifest is not None else None,
        unreadable_scene_count=(
            sum(not scene.readable for scene in manifest.scenes) if manifest is not None else 0
        ),
        kept_as=archive.kept_as,
    )


def _unreadable() -> ValidationException:
    return ValidationException(
        message="Cette archive est illisible. Aucune scène n'a été modifiée.",
        code="SCENE_BACKUP_UNREADABLE",
    )


@router.get("", response_model=SceneBackupsResponse)
async def list_scene_backups(service: Service) -> SceneBackupsResponse:
    """Archives du serveur, retard éventuel et état de la copie hors du serveur."""
    overview = await asyncio.to_thread(service.overview)
    return SceneBackupsResponse(
        archives=[_item(archive) for archive in overview.archives],
        late=overview.late,
        late_days=overview.late_days,
        failure=overview.failure,
        running=overview.running,
        remote=SceneBackupRemoteStatus(
            status=overview.remote.status, at=overview.remote.at, reason=overview.remote.reason
        ),
    )


@router.post("", response_model=SceneArchiveItem, status_code=status.HTTP_201_CREATED)
async def create_scene_backup(service: Service) -> SceneArchiveItem:
    """Sauvegarde tout de suite, puis lance l'envoi ; pendant une autre, rend son résultat."""
    try:
        archive = await asyncio.to_thread(service.create)
    except SceneBackupError as exc:
        raise APIException(
            status_code=(
                status.HTTP_507_INSUFFICIENT_STORAGE
                if exc.disk_full
                else status.HTTP_500_INTERNAL_SERVER_ERROR
            ),
            code="SCENE_BACKUP_FAILED",
            message=f"Sauvegarde impossible : {exc.reason}.",
        ) from exc
    service.start_sending()
    return _item(archive)


@router.get("/{archive_id}/scenes", response_model=ArchivedScenesResponse)
async def list_archived_scenes(archive_id: str, service: Service) -> ArchivedScenesResponse:
    """Scènes d'une archive, avec leur présence sur le serveur."""
    try:
        scenes = await asyncio.to_thread(service.scenes, archive_id)
    except SceneArchiveNotFoundError as exc:
        raise NotFoundException("Archive") from exc
    except SceneArchiveUnreadableError as exc:
        raise _unreadable() from exc
    return ArchivedScenesResponse(
        scenes=[
            ArchivedSceneItem(
                document_id=scene.document_id,
                title=scene.title,
                reply_count=scene.reply_count,
                version_count=scene.version_count,
                readable=scene.readable,
                updated_at=scene.updated_at,
                on_server=on_server,
            )
            for scene, on_server in scenes
        ]
    )


@router.get("/{archive_id}/download", response_class=FileResponse)
async def download_scene_backup(archive_id: str, service: Service) -> FileResponse:
    """Fichier zip d'une archive, même abîmée."""
    try:
        archive = await asyncio.to_thread(service.find, archive_id)
    except SceneArchiveNotFoundError as exc:
        raise NotFoundException("Archive") from exc
    return FileResponse(archive.path, media_type="application/zip", filename=archive.path.name)


@router.post(
    "/{archive_id}/scenes/{document_id}/recover", response_model=SceneRecoveryResponse
)
async def recover_archived_scene(
    archive_id: str,
    document_id: str,
    service: Service,
    current_user: Annotated[dict[str, object], Depends(_non_guest)],
) -> SceneRecoveryResponse:
    """Remet une scène absente, ou ajoute son état archivé à ses versions."""
    try:
        recovery = await asyncio.to_thread(service.recover, archive_id, document_id, current_user)
    except SceneArchiveNotFoundError as exc:
        raise NotFoundException("Archive ou scène") from exc
    except SceneArchiveUnreadableError as exc:
        raise _unreadable() from exc
    except SceneContentUnreadableError as exc:
        raise ValidationException(
            message="Le contenu archivé de cette scène est illisible. La scène n'a pas été modifiée.",
            code="SCENE_CONTENT_UNREADABLE",
        ) from exc
    return SceneRecoveryResponse(
        outcome=recovery.scene.outcome,
        version_name=recovery.version_name,
        owner_kept=recovery.scene.owner_kept,
        can_open=recovery.scene.can_open,
    )
