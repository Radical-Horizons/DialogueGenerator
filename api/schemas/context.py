"""Schémas Pydantic pour le contexte GDD."""
import unicodedata
from typing import List, Literal, Optional, Dict, Any
from pydantic import BaseModel, Field, field_validator, model_validator
from api.schemas.dialogue import ContextSelection
import sys
from pathlib import Path

# Ajouter le répertoire racine au path pour importer constants
_root_dir = Path(__file__).parent.parent.parent
if str(_root_dir) not in sys.path:
    sys.path.insert(0, str(_root_dir))

from constants import Defaults


class CharacterResponse(BaseModel):
    """Réponse contenant un personnage.
    
    Attributes:
        name: Nom du personnage.
        data: Données complètes du personnage (dict JSON).
    """
    name: str = Field(..., description="Nom du personnage")
    data: Dict[str, Any] = Field(..., description="Données complètes du personnage")


class LocationResponse(BaseModel):
    """Réponse contenant un lieu.
    
    Attributes:
        name: Nom du lieu.
        data: Données complètes du lieu (dict JSON).
    """
    name: str = Field(..., description="Nom du lieu")
    data: Dict[str, Any] = Field(..., description="Données complètes du lieu")


class ItemResponse(BaseModel):
    """Réponse contenant un objet.
    
    Attributes:
        name: Nom de l'objet.
        data: Données complètes de l'objet (dict JSON).
    """
    name: str = Field(..., description="Nom de l'objet")
    data: Dict[str, Any] = Field(..., description="Données complètes de l'objet")


class CharacterListResponse(BaseModel):
    """Réponse contenant une liste de personnages.
    
    Attributes:
        characters: Liste des personnages.
        total: Nombre total de personnages.
        page: Numéro de page actuelle (1-indexed, None si pas de pagination).
        page_size: Taille de la page (None si pas de pagination).
        total_pages: Nombre total de pages (None si pas de pagination).
    """
    characters: List[CharacterResponse] = Field(..., description="Liste des personnages")
    total: int = Field(..., description="Nombre total de personnages")
    page: Optional[int] = Field(None, description="Numéro de page actuelle (1-indexed)")
    page_size: Optional[int] = Field(None, description="Taille de la page")
    total_pages: Optional[int] = Field(None, description="Nombre total de pages")


class LocationListResponse(BaseModel):
    """Réponse contenant une liste de lieux.
    
    Attributes:
        locations: Liste des lieux.
        total: Nombre total de lieux.
        page: Numéro de page actuelle (1-indexed, None si pas de pagination).
        page_size: Taille de la page (None si pas de pagination).
        total_pages: Nombre total de pages (None si pas de pagination).
    """
    locations: List[LocationResponse] = Field(..., description="Liste des lieux")
    total: int = Field(..., description="Nombre total de lieux")
    page: Optional[int] = Field(None, description="Numéro de page actuelle (1-indexed)")
    page_size: Optional[int] = Field(None, description="Taille de la page")
    total_pages: Optional[int] = Field(None, description="Nombre total de pages")


class ItemListResponse(BaseModel):
    """Réponse contenant une liste d'objets.
    
    Attributes:
        items: Liste des objets.
        total: Nombre total d'objets.
        page: Numéro de page actuelle (1-indexed, None si pas de pagination).
        page_size: Taille de la page (None si pas de pagination).
        total_pages: Nombre total de pages (None si pas de pagination).
    """
    items: List[ItemResponse] = Field(..., description="Liste des objets")
    total: int = Field(..., description="Nombre total d'objets")
    page: Optional[int] = Field(None, description="Numéro de page actuelle (1-indexed)")
    page_size: Optional[int] = Field(None, description="Taille de la page")
    total_pages: Optional[int] = Field(None, description="Nombre total de pages")


class SpeciesResponse(BaseModel):
    """Réponse contenant une espèce.
    
    Attributes:
        name: Nom de l'espèce.
        data: Données complètes de l'espèce (dict JSON).
    """
    name: str = Field(..., description="Nom de l'espèce")
    data: Dict[str, Any] = Field(..., description="Données complètes de l'espèce")


class SpeciesListResponse(BaseModel):
    """Réponse contenant une liste d'espèces.
    
    Attributes:
        species: Liste des espèces.
        total: Nombre total d'espèces.
        page: Numéro de page actuelle (1-indexed, None si pas de pagination).
        page_size: Taille de la page (None si pas de pagination).
        total_pages: Nombre total de pages (None si pas de pagination).
    """
    species: List[SpeciesResponse] = Field(..., description="Liste des espèces")
    total: int = Field(..., description="Nombre total d'espèces")
    page: Optional[int] = Field(None, description="Numéro de page actuelle (1-indexed)")
    page_size: Optional[int] = Field(None, description="Taille de la page")
    total_pages: Optional[int] = Field(None, description="Nombre total de pages")


class CommunityResponse(BaseModel):
    """Réponse contenant une communauté.
    
    Attributes:
        name: Nom de la communauté.
        data: Données complètes de la communauté (dict JSON).
    """
    name: str = Field(..., description="Nom de la communauté")
    data: Dict[str, Any] = Field(..., description="Données complètes de la communauté")


class CommunityListResponse(BaseModel):
    """Réponse contenant une liste de communautés.
    
    Attributes:
        communities: Liste des communautés.
        total: Nombre total de communautés.
        page: Numéro de page (1-indexed) si pagination activée.
        page_size: Taille de page si pagination activée.
        total_pages: Nombre de pages si pagination activée.
    """
    communities: List[CommunityResponse] = Field(..., description="Liste des communautés")
    total: int = Field(..., description="Nombre total de communautés")
    page: Optional[int] = Field(None, description="Numéro de page actuelle (1-indexed)")
    page_size: Optional[int] = Field(None, description="Taille de la page")
    total_pages: Optional[int] = Field(None, description="Nombre total de pages")


class NarrativeContextResponse(BaseModel):
    """Réponse contenant une source de contexte narratif spécialisé."""

    name: str = Field(..., description="Nom de la source")
    category: Literal["narrative_structures", "chapters", "scenes"] = Field(
        ...,
        description="Catégorie narrative",
    )
    label: str = Field(..., description="Libellé UI de la catégorie")
    data: Dict[str, Any] = Field(..., description="Données complètes")


class NarrativeContextListResponse(BaseModel):
    """Liste des sources narratives disponibles."""

    items: List[NarrativeContextResponse] = Field(default_factory=list)
    total: int = Field(..., description="Nombre total de sources narratives")


class RegionListResponse(BaseModel):
    """Réponse contenant la liste des noms du catalogue lieux (clé API ``regions`` inchangée).
    
    Attributes:
        regions: Noms (régions typées si présentes, sinon toutes les fiches lieux).
        total: Nombre d'entrées.
    """
    regions: List[str] = Field(..., description="Noms de lieux pour le catalogue")
    total: int = Field(..., description="Nombre de noms")


class SubLocationListResponse(BaseModel):
    """Réponse contenant une liste de sous-lieux.
    
    Attributes:
        sub_locations: Liste des noms de sous-lieux.
        total: Nombre total de sous-lieux.
        region_name: Nom de la région.
    """
    sub_locations: List[str] = Field(..., description="Liste des noms de sous-lieux")
    total: int = Field(..., description="Nombre total de sous-lieux")
    region_name: str = Field(..., description="Nom de la région")


class LinkedElementsRequest(BaseModel):
    """Requête pour obtenir les éléments liés.
    
    Attributes:
        character_a: Nom du premier personnage (optionnel).
        character_b: Nom du deuxième personnage (optionnel).
        scene_region: Nom de la région de la scène (optionnel).
        sub_location: Nom du sous-lieu (optionnel).
    """
    character_a: Optional[str] = Field(None, description="Nom du premier personnage")
    character_b: Optional[str] = Field(None, description="Nom du deuxième personnage")
    scene_region: Optional[str] = Field(None, description="Nom de la région de la scène")
    sub_location: Optional[str] = Field(None, description="Nom du sous-lieu")


class LinkedElementsResponse(BaseModel):
    """Réponse contenant les éléments liés.
    
    Attributes:
        linked_elements: Liste des noms d'éléments à sélectionner.
        total: Nombre total d'éléments.
    """
    linked_elements: List[str] = Field(..., description="Liste des noms d'éléments à sélectionner")
    total: int = Field(..., description="Nombre total d'éléments")


class BuildContextRequest(BaseModel):
    """Requête pour construire un contexte personnalisé.
    
    Attributes:
        context_selections: Sélections de contexte GDD.
        user_instructions: Instructions utilisateur.
        max_tokens: Nombre maximum de tokens.
        include_dialogue_type: Inclure le type de dialogue dans le contexte.
        field_configs: Champs par type (aligné estimate-tokens / génération).
        organization_mode: Mode d'organisation du contexte.
    """
    context_selections: ContextSelection = Field(..., description="Sélections de contexte GDD")
    user_instructions: str = Field(default="", description="Instructions utilisateur")
    max_tokens: int = Field(
        default=Defaults.CONTEXT_TOKENS,
        ge=Defaults.MIN_CONTEXT_TOKENS,
        le=Defaults.MAX_CONTEXT_TOKENS,
        description="Nombre maximum de tokens",
    )
    include_dialogue_type: bool = Field(default=False, description="Inclure le type de dialogue")
    field_configs: Optional[Dict[str, List[str]]] = Field(
        default=None,
        description="Configuration des champs par type d'élément (même sémantique que /estimate-tokens).",
    )
    organization_mode: Optional[str] = Field(
        default="narrative",
        description='Mode d\'organisation: "default", "narrative", "minimal", etc.',
    )


class BuildContextResponse(BaseModel):
    """Réponse contenant le contexte construit.
    
    Attributes:
        context: Le contexte construit (texte).
        token_count: Nombre de tokens du contexte.
    """
    context: str = Field(..., description="Contexte construit")
    token_count: int = Field(..., description="Nombre de tokens")


class SuggestionItem(BaseModel):
    """Un élément suggéré automatiquement basé sur les relations GDD.

    Attributes:
        type: Type de l'entité suggérée (singular form: character, location, etc.).
        name: Nom de l'entité.
    """

    type: Literal["character", "location", "item", "species", "community"] = Field(
        ..., description="Type de l'entité : character, location, item, species, community"
    )
    name: str = Field(..., description="Nom de l'entité suggérée")


class SuggestionsRequest(BaseModel):
    """Requête pour obtenir des suggestions de contexte basées sur l'entité déclencheur.

    Attributes:
        trigger_type: Type de l'entité qui vient d'être sélectionnée.
        trigger_name: Nom de l'entité trigger.
        already_selected: Sélections actuelles (pour filtrer les doublons).
    """

    trigger_type: Literal["character", "location", "item", "species", "community"] = Field(
        ..., description="Type du trigger : character, location, item, species, community"
    )
    trigger_name: str = Field(..., min_length=1, description="Nom de l'entité trigger")
    already_selected: Optional[ContextSelection] = Field(
        None, description="Sélections actuelles à exclure des suggestions"
    )
    dialogue_type: Optional[str] = Field(
        None, description="Type de dialogue courant (ex: salutation, confrontation)"
    )


class SuggestionsResponse(BaseModel):
    """Réponse contenant les suggestions de contexte GDD.

    Attributes:
        suggestions: Liste des entités suggérées (non encore sélectionnées, non ignorées).
    """

    suggestions: List[SuggestionItem] = Field(..., description="Liste des suggestions")


SelectionMode = Literal["full", "excerpt"]
SelectionReason = Literal[
    "hint_explicit", "mentioned_explicitly", "related_to_selection", "deduction", "system_rule"
]


class SelectContextRequest(BaseModel):
    """Requête de sélection automatique du contexte GDD.

    Attributes:
        user_instructions: Consigne de l'auteur, point de départ de l'exploration.
        hints: Fiches imposées, par type (``{"characters": ["Uresaïr"]}``) : noms, alias ou ids.
        hints_mode: Mode d'une fiche imposée, par nom tel qu'écrit dans ``hints`` (défaut ``full``).
        exclude: Fiches refusées (noms, alias ou ids), jamais montrées au modèle.
        expansion_radius: Sauts de relation permis depuis une fiche.
        max_tokens_target: Taille visée du contexte ; un dépassement est tracé, jamais coupé.
        seed: Noté dans la trace ; l'API n'en a pas, la même sélection n'est pas promise.
    """

    user_instructions: str = Field(..., min_length=1, description="Consigne de l'auteur")
    hints: Dict[str, List[str]] = Field(default_factory=dict, description="Fiches imposées, par type")
    hints_mode: Dict[str, SelectionMode] = Field(
        default_factory=dict, description="Mode d'une fiche imposée, par nom (défaut : full)"
    )
    exclude: List[str] = Field(default_factory=list, description="Fiches refusées")
    expansion_radius: int = Field(1, ge=0, le=2, description="Sauts de relation permis (0 à 2)")
    max_tokens_target: int = Field(
        15000, ge=1, le=Defaults.MAX_CONTEXT_TOKENS, description="Taille visée du contexte, en tokens"
    )
    seed: Optional[int] = Field(None, description="Noté dans la trace, sans effet sur le modèle")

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
        excluded = {_comparable_name(name) for name in self.exclude}
        both = sorted(
            {name for names in self.hints.values() for name in names if _comparable_name(name) in excluded}
        )
        if both:
            raise ValueError(imposed_and_excluded_message(both))
        return self


def imposed_and_excluded_message(names: List[str]) -> str:
    """Message de refus de fiches à la fois imposées et exclues."""
    return f"Fiches à la fois imposées et exclues : {', '.join(names)}"


def _comparable_name(name: str) -> str:
    """Nom sans accents, casse ni espaces superflus."""
    folded = unicodedata.normalize("NFKD", " ".join(name.replace("’", "'").split()))
    return "".join(c for c in folded if not unicodedata.combining(c)).casefold()


class SectionFilters(BaseModel):
    """Champs gardés ou retirés d'une fiche, vérifiés sur elle.

    Les deux listes vides valent l'absence de filtre. ``Nom`` est toujours gardé ; si aucun champ
    d'``include`` n'a de contenu, les champs du mode reprennent leur place.

    Attributes:
        include: Chemins à garder (``sections.<slug>``, ``values.<champ>``), à la place des champs
            du mode ; vide = champs habituels du mode (toute la fiche en ``full``, l'extrait
            standard en ``excerpt``).
        exclude: Chemins à retirer, même s'ils sont dans ``include``.
        reason: Pourquoi ces champs.
    """

    include: List[str] = Field(default_factory=list, description="Chemins à garder ; vide = champs habituels du mode")
    exclude: List[str] = Field(default_factory=list, description="Chemins à retirer")
    reason: Optional[str] = Field(None, description="Pourquoi ces champs")


class SelectionJustification(BaseModel):
    """Pourquoi une fiche est sélectionnée.

    Attributes:
        reason: Raison, en code.
        proof: Passage de la consigne ou du GDD qui l'appuie.
        search_trace: Outils qui ont cité la fiche, dans l'ordre.
    """

    reason: SelectionReason = Field(..., description="Raison, en code")
    proof: Optional[str] = Field(None, description="Passage de la consigne ou du GDD qui l'appuie")
    search_trace: List[str] = Field(default_factory=list, description="Outils qui ont cité la fiche")


class SelectedElement(BaseModel):
    """Une fiche sélectionnée.

    Attributes:
        id: Id Notion de la fiche.
        mode: Fiche entière ou extrait.
        section_filters: Champs retenus ; ``None`` = règles habituelles du mode.
        justification: Raison et preuve.
    """

    id: str = Field(..., description="Id Notion de la fiche")
    mode: SelectionMode = Field(..., description="Fiche entière (full) ou extrait (excerpt)")
    section_filters: Optional[SectionFilters] = Field(None, description="Champs retenus")
    justification: SelectionJustification = Field(..., description="Raison et preuve")


class SelectionToolCall(BaseModel):
    """Un appel d'outil de l'exploration.

    Attributes:
        turn: Tour du modèle (à partir de 1).
        tool: Nom de l'outil.
        arguments: Arguments JSON demandés, coupés s'ils sont longs.
        ok: Faux si une erreur a été rendue au modèle.
        error: Message de l'erreur.
        result_chars: Taille du résultat.
        duration_ms: Durée de l'outil.
    """

    turn: int = Field(..., description="Tour du modèle (à partir de 1)")
    tool: str = Field(..., description="Nom de l'outil")
    arguments: str = Field(..., description="Arguments JSON demandés")
    ok: bool = Field(..., description="Faux si une erreur a été rendue au modèle")
    error: Optional[str] = Field(None, description="Message de l'erreur")
    result_chars: int = Field(..., description="Taille du résultat")
    duration_ms: int = Field(..., description="Durée de l'outil")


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
    """Trajectoire d'une sélection.

    Attributes:
        seed: Valeur demandée, sans effet sur le modèle.
        tool_calls: Appels d'outils, dans l'ordre.
        decisions: Fiches gardées et éléments écartés.
        turns: Tours envoyés au modèle.
        prompt_tokens: Tokens d'entrée, tous tours cumulés.
        completion_tokens: Tokens de sortie, tous tours cumulés.
        exploration_tokens: Entrée + sortie.
        duration_ms: Durée totale.
        max_tokens_target: Taille visée.
        estimated_tokens: Taille estimée des fiches sélectionnées. Borne haute : un ``excerpt``
            sans ``section_filters`` est compté comme une fiche entière. Exception : un ``include``
            qui n'a que des champs sans texte à rendre compte presque rien, alors que la fiche
            revient aux champs de son mode.
        over_target_tokens: Dépassement de la taille visée par cette estimation (0 = aucun), avec
            la même exception.
        fallback_reason: Cause du repli sur les seules fiches imposées ; ``None`` = pas de repli.
        fallback_detail: Précision sur le repli.
    """

    seed: Optional[int] = Field(None, description="Valeur demandée, sans effet sur le modèle")
    tool_calls: List[SelectionToolCall] = Field(default_factory=list, description="Appels d'outils")
    decisions: List[SelectionDecision] = Field(default_factory=list, description="Décisions du serveur")
    turns: int = Field(0, description="Tours envoyés au modèle")
    prompt_tokens: int = Field(0, description="Tokens d'entrée cumulés")
    completion_tokens: int = Field(0, description="Tokens de sortie cumulés")
    exploration_tokens: int = Field(0, description="Entrée + sortie")
    duration_ms: int = Field(0, description="Durée totale")
    max_tokens_target: int = Field(..., description="Taille visée")
    estimated_tokens: int = Field(
        0, description="Taille estimée des fiches sélectionnées (borne haute : un excerpt sans filtres compte entier ; "
        "sauf un include sans texte à rendre, compté presque rien)"
    )
    over_target_tokens: int = Field(
        0, description="Dépassement de la taille visée, d'après estimated_tokens, avec la même exception (0 = aucun)"
    )
    fallback_reason: Optional[
        Literal["tool_call_limit", "token_limit", "tools_unsupported", "llm_error", "no_submission"]
    ] = Field(None, description="Cause du repli sur les fiches imposées")
    fallback_detail: Optional[str] = Field(None, description="Précision sur le repli")


SelectedElements = Dict[str, Dict[str, SelectedElement]]
"""Type de fiche → nom (ou id si homonyme du même type) → fiche sélectionnée."""


class ContextSelectionResult(BaseModel):
    """Résultat du sélecteur.

    Attributes:
        selected_elements: Fiches par type, puis par nom (id si homonyme du même type).
        trace: Trajectoire de l'exploration.
    """

    selected_elements: SelectedElements = Field(default_factory=dict, description="Fiches par type puis nom")
    trace: SelectionTrace = Field(..., description="Trajectoire de l'exploration")


class SelectContextResponse(ContextSelectionResult):
    """Réponse de l'API : la sélection et le contexte construit avec elle.

    Attributes:
        context: Contexte structuré rendu par ``build_context_json``.
    """

    context: Dict[str, Any] = Field(..., description="Contexte structuré construit avec la sélection")
