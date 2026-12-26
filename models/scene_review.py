"""Notes de relecture d'une scène, ancrées sur un passage du texte brut (positions UTF-16)."""
from typing import List, Literal, Optional

from pydantic import BaseModel, Field


ReviewField = Literal["line", "choice"]
ReviewKind = Literal["quality", "language", "slop"]


class SceneReviewPassage(BaseModel):
    """Passage du texte brut d'un champ, positions UTF-16 (`end` exclu)."""

    node_id: str
    field: ReviewField
    choice_id: Optional[str] = Field(None, description="Clé de la réponse (`choiceId`, sinon `__idx_<i>`)")
    start: int = Field(..., ge=0)
    end: int = Field(..., ge=0)
    excerpt: str = Field(..., description="Texte exact du passage : `text.slice(start, end)`")


class SceneReviewNote(SceneReviewPassage):
    """Note de relecture ancrée sur un passage."""

    id: str = Field(..., description="Stable : nœud, champ, plage et sorte")
    kind: ReviewKind
    title: str
    comment: str
    related: List[SceneReviewPassage] = Field(default_factory=list, description="Autres passages concernés")
