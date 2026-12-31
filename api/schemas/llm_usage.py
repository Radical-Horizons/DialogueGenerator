"""Schémas Pydantic pour les endpoints de suivi LLM."""
from datetime import datetime, date
from typing import Annotated, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, ConfigDict, field_serializer, model_validator


class UsageReplyResponse(BaseModel):
    """Réplique qu'un appel a écrite ; identifiants seulement si le lecteur peut l'ouvrir."""

    state: Literal["present", "missing", "forbidden"] = Field(
        ...,
        description=(
            "present : dans sa scène ; missing : réplique ou scène supprimée, option non gardée ; "
            "forbidden : scène non partagée avec le lecteur, titres seuls"
        ),
    )
    dialogue_id: Optional[str] = Field(default=None, description="Scène, si elle est lisible")
    node_id: Optional[str] = Field(default=None, description="Réplique, si elle est lisible")
    scene_title: Optional[str] = Field(default=None, description="Titre de la scène")
    node_title: Optional[str] = Field(default=None, description="Titre de la réplique ; si elle n'en a pas, début de son texte (present) ou rien (forbidden)")


class LLMUsageRecordResponse(BaseModel):
    """Schéma de réponse pour un enregistrement d'utilisation LLM."""
    request_id: str = Field(..., description="ID de la requête API")
    timestamp: datetime = Field(..., description="Horodatage de l'appel")
    model_name: str = Field(..., description="Modèle utilisé")
    prompt_tokens: int = Field(..., ge=0, description="Nombre de tokens dans le prompt")
    completion_tokens: int = Field(..., ge=0, description="Nombre de tokens dans la réponse")
    total_tokens: int = Field(..., ge=0, description="Nombre total de tokens")
    estimated_cost: float = Field(..., ge=0.0, description="Coût estimé en USD")
    duration_ms: int = Field(..., ge=0, description="Durée de l'appel en millisecondes")
    success: bool = Field(..., description="Indique si l'appel a réussi")
    endpoint: str = Field(..., description="Endpoint appelé")
    k_variants: int = Field(..., ge=1, description="Nombre de variantes générées")
    error_message: Optional[str] = Field(default=None, description="Message d'erreur si success=False")
    action: Optional[str] = Field(default=None, description="Type d'action ; null s'il est inconnu")
    action_label: str = Field(..., description="Libellé du type d'action")
    account_label: str = Field(..., description="Compte de l'appel, « Autre » s'il n'est pas enregistré")
    outcome: Literal["success", "failure", "interrupted"] = Field(
        ..., description="Issue ; interrupted : arrêt demandé par l'auteur"
    )
    reply: Optional[UsageReplyResponse] = Field(
        default=None, description="Réplique écrite ; null si l'appel n'en a écrit aucune"
    )
    
    model_config = ConfigDict()
    
    @field_serializer('timestamp')
    def serialize_timestamp(self, value: datetime) -> str:
        """Sérialise datetime en ISO format."""
        return value.isoformat() if isinstance(value, datetime) else str(value)


class NodeCostEntry(BaseModel):
    """Détail du coût pour un nœud généré."""

    node_id: Optional[str] = Field(default=None, description="ID du nœud généré")
    timestamp: str = Field(..., description="Horodatage de la génération (ISO)")
    model_name: str = Field(..., description="Modèle utilisé")
    prompt_tokens: int = Field(..., ge=0, description="Tokens prompt")
    completion_tokens: int = Field(..., ge=0, description="Tokens completion")
    cost_eur: float = Field(..., ge=0.0, description="Coût en EUR")
    success: bool = Field(..., description="Génération réussie")
    deleted: bool = Field(default=False, description="Nœud supprimé du graphe")
    node_generation: bool = Field(
        default=True,
        description=(
            "Appel qui a écrit le nœud (faux : réécriture d'une sélection, relecture de scène, "
            "autre option non gardée)"
        ),
    )
    fallback_from: Optional[str] = Field(default=None, description="Provider initial en échec si fallback utilisé (Story 1.16)")
    fallback_reason: Optional[str] = Field(default=None, description="Raison de l'échec du provider initial (Story 1.16)")


class DialogueCostResponse(BaseModel):
    """Réponse agrégée des coûts pour un dialogue."""

    dialogue_id: str = Field(..., description="ID du dialogue")
    total_cost_eur: float = Field(..., ge=0.0, description="Coût total en EUR")
    node_count: int = Field(..., ge=0, description="Nombre de nœuds générés")
    avg_cost_per_node_eur: float = Field(..., ge=0.0, description="Coût moyen par nœud en EUR")
    breakdown: List[NodeCostEntry] = Field(..., description="Détail par nœud, trié par timestamp")


class DialogueCostSummaryEntry(BaseModel):
    """Résumé des coûts pour un dialogue (vue multi-dialogues AC#3)."""

    dialogue_id: str = Field(..., description="ID du dialogue")
    total_cost_eur: float = Field(..., ge=0.0, description="Coût total en EUR")
    node_count: int = Field(..., ge=0, description="Nombre de nœuds générés")
    avg_cost_per_node_eur: float = Field(..., ge=0.0, description="Coût moyen par nœud en EUR")


class AllDialoguesCostResponse(BaseModel):
    """Réponse listant tous les dialogues triés par coût décroissant (AC#3)."""

    dialogues: List[DialogueCostSummaryEntry] = Field(
        ..., description="Liste des dialogues triés par coût total décroissant"
    )
    total_dialogues: int = Field(..., ge=0, description="Nombre de dialogues avec coûts trackés")


class GenerationLogEntry(BaseModel):
    """Une entrée de log de génération pour le panneau Logs (Story 1.15)."""
    request_id: str = Field(..., description="ID de la requête API")
    timestamp: datetime = Field(..., description="Horodatage de la génération")
    node_id: Optional[str] = Field(default=None, description="ID du nœud généré")
    model_name: str = Field(..., description="Modèle / provider utilisé")
    prompt_tokens: int = Field(..., ge=0, description="Tokens prompt")
    completion_tokens: int = Field(..., ge=0, description="Tokens completion")
    total_tokens: int = Field(..., ge=0, description="Total tokens")
    estimated_cost: float = Field(..., ge=0.0, description="Coût estimé USD")
    cost_eur: float = Field(..., ge=0.0, description="Coût en EUR")
    duration_ms: int = Field(..., ge=0, description="Durée en ms")
    success: bool = Field(..., description="Génération réussie")
    error_message: Optional[str] = Field(default=None, description="Message d'erreur si échec")
    prompt: Optional[str] = Field(default=None, description="Prompt complet envoyé au LLM")
    response: Optional[str] = Field(default=None, description="Réponse brute du LLM")
    fallback_from: Optional[str] = Field(default=None, description="Provider initial en échec si fallback utilisé (Story 1.16)")
    fallback_reason: Optional[str] = Field(default=None, description="Raison de l'échec du provider initial (Story 1.16)")
    template_id: Optional[str] = Field(
        default=None,
        description="Template appliqué (UUID custom ou slug pré-built)",
    )
    template_name: Optional[str] = Field(
        default=None,
        description="Nom du template au moment de la génération",
    )

    @field_serializer('timestamp')
    def serialize_timestamp(self, value: datetime) -> str:
        return value.isoformat() if isinstance(value, datetime) else str(value)


class GenerationLogsResponse(BaseModel):
    """Réponse GET /dialogue/{id}/generation-logs (Story 1.15)."""
    entries: List[GenerationLogEntry] = Field(..., description="Logs de génération, plus récent en premier")
    total_count: int = Field(..., ge=0, description="Nombre total d'entrées")
    total_cost_eur: float = Field(..., ge=0.0, description="Coût total de la période en EUR")


class LLMUsageHistoryResponse(BaseModel):
    """Réponse paginée avec liste d'enregistrements d'utilisation."""
    records: List[LLMUsageRecordResponse] = Field(..., description="Liste des enregistrements")
    total: int = Field(..., ge=0, description="Nombre total d'enregistrements")
    page: int = Field(..., ge=1, description="Numéro de page actuelle")
    page_size: int = Field(..., ge=1, description="Taille de la page")
    total_pages: int = Field(..., ge=0, description="Nombre total de pages")


class UsageDurationGroupResponse(BaseModel):
    """Durées d'un type d'action ou d'un modèle."""

    key: Optional[str] = Field(default=None, description="Type d'action ou modèle ; null : inconnu")
    label: str = Field(..., description="Libellé affiché")
    calls_count: int = Field(..., ge=0, description="Nombre d'appels, échecs compris")
    median_duration_ms: Optional[float] = Field(default=None, description="Durée médiane des appels réussis")
    p95_duration_ms: Optional[int] = Field(
        default=None,
        description="Durée que 95 % des appels réussis ne dépassent pas ; null sous 20 appels réussis",
    )


class UsageAccountOption(BaseModel):
    """Compte proposé au filtre."""

    value: str = Field(..., description="Valeur du paramètre account")
    label: str = Field(..., description="Nom affiché")


class UsagePeriodFigures(BaseModel):
    """Chiffres des appels d'un jour ou d'une période."""

    calls_count: int = Field(..., ge=0, description="Nombre d'appels, échecs et arrêts compris")
    success_count: int = Field(..., ge=0, description="Nombre d'appels réussis")
    error_count: int = Field(..., ge=0, description="Appels en échec, hors arrêts de l'auteur")
    interrupted_count: int = Field(..., ge=0, description="Appels arrêtés par l'auteur")
    median_duration_ms: Optional[float] = Field(default=None, description="Durée médiane des appels réussis")
    total_cost: float = Field(..., ge=0.0, description="Coût en USD")


class UsageModelCost(BaseModel):
    """Coût d'un modèle sur un jour."""

    model: str = Field(..., description="Modèle")
    cost: float = Field(..., ge=0.0, description="Coût en USD")


class UsageDayResponse(UsagePeriodFigures):
    """Appels partis un même jour de l'auteur."""

    date: str = Field(..., description="Jour (AAAA-MM-JJ) dans le fuseau demandé")
    cost_by_model: List[UsageModelCost] = Field(..., description="Coût de chaque modèle appelé ce jour-là")


class UsagePreviousPeriod(UsagePeriodFigures):
    """Même nombre de jours, juste avant, avec les mêmes filtres."""

    start_date: str = Field(..., description="Premier jour (AAAA-MM-JJ), inclus")
    end_date: str = Field(..., description="Dernier jour (AAAA-MM-JJ), inclus")
    p95_duration_ms: Optional[int] = Field(
        default=None,
        description="Durée que 95 % des appels réussis ne dépassent pas ; null sous 20 appels réussis",
    )


class LLMUsageStatisticsResponse(BaseModel):
    """Statistiques agrégées d'utilisation LLM."""
    total_tokens: int = Field(..., ge=0, description="Nombre total de tokens")
    total_prompt_tokens: int = Field(..., ge=0, description="Nombre total de tokens de prompt")
    total_completion_tokens: int = Field(..., ge=0, description="Nombre total de tokens de completion")
    total_cost: float = Field(..., ge=0.0, description="Coût total estimé en USD")
    calls_count: int = Field(..., ge=0, description="Nombre total d'appels")
    success_count: int = Field(..., ge=0, description="Nombre d'appels réussis")
    error_count: int = Field(..., ge=0, description="Appels en échec, hors arrêts de l'auteur")
    interrupted_count: int = Field(..., ge=0, description="Appels arrêtés par l'auteur")
    success_rate: float = Field(..., ge=0.0, le=100.0, description="Taux de succès en pourcentage")
    median_duration_ms: Optional[float] = Field(default=None, description="Durée médiane des appels réussis")
    p95_duration_ms: Optional[int] = Field(
        default=None,
        description="Durée que 95 % des appels réussis ne dépassent pas ; null sous 20 appels réussis",
    )
    by_action: List[UsageDurationGroupResponse] = Field(..., description="Durées par type d'action")
    by_model: List[UsageDurationGroupResponse] = Field(..., description="Durées par modèle")
    models: List[str] = Field(..., description="Modèles appelés sur la période, tous comptes confondus")
    accounts: List[UsageAccountOption] = Field(..., description="Comptes de la période, tous modèles confondus")
    days: List[UsageDayResponse] = Field(
        ..., description="Jours qui ont un appel, du plus ancien au plus récent ; leur somme est le total"
    )
    previous: Optional[UsagePreviousPeriod] = Field(
        default=None, description="Période d'avant ; null si elle n'existe pas (période vide, calendrier dépassé)"
    )
    start_date: Optional[date] = Field(default=None, description="Date de début de la période")
    end_date: Optional[date] = Field(default=None, description="Date de fin de la période")
    model_name: Optional[str] = Field(default=None, description="Modèle filtré (si applicable)")
    account: Optional[str] = Field(default=None, description="Compte filtré (si applicable)")
    
    model_config = ConfigDict()
    
    @field_serializer('start_date', 'end_date')
    def serialize_date(self, value: Optional[date]) -> Optional[str]:
        """Sérialise date en ISO format."""
        return value.isoformat() if value else None


class ContextRelevanceReportResponse(BaseModel):
    """Rapport de pertinence contexte GDD pour un nœud (Story 3.6)."""

    record_present: bool = Field(
        default=True,
        description="False si aucune donnée persistée pour ce nœud (pas d’erreur HTTP).",
    )
    dialogue_id: str = Field(..., description="ID du dialogue")
    node_id: str = Field(..., description="ID du nœud")
    request_id: Optional[str] = Field(default=None, description="Requête LLM associée si connue")
    score_percent: float = Field(..., ge=0.0, le=100.0, description="Score global 0–100")
    breakdown_by_type: Dict[str, float] = Field(
        default_factory=dict,
        description="Score par type d’entité (0–100)",
    )
    reflected_types: List[str] = Field(
        default_factory=list,
        description="Types avec recouvrement fort",
    )
    weak_types: List[str] = Field(
        default_factory=list,
        description="Types peu ou pas reflétés dans la sortie",
    )
    low_context_warning: bool = Field(..., description="True si score sous le seuil produit")
    low_threshold_percent: float = Field(..., ge=0.0, le=100.0, description="Seuil d’avertissement")
    method: str = Field(..., description="Identifiant de la méthode de calcul")
    computation_ms: int = Field(..., ge=0, description="Durée du calcul côté serveur (ms)")
    computed_at: str = Field(..., description="Horodatage ISO du calcul")
    suggestions_hints: List[str] = Field(
        default_factory=list,
        description="Pistes génériques si score faible",
    )


class ContextRelevanceHistoryEntry(BaseModel):
    """Point d’historique de pertinence pour un dialogue."""

    request_id: str = Field(..., description="ID requête LLM")
    node_id: Optional[str] = Field(default=None, description="Nœud généré")
    timestamp: datetime = Field(..., description="Horodatage de la génération")
    score_percent: float = Field(..., ge=0.0, le=100.0)
    low_context_warning: bool = Field(default=False)
    breakdown_by_type: Dict[str, float] = Field(default_factory=dict)

    @field_serializer("timestamp")
    def serialize_timestamp(self, value: datetime) -> str:
        return value.isoformat() if isinstance(value, datetime) else str(value)


class ContextRelevanceHistoryResponse(BaseModel):
    """Liste chronologique des pertinences calculées pour un dialogue."""

    dialogue_id: str = Field(..., description="ID du dialogue")
    entries: List[ContextRelevanceHistoryEntry] = Field(default_factory=list)
    total_count: int = Field(..., ge=0, description="Nombre d’entrées")


class ContextSectionUsageItem(BaseModel):
    """Une sous-section GDD analysée pour le recouvrement avec la sortie (FR17)."""

    section_key: str = Field(..., description="Clé stable pour comparaison inter-nœuds")
    section_title: str = Field(..., description="Titre de sous-section ou « Contenu »")
    excerpt: str = Field(..., description="Extrait du texte injecté (tronqué)")
    overlap_percent: float = Field(..., ge=0.0, le=100.0)
    status: str = Field(..., description="reflected | weak")


class ContextSectionUsageEntityGroup(BaseModel):
    """Regroupement par entité (personnage, lieu, …) dans le prompt."""

    entity_type: str = Field(..., description="Clé type (characters, locations, …)")
    entity_label: str = Field(..., description="Libellé affichable (entité ou type)")
    sections: List[ContextSectionUsageItem] = Field(
        default_factory=list,
        description="Sous-sections avec score",
    )


class ContextSectionUsageFlatItem(BaseModel):
    """Vue aplatie d’une section (zones reflected / weak)."""

    entity_type: str
    entity_label: str
    section_key: str
    section_title: str
    excerpt: str
    overlap_percent: float = Field(..., ge=0.0, le=100.0)
    status: str


class ContextSectionUsageReportResponse(BaseModel):
    """Rapport d’usage contexte par section pour un nœud (Story 3.7)."""

    record_present: bool = Field(
        default=True,
        description="False si aucune donnée persistée pour ce nœud (pas d’erreur HTTP).",
    )
    dialogue_id: str
    node_id: str
    request_id: Optional[str] = Field(default=None)
    method: str
    computation_ms: int = Field(..., ge=0)
    computed_at: str
    reflected_threshold_percent: float = Field(..., ge=0.0, le=100.0)
    entity_groups: List[ContextSectionUsageEntityGroup] = Field(default_factory=list)
    weak_sections: List[ContextSectionUsageFlatItem] = Field(default_factory=list)
    reflected_sections: List[ContextSectionUsageFlatItem] = Field(default_factory=list)
    weak_section_count: int = Field(..., ge=0)
    reflected_section_count: int = Field(..., ge=0)
    generated_plain_preview: str = Field(
        default="",
        description="Texte généré concaténé (aperçu pour surlignage côté UI)",
    )
    parser_note: Optional[str] = Field(
        default=None,
        description="Limite du découpage (ex. prompt système XML vs en-têtes markdown ###)",
    )



class RestoreNodeCallsRequest(BaseModel):
    """Appels à rendre actifs quand le rejet de leur réplique est annulé."""

    call_ids: List[Annotated[str, Field(min_length=1, max_length=200)]] = Field(
        ..., min_length=1, max_length=500, description="Appels que le rejet avait marqués supprimés"
    )


class OptionKeptRequest(BaseModel):
    """Option gardée par l'auteur parmi celles d'une réplique générée (story 20.11 lot C)."""

    dialogue_id: str = Field(..., min_length=1, max_length=205, description="Dialogue de la réplique")
    node_id: str = Field(..., min_length=1, max_length=200, description="Réplique qui porte l'option")
    option_rank: int = Field(..., ge=1, le=32, description="Rang de l'option gardée (1 = première)")
    option_count: int = Field(..., ge=1, le=32, description="Nombre d'options de la réplique")

    @model_validator(mode="after")
    def _rank_within_count(self) -> "OptionKeptRequest":
        """Le rang gardé ne dépasse pas le nombre d'options."""
        if self.option_rank > self.option_count:
            raise ValueError("option_rank ne peut dépasser option_count")
        return self


class OptionKeptResponse(BaseModel):
    """Confirmation de l'inscription de l'option gardée."""

    call_id: str = Field(..., description="Appel annoté")
    option_rank: int = Field(..., description="Rang inscrit")
    option_count: int = Field(..., description="Nombre d'options inscrit")
