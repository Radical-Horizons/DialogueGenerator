"""Contrats de l'écran « Fiches du GDD » (story 20.25, lot B)."""
from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class GddFicheUse(BaseModel):
    """Une scène qui cite la fiche dans sa fiche de scène."""

    scene_id: str = Field(..., description="Id du dialogue (nom du fichier sans .json)")
    title: str
    role: Literal["PNJ", "PJ", "LIEU", "FICHE LIÉE"]
    reply_count: int = Field(..., description="Nœuds dont la réplique n'est pas vide")


class GddFicheSummary(BaseModel):
    """Une fiche dans la liste d'une catégorie."""

    id: str = Field(..., description="notion_page_id")
    name: str
    type: str = ""
    epithet: str = ""
    occupation: str = ""
    notion_state: str = Field("", description="Propriété Notion « État »")
    notion_modified_at: Optional[str] = Field(None, description="« Dernière modification » Notion")
    synced_at: Optional[str] = Field(None, description="Date d'écriture du fichier de la fiche (ISO UTC)")
    uses: List[GddFicheUse] = Field(default_factory=list)


class GddFicheCategory(BaseModel):
    """Une catégorie du board, comptée sur disque."""

    key: str = Field(..., description="Dossier de data/GDD_categories")
    label: str
    singular: str
    category_file: str = Field(..., description="Fichier de catégorie pour sync-entity")
    count: int
    fiches: List[GddFicheSummary]


class GddFichesListResponse(BaseModel):
    """Les cinq catégories, dans l'ordre du board."""

    total: int
    categories: List[GddFicheCategory]


class GddFicheFact(BaseModel):
    """Un fait de tête de fiche (relations résolues en noms)."""

    label: str
    value: str


class GddFicheSection(BaseModel):
    """Une section non vide, dans l'ordre de ``section_titles``."""

    title: str
    text: str


class GddFicheDetailResponse(GddFicheSummary):
    """Fiche complète en lecture seule."""

    category: str
    category_file: str
    aliases: str = ""
    facts: List[GddFicheFact]
    sections: List[GddFicheSection]
