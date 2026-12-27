"""Schémas Pydantic des profils d'auteur.

Un profil d'auteur décrit une **voix** — le registre persistant appliqué à toutes les
scènes d'un projet. C'est un objet distinct d'un template : celui-ci porte une
configuration de génération, celui-là un style d'écriture.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

from models.author_profile import (
    AUTHOR_PROFILE_CONTENT_MAX_LENGTH,
    AUTHOR_PROFILE_DESCRIPTION_MAX_LENGTH,
    AUTHOR_PROFILE_NAME_MAX_LENGTH,
    required_profile_name,
)
class AuthorProfileCreate(BaseModel):
    """Payload de création."""

    name: str = Field(..., min_length=1, max_length=AUTHOR_PROFILE_NAME_MAX_LENGTH)
    description: str = Field(default="", max_length=AUTHOR_PROFILE_DESCRIPTION_MAX_LENGTH)
    content: str = Field(default="", max_length=AUTHOR_PROFILE_CONTENT_MAX_LENGTH)
    visibility: Literal["shared", "private"] = Field(
        default="shared",
        description="Partagé avec l'équipe par défaut ; `private` pour un brouillon",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        """Refuse un nom vide après strip."""
        return required_profile_name(v)


class AuthorProfileUpdate(BaseModel):
    """Payload PUT partiel."""

    name: Optional[str] = Field(None, min_length=1, max_length=AUTHOR_PROFILE_NAME_MAX_LENGTH)
    description: Optional[str] = Field(None, max_length=AUTHOR_PROFILE_DESCRIPTION_MAX_LENGTH)
    content: Optional[str] = Field(None, max_length=AUTHOR_PROFILE_CONTENT_MAX_LENGTH)
    visibility: Optional[Literal["shared", "private"]] = Field(
        None,
        description="Statut ; seul le propriétaire ou un admin peut le changer",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: Optional[str]) -> Optional[str]:
        """Refuse un nom vide après strip quand il est fourni."""
        return None if v is None else required_profile_name(v)


