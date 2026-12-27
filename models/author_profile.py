"""Profils d'auteur : une voix, registre appliqué à toutes les scènes d'un projet.

Distinct d'un template, qui porte une configuration de génération.
"""
from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator


AUTHOR_PROFILE_NAME_MAX_LENGTH = 120
AUTHOR_PROFILE_DESCRIPTION_MAX_LENGTH = 2000
AUTHOR_PROFILE_CONTENT_MAX_LENGTH = 20000


def required_profile_name(value: str) -> str:
    """Normalise le nom : strip, puis refuse le vide (422)."""
    stripped = value.strip()
    if not stripped:
        raise ValueError("Le nom du profil d'auteur ne peut pas être vide")
    return stripped


class AuthorProfileMetadata(BaseModel):
    """Horodatages de création et de dernière modification."""

    created: datetime = Field(..., description="Création ISO 8601")
    modified: datetime = Field(..., description="Dernière modification ISO 8601")


class AuthorProfile(BaseModel):
    """Profil d'auteur persisté (fichier JSON UUID)."""

    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(..., description="UUID du profil (nom fichier)")
    name: str = Field(..., description="Nom affiché", min_length=1)
    description: str = Field(default="", description="Description libre")
    content: str = Field(default="", description="Texte du profil, envoyé au LLM")
    metadata: AuthorProfileMetadata = Field(..., description="Horodatages")
    ownerId: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("ownerId", "owner_id"),
        description="Identifiant du propriétaire (absent = legacy public)",
    )
    visibility: Literal["shared", "private"] = Field(
        default="shared",
        description="Partagé avec l'équipe (défaut) ou brouillon privé",
    )
    relation: Optional[Literal["owned", "team", "legacy"]] = Field(
        default=None,
        description="Relation de l'acteur au profil (calculée, non persistée)",
    )

    @field_validator("id")
    @classmethod
    def validate_uuid(cls, v: str) -> str:
        """Valide que l'ID est un UUID."""
        try:
            UUID(v)
        except ValueError as exc:
            raise ValueError(f"Invalid UUID format: {v}") from exc
        return v

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        """Refuse un nom vide après strip."""
        return required_profile_name(v)


class PrebuiltAuthorProfile(BaseModel):
    """Voix fournie avec le projet, en lecture seule."""

    id: str = Field(..., description="Slug stable du catalogue")
    name: str
    description: str = ""
    content: str = ""
