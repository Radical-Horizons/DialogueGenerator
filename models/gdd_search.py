"""Recherche de fiches et de passages dans le GDD : demande, déroulé et résultat (epic 15)."""
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from constants import Defaults
from models.context_selection import SelectedElements, SelectionMode
from utils.text_folding import comparable_name


SearchFallbackReason = Literal[
    "token_limit", "time_limit", "tools_unsupported", "llm_error", "no_submission", "cancelled"
]
"""Cause d'un repli sur les seules fiches imposées."""


class SelectContextRequest(BaseModel):
    """Requête de sélection automatique du contexte GDD.

    Attributes:
        user_instructions: Consigne de l'auteur, point de départ de la recherche.
        hints: Fiches imposées, par type (``{"characters": ["Uresaïr"]}``) : noms, alias ou ids.
        hints_mode: Mode d'une fiche imposée, par nom tel qu'écrit dans ``hints``. Défaut ``excerpt`` :
            les champs habituels de l'extrait, plus les passages que le modèle juge utiles.
        exclude: Fiches refusées (noms, alias ou ids), jamais montrées au modèle.
        expansion_radius: Sauts de relation permis depuis une fiche imposée.
        max_tokens_target: Taille visée du contexte ; un dépassement est tracé, jamais coupé.
        seed: Noté dans la trace ; l'API n'en a pas, la même sélection n'est pas promise.
        search_id: Nom que le client donne à sa recherche, pour pouvoir l'arrêter.
        dialogue_id: Scène pour laquelle on cherche ; l'auteur doit pouvoir l'éditer.
    """

    user_instructions: str = Field(..., min_length=1, description="Consigne de l'auteur")
    hints: Dict[str, List[str]] = Field(default_factory=dict, description="Fiches imposées, par type")
    hints_mode: Dict[str, SelectionMode] = Field(
        default_factory=dict, description="Mode d'une fiche imposée, par nom (défaut : excerpt, complété par le modèle)"
    )
    exclude: List[str] = Field(default_factory=list, description="Fiches refusées")
    expansion_radius: int = Field(1, ge=0, le=2, description="Sauts de relation permis (0 à 2)")
    max_tokens_target: int = Field(
        15000, ge=1, le=Defaults.MAX_CONTEXT_TOKENS, description="Taille visée du contexte, en tokens"
    )
    seed: Optional[int] = Field(None, description="Noté dans la trace, sans effet sur le modèle")
    search_id: Optional[str] = Field(
        None, min_length=1, max_length=64, description="Nom donné par le client, pour arrêter la recherche"
    )
    dialogue_id: Optional[str] = Field(None, description="Scène de la recherche ; refusée en lecture seule")

    @field_validator("user_instructions")
    @classmethod
    def _instructions_not_blank(cls, value: str) -> str:
        """Refuse une consigne faite d'espaces."""
        if not value.strip():
            raise ValueError("La consigne est vide.")
        return value

    @model_validator(mode="after")
    def _hints_not_excluded(self) -> "SelectContextRequest":
        """Refuse une fiche à la fois imposée et exclue (casse et accents ignorés)."""
        excluded = {comparable_name(name) for name in self.exclude}
        both = sorted(
            {name for names in self.hints.values() for name in names if comparable_name(name) in excluded}
        )
        if both:
            raise ValueError(imposed_and_excluded_message(both))
        return self


def imposed_and_excluded_message(names: List[str]) -> str:
    """Message de refus de fiches à la fois imposées et exclues."""
    return f"Fiches à la fois imposées et exclues : {', '.join(names)}"


class SelectionDecision(BaseModel):
    """Une décision du serveur sur la sélection.

    Attributes:
        action: ``kept`` (fiche gardée), ``discarded`` (fiche, champ ou nom écarté), ``note``.
        element: Fiche ou nom concerné.
        detail: Explication.
    """

    action: Literal["kept", "discarded", "note"] = Field(..., description="Décision")
    element: str = Field(..., description="Fiche ou nom concerné")
    detail: str = Field(..., description="Explication")


class SelectionTrace(BaseModel):
    """Déroulé d'une sélection.

    Attributes:
        seed: Valeur demandée, sans effet sur le modèle.
        decisions: Fiches gardées et éléments écartés.
        candidates: Passages proposés au modèle.
        passages: Passages qu'il a gardés.
        prompt_tokens: Tokens d'entrée.
        completion_tokens: Tokens de sortie.
        duration_ms: Durée totale.
        max_tokens_target: Taille visée.
        context_tokens: Taille du contexte rendu avec la sélection ; 0 tant qu'il ne l'est pas.
        over_target_tokens: Dépassement de la taille visée par ce contexte (0 = aucun).
        fallback_reason: Cause du repli sur les seules fiches imposées ; ``None`` = pas de repli.
        fallback_detail: Précision sur le repli.
    """

    seed: Optional[int] = Field(None, description="Valeur demandée, sans effet sur le modèle")
    decisions: List[SelectionDecision] = Field(default_factory=list, description="Décisions du serveur")
    candidates: int = Field(0, description="Passages proposés au modèle")
    passages: int = Field(0, description="Passages gardés par le modèle")
    prompt_tokens: int = Field(0, description="Tokens d'entrée")
    completion_tokens: int = Field(0, description="Tokens de sortie")
    duration_ms: int = Field(0, description="Durée totale")
    max_tokens_target: int = Field(..., description="Taille visée du contexte")
    context_tokens: int = Field(0, description="Tokens du contexte rendu avec la sélection")
    over_target_tokens: int = Field(0, description="Dépassement de la taille visée par ce contexte (0 = aucun)")
    fallback_reason: Optional[SearchFallbackReason] = Field(None, description="Cause du repli sur les fiches imposées")
    fallback_detail: Optional[str] = Field(None, description="Précision sur le repli")


class ContextSelectionResult(BaseModel):
    """Résultat du sélecteur.

    Attributes:
        selected_elements: Fiches par type, puis par nom (id si homonyme du même type).
        trace: Déroulé de la recherche.
    """

    selected_elements: SelectedElements = Field(default_factory=dict, description="Fiches par type puis nom")
    trace: SelectionTrace = Field(..., description="Déroulé de la recherche")


class SelectContextResponse(ContextSelectionResult):
    """Réponse de l'API : la sélection et le contexte construit avec elle.

    Attributes:
        context: Contexte structuré (``PromptStructure``) : fiches de ``build_context_json``, puis pages système.
        cost_eur: Dépense de la recherche, repli et arrêt compris.
    """

    context: Dict[str, Any] = Field(..., description="Contexte structuré construit avec la sélection")
    cost_eur: float = Field(0.0, ge=0, description="Dépense de la recherche, en euros")
