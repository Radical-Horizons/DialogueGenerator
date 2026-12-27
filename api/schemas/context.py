"""Schémas Pydantic pour le contexte GDD."""
from typing import List, Literal, Optional, Dict, Any

from pydantic import BaseModel, Field

from models.context_selection import ContextSelection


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


class SelectContextEstimateResponse(BaseModel):
    """Coût d'une recherche avant de la lancer.

    Attributes:
        max_cost_eur: Coût d'une recherche qui irait au bout de ses plafonds de tokens.
    """

    max_cost_eur: float = Field(..., ge=0, description="Coût au plus, en euros")


class ChosenFichesStatusResponse(BaseModel):
    """Fiches choisies ou gardées que le GDD ne sert plus telles quelles, par type puis id.

    Une fiche imposée au lancement n'y figure jamais.

    Attributes:
        missing: Fiches qui ont quitté le GDD : elles ne sont plus envoyées.
        sections_gone: Fiches dont plus aucune section choisie n'existe : extrait habituel envoyé.
    """

    missing: Dict[str, List[str]] = Field(default_factory=dict, description="Ids absents du GDD, par type")
    sections_gone: Dict[str, List[str]] = Field(
        default_factory=dict, description="Ids sans plus aucune section choisie, par type"
    )
