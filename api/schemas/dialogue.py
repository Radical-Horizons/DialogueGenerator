"""Schémas Pydantic pour la génération de dialogues."""
from typing import Optional, List, Dict, Any, Literal

from pydantic import BaseModel, Field, model_validator

from api.schemas.dialogue_access import DialogueCapabilitiesResponse
from constants import Defaults
from models.context_optimization import ContextOptimizationRules, ContextTokenBreakdownRow
from services.opening_request import BasePromptRequest
from services.token_estimation_service import DEFAULT_COMPLETION_TOKENS_PER_NODE


class EstimateTokensRequest(BasePromptRequest):
    """Requête pour estimer le nombre de tokens.
    
    Hérite de BasePromptRequest pour garantir que l'estimation utilise les mêmes paramètres que la génération.
    """
    field_configs: Optional[Dict[str, List[str]]] = Field(None, description="Configuration des champs de contexte par type d'élément")

class EstimateTokensResponse(BaseModel):
    """Réponse pour l'estimation de tokens.
    
    Attributes:
        context_tokens: Tokens du bloc contexte GDD **après** troncature avec ``max_context_tokens``
            de la requête (budget utilisateur). Peut être inférieur à ``selection_tokens``.
        selection_tokens: Taille « pleine sélection » mesurée avec un plafond technique élevé
            (``Defaults.MAX_CONTEXT_TOKENS``), sans utiliser le budget comme limite de mesure.
        context_token_breakdown: Détail par type/mode (mesures isolées ; somme potentiellement > selection_tokens).
        context_breakdown_note: Explication sur la cohérence somme vs total.
        token_count: Nombre total de tokens (contexte + prompt).
        total_estimated_tokens: Alias rétrocompatible de token_count (contexte + prompt).
        raw_prompt: Le prompt brut réel qui sera envoyé au LLM.
        prompt_hash: Hash SHA-256 du prompt pour validation.
        structured_prompt: Structure JSON du prompt (optionnel).
    """
    context_tokens: int = Field(
        ...,
        description=(
            "Tokens du contexte GDD tel que construit avec le plafond "
            "`max_context_tokens` de la requête (troncature appliquée). "
            "Ne pas confondre avec `selection_tokens` (mesure sans ce plafond)."
        ),
    )
    selection_tokens: int = Field(
        default=0,
        description="Tokens de la sélection complète mesurés avec plafond technique (ex. MAX_CONTEXT_TOKENS)",
    )
    context_token_breakdown: List[ContextTokenBreakdownRow] = Field(
        default_factory=list,
        description="Répartition par type d'entité et mode (full/excerpt)",
    )
    context_breakdown_note: str = Field(
        default="",
        description="Note sur la cohérence entre total et somme des lignes",
    )
    token_count: int = Field(..., description="Nombre total de tokens")
    total_estimated_tokens: Optional[int] = Field(
        default=None,
        description="Nombre total de tokens (alias rétrocompatible). Si absent, dérivé de token_count.",
    )
    raw_prompt: str = Field(..., description="Le prompt brut réel qui sera envoyé au LLM")
    prompt_hash: str = Field(..., description="Hash SHA-256 du prompt")
    structured_prompt: Optional[Dict[str, Any]] = Field(None, description="Structure JSON du prompt pour affichage structuré")
    completion_tokens: int = Field(
        default=DEFAULT_COMPLETION_TOKENS_PER_NODE,
        ge=0,
        description="Tokens de completion retenus pour l'estimation de coût",
    )
    estimated_cost_eur: Optional[float] = Field(
        default=None,
        description="Coût estimé en euros pour prompt + completion estimée",
    )

    @model_validator(mode="after")
    def _fill_total_estimated_tokens(self) -> "EstimateTokensResponse":
        """Renseigne total_estimated_tokens si non fourni.

        Objectif: rétrocompatibilité avec d'anciens handlers/tests qui attendent
        un champ `total_estimated_tokens`.
        """
        if self.total_estimated_tokens is None:
            self.total_estimated_tokens = self.token_count
        return self


class OptimizeContextRequest(EstimateTokensRequest):
    """Même entrée qu'estimate-tokens + règles d'optimisation. Le plafond cible = max_context_tokens."""

    optimization_rules: ContextOptimizationRules = Field(default_factory=ContextOptimizationRules)


class PreviewPromptRequest(BasePromptRequest):
    """Requête pour prévisualiser le prompt brut construit.
    
    Hérite de BasePromptRequest pour utiliser les mêmes paramètres que la génération.
    Utilisé pour visualiser le prompt avant génération, sans estimer les tokens.
    """
    field_configs: Optional[Dict[str, List[str]]] = Field(None, description="Configuration des champs de contexte par type d'élément")


class PreviewPromptResponse(BaseModel):
    """Réponse pour la prévisualisation du prompt.
    
    Attributes:
        raw_prompt: Le prompt brut réel qui sera envoyé au LLM (format XML).
        prompt_hash: Hash SHA-256 du prompt pour validation.
        structured_prompt: Structure JSON du prompt pour affichage structuré (optionnel).
    """
    raw_prompt: str = Field(..., description="Le prompt brut réel qui sera envoyé au LLM (format XML)")
    prompt_hash: str = Field(..., description="Hash SHA-256 du prompt pour validation")
    structured_prompt: Optional[Dict[str, Any]] = Field(None, description="Structure JSON du prompt pour affichage structuré")


class BatchExportFailedItemResponse(BaseModel):
    """Échec d'export pour un document du batch (Story 5.2)."""

    id: str = Field(..., description="Identifiant document (sans extension)")
    errors: List[str] = Field(default_factory=list, description="Messages d'erreur")


class BatchExportRequest(BaseModel):
    """Requête export batch Unity JSON (Story 5.2 / FR50)."""

    document_ids: List[str] = Field(
        ...,
        min_length=1,
        max_length=Defaults.UNITY_EXPORT_BATCH_MAX_ITEMS,
        description="IDs document à exporter",
    )


class BatchExportResponse(BaseModel):
    """Réponse export batch Unity JSON."""

    exported: List[str] = Field(
        default_factory=list, description="Noms des fichiers à télécharger"
    )
    failed: List[BatchExportFailedItemResponse] = Field(
        default_factory=list,
        description="Documents en échec avec erreurs",
    )
    cancelled: bool = Field(False, description="Batch annulé côté client (réservé)")
    success: bool = Field(..., description="True si au moins un export réussi sans erreur globale")


class BatchDownloadRequest(BaseModel):
    """Requête téléchargement batch ZIP (Story 5.4 / FR52)."""

    filenames: List[str] = Field(
        ...,
        min_length=1,
        max_length=Defaults.UNITY_EXPORT_BATCH_MAX_ITEMS,
        description="Noms de fichiers exportés",
    )
    compression: Literal["store", "deflate"] = Field(
        "deflate",
        description="Niveau de compression ZIP",
    )
    filename_strategy: Literal["preserve", "slug"] = Field(
        "preserve",
        description="Noms d'entrée : ceux des fichiers, ou tirés des titres",
    )


class BatchExportPreviewRequest(BaseModel):
    """Requête preview export batch (Story 5.5 / FR53)."""

    document_ids: List[str] = Field(
        ...,
        min_length=1,
        max_length=Defaults.UNITY_EXPORT_BATCH_MAX_ITEMS,
        description="IDs document sans extension",
    )


# Schemas pour la bibliothèque Unity Dialogues
class DialogueMetadataResponse(BaseModel):
    """Métadonnées détaillées d'un dialogue accessibles selon le RBAC."""

    document_id: str = Field(..., description="Identifiant stable du dialogue")
    name: str = Field(..., description="Titre extrait ou nom du fichier")
    owner_id: Optional[str] = Field(None, description="Identifiant du propriétaire")
    owner_username: Optional[str] = Field(None, description="Nom du propriétaire")
    last_modified_by: Optional[str] = Field(
        None,
        description="Identifiant du dernier éditeur",
    )
    last_modified_by_username: Optional[str] = Field(
        None,
        description="Nom du dernier éditeur",
    )
    created_at: str = Field(
        ...,
        description="Date de création indexée (ISO-8601 UTC)",
    )
    updated_at: str = Field(
        ...,
        description="Date de dernière modification indexée (ISO-8601 UTC)",
    )
    node_count: int = Field(..., ge=0, description="Nombre de nœuds du document")
    total_cost_eur: Optional[float] = Field(
        ..., ge=0, description="Coût LLM total en euros ; null pour un invité"
    )
    cost_per_node_eur: Optional[float] = Field(
        ...,
        ge=0,
        description="Coût LLM total divisé par le nombre de nœuds du document ; null pour un invité",
    )


class SceneCastMember(BaseModel):
    """Personnage de la distribution d'une scène, lu dans sa fiche (story 20.26)."""

    name: str = Field(..., description="Nom du personnage tel qu'écrit dans la fiche")
    role: Literal["npc", "pc"] = Field(..., description="PNJ (`npcs` de la fiche) ou PJ (`pc`)")
    entry_id: Optional[str] = Field(
        default=None,
        description="`notion_page_id` de la fiche GDD (portraits, story 20.20 lot B) ; null pour un nom libre",
    )


class UnityDialogueMetadata(BaseModel):
    """Métadonnées d'un fichier de dialogue Unity JSON.
    
    Attributes:
        filename: Nom du fichier (avec extension .json).
        file_path: Chemin absolu du fichier.
        size_bytes: Taille du fichier en octets.
        modified_time: Date de modification (ISO format).
        title: Titre extrait depuis le JSON (optionnel).
    """
    filename: str = Field(..., description="Nom du fichier")
    file_path: str = Field(..., description="Chemin absolu du fichier")
    size_bytes: int = Field(..., description="Taille en octets")
    modified_time: str = Field(..., description="Date de modification (ISO format)")
    created_at: Optional[str] = Field(
        None,
        description=(
            "Date de création (ISO). Issue de l'index SQLite si le dialogue est "
            "indexé, sinon repli sur l'horodatage du fichier."
        ),
    )
    node_count: Optional[int] = Field(
        None,
        ge=0,
        description=(
            "Nombre de nœuds du dialogue Unity. None si le JSON est illisible."
        ),
    )
    title: Optional[str] = Field(None, description="Titre extrait du dialogue")
    edge_count: Optional[int] = Field(
        default=None,
        ge=0,
        description="Nombre de liens sortants (choix ciblés + enchaînements directs).",
    )
    reply_count: Optional[int] = Field(
        default=None,
        ge=0,
        description=(
            "Nombre de répliques écrites (nœuds dont `line` n'est pas vide). "
            "None si le JSON est illisible."
        ),
    )
    excerpt: Optional[str] = Field(
        default=None,
        description=(
            "Réplique d'ouverture (`START`, sinon premier nœud), 280 caractères au plus. "
            "None si elle est vide ou si le JSON est illisible."
        ),
    )
    pending_count: Optional[int] = Field(
        default=None,
        ge=0,
        description="Nœuds `status == \"pending\"` (« À VALIDER »). None si le JSON est illisible.",
    )
    open_slot_count: Optional[int] = Field(
        default=None,
        ge=0,
        description=(
            "Suites à écrire (`count_open_slots`, fin voulue exclue). None si le JSON est illisible."
        ),
    )
    empty_choice_count: Optional[int] = Field(
        default=None,
        ge=0,
        description="Réponses au texte vide. None si le JSON est illisible.",
    )
    cast: Optional[List[SceneCastMember]] = Field(
        default=None,
        description=(
            "Distribution lue dans la fiche `Scenes/{id}.scene.json` : PNJ puis PJ. "
            "None sans fiche lisible."
        ),
    )
    place_name: Optional[str] = Field(
        default=None,
        description="Lieu de la fiche de scène (`place.name`). None sans fiche ni lieu.",
    )
    place_tint: Optional[str] = Field(
        default=None,
        description=(
            "Teinte choisie pour le lieu (`place.tint`, story 20.20), telle qu'écrite : le front "
            "retombe sur la teinte tirée du nom si elle est absente ou inconnue. None sans lieu."
        ),
    )
    place_entry_id: Optional[str] = Field(
        default=None,
        description=(
            "Fiche GDD du lieu (`place.entryId`, `notion_page_id`) : illustration de la couverture "
            "à l'accueil (story 20.20 lot C). None sans lieu ou pour un lieu en nom libre."
        ),
    )
    scene_entry_id: Optional[str] = Field(
        default=None,
        description=(
            "Fiche GDD Scène liée à la fiche de scène (première `linkedEntries` de catégorie "
            "`scenes` avec un `entryId`) : illustration propre de la scène à l'accueil "
            "(story 20.20 lot C). None sans telle fiche."
        ),
    )
    speaker_entries: Optional[Dict[str, str]] = Field(
        default=None,
        description=(
            "Locuteurs et noms libres de la distribution reconnus dans les fiches GDD Personnages : "
            "`{nom tel qu'écrit: notion_page_id}` (portraits de l'accueil sans fiche de scène). "
            "None si le JSON est illisible."
        ),
    )
    speakers: Optional[List[str]] = Field(
        default=None,
        description=(
            "Personnages (valeurs `speaker`) uniques du dialogue, dans l'ordre "
            "d'apparition. Liste vide si aucun nœud n'a de `speaker` ; None si "
            "le JSON est illisible. Alimente la recherche par personnage (FR81)."
        ),
    )
    search_text: Optional[str] = Field(
        default=None,
        description=(
            "Texte cherchable en minuscules : concaténation bornée des répliques "
            "(`line`) du dialogue, pour la recherche plein-texte côté client "
            "(FR81). None si le JSON est illisible."
        ),
    )
    owner_id: Optional[str] = Field(
        default=None,
        description=(
            "Identifiant du propriétaire (dialogues_index.owner_id). None si le "
            "dialogue n'est pas indexé. Alimente le filtre auteur (FR82)."
        ),
    )
    owner_username: Optional[str] = Field(
        default=None,
        description=(
            "Nom d'utilisateur du propriétaire, résolu depuis users. None si "
            "non indexé ou si le compte est introuvable."
        ),
    )
    total_cost_eur: Optional[float] = Field(
        default=None,
        ge=0,
        description="Coût LLM total en euros ; 0 si aucun usage connu.",
    )
    last_modified_by: Optional[str] = Field(
        default=None,
        description="Identifiant du dernier éditeur indexé.",
    )
    last_modified_by_username: Optional[str] = Field(
        default=None,
        description="Nom du dernier éditeur indexé.",
    )
    share_count: int = Field(
        default=0,
        ge=0,
        description="Nombre de co-éditeurs partageant le dialogue.",
    )
    capabilities: Optional[DialogueCapabilitiesResponse] = Field(
        default=None,
        description="Capacités CRUD calculées côté serveur.",
    )


class UnityDialogueListResponse(BaseModel):
    """Réponse pour la liste des dialogues Unity.
    
    Attributes:
        dialogues: Liste des métadonnées des fichiers (page courante si paginé).
        total: Nombre total de dialogues visibles (après filtrage RBAC).
        page: Numéro de page courante (1-indexé) si la pagination est active.
        page_size: Taille de page appliquée si la pagination est active.
        total_pages: Nombre total de pages si la pagination est active.
    """
    dialogues: List[UnityDialogueMetadata] = Field(..., description="Liste des métadonnées")
    total: int = Field(..., description="Nombre total de dialogues visibles")
    page: Optional[int] = Field(
        None, description="Numéro de page courante (1-indexé), None si non paginé"
    )
    page_size: Optional[int] = Field(
        None, description="Taille de page appliquée, None si non paginé"
    )
    total_pages: Optional[int] = Field(
        None, description="Nombre total de pages, None si non paginé"
    )


class UnitySchemaSectionSummary(BaseModel):
    """Section clé du schéma Unity pour affichage référence (Story 5.3)."""

    name: str = Field(..., description="Nom de la section")
    description: str = Field(..., description="Description courte")
    required_fields: List[str] = Field(default_factory=list, description="Champs requis principaux")


class UnitySchemaReferenceResponse(BaseModel):
    """Métadonnées schéma Unity de référence (Story 5.3 / FR51)."""

    version: str = Field(..., description="Version du schéma (ex. 1.2.0)")
    source_path: str = Field(..., description="Chemin canonique du fichier schéma")
    required_root_fields: List[str] = Field(default_factory=list)
    sections: List[UnitySchemaSectionSummary] = Field(default_factory=list)


class UnityDialogueReadResponse(BaseModel):
    """Réponse pour la lecture d'un dialogue Unity.
    
    Attributes:
        filename: Nom du fichier.
        json_content: Contenu JSON brut (string).
        title: Titre extrait du dialogue (optionnel).
        size_bytes: Taille du fichier en octets.
        modified_time: Date de modification (ISO format).
    """
    filename: str = Field(..., description="Nom du fichier")
    json_content: str = Field(..., description="Contenu JSON brut")
    title: Optional[str] = Field(None, description="Titre extrait du dialogue")
    size_bytes: int = Field(..., description="Taille en octets")
    modified_time: str = Field(..., description="Date de modification (ISO format)")
    capabilities: Optional[DialogueCapabilitiesResponse] = Field(
        default=None,
        description="Capacités CRUD calculées côté serveur.",
    )
