"""Schémas du catalogue d'intégration systèmes de jeu FR94."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class GameSystemFamily(BaseModel):
    """Famille de systèmes de jeu exploitable par les dialogues."""

    model_config = {"extra": "forbid"}

    id: Literal["attributes_skills", "effort", "reputation"]
    label: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1)


class RuntimeSourceStatus(BaseModel):
    """État de connexion de la source runtime externe."""

    model_config = {"extra": "forbid"}

    status: Literal["connected", "disconnected", "unknown"]
    label: str = Field(..., min_length=1)
    editing_blocked: bool
    message: str = Field(..., min_length=1)


class SkillCheckCatalogEntrySchema(BaseModel):
    """Entrée caractéristique ou compétence pour l'éditeur de tests."""

    model_config = {"extra": "forbid"}

    id: str = Field(..., min_length=1)
    label: str = Field(..., min_length=1)


class SkillCheckCatalogResponse(BaseModel):
    """Catalogue complet pour autocomplétion éditeur + validation."""

    model_config = {"extra": "forbid"}

    attributes: list[SkillCheckCatalogEntrySchema]
    skills: list[SkillCheckCatalogEntrySchema]


class TraitCatalogEntrySchema(BaseModel):
    """Trait du catalogue Unity avec ses alias de genre (story 20.19)."""

    model_config = {"extra": "forbid"}

    label: str = Field(..., min_length=1, description="Libellé écrit dans le document (forme du CSV).")
    aliases: list[str] = Field(default_factory=list, description="Autres formes reconnues, écrites sous `label`.")
    axis: str = ""
    sphere: str = ""
    pole: Literal["positive", "negative"]


class TraitCatalogResponse(BaseModel):
    """Catalogue des traits pour l'autocomplétion et le refus des valeurs inconnues."""

    model_config = {"extra": "forbid"}

    traits: list[TraitCatalogEntrySchema]


class GameSystemsIntegrationCatalogResponse(BaseModel):
    """Catalogue affiché par le panneau d'intégration systèmes."""

    model_config = {"extra": "forbid"}

    families: list[GameSystemFamily]
    runtime_source: RuntimeSourceStatus
