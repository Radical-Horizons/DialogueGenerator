"""Écran « Fiches du GDD » (story 20.25, lot B) : liste et détail en lecture seule.

Réservé aux comptes, sauf les axes de caractère que lit la vue Jouer d'une scène ouverte. La seule
écriture du GDD reste ``sync-entity``.
"""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, Query

from api.authz import GuestShownEntries
from api.dependencies import (
    get_config_service,
    get_document_persistence_service,
    get_request_id,
)
from api.exceptions import NotFoundException
from api.routers.auth import get_current_user
from api.schemas.gdd_fiches import (
    GddFicheDetailResponse,
    GddFichesListResponse,
    GddFichesSearchResponse,
    GddTraitAxesResponse,
)
from services.configuration_service import ConfigurationService
from services.document_persistence_service import DocumentPersistenceService
from services.gdd_fiches_service import GddFichesService, normalize_id
from services.gdd_paths import resolve_gdd_categories_path
from services.gdd_trait_axes_service import read_trait_axes

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1/gdd-fiches",
    tags=["GDD Fiches"],
    dependencies=[Depends(get_current_user)],
)


def get_gdd_fiches_root() -> Path:
    """Dossier des catégories GDD (surchargé par les tests)."""
    return resolve_gdd_categories_path()


def _build_service(
    gdd_root: Path,
    config_service: ConfigurationService,
    persistence_service: DocumentPersistenceService,
    current_user: dict[str, object],
) -> GddFichesService:
    """Service lié à l'utilisateur courant (droit ``can_list`` sur les scènes)."""
    unity_path: Optional[str | Path] = config_service.get_unity_dialogues_path()
    dialogues_dir = Path(unity_path) if unity_path else None
    return GddFichesService(
        gdd_root=gdd_root,
        dialogues_dir=dialogues_dir,
        can_list=lambda document_id, path: persistence_service.access.can_list(
            document_id, current_user, path
        ),
    )


@router.get("", response_model=GddFichesListResponse)
async def list_gdd_fiches(
    gdd_root: Annotated[Path, Depends(get_gdd_fiches_root)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
) -> GddFichesListResponse:
    """Les cinq catégories du board, leurs fiches et les scènes qui les utilisent."""
    service = _build_service(gdd_root, config_service, persistence_service, current_user)
    payload = await asyncio.to_thread(service.list_fiches)
    return GddFichesListResponse.model_validate(payload)


@router.get("/search", response_model=GddFichesSearchResponse)
async def search_gdd_fiches(
    gdd_root: Annotated[Path, Depends(get_gdd_fiches_root)],
    q: Annotated[str, Query(min_length=2, max_length=200, description="Texte cherché (≥ 2 caractères)")],
    limit: Annotated[int, Query(ge=1, le=50)] = 3,
) -> GddFichesSearchResponse:
    """Recherche plein texte des cinq catégories (palette CTRL+K, story 20.25 lot C).

    Nom, épithète et tout le texte de la fiche, sans accents ni casse ; tri par occurrences.
    Lecture seule.
    """
    service = GddFichesService(gdd_root=gdd_root, dialogues_dir=None, can_list=lambda _id, _path: False)
    payload = await asyncio.to_thread(service.search, q, limit)
    return GddFichesSearchResponse.model_validate(payload)


@router.get("/trait-axes/{entry_id}", response_model=GddTraitAxesResponse)
async def get_trait_axes(
    entry_id: str,
    gdd_root: Annotated[Path, Depends(get_gdd_fiches_root)],
    shown: GuestShownEntries,
) -> GddTraitAxesResponse:
    """Axes de caractère d'un personnage (vue Jouer, story 20.24 lot B).

    Déclarée avant ``/{category}/{entry_id}``, qui la prendrait sinon pour une catégorie. Fichier
    absent, personnage sans axe, ou d'aucune scène ouverte à l'invité : liste vide.
    """
    readable = shown is None or normalize_id(entry_id) in shown
    axes = await asyncio.to_thread(read_trait_axes, gdd_root, entry_id) if readable else []
    return GddTraitAxesResponse(entry_id=entry_id, axes=axes)


@router.get("/{category}/{entry_id}", response_model=GddFicheDetailResponse)
async def get_gdd_fiche(
    category: str,
    entry_id: str,
    gdd_root: Annotated[Path, Depends(get_gdd_fiches_root)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService, Depends(get_document_persistence_service)
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> GddFicheDetailResponse:
    """Une fiche en lecture seule : faits, sections, état Notion et usage.

    Raises:
        NotFoundException: Catégorie hors des cinq du board, ou fiche absente du disque.
    """
    service = _build_service(gdd_root, config_service, persistence_service, current_user)
    payload = await asyncio.to_thread(service.get_fiche, category, entry_id)
    if payload is None:
        raise NotFoundException(
            resource_type="Fiche GDD",
            resource_id=f"{category}/{entry_id}",
            request_id=request_id,
        )
    return GddFicheDetailResponse.model_validate(payload)
