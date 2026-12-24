"""Fiches choisies par la recherche dans le GDD (epic 15).

À part de ``context.py``, qui importe ``ContextSelection`` : la sélection d'une génération porte ces
fiches et ne peut donc pas les y prendre.
"""
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field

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
