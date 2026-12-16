"""Réécrire une sélection (story 20.13, architecture A5) : contrat de ``…/graph/rewrite-span``.

La plage est donnée en positions UTF-16 du texte brut du champ (``*…*`` compris), celles
d'un ``<textarea>`` : le serveur les convertit avant de découper. Il renvoie du texte, jamais
un document : le front pose le remplacement accepté.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, model_validator

from api.schemas.graph_generation_settings import GraphGenerationSettings

RewriteField = Literal["line", "choice"]

REWRITE_INSTRUCTION_MAX_CHARS = 2000
REWRITE_TEXT_MAX_CHARS = 20000


def utf16_length(text: str) -> int:
    """Longueur de ``text`` en unités UTF-16 (celle de ``String.length`` côté navigateur)."""
    return len(text.encode("utf-16-le")) // 2


def utf16_offset_to_index(text: str, offset: int) -> int:
    """Indice Python d'une position UTF-16 de ``text``.

    Raises:
        ValueError: Position hors du texte ou au milieu d'une paire de substitution.
    """
    if offset < 0:
        raise ValueError("Position négative")
    units = 0
    for index, char in enumerate(text):
        if units == offset:
            return index
        units += 2 if ord(char) > 0xFFFF else 1
        if units > offset:
            raise ValueError("Position au milieu d'un caractère")
    if units == offset:
        return len(text)
    raise ValueError("Position hors du texte")


class RewriteSpanRequest(GraphGenerationSettings):
    """Demande de réécriture d'une plage d'une réplique ou d'une réponse."""

    dialogue_id: str = Field(..., min_length=1, description="Dialogue dont l'auteur doit pouvoir éditer le texte")
    node_id: str = Field(..., min_length=1, description="Réplique concernée")
    field: RewriteField = Field(..., description="`line` : la réplique ; `choice` : le texte d'une réponse")
    choice_id: Optional[str] = Field(
        None,
        description="Clé de la réponse (`choiceId`, sinon `__idx_<index>`) ; obligatoire pour `choice`",
    )
    text: str = Field(..., max_length=REWRITE_TEXT_MAX_CHARS, description="Texte brut entier du champ")
    start: int = Field(..., ge=0, description="Début de la plage (UTF-16, inclus)")
    end: int = Field(..., ge=0, description="Fin de la plage (UTF-16, exclue)")
    instruction: str = Field(
        "",
        max_length=REWRITE_INSTRUCTION_MAX_CHARS,
        description="Consigne de l'auteur ; vide = consigne par défaut du serveur",
    )
    context_selections: Dict[str, Any] = Field(default_factory=dict, description="Fiches de la scène")
    npc_speaker_id: Optional[str] = Field(None, description="PNJ de la fiche de scène")
    player_character_id: Optional[str] = Field(None, description="PJ de la fiche de scène")
    narrative_tags: Optional[List[str]] = Field(None, description="Tons de la fiche")
    author_profile: Optional[str] = Field(None, description="Directives d'auteur de la scène")
    llm_model_identifier: Optional[str] = Field(None, description="Modèle de la session")
    dialogue_nodes: Optional[List[Dict[str, Any]]] = Field(
        None,
        description="Nœuds du dialogue, pour l'historique du chemin jusqu'à la réplique",
    )

    @model_validator(mode="after")
    def _check_span(self) -> "RewriteSpanRequest":
        if self.field == "choice" and not (self.choice_id or "").strip():
            raise ValueError("choice_id est obligatoire pour réécrire une réponse")
        length = utf16_length(self.text)
        if not self.start < self.end <= length:
            raise ValueError("Plage hors du texte ou vide")
        try:
            start, end = self.span_indices()
        except ValueError as exc:
            raise ValueError(f"Plage invalide : {exc}") from exc
        if not self.text[start:end].strip():
            raise ValueError("La plage ne contient que des espaces")
        return self

    def span_indices(self) -> tuple[int, int]:
        """Bornes Python de la plage (``text[start:end]``)."""
        return (
            utf16_offset_to_index(self.text, self.start),
            utf16_offset_to_index(self.text, self.end),
        )


class RewriteSpanEstimate(BaseModel):
    """Estimation d'une réécriture, sans appel LLM."""

    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float
    estimated_cost_eur: float = Field(..., description="Converti par le serveur : aucun taux dans le front")
    model_id: str


class RewriteSpanResponse(BaseModel):
    """Remplacements proposés pour la seule plage, dans l'ordre du modèle."""

    variants: List[str] = Field(..., min_length=1, max_length=3)
    call_id: Optional[str] = Field(None, description="Appel LLM tracké (absent pour un client factice)")
    cost_usd: float
    cost_eur: float
    model_id: str
