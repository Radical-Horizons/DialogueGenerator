"""Relire la scène (story 20.14 lot B, board `Problemes`) : contrat de ``…/graph/scene-review``.

Une passe à la demande : un seul appel LLM sur tout le texte de la scène, plus le relevé
heuristique du slop (sans coût). Chaque note est ancrée sur un passage du texte brut d'une
réplique ou d'une réponse, en positions UTF-16 (celles d'un ``<textarea>``). Le serveur ne
touche jamais au document et ne garde pas les notes.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from api.schemas.graph_generation_settings import GraphGenerationSettings
from models.scene_review import SceneReviewNote


class SceneReviewRequest(GraphGenerationSettings):
    """Demande de relecture de toute la scène ouverte."""

    dialogue_id: str = Field(..., min_length=1, description="Dialogue que l'auteur doit pouvoir éditer")
    dialogue_nodes: List[Dict[str, Any]] = Field(
        ...,
        min_length=1,
        description="Nœuds du dialogue (`id`, `speaker`, `line`, `choices[]` avec `choiceId`, `text`)",
    )
    context_selections: Dict[str, Any] = Field(default_factory=dict, description="Fiches de la scène")
    npc_speaker_id: Optional[str] = Field(None, description="PNJ de la fiche de scène")
    player_character_id: Optional[str] = Field(None, description="PJ de la fiche de scène")
    narrative_tags: Optional[List[str]] = Field(None, description="Tons de la fiche")
    author_profile: Optional[str] = Field(None, description="Directives d'auteur de la scène")
    llm_model_identifier: Optional[str] = Field(None, description="Modèle de la session")


class SceneReviewEstimate(BaseModel):
    """Estimation d'une passe de relecture, sans appel LLM."""

    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float
    estimated_cost_eur: float = Field(..., description="Converti par le serveur : aucun taux dans le front")
    model_id: str


class SceneReviewResponse(BaseModel):
    """Notes d'une passe : celles du modèle, puis le slop heuristique."""

    notes: List[SceneReviewNote]
    reviewed_at: str = Field(..., description="Heure de la passe (ISO 8601, serveur)")
    call_id: Optional[str] = Field(None, description="Appel LLM tracké (absent pour un client factice)")
    cost_usd: float
    cost_eur: float
    model_id: str
