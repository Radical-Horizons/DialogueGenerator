"""Images des fiches du GDD (story 20.20 lot B, architecture A16).

Un invité voit celles que montrent les scènes qui lui sont ouvertes ; dépôt et retrait réservés aux
comptes. Les WebP sont servis sous une URL versionnée (``?v=<version>``) avec un cache long privé.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from fastapi.responses import FileResponse

from api.authz import GuestShownEntries
from api.dependencies import require_non_guest
from api.exceptions import APIException, NotFoundException, ValidationException
from api.routers.auth import get_current_user
from api.schemas.gdd_images import (
    GddImageEntry,
    GddImageIndexResponse,
    GddImageUploadResponse,
)
from services.gdd_image_service import (
    MAX_UPLOAD_BYTES,
    GddImageError,
    GddImageService,
    default_gdd_images_root,
    normalize_entry_id,
)

logger = logging.getLogger(__name__)

IMMUTABLE_CACHE_CONTROL = "private, max-age=31536000, immutable"
# URL d'une autre version que celle sur disque : servie sans cache, sinon les octets actuels
# resteraient un an sous l'URL de l'ancienne version.
STALE_VERSION_CACHE_CONTROL = "no-store"
_UPLOAD_CHUNK_BYTES = 1024 * 1024

router = APIRouter(
    prefix="/api/v1/gdd-images",
    tags=["GDD Images"],
    dependencies=[Depends(get_current_user)],
)


def get_gdd_image_service() -> GddImageService:
    """Service sur ``data/gdd_images/`` (surchargé par les tests)."""
    return GddImageService(default_gdd_images_root())


def _entry_key(entry_id: str) -> str:
    """Id normalisé, ou 422 : aucun chemin ne se construit sur une valeur libre."""
    try:
        return normalize_entry_id(entry_id)
    except ValueError as exc:
        raise ValidationException(
            message=(
                "Cette fiche ne peut pas recevoir d'image : la synchroniser depuis Notion d'abord."
            ),
            code="INVALID_ENTRY_ID",
        ) from exc


async def _read_bounded(file: UploadFile) -> bytes:
    """Lit le fichier déposé (déjà mis en tampon par ``File(...)``), 413 au-delà de 10 Mo."""
    buffer = bytearray()
    while True:
        chunk = await file.read(_UPLOAD_CHUNK_BYTES)
        if not chunk:
            return bytes(buffer)
        buffer.extend(chunk)
        if len(buffer) > MAX_UPLOAD_BYTES:
            raise APIException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                code="IMAGE_TOO_LARGE",
                message="Image de plus de 10 Mo.",
            )


@router.get("", response_model=GddImageIndexResponse)
async def list_gdd_images(
    service: Annotated[GddImageService, Depends(get_gdd_image_service)],
    shown: GuestShownEntries,
) -> GddImageIndexResponse:
    """Index ``{id: {version, source}}`` des fiches qui ont une image."""
    index = await asyncio.to_thread(service.index)
    return GddImageIndexResponse(
        images={
            key: GddImageEntry.model_validate(value)
            for key, value in index.items()
            if shown is None or key in shown
        }
    )


@router.get("/{entry_id}/{variant}")
async def get_gdd_image(
    entry_id: str,
    variant: Literal["portrait", "cover"],
    service: Annotated[GddImageService, Depends(get_gdd_image_service)],
    shown: GuestShownEntries,
    v: Annotated[str | None, Query(description="Version attendue (index)")] = None,
) -> FileResponse:
    """WebP d'une variante ; 404 sans image, ou si aucune scène ouverte à l'invité ne la montre.

    Cache long privé seulement quand ``v`` est la version sur disque ; sinon ``no-store``.
    """
    key = _entry_key(entry_id)
    readable = shown is None or key in shown
    path = await asyncio.to_thread(service.variant_path, key, variant) if readable else None
    if path is None:
        raise NotFoundException(resource_type="Image de fiche", resource_id=key)
    meta = await asyncio.to_thread(service.meta, key)
    current = meta.get("version") if meta else None
    cache_control = IMMUTABLE_CACHE_CONTROL if v is not None and v == current else STALE_VERSION_CACHE_CONTROL
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": cache_control})


@router.put("/{entry_id}", response_model=GddImageUploadResponse)
async def put_gdd_image(
    entry_id: str,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    service: Annotated[GddImageService, Depends(get_gdd_image_service)],
    file: Annotated[UploadFile, File(description="PNG, JPEG, WebP ou GIF, 10 Mo au plus")],
) -> GddImageUploadResponse:
    """Dépose l'image d'une fiche (manuelle : la synchro Notion ne l'écrasera pas). Réservé aux comptes."""
    require_non_guest(current_user)
    key = _entry_key(entry_id)
    data = await _read_bounded(file)
    try:
        meta = await asyncio.to_thread(service.save, key, data, source="manual")
    except GddImageError as exc:
        if exc.code == "too_large":
            raise APIException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                code="IMAGE_TOO_LARGE",
                message=exc.message,
            ) from exc
        raise ValidationException(message=exc.message, code="IMAGE_UNREADABLE") from exc
    logger.info("Image de fiche déposée : %s (version %s)", key, meta["version"])
    return GddImageUploadResponse(entry_id=key, version=meta["version"], source="manual")


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_gdd_image(
    entry_id: str,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    service: Annotated[GddImageService, Depends(get_gdd_image_service)],
) -> Response:
    """Retire l'image d'une fiche. Réservé aux comptes."""
    require_non_guest(current_user)
    key = _entry_key(entry_id)
    removed = await asyncio.to_thread(service.delete, key)
    if not removed:
        raise NotFoundException(resource_type="Image de fiche", resource_id=key)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
