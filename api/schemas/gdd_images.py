"""Schémas des images des fiches du GDD (story 20.20 lot B)."""
from __future__ import annotations

from typing import Dict, Literal

from pydantic import BaseModel, Field


class GddImageEntry(BaseModel):
    """Image d'une fiche : version (à poser en ``?v=``) et provenance."""

    version: str = Field(..., description="12 premiers hex du SHA-256 du portrait ; change avec l'image")
    source: Literal["manual", "notion"] = Field(
        ..., description="`manual` : déposée par un auteur (jamais écrasée par la synchro) ; `notion` : copiée"
    )


class GddImageIndexResponse(BaseModel):
    """Toutes les fiches qui ont une image, par ``notion_page_id`` normalisé (32 hex)."""

    images: Dict[str, GddImageEntry] = Field(default_factory=dict)


class GddImageUploadResponse(BaseModel):
    """Image déposée."""

    entry_id: str = Field(..., description="Id normalisé (32 hex, sans tirets)")
    version: str
    source: Literal["manual", "notion"]
