"""Guides d'auteur (``/api/v1/help``, story 20.22) : lecture de la page ``/aide``.

Seuls les guides de la liste blanche ``docs/guides/auteur/`` sont servis
(``services/help_guides.py``) ; tout autre identifiant répond 404, quel que soit le chemin
qu'il décrit. Lecture ouverte à tous, invité compris.
"""
from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from api.dependencies import get_request_id
from api.exceptions import NotFoundException
from api.routers.auth import get_current_user
from services.help_guides import default_guides_dir, read_all_guides, read_guide

router = APIRouter(
    prefix="/api/v1/help",
    tags=["Help"],
    dependencies=[Depends(get_current_user)],
)


class HelpGuideSectionResponse(BaseModel):
    """Section d'un guide : ancre, titre, texte markdown."""

    id: str
    title: str
    text: str


class HelpGuideResponse(BaseModel):
    """Guide complet, découpé en sections."""

    id: str
    title: str
    sections: list[HelpGuideSectionResponse]


class HelpGuideSummaryResponse(BaseModel):
    """Guide dans la liste (titres des sections seulement)."""

    id: str
    title: str
    sections: list[dict[str, str]]


class HelpGuideListResponse(BaseModel):
    """Liste des guides de la liste blanche."""

    guides: list[HelpGuideSummaryResponse]


def get_help_guides_dir() -> Path:
    """Dossier des guides (surchargé par les tests)."""
    return default_guides_dir()


@router.get("/guides", response_model=HelpGuideListResponse)
async def list_help_guides(
    guides_dir: Annotated[Path, Depends(get_help_guides_dir)],
) -> HelpGuideListResponse:
    """Guides de la liste blanche, avec les titres de leurs sections."""
    guides = await asyncio.to_thread(read_all_guides, guides_dir)
    return HelpGuideListResponse(
        guides=[
            HelpGuideSummaryResponse(
                id=guide.id,
                title=guide.title,
                sections=[{"id": s.id, "title": s.title} for s in guide.sections],
            )
            for guide in guides
        ]
    )


@router.get("/guides/{guide_id}", response_model=HelpGuideResponse)
async def get_help_guide(
    guide_id: str,
    guides_dir: Annotated[Path, Depends(get_help_guides_dir)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> HelpGuideResponse:
    """Un guide de la liste blanche ; 404 pour tout autre identifiant."""
    guide = await asyncio.to_thread(read_guide, guides_dir, guide_id)
    if guide is None:
        raise NotFoundException(resource_type="Guide d'aide", resource_id=guide_id, request_id=request_id)
    return HelpGuideResponse(
        id=guide.id,
        title=guide.title,
        sections=[HelpGuideSectionResponse(id=s.id, title=s.title, text=s.text) for s in guide.sections],
    )
