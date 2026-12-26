"""Schémas Pydantic — lot par emplacement d'une scène (story 20.12 lot A).

Un emplacement est une suite à écrire (parent, réponse, issue), défini par
``services/scene_slots.py``. L'aperçu rend portées, exclusions et coût estimé sans appel
LLM ; le lancement écrit un emplacement par appel, dans un job persisté et reprenable.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from api.schemas.batch_node_generation import BatchGenerateParentSpec
from api.schemas.graph_generation_settings import GraphGenerationSettings

SceneLotScope = Literal["choice", "node", "level", "scene"]
SceneLotStatus = Literal[
    "queued", "running", "completed", "cancelled", "interrupted", "abandoned", "error"
]
SceneLotSlotStatus = Literal["ok", "error", "skipped"]


class SceneLotFilters(BaseModel):
    """Exclusions ; défaut du board : les deux cochées, profondeur coupée."""

    skip_empty_responses: bool = Field(True, description="Ignorer les réponses vides")
    skip_unreached: bool = Field(True, description="Ignorer les répliques jamais atteintes")
    max_depth: Optional[int] = Field(
        None,
        ge=0,
        le=2,
        description="Niveau maximal du parent (portées level et scene) ; absent = coupé",
    )


class SceneLotParentDefaults(BaseModel):
    """Génération d'un parent sans requête propre : contenu lu dans ``dialogue_nodes``."""

    context_selections: Dict[str, Any] = Field(default_factory=dict)
    user_instructions: str = ""
    npc_speaker_id: Optional[str] = None
    player_character_id: Optional[str] = None


class SceneLotSlotRef(BaseModel):
    """Suite désignée par sa réponse, pas par sa position."""

    parent_node_id: str
    choice_key: str = Field(..., description="Clé stable de la réponse (choiceKeyOf du front)")
    outcome_rank: Optional[int] = Field(None, ge=0, le=3)


class SceneLotGeneration(GraphGenerationSettings):
    """Ce que le front fournit pour générer : la scène et une requête par parent."""

    dialogue_nodes: List[Dict[str, Any]] = Field(
        ..., description="Nœuds de la scène telle que le front la tient"
    )
    parents: List[BatchGenerateParentSpec] = Field(
        default_factory=list,
        description="Une requête par parent (buildGenerateNodeRequest), sans cible",
    )
    parent_defaults: Optional[SceneLotParentDefaults] = Field(
        None,
        description="Requête des parents absents de ``parents`` (contenu tiré de dialogue_nodes)",
    )
    busy_slots: List[SceneLotSlotRef] = Field(
        default_factory=list,
        description="Suites en génération hors du lot, ou reçues et pas encore posées : exclues",
    )
    llm_model_identifier: Optional[str] = Field(None, description="Modèle LLM")
    narrative_tags: Optional[List[str]] = Field(None, description="Tags narratifs")
    author_profile: Optional[str] = Field(None, description="Directives d'auteur de la scène")
    max_choices: Optional[int] = None
    choices_mode: Optional[Literal["free", "capped"]] = None


class SceneLotPreviewRequest(SceneLotGeneration):
    """Corps de ``POST …/scene-lots/preview``."""

    scope: SceneLotScope = "scene"
    parent_node_id: Optional[str] = Field(None, description="Parent des portées choice et node")
    choice_index: Optional[int] = Field(None, ge=0, description="Réponse de la portée choice")
    filters: SceneLotFilters = Field(default_factory=SceneLotFilters)


class SceneSlotPayload(BaseModel):
    """Un emplacement (clé ``parent|réponse|issue`` = ``scriptSlotKey`` du front)."""

    key: str
    parent_node_id: str
    choice_index: int
    outcome: Optional[str] = None
    outcome_rank: Optional[int] = None
    level: Optional[int] = Field(None, description="Niveau du parent ; absent = jamais atteint")
    empty_response: bool = False
    choice_key: str = Field(
        "",
        description="Clé stable de la réponse au lancement (choiceId, sinon __idx_<i>), comme choiceKeyOf du front",
    )


class SceneLotScopeCounts(BaseModel):
    """Comptes d'une portée : brut, retenus et retrait de chaque exclusion."""

    scope: SceneLotScope
    slot_count: int = Field(..., description="Retenus après exclusions et profondeur")
    raw_count: int = Field(..., description="Emplacements de la portée")
    removed_empty: int = Field(..., description="Retirés par « réponses vides » seul")
    removed_unreached: int = Field(..., description="Retirés par « jamais atteintes » seul")
    removed_both: int = Field(..., description="Retirés par les deux exclusions ensemble")
    removed_depth: int = Field(..., description="Retirés par la profondeur, après les exclusions")
    removed_busy: int = Field(0, description="Retirés parce qu'une génération isolée les écrit déjà")


class SceneLotParentEstimate(BaseModel):
    """Estimation d'un parent : une fois par parent, × ses emplacements retenus."""

    parent_node_id: str
    slot_count: int
    prompt_tokens_per_slot: int
    completion_tokens_per_slot: int


class SceneLotPreviewResponse(BaseModel):
    """Aperçu d'un lot : rien n'est appelé."""

    counts: SceneLotScopeCounts = Field(..., description="Portée demandée")
    scopes: List[SceneLotScopeCounts] = Field(
        ..., description="Toutes les portées calculables avec la même requête"
    )
    slots: List[SceneSlotPayload] = Field(..., description="Emplacements retenus, ordre de lecture")
    parents: List[SceneLotParentEstimate]
    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float
    estimated_cost_eur: float
    model_id: str


class SceneLotCreateRequest(SceneLotGeneration):
    """Corps de ``POST …/scene-lots`` : création, ou reprise par ``resume_job_id``."""

    dialogue_id: str = Field(..., min_length=1, description="Dialogue de la scène")
    slot_keys: List[str] = Field(
        default_factory=list,
        description="Emplacements de l'aperçu (ignorés à la reprise : ceux du job)",
    )
    resume_job_id: Optional[str] = Field(
        None,
        description="Lot interrompu à reprendre : seuls les emplacements sans résultat ok repartent",
    )


class SceneLotSlotResult(BaseModel):
    """Résultat d'un emplacement, écrit dès qu'il arrive."""

    key: str
    status: SceneLotSlotStatus
    response: Optional[Dict[str, Any]] = Field(
        None, description="Réponse de generate-node (applyGenerateNodeResponse côté front)"
    )
    call_id: Optional[str] = None
    cost_usd: float = Field(0.0, description="Coût réel des appels de cet emplacement, échecs compris")
    spent_tokens: int = Field(0, description="Tokens réels de ces appels, prompt et réponse")
    error: Optional[str] = None
    finished_at: str = ""
    applied: bool = Field(
        False, description="Traité par le front (posé, déjà là ou cible partie) : ne se repose plus"
    )


class SceneLotJobResponse(BaseModel):
    """État d'un lot."""

    job_id: str
    dialogue_id: str
    status: SceneLotStatus
    current: int = Field(0, description="Emplacements traités (ok compris des passages précédents)")
    total: int = 0
    detail: str = ""
    cancelled: bool = False
    busy: bool = Field(
        False,
        description="Un appel du lot tourne encore (interrompu compris) : ni reprise ni abandon",
    )
    error: Optional[str] = None
    model_id: Optional[str] = None
    created_at: str = ""
    stopped_at: Optional[str] = Field(
        None,
        description="Heure de l'arrêt (interruption, redémarrage, fin, erreur) ; effacée à la reprise",
    )
    slots: List[SceneSlotPayload] = Field(default_factory=list)
    results: Dict[str, SceneLotSlotResult] = Field(default_factory=dict)
    prompt_tokens: int = Field(0, description="Tokens de prompt estimés pour tout le lot, au lancement")
    completion_tokens: int = Field(0, description="Tokens de réponse estimés pour tout le lot")
    estimated_cost_eur: float = Field(0.0, description="Coût estimé du lot, en euros (taux d'estimate-cost)")
    spent_tokens: int = Field(0, description="Tokens engagés : somme des spent_tokens des résultats")
    spent_cost_eur: float = Field(
        0.0, description="Dépense engagée : somme des cost_usd des résultats, en euros"
    )


class SceneLotAppliedRequest(BaseModel):
    """Corps de ``POST …/scene-lots/{id}/applied`` : résultats traités par le front."""

    keys: List[str] = Field(..., description="Clés d'emplacement traitées")


class SceneLotListResponse(BaseModel):
    """Lot d'un dialogue : l'actif, sinon le dernier ; ``null`` s'il n'y en a pas."""

    job: Optional[SceneLotJobResponse] = None
