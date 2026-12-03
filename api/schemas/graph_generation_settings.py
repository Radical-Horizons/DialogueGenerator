"""Réglages de génération du graphe portés par la fiche de scène et la session (story 20.25).

Communs à ``generate-node``, à la régénération, au lot, à ``estimate-cost`` et à
``prompt-preview`` : ce que montre l'aperçu est ce que la génération envoie.
"""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

from constants import Defaults

GraphReasoningEffort = Literal["none", "minimal", "low", "medium", "high", "xhigh", "max"]


class GraphGenerationSettings(BaseModel):
    """Budget de contexte et niveau de raisonnement d'une génération du graphe."""

    max_context_tokens: Optional[int] = Field(
        None,
        ge=Defaults.MIN_CONTEXT_TOKENS,
        le=Defaults.MAX_CONTEXT_TOKENS,
        description=(
            "Plafond du bloc contexte GDD ; absent = budget AUTO "
            f"(plafond serveur {Defaults.CONTEXT_TOKENS} tokens)"
        ),
    )
    reasoning_effort: Optional[GraphReasoningEffort] = Field(
        None,
        description="Niveau de raisonnement ; absent = défaut du modèle",
    )

    def context_budget(self) -> int:
        """Budget effectif du bloc contexte (AUTO = plafond serveur)."""
        return self.max_context_tokens or Defaults.CONTEXT_TOKENS
