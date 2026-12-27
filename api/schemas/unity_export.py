"""Schémas de l'export Unity : verdict du schéma, aperçu d'une scène, aperçu d'un lot."""
from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field

from services.unity_export_validation_service import UnityExportValidationResult


class SchemaValidationIssueDetail(BaseModel):
    """Erreur ou avertissement structuré validation schéma Unity (Story 5.3 / FR51)."""

    code: str = Field(..., description="Code machine stable")
    message: str = Field(..., description="Message utilisateur en français")
    path: Optional[str] = Field(default=None, description="Chemin JSON (dot notation)")
    node_id: Optional[str] = Field(default=None, description="Identifiant nœud si résolu")


class ExportErrorDetail(SchemaValidationIssueDetail):
    """Erreur du schéma dans un export refusé, avec la scène qui la porte."""

    document_id: str = Field(..., description="Identifiant de la scène (sans extension)")


class ValidateSchemaResponse(BaseModel):
    """Verdict du schéma JSON Unity sur la copie d'export d'un dialogue (FR48, FR51)."""

    is_valid: bool = Field(..., description="True si le schéma Unity est conforme à 100%")
    errors: List[str] = Field(..., description="Messages d'erreur détectés")
    error_count: int = Field(..., description="Nombre d'erreurs (== len(errors))")
    warnings: List[SchemaValidationIssueDetail] = Field(
        default_factory=list,
        description="Avertissements non bloquants (seuils GDD, volumétrie)",
    )
    structured_errors: List[SchemaValidationIssueDetail] = Field(
        default_factory=list,
        description="Erreurs structurées pour navigation vers nœuds",
    )

    @classmethod
    def from_result(cls, result: UnityExportValidationResult) -> ValidateSchemaResponse:
        """Verdict HTTP d'un résultat du service de validation."""
        return cls(
            is_valid=result.is_valid,
            errors=result.errors,
            error_count=result.error_count,
            warnings=[SchemaValidationIssueDetail(**item) for item in result.warnings],
            structured_errors=[
                SchemaValidationIssueDetail(**item) for item in result.errors_structured
            ],
        )


class ExportPreviewResponse(BaseModel):
    """Copie d'export d'un dialogue enregistré, avec son verdict (Story 5.5 / FR53)."""

    json_content: str = Field(..., description="JSON Unity formaté indent 2")
    size_bytes: int = Field(..., description="Taille UTF-8 en octets")
    node_count: int = Field(..., description="Nombre de nœuds exportés")
    filename: str = Field(..., description="Nom du fichier livré")
    validation: ValidateSchemaResponse = Field(
        ..., description="Verdict du schéma sur ce contenu, à ne livrer que s'il est valide"
    )


class BatchExportPreviewItemResponse(BaseModel):
    """Item preview batch."""

    document_id: str = Field(..., description="Identifiant document")
    filename: str = Field(..., description="Nom fichier export")
    size_bytes: int = Field(..., description="Taille UTF-8 octets")
    node_count: int = Field(..., description="Nombre de nœuds")
    json_preview: str = Field(..., description="Aperçu JSON (éventuellement tronqué)")
    json_preview_truncated: bool = Field(
        False,
        description="True si l'aperçu est tronqué pour perf",
    )
    validation: ValidateSchemaResponse = Field(..., description="Verdict du schéma sur ce dialogue")


class BatchExportPreviewResponse(BaseModel):
    """Réponse preview export batch."""

    items: List[BatchExportPreviewItemResponse] = Field(default_factory=list)
    total_size_bytes: int = Field(..., description="Taille totale estimée")
    dialogue_count: int = Field(..., description="Nombre de dialogues")
