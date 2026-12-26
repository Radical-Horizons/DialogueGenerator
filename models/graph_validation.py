"""Constats d'une validation du graphe et couverture d'une simulation de flux."""
from typing import List, Optional

from pydantic import BaseModel, Field


class LoreAmbiguityCandidatePayload(BaseModel):
    """Candidat GDD pour une ambiguïté de mention vague (FR39)."""

    name: str = Field(..., description="Nom affichable de l'entité")
    category: str = Field(..., description="Catégorie GDD (ex. locations)")
    gdd_path: str = Field(..., description="Chemin stable affichable (ex. Lieux › Nom)")


class ValidationErrorDetail(BaseModel):
    """Détail d'une erreur de validation."""
    type: str = Field(..., description="Type d'erreur")
    node_id: Optional[str] = Field(None, description="ID du nœud concerné")
    message: str = Field(..., description="Message d'erreur")
    severity: str = Field("error", description="Sévérité (error, warning)")
    target: Optional[str] = Field(None, description="Cible de la référence (si applicable)")
    cycle_path: Optional[str] = Field(None, description="Chemin complet du cycle (format: 'A → B → C → A')")
    cycle_nodes: Optional[List[str]] = Field(None, description="Liste des nœuds dans le cycle")
    cycle_id: Optional[str] = Field(None, description="ID stable du cycle (pour marquage intentionnel)")
    gdd_reference: Optional[str] = Field(
        None,
        description="Référence entrée GDD (ex. catégorie › nom) pour erreurs lore (FR38)",
    )
    lore_subtype: Optional[str] = Field(
        None,
        description="Sous-type heuristique pour avertissements lore (FR39)",
    )
    lore_warning_key: Optional[str] = Field(
        None,
        description="Clé stable pour persistance état warning (FR39, ex. localStorage)",
    )
    ambiguity_candidates: Optional[List[LoreAmbiguityCandidatePayload]] = Field(
        None,
        description="Candidats GDD lorsque type=lore_potential_ambiguity (FR39)",
    )
    referenced_flag_id: Optional[str] = Field(
        None,
        description="Identifiant flag catalogue concerné (Story 9.5)",
    )
    suggested_flag_id: Optional[str] = Field(
        None,
        description="Suggestion de correction typo (Story 9.5)",
    )


class FlowCoverageStats(BaseModel):
    """Statistiques de couverture après simulation de flux (FR47).

    Exclut ``endNode``/``testNode``/``startNode`` de ``total_nodes``.
    ``coverage_percentage`` vaut 100.0 quand ``total_nodes == 0``.
    """

    total_nodes: int = Field(..., description="Nœuds contenu (hors END, testNode)")
    accessible_count: int = Field(..., description="Nœuds contenu atteignables")
    dead_end_count: int = Field(..., description="Nœuds inatteignables (dead ends)")
    cul_de_sac_count: int = Field(..., description="Nœuds cul-de-sacs")
    coverage_percentage: float = Field(..., description="Pourcentage de couverture (0–100, 1 décimale)")
