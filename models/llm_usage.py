"""Modèles de données pour le suivi de l'utilisation des LLM."""
from datetime import datetime, UTC
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field, ConfigDict, field_serializer


# Réécrire une sélection (story 20.13) : l'appel est rattaché au nœud pour son coût, mais ce
# n'est pas la génération du nœud (historique du prompt, conversations IA).
REWRITE_SPAN_ENDPOINT = "graph/rewrite-span"
# Relire la scène (story 20.14 lot B) : rattaché au dialogue seul, jamais une génération de nœud.
SCENE_REVIEW_ENDPOINT = "graph/scene-review"
# Sélection automatique du contexte (story 15.1) : exploration du GDD, un record par tour.
SELECT_CONTEXT_ENDPOINT = "context/select-context"
# Autres endpoints qui disent à eux seuls le type d'action (`services/llm_usage_action.py`).
OPENING_ENDPOINT = "generate/unity-dialogue"
AI_CONVERSATION_ENDPOINT = "ai_conversation"
QUALITY_ENDPOINT = "/api/v1/unity-dialogues/graph/evaluate-dialogue-quality"
TEMPLATE_TEST_ENDPOINT = "templates_ab_test"
NOT_NODE_GENERATION_ENDPOINTS = frozenset(
    {REWRITE_SPAN_ENDPOINT, SCENE_REVIEW_ENDPOINT, SELECT_CONTEXT_ENDPOINT}
)


class LLMUsageRecord(BaseModel):
    """Enregistrement d'une utilisation LLM.
    
    Représente un appel LLM avec toutes les métriques associées.
    """
    request_id: str = Field(..., description="ID de la requête API")
    call_id: Optional[str] = Field(
        default=None,
        description=(
            "Identifiant unique de l'appel LLM. Une requête peut faire plusieurs appels "
            "(choix avec test, tous les choix) : c'est lui, pas request_id, qui désigne un record. "
            "Absent des records antérieurs à son introduction."
        ),
    )
    timestamp: datetime = Field(default_factory=lambda: datetime.now(UTC), description="Horodatage de l'appel")
    model_name: str = Field(..., description="Modèle utilisé (ex: gpt-4o, gpt-4-turbo)")
    prompt_tokens: int = Field(..., ge=0, description="Nombre de tokens dans le prompt")
    completion_tokens: int = Field(..., ge=0, description="Nombre de tokens dans la réponse")
    total_tokens: int = Field(..., ge=0, description="Nombre total de tokens")
    cached_tokens: int = Field(default=0, ge=0, description="Part du prompt relue depuis le cache fournisseur")
    cache_write_tokens: int = Field(default=0, ge=0, description="Part du prompt écrite dans le cache fournisseur")
    service_tier: Optional[str] = Field(
        default=None, description="Palier servi, si l'appel en a demandé un (fast : prix majoré)"
    )
    estimated_cost: float = Field(..., ge=0.0, description="Coût estimé en USD")
    duration_ms: int = Field(..., ge=0, description="Durée de l'appel en millisecondes")
    success: bool = Field(..., description="Indique si l'appel a réussi")
    endpoint: str = Field(..., description="Endpoint appelé (ex: generate/variants, generate/interactions)")
    action: Optional[str] = Field(
        default=None,
        description="Type d'action (clé de USAGE_ACTION_LABELS) ; absent des appels antérieurs",
    )
    interrupted: bool = Field(
        default=False,
        description="Arrêt demandé par l'auteur ; un arrêt du serveur ou un délai dépassé est un échec",
    )
    k_variants: int = Field(default=1, ge=1, description="Nombre de variantes générées")
    error_message: Optional[str] = Field(default=None, description="Message d'erreur si success=False")
    fallback_from: Optional[str] = Field(default=None, description="model_id du provider initial en échec (fallback utilisé)")
    fallback_reason: Optional[str] = Field(default=None, description="Raison de l'échec du provider initial (ex: Timeout, 503)")
    dialogue_id: Optional[str] = Field(default=None, description="ID du dialogue associé (annotation post-hoc)")
    node_id: Optional[str] = Field(default=None, description="ID du nœud généré associé (annotation post-hoc)")
    deleted: bool = Field(default=False, description="Nœud supprimé du graphe (marqué lors du rejet)")
    prompt: Optional[str] = Field(default=None, description="Prompt complet envoyé au LLM (Story 1.15)")
    response: Optional[str] = Field(default=None, description="Réponse brute du LLM (Story 1.15)")
    context_relevance: Optional[Dict[str, Any]] = Field(
        default=None,
        description="Rapport de pertinence contexte GDD (Story 3.6, FR16)",
    )
    context_section_usage: Optional[Dict[str, Any]] = Field(
        default=None,
        description="Détail d’usage par section GDD injectée (Story 3.7, FR17)",
    )
    billable_user_id: Optional[str] = Field(
        default=None,
        description="Identifiant scope coûts (JWT sub / username) pour agrégation multi-utilisateur",
    )
    template_id: Optional[str] = Field(
        default=None,
        description="Template appliqué à la génération (UUID custom ou slug pré-built)",
    )
    template_name: Optional[str] = Field(
        default=None,
        description="Nom du template au moment de la génération (snapshot)",
    )
    option_rank: Optional[int] = Field(
        default=None,
        ge=1,
        description=(
            "Rang (1 = première) de l'option gardée par l'auteur parmi celles de sa réplique "
            "(story 20.11 lot C) ; absent tant qu'aucune option n'a été gardée."
        ),
    )
    option_count: Optional[int] = Field(
        default=None,
        ge=1,
        description="Nombre d'options que la réplique avait quand l'auteur en a gardé une",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "request_id": "req_123456",
                "timestamp": "2024-01-15T10:30:00Z",
                "model_name": "gpt-4o",
                "prompt_tokens": 1500,
                "completion_tokens": 500,
                "total_tokens": 2000,
                "estimated_cost": 0.0125,
                "duration_ms": 2500,
                "success": True,
                "endpoint": "generate/variants",
                "k_variants": 3,
                "error_message": None
            }
        }
    )
    
    @field_serializer('timestamp')
    def serialize_timestamp(self, value: datetime) -> str:
        """Sérialise datetime en ISO format."""
        return value.isoformat()

