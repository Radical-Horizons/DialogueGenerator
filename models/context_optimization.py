"""Réduction d'une sélection de contexte sous un budget de tokens (FR21)."""
from typing import Dict, List, Literal

from pydantic import BaseModel, Field, field_validator

from models.context_selection import ContextSelection


class ContextTokenBreakdownRow(BaseModel):
    """Tokens estimés pour un compartiment de la sélection (type + mode), build isolé."""

    entity_type: str = Field(..., description="characters | locations | items | species | communities")
    mode: str = Field(..., description="full | excerpt")
    token_count: int = Field(..., ge=0, description="Nombre de tokens pour ce compartiment seul")


class ContextOptimizationRules(BaseModel):
    """Règles MVP pour POST /context/optimize (FR21) — persistées côté client."""

    pinned_entity_keys: List[str] = Field(
        default_factory=list,
        description="Clés « type:nom » (ex. characters:Alice) à ne pas réduire en premier",
    )
    strategy: Literal["conservative", "aggressive"] = Field(
        default="conservative",
        description="conservative = réduit d'abord types périphériques ; aggressive l'inverse",
    )
    pre_generation_proxy_warning_threshold_percent: int = Field(
        default=50,
        ge=1,
        le=100,
        description="Seuil d'avertissement sur le proxy pré-génération (distinct du scoring post-génération Story 3.6)",
    )

    @field_validator("pinned_entity_keys")
    @classmethod
    def _limit_pins(cls, v: List[str]) -> List[str]:
        if len(v) > 200:
            raise ValueError("Au plus 200 entités épinglées pour l'optimisation")
        return v


class OptimizeContextChange(BaseModel):
    """Changement de mode full/excerpt pour une entité."""

    entity_type: str = Field(..., description="characters | locations | items | species | communities")
    entity_name: str = Field(..., description="Nom GDD de l'entité")
    from_mode: Literal["full", "excerpt"] = Field(..., description="Mode avant optimisation")
    to_mode: Literal["full", "excerpt"] = Field(..., description="Mode après optimisation")


class OptimizeContextEffectReport(BaseModel):
    """Synthèse lisible des effets d'une proposition d'optimisation."""

    changes_by_entity_type: Dict[str, int] = Field(
        default_factory=dict,
        description="Nombre de changements par type d'entité",
    )
    pinned_entity_keys: List[str] = Field(
        default_factory=list,
        description="Clés d'entités conservées par épinglage",
    )
    tokens_before_by_entity_type: Dict[str, int] = Field(
        default_factory=dict,
        description="Répartition tokens avant optimisation par type d'entité",
    )
    tokens_after_by_entity_type: Dict[str, int] = Field(
        default_factory=dict,
        description="Répartition tokens après optimisation par type d'entité",
    )


class OptimizeContextResponse(BaseModel):
    """Proposition d'optimisation de sélection GDD sous budget (FR21)."""

    proposed_context_selections: ContextSelection = Field(
        ...,
        description="Sélection proposée (appliquer côté UI si l'utilisateur accepte)",
    )
    selection_tokens_before: int = Field(..., ge=0, description="Tokens sélection (pipeline estimate-tokens) avant")
    selection_tokens_after: int = Field(..., ge=0, description="Tokens sélection après optimisation")
    tokens_saved: int = Field(..., ge=0, description="Économie = avant − après")
    changes: List[OptimizeContextChange] = Field(
        default_factory=list,
        description="Liste des passages full→excerpt effectués",
    )
    effect_report: OptimizeContextEffectReport = Field(
        default_factory=OptimizeContextEffectReport,
        description="Rapport d'effets de l'optimisation pour l'UI",
    )
    pre_generation_context_fidelity_proxy_percent: int = Field(
        ...,
        ge=0,
        le=100,
        description=(
            "Proxy pré-génération 0–100 : ratio tokens sélection après/avant (arrondi). "
            "Ne mesure pas la sémantique ; distinct de context_relevance post-génération (Story 3.6)."
        ),
    )
    warnings: List[str] = Field(
        default_factory=list,
        description="Avertissements non bloquants (ex. proxy bas, budget non atteignable)",
    )
    no_op: bool = Field(
        default=False,
        description="True si la sélection respectait déjà le budget (aucun changement)",
    )
    budget_respected: bool = Field(
        ...,
        description="True si selection_tokens_after ≤ plafond demandé (max_context_tokens)",
    )
