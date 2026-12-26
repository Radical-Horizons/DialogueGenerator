"""Schémas du renommage d'une mécanique (story 20.19 lot B, R21)."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

MechanicKindSchema = Literal["trait", "skill", "flag"]
OccurrenceFieldSchema = Literal[
    "trait", "test", "condition", "legacy_condition", "effect", "pose", "declaration"
]


class MechanicRenameRequest(BaseModel):
    """Ce qu'on renomme, en quoi, et où."""

    model_config = {"extra": "forbid", "populate_by_name": True}

    kind: MechanicKindSchema
    source: str = Field(..., alias="from", description="Valeur à renommer (casse et accents ignorés).")
    to: str = Field(..., description="Cible ; canonisée par le catalogue du type, sinon 422.")
    scope: Literal["document", "all"] = "document"
    document_id: Optional[str] = Field(
        default=None, description="Document de la portée `document` (la scène ouverte)."
    )
    exclude_document_id: Optional[str] = Field(
        default=None,
        description="Document ouvert dans l'éditeur : jamais lu ni écrit ici, le front le renomme dans son store.",
    )


class MechanicRenameApplyRequest(MechanicRenameRequest):
    """Même corps que l'aperçu, avec les révisions qu'il a lues."""

    revisions: dict[str, int] = Field(
        default_factory=dict,
        description="`{document_id: révision}` de l'aperçu : seuls ces documents sont écrits, à cette révision.",
    )


class MechanicOccurrenceSchema(BaseModel):
    """Un endroit d'un document où la mécanique est écrite."""

    node_id: Optional[str]
    excerpt: str
    choice_index: Optional[int]
    choice_key: Optional[str]
    field: OccurrenceFieldSchema
    path: str
    value: str


class MechanicRenameDocumentPreview(BaseModel):
    """Un document listable qui porte la mécanique."""

    document_id: str
    title: str
    count: int
    revision: int
    writable: bool
    occurrences: list[MechanicOccurrenceSchema]


class MechanicRenamePreviewResponse(BaseModel):
    """Aperçu : cible canonique et occurrences par document ; rien n'est écrit."""

    kind: MechanicKindSchema
    source: str
    target: str
    documents: list[MechanicRenameDocumentPreview]
    total: int


class MechanicRenameDocumentResult(BaseModel):
    """Ce qu'est devenu un document de l'aperçu."""

    document_id: str
    title: str
    status: Literal["renamed", "conflict", "forbidden", "unchanged", "missing"]
    count: int
    revision: Optional[int] = None


class MechanicRenameApplyResponse(BaseModel):
    """Résultat par document ; le document ouvert n'y figure pas (renommé par le front)."""

    kind: MechanicKindSchema
    source: str
    target: str
    results: list[MechanicRenameDocumentResult]
    renamed_count: int
    renamed_documents: int
