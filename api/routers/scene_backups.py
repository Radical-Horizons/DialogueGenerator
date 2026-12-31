"""Router — sauvegardes des scènes et des données d'auteur (story 10.3, R4).

Tout compte non invité liste, crée et récupère ; l'invité reçoit 403 partout. Seul l'administrateur
télécharge : une archive porte les scènes et les données de tous les auteurs. Le fichier ne contient
ni compte ni mot de passe : l'archive complète ne quitte pas le serveur.
Récupérer ne remplace jamais une scène présente : le serveur répond ce qu'il a fait.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator
from typing import IO, Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse

from api.authz import require_admin_user, require_non_guest_user
from api.dependencies import get_scene_backup_service
from api.exceptions import (
    APIException,
    AuthorizationException,
    NotFoundException,
    ValidationException,
)
from api.schemas.scene_backups import (
    ArchivedSceneItem,
    ArchivedScenesResponse,
    SceneArchiveItem,
    SceneBackupRemoteStatus,
    SceneBackupsResponse,
    SceneRecoveryResponse,
)
from constants import is_production_environment
from services.dialogue_access import DialogueAccessDeniedError
from services.scene_recovery_service import SceneContentUnreadableError
from services.scene_backup_archive import SceneArchiveUnreadableError
from services.scene_backup_service import (
    SceneArchive,
    SceneArchiveNotFoundError,
    SceneBackupError,
    SceneBackupService,
)


# Pas d'invité, même en lecture : une archive porte les scènes de tout le monde.
router = APIRouter(
    prefix="/api/v1/scene-backups",
    tags=["Scene backups"],
    dependencies=[Depends(require_non_guest_user)],
)

_DOWNLOAD_CHUNK_BYTES = 256 * 1024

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
        has_author_data=manifest is not None and bool(manifest.author_files),
        kept_as=archive.kept_as,
    )


def _unreadable(consequence: str = "Aucune scène n'a été modifiée.") -> ValidationException:
    return ValidationException(
        message=f"Cette archive est illisible. {consequence} Choisir une autre sauvegarde.",
        code="SCENE_BACKUP_UNREADABLE",
    )


def _chunks(copy: IO[bytes]) -> Iterator[bytes]:
    with copy:
        while chunk := copy.read(_DOWNLOAD_CHUNK_BYTES):
            yield chunk


@router.get("", response_model=SceneBackupsResponse)
async def list_scene_backups(service: Service) -> SceneBackupsResponse:
    """Archives du serveur, retard éventuel et état de la copie hors du serveur."""
    overview = await asyncio.to_thread(service.overview)
    remote = overview.remote
    never_set_up = remote.status == "off" and is_production_environment()
    return SceneBackupsResponse(
        archives=[_item(archive) for archive in overview.archives],
        late=overview.late,
        late_days=overview.late_days,
        failure=overview.failure,
        running=overview.running,
        remote=SceneBackupRemoteStatus(
            status="missing" if never_set_up else remote.status, at=remote.at, reason=remote.reason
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


@router.get(
    "/{archive_id}/download",
    response_class=StreamingResponse,
    dependencies=[Depends(require_admin_user)],
)
async def download_scene_backup(archive_id: str, service: Service) -> StreamingResponse:
    """Zip d'une archive, sans compte ni mot de passe."""
    try:
        copy = await asyncio.to_thread(service.outside_copy, archive_id)
    except SceneArchiveNotFoundError as exc:
        raise NotFoundException("Archive") from exc
    except SceneArchiveUnreadableError as exc:
        raise _unreadable("Impossible d'en retirer les mots de passe : elle reste sur le serveur.") from exc
    return StreamingResponse(
        _chunks(copy),
        media_type="application/zip",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(archive_id)}.zip"
        },
    )


@router.post(
    "/{archive_id}/scenes/{document_id}/recover", response_model=SceneRecoveryResponse
)
async def recover_archived_scene(
    archive_id: str,
    document_id: str,
    service: Service,
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
) -> SceneRecoveryResponse:
    """Remet une scène absente, ou ajoute son état archivé à ses versions."""
    try:
        recovery = await asyncio.to_thread(service.recover, archive_id, document_id, current_user)
    except SceneArchiveNotFoundError as exc:
        raise NotFoundException("Archive ou scène") from exc
    except DialogueAccessDeniedError as exc:
        raise AuthorizationException(message=str(exc)) from exc
    except SceneArchiveUnreadableError as exc:
        raise _unreadable() from exc
    except SceneContentUnreadableError as exc:
        raise ValidationException(
            message=(
                "Le contenu archivé de cette scène est illisible. La scène n'a pas été modifiée. "
                "Choisir une autre sauvegarde."
            ),
            code="SCENE_CONTENT_UNREADABLE",
        ) from exc
    return SceneRecoveryResponse(
        outcome=recovery.scene.outcome,
        version_name=recovery.version_name,
        owner_kept=recovery.scene.owner_kept,
        can_open=recovery.scene.can_open,
    )
