"""Service pour gérer les relations et liens entre éléments GDD."""
import logging
import re
from dataclasses import dataclass
from functools import cached_property
from typing import Any, Dict, List, Optional, Set, Tuple, TYPE_CHECKING

if TYPE_CHECKING:
    from services.element_repository import ElementRepository
    from services.element_resolver import ElementResolver

from services.gdd_relation_resolver import (
    build_notion_page_id_index,
    get_gdd_property,
    resolve_relation_field_to_names,
)
from utils.text_folding import comparable_name

logger = logging.getLogger(__name__)

_CATEGORIES = ("characters", "locations", "items", "species", "communities", "quests")

# Colonnes de la fiche qui désignent d'autres fiches, avec la catégorie de celles qu'elles désignent.
# Notion les exporte sous ``values``, en ids de page ; les fiches écrites à la main les portent à la racine, en noms.
_CHARACTER_LINK_FIELDS = (
    ("Espèce", "species"),
    ("Communautés", "communities"),
    ("Relations principales", "characters"),
    ("Relations secondaires", "characters"),
    ("Objets détenus", "items"),
    ("Détient", "items"),
    ("A créé", "items"),
    ("Lieux de vie", "locations"),
    ("Lieux de travail", "locations"),
    ("Domaine", "locations"),
)
_LOCATION_LINK_FIELDS = (
    ("Contient", "locations"),
    ("Contenu par", "locations"),
    ("Zones limitrophes", "locations"),
    ("Personnages liés", "characters"),
    ("Personnages vivant ici", "characters"),
    ("Personnages travaillant ici", "characters"),
    ("Personnages présents", "characters"),
    ("Rêveur local", "characters"),
    ("Communautés présentes", "communities"),
    ("Communautés souveraines", "communities"),
    ("Espèces présentes", "species"),
    ("Faunes & Flores présentes", "species"),
    ("Objets présents", "items"),
)


@dataclass(frozen=True)
class _Catalogue:
    """Fiches d'une catégorie, telles qu'une relation peut les désigner."""

    names: List[str]
    names_by_page_id: Dict[str, str]


def _is_region_location(location: Dict[str, Any]) -> bool:
    """Indique si une fiche lieu porte explicitement un type région."""
    raw_type = get_gdd_property(location, "Type") or get_gdd_property(
        location,
        "Catégorie",
    )
    if not raw_type:
        return False
    return comparable_name(raw_type).startswith("region")


def _relations_text(character: Dict[str, Any]) -> str:
    """Relations d'un personnage, dans une sous-section de ``Background`` ou à même le champ."""
    background = character.get("Background")
    relations = background.get("Relations") if isinstance(background, dict) else background
    return relations if isinstance(relations, str) else ""


class ElementLinker:
    """Gère les relations et liens entre éléments GDD.
    
    Centralise la logique de découverte des éléments liés :
    - Extraction des régions et sous-lieux
    - Découverte des éléments liés (personnages, lieux, objets, etc.)
    - Recherche de noms dans le texte
    """
    
    def __init__(
        self,
        element_repository: Optional['ElementRepository'] = None,
        element_resolver: Optional['ElementResolver'] = None
    ):
        """Initialise le service de liens d'éléments.
        
        Args:
            element_repository: Repository d'éléments pour accès aux données.
            element_resolver: Resolver d'éléments pour résolution par nom.
        """
        self._element_repository = element_repository
        self._element_resolver = element_resolver

    def _find_location_by_name(self, name: str, locations: List[Dict]) -> Optional[Dict]:
        """Trouve une fiche lieu par ``Nom`` (normalisation via repository si disponible)."""
        if self._element_repository is not None:
            found = self._element_repository.get_location_details_by_name(name)
            if found is not None:
                return found
        for loc in locations:
            if isinstance(loc, dict) and loc.get("Nom") == name:
                return loc
        return None

    def _location_names(self, locations: List[Dict]) -> List[str]:
        """Liste des ``Nom`` de lieux."""
        return [
            str(loc["Nom"])
            for loc in locations
            if isinstance(loc, dict) and loc.get("Nom")
        ]
    
    def get_regions(self, locations: List[Dict]) -> List[str]:
        """Retourne des noms de lieux pour l'index « régions » / catalogue.
        
        Comportement :
        - Si au moins une fiche a ``Catégorie == "Région"`` (GDD agrégé classique), ne
          retourne que ces noms (rétrocompatibilité).
        - Sinon (fiches Notion individuelles sans champ ``Catégorie``), retourne tous
          les ``Nom`` non vides, triés (insensible à la casse).
        
        Args:
            locations: Liste des lieux depuis GDDData.
            
        Returns:
            Noms de régions (mode classique) ou de tous les lieux (mode fiches).
        """
        if not locations:
            return []
        legacy_regions = [
            loc["Nom"]
            for loc in locations
            if isinstance(loc, dict) and loc.get("Nom") and loc.get("Catégorie") == "Région"
        ]
        if legacy_regions:
            return sorted(set(legacy_regions), key=lambda n: str(n).casefold())
        names = [
            loc["Nom"]
            for loc in locations
            if isinstance(loc, dict) and loc.get("Nom")
        ]
        return sorted(set(names), key=lambda n: str(n).casefold())
    
    def get_sub_locations(self, region_name: str, locations: List[Dict]) -> List[str]:
        """Récupère les sous-lieux listés dans ``Contient`` (``values`` ou racine).

        Les références Notion (UUID) sont résolues en noms de fiches lieux.

        Args:
            region_name: Nom du lieu parent.
            locations: Liste des lieux depuis GDDData.

        Returns:
            Noms canoniques des sous-lieux, triés.
        """
        if not locations or not region_name:
            return []
        region_details = self._find_location_by_name(region_name, locations)
        if not region_details:
            logger.debug("Lieu introuvable pour sous-lieux: %s", region_name)
            return []
        contient_raw = get_gdd_property(region_details, "Contient")
        if not contient_raw:
            return []
        index = build_notion_page_id_index(locations)
        return resolve_relation_field_to_names(
            contient_raw,
            notion_id_index=index,
            known_names=self._location_names(locations),
        )

    def get_scene_region_names(self, locations: List[Dict]) -> List[str]:
        """Noms pour le sélecteur « région » de la scène principale.

        Seules les fiches explicitement typées comme régions sont proposées.

        Args:
            locations: Liste des lieux GDD.

        Returns:
            Noms triés (casse ignorée).
        """
        if not locations:
            return []
        regions = [
            str(loc["Nom"])
            for loc in locations
            if isinstance(loc, dict) and loc.get("Nom") and _is_region_location(loc)
        ]
        return sorted(set(regions), key=str.casefold)

    def get_scene_sub_location_names(self, parent_name: str, locations: List[Dict]) -> List[str]:
        """Noms pour le sélecteur « sous-lieu » sous le lieu parent (scène principale).

        Retourne uniquement les enfants directs d'une fiche explicitement typée région.

        Args:
            parent_name: Nom de la fiche lieu sélectionnée.
            locations: Liste des lieux GDD.

        Returns:
            Noms issus de ``Contient``, ou liste vide.
        """
        parent = self._find_location_by_name(parent_name, locations)
        if not parent or not _is_region_location(parent):
            return []
        return self.get_sub_locations(parent_name, locations)
    
    @cached_property
    def _catalogues(self) -> Dict[str, _Catalogue]:
        """Noms et ids de page par catégorie, relevés une fois : un GDD relu refait le service."""
        if self._element_resolver is None:
            return {}
        return {
            category: _Catalogue(
                names=self._element_resolver.get_names(category),
                names_by_page_id=build_notion_page_id_index(self._element_resolver.get_all(category)),
            )
            for category in _CATEGORIES
        }

    def _names_in_relation(self, fiche: Dict[str, Any], field: str, category: str) -> Set[str]:
        """Fiches désignées par une colonne de relation ; ce qui n'est pas une fiche connue est écarté."""
        catalogue = self._catalogues[category]
        names = resolve_relation_field_to_names(
            get_gdd_property(fiche, field),
            notion_id_index=catalogue.names_by_page_id,
            known_names=catalogue.names,
        )
        return set(names).intersection(catalogue.names)

    @staticmethod
    def _sections_narrative_text(entity: Optional[Dict]) -> str:
        """Concatène les champs texte sous ``sections`` (fiches shard / export Notion)."""
        if not isinstance(entity, dict):
            return ""
        sections = entity.get("sections")
        if not isinstance(sections, dict):
            return ""
        chunks: List[str] = []
        for _key, val in sorted(sections.items(), key=lambda kv: str(kv[0])):
            if isinstance(val, str) and val.strip():
                chunks.append(val)
        return "\n\n".join(chunks)

    def find_related_names_in_text(self, text: str, known_character_names: List[str]) -> Set[str]:
        """Trouve les noms de personnages mentionnés dans un texte.
        
        Args:
            text: Texte à analyser.
            known_character_names: Liste des noms de personnages connus.
            
        Returns:
            Ensemble des noms trouvés dans le texte.
        """
        if not text or not isinstance(text, str):
            return set()
        found_names = set()
        for known_name in known_character_names:
            # Presque aucun nom n'est dans le texte : le chercher d'abord tel quel évite la regex.
            if known_name in text and re.search(r"\b" + re.escape(known_name) + r"\b", text):
                found_names.add(known_name)
        return found_names
    
    def get_linked_elements(
        self,
        character_name: Optional[str] = None,
        location_names: Optional[List[str]] = None
    ) -> Dict[str, Set[str]]:
        """Récupère les éléments liés à un personnage et/ou des lieux.
        
        Args:
            character_name: Nom du personnage (optionnel).
            location_names: Liste des noms de lieux (optionnel).
            
        Returns:
            Dictionnaire avec les éléments liés par catégorie.
        """
        linked: Dict[str, Set[str]] = {category: set() for category in _CATEGORIES}
        if self._element_resolver is None:
            return linked

        def link(fiche: Dict[str, Any], fields: Tuple[Tuple[str, str], ...]) -> None:
            for field, category in fields:
                linked[category] |= self._names_in_relation(fiche, field, category)
            narrative = self._sections_narrative_text(fiche)
            for category, catalogue in self._catalogues.items():
                linked[category] |= self.find_related_names_in_text(narrative, catalogue.names)

        if character_name:
            character = self._element_resolver.get_by_name("characters", character_name)
            if character:
                link(character, _CHARACTER_LINK_FIELDS)
                linked["characters"] |= self.find_related_names_in_text(
                    _relations_text(character), self._catalogues["characters"].names
                )
        for location_name in location_names or []:
            location = self._element_resolver.get_by_name("locations", location_name)
            if location:
                link(location, _LOCATION_LINK_FIELDS)

        if character_name:
            linked["characters"].discard(character_name)
        linked["locations"].difference_update(location_names or [])
        return linked
