"""Contexte d'une génération : fiches prises à la main et fiches choisies par la recherche (epic 15)."""
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

SelectionMode = Literal["full", "excerpt"]
SelectionReason = Literal[
    "hint_explicit", "mentioned_explicitly", "related_to_selection", "deduction", "system_rule"
]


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
        passages: Chemin d'une section → passages choisis, tels que lus au jour du choix. La section
            n'envoie que ses lignes encore présentes ; sans passage, elle part entière.
    """

    include: List[str] = Field(default_factory=list, description="Chemins à garder ; vide = champs habituels du mode")
    exclude: List[str] = Field(default_factory=list, description="Chemins à retirer")
    reason: Optional[str] = Field(None, description="Pourquoi ces champs")
    passages: Dict[str, List[str]] = Field(
        default_factory=dict, description="Passages choisis, par section ; absente = section entière"
    )


class SelectionJustification(BaseModel):
    """Pourquoi une fiche est sélectionnée.

    Attributes:
        reason: Raison, en code.
        proof: Fiche de la scène qui y mène, ou passage qui l'appuie dans une recherche ancienne.
    """

    reason: SelectionReason = Field(..., description="Raison, en code")
    proof: Optional[str] = Field(None, description="Fiche de la scène qui y mène, ou passage cité")


class SelectedSection(BaseModel):
    """Section envoyée d'une fiche, telle que l'écran la nomme.

    Attributes:
        path: Chemin du champ (``sections.<slug>``, ``values.<champ>``).
        title: Titre lisible.
        added: Vrai si elle est hors des champs habituels de l'extrait : le modèle l'a ajoutée.
    """

    path: str = Field(..., description="Chemin du champ")
    title: str = Field(..., description="Titre lisible")
    added: bool = Field(False, description="Ajoutée par le modèle aux champs habituels")


class SelectedElement(BaseModel):
    """Une fiche sélectionnée.

    Attributes:
        id: Id Notion de la fiche.
        name: Nom de la fiche, pour l'affichage : un homonyme est rangé sous son id.
        mode: Fiche entière ou extrait.
        section_filters: Champs retenus ; ``None`` = règles habituelles du mode.
        justification: Raison et preuve.
        sections: Sections envoyées, pour l'affichage seulement ; vide = toute la fiche.
        sections_chosen: Vrai si le modèle a choisi des sections ; faux = champs habituels du mode.
    """

    id: str = Field(..., description="Id Notion de la fiche")
    name: Optional[str] = Field(None, description="Nom de la fiche, pour l'affichage")
    mode: SelectionMode = Field(..., description="Fiche entière (full) ou extrait (excerpt)")
    section_filters: Optional[SectionFilters] = Field(None, description="Champs retenus")
    justification: SelectionJustification = Field(..., description="Raison et preuve")
    sections: List[SelectedSection] = Field(
        default_factory=list, description="Sections envoyées, pour l'affichage ; vide = toute la fiche"
    )
    sections_chosen: bool = Field(False, description="Le modèle a choisi des sections, pour l'affichage")


SelectedElements = Dict[str, Dict[str, SelectedElement]]
"""Type de fiche → nom (ou id si homonyme du même type) → fiche sélectionnée."""


class GddSearch(BaseModel):
    """Fiches d'une recherche et fiches gardées par l'auteur, jointes à chaque génération.

    Attributes:
        selected_elements: Fiches choisies ou gardées ; ``hint_explicit`` désigne une fiche imposée au
            lancement.
        full_ids: Ids des fiches que l'auteur envoie en entier, celles de la scène et la région du
            lieu comprises. Ils l'emportent sur le mode et les sections, gardés pour le retour.
        searched: Faux s'il n'y a que des fiches gardées : le reste du contexte suit alors les règles
            d'une scène sans recherche.
        added_region: Région que le serveur a ajoutée pour situer le lieu. Elle n'est pas un choix de
            l'auteur : les sections que le modèle y a choisies s'ajoutent à son extrait.
    """

    selected_elements: SelectedElements = Field(default_factory=dict, description="Fiches par type puis nom")
    full_ids: List[str] = Field(default_factory=list, description="Ids des fiches envoyées en entier")
    searched: bool = Field(True, description="Faux : fiches gardées seules, sans recherche")
    added_region: Optional[str] = Field(None, description="Région ajoutée par le serveur (interne)")


class ContextSelection(BaseModel):
    """Sélection de contexte pour la génération.
    
    Attributes:
        characters_full: Liste des noms de personnages à inclure en mode complet.
        characters_excerpt: Liste des noms de personnages à inclure en mode extrait.
        locations_full: Liste des noms de lieux à inclure en mode complet.
        locations_excerpt: Liste des noms de lieux à inclure en mode extrait.
        items_full: Liste des noms d'objets à inclure en mode complet.
        items_excerpt: Liste des noms d'objets à inclure en mode extrait.
        species_full: Liste des noms d'espèces à inclure en mode complet.
        species_excerpt: Liste des noms d'espèces à inclure en mode extrait.
        communities_full: Liste des noms de communautés à inclure en mode complet.
        communities_excerpt: Liste des noms de communautés à inclure en mode extrait.
        dialogues_examples: Liste des titres d'exemples de dialogues à inclure.
        scene_protagonists: Dictionnaire des protagonistes de la scène (sera converti en _scene_protagonists pour le service).
        scene_location: Dictionnaire du lieu de la scène (sera converti en _scene_location pour le service).
        generation_settings: Paramètres de génération additionnels.
        narrative_structures: Structures narratives à inclure.
        chapters: Chapitres à inclure.
        scenes: Scènes à inclure.
        gdd_search: Fiches de la recherche et fiches gardées par la scène. Absente, elle ne sort d'aucun
            ``model_dump`` : caches et empreintes restent ceux d'avant.
    """
    characters_full: List[str] = Field(default_factory=list, description="Liste des personnages (mode complet)")
    characters_excerpt: List[str] = Field(default_factory=list, description="Liste des personnages (mode extrait)")
    locations_full: List[str] = Field(default_factory=list, description="Liste des lieux (mode complet)")
    locations_excerpt: List[str] = Field(default_factory=list, description="Liste des lieux (mode extrait)")
    items_full: List[str] = Field(default_factory=list, description="Liste des objets (mode complet)")
    items_excerpt: List[str] = Field(default_factory=list, description="Liste des objets (mode extrait)")
    species_full: List[str] = Field(default_factory=list, description="Liste des espèces (mode complet)")
    species_excerpt: List[str] = Field(default_factory=list, description="Liste des espèces (mode extrait)")
    communities_full: List[str] = Field(default_factory=list, description="Liste des communautés (mode complet)")
    communities_excerpt: List[str] = Field(default_factory=list, description="Liste des communautés (mode extrait)")
    dialogues_examples: List[str] = Field(default_factory=list, description="Liste des exemples de dialogues")
    narrative_structures: List[str] = Field(default_factory=list, description="Structures narratives sélectionnées")
    chapters: List[str] = Field(default_factory=list, description="Chapitres sélectionnés")
    scenes: List[str] = Field(default_factory=list, description="Scènes sélectionnées")
    scene_protagonists: Optional[Dict[str, Any]] = Field(None, description="Protagonistes de la scène")
    scene_location: Optional[Dict[str, Any]] = Field(None, description="Lieu de la scène")
    generation_settings: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Paramètres de génération")
    gdd_search: Optional[GddSearch] = Field(
        None, description="Recherche dans le GDD gardée par la scène", exclude_if=lambda value: value is None
    )
    
    @field_validator('scene_protagonists', mode='before')
    @classmethod
    def validate_scene_protagonists(cls, v):
        """Convertit les tableaux vides en None pour scene_protagonists."""
        if isinstance(v, list) and len(v) == 0:
            return None
        return v
    
    @field_validator('scene_location', mode='before')
    @classmethod
    def validate_scene_location(cls, v):
        """Convertit les tableaux vides en None pour scene_location."""
        if isinstance(v, list) and len(v) == 0:
            return None
        return v
    
    def to_service_dict(self) -> Dict[str, Any]:
        """Convertit le ContextSelection en dictionnaire pour le service (avec préfixes underscore et métadonnées de mode).
        
        Returns:
            Dictionnaire avec _scene_protagonists, _scene_location, et _element_modes pour compatibilité service.
            Les listes sont fusionnées et un dictionnaire _element_modes indique le mode de chaque élément.
        """
        # La recherche ne se lit que par ``services.scene_search_context``, qui la fusionne.
        data = self.model_dump(exclude_none=True, exclude={"gdd_search"})
        
        # Convertir scene_protagonists -> _scene_protagonists
        if "scene_protagonists" in data:
            data["_scene_protagonists"] = data.pop("scene_protagonists")
        # Convertir scene_location -> _scene_location
        if "scene_location" in data:
            data["_scene_location"] = data.pop("scene_location")
        
        # Construire _element_modes pour indiquer le mode de chaque élément
        element_modes: Dict[str, Dict[str, str]] = {}
        
        # Fusionner les listes et créer les métadonnées de mode
        for element_type in ["characters", "locations", "items", "species", "communities"]:
            full_list = data.get(f"{element_type}_full", [])
            excerpt_list = data.get(f"{element_type}_excerpt", [])
            
            # Fusionner les listes (mode full par défaut pour compatibilité)
            merged_list = full_list + excerpt_list
            data[element_type] = merged_list
            
            # Créer le dictionnaire de modes pour ce type
            if merged_list:
                element_modes[element_type] = {}
                for name in full_list:
                    element_modes[element_type][name] = "full"
                for name in excerpt_list:
                    element_modes[element_type][name] = "excerpt"
            
            # Supprimer les listes séparées
            data.pop(f"{element_type}_full", None)
            data.pop(f"{element_type}_excerpt", None)
        
        # Ajouter _element_modes si non vide
        if element_modes:
            data["_element_modes"] = element_modes
        
        return data
