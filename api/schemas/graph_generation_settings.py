"""Réglages de génération du graphe portés par la fiche de scène, la session et Réglages.

Communs à ``generate-node``, à la régénération, au lot, à ``estimate-cost``, à
``prompt-preview`` et à ``expand-tree`` : ce que montre l'aperçu est ce que la génération
envoie. Budget de contexte et raisonnement : story 20.25 ; règles du jeu, prompt système et
longueur maximale (Réglages › Modèles et budget) : story 20.27 lot C ; notes d'intention :
story 20.23, interrupteur des mêmes Réglages.
"""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import Field

from constants import Defaults
from services.prompt_settings import PromptSettings

GraphReasoningEffort = Literal["none", "minimal", "low", "medium", "high", "xhigh", "max"]


class GraphGenerationSettings(PromptSettings):
    """Réglages communs à toutes les générations du graphe, contenu du prompt compris."""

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
    system_prompt_override: Optional[str] = Field(
        None,
        description="Prompt système des Réglages ; absent = celui du serveur (config/system_prompts)",
    )
    game_rules: Optional[str] = Field(
        None,
        description="Règles du jeu des Réglages, rendues dans <contract><game_rules>",
    )
    max_completion_tokens: Optional[int] = Field(
        None,
        ge=100,
        le=Defaults.MAX_COMPLETION_TOKENS,
        description="Longueur maximale de la réponse (tokens) ; absent = défaut du client LLM",
    )
    intent_notes: Optional[bool] = Field(
        None,
        description=(
            "Demande au modèle une note d'intention par nœud (story 20.23), rendue dans "
            "``intentions`` et jamais écrite dans le nœud. Absent = ``intent_notes_default`` "
            "de ``config/llm_config.json``. Le front l'envoie toujours (Réglages › Modèles et "
            "budget) ; seul ``generate-node`` (donc ses jobs et les lots de scène) le lit."
        ),
    )

    def context_budget(self) -> int:
        """Budget effectif du bloc contexte (AUTO = plafond serveur)."""
        return self.max_context_tokens or Defaults.CONTEXT_TOKENS
