"""Schémas Pydantic pour les templates de génération custom."""
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from models.template import (
    MAX_GENERATIONS,
    MAX_MAX_DEPTH,
    MIN_GENERATIONS,
    MIN_MAX_DEPTH,
    TEMPLATE_CATEGORY_MAX_LENGTH,
    TEMPLATE_DESCRIPTION_MAX_LENGTH,
    TEMPLATE_ICON_MAX_LENGTH,
    TEMPLATE_NAME_MAX_LENGTH,
    Template,
    TemplateConfiguration,
    required_template_name,
)


class TemplateCreate(BaseModel):
    """Payload de création d'un template."""

    name: str = Field(
        ...,
        description="Nom du template",
        min_length=1,
        max_length=TEMPLATE_NAME_MAX_LENGTH,
    )
    description: str = Field(
        default="",
        description="Description libre",
        max_length=TEMPLATE_DESCRIPTION_MAX_LENGTH,
    )
    category: str = Field(
        default="Général",
        description="Catégorie d'affichage",
        max_length=TEMPLATE_CATEGORY_MAX_LENGTH,
    )
    icon: str = Field(
        default="📋",
        description="Emoji icône",
        max_length=TEMPLATE_ICON_MAX_LENGTH,
    )
    configuration: TemplateConfiguration = Field(..., description="Snapshot de configuration")
    visibility: Literal["shared", "private"] = Field(
        default="shared",
        description="Partagé avec l'équipe par défaut ; `private` pour un brouillon",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        """Refuse un nom vide après strip."""
        return required_template_name(v)


class TemplateCreateResponse(Template):
    """Réponse POST 201 / PUT 200 : template persisté + warnings GDD (jamais bloquants)."""

    warnings: List[str] = Field(
        default_factory=list,
        description="Avertissements de références GDD obsolètes ou résolues",
    )


class TemplateUpdate(BaseModel):
    """Payload PUT partiel d'un template."""

    name: Optional[str] = Field(
        None,
        description="Nom du template",
        min_length=1,
        max_length=TEMPLATE_NAME_MAX_LENGTH,
    )
    description: Optional[str] = Field(
        None,
        description="Description libre",
        max_length=TEMPLATE_DESCRIPTION_MAX_LENGTH,
    )
    category: Optional[str] = Field(
        None,
        description="Catégorie d'affichage",
        max_length=TEMPLATE_CATEGORY_MAX_LENGTH,
    )
    icon: Optional[str] = Field(
        None,
        description="Emoji icône",
        max_length=TEMPLATE_ICON_MAX_LENGTH,
    )
    configuration: Optional[TemplateConfiguration] = Field(
        None,
        description="Snapshot de configuration (remplacement complet si fourni)",
    )
    visibility: Optional[Literal["shared", "private"]] = Field(
        None,
        description="Statut de visibilité ; seul le propriétaire ou un admin peut le changer",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: Optional[str]) -> Optional[str]:
        """Refuse un nom vide après strip (si le champ est envoyé)."""
        if v is None:
            return v
        return required_template_name(v)


class ABTestCreateRequest(BaseModel):
    """Lancement d'un test A/B entre deux templates."""

    templateAId: str = Field(..., min_length=1, description="UUID custom ou prebuilt:{slug}")
    templateBId: str = Field(..., min_length=1, description="UUID custom ou prebuilt:{slug}")
    generationsPerTemplate: int = Field(
        default=3,
        ge=MIN_GENERATIONS,
        le=MAX_GENERATIONS,
        description=f"N générations par template ({MIN_GENERATIONS}–{MAX_GENERATIONS})",
    )
    maxDepth: int = Field(
        default=2,
        ge=MIN_MAX_DEPTH,
        le=MAX_MAX_DEPTH,
        description=f"Profondeur expand-tree ({MIN_MAX_DEPTH}–{MAX_MAX_DEPTH})",
    )
    winnerMode: Literal["score", "score_thumbs", "score_cost"] = Field(
        default="score",
        description="Critère de gagnant (score juge, pouces, ou coût)",
    )


class ABTestCreateResponse(BaseModel):
    """Accusé 202 d'un job A/B."""

    testId: str
    status: str
    current: int = 0
    total: int = 0


class ABTestFeedbackRequest(BaseModel):
    """Pouce humain sur une génération (hors calcul du gagnant)."""

    generationId: str = Field(..., min_length=1)
    thumb: Literal["up", "down", "none"]


class TemplateSuggestionRequest(BaseModel):
    """Contexte de génération pour classer les templates (Story 6.9)."""

    instructions: str = Field(default="", description="Brief / instructions utilisateur")
    sceneType: str = Field(default="", description="Type de scène du formulaire")
    characters: List[str] = Field(default_factory=list)
    locations: List[str] = Field(default_factory=list)


