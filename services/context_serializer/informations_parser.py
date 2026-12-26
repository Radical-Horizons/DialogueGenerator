"""Parsing des sections INFORMATIONS/AUTRES INFORMATIONS.

Ce module gère le parsing complexe des sections INFORMATIONS qui contiennent
des champs métadonnées au format "Label: Valeur", avec déduplication des
champs déjà présents dans les sections structurées.
"""
import xml.etree.ElementTree as ET
import logging
from typing import AbstractSet, Any, Dict, Optional, Set, TYPE_CHECKING

from utils.xml_utils import clean_xml_text
from services.context_serializer.field_normalizer import FieldNormalizer
from services.context_serializer.section_mapper import SectionMapper
from services.context_serializer.xml_element_builder import XmlElementBuilder
from services.context_serializer.json_parser import JsonParser

if TYPE_CHECKING:
    from models.prompt_structure import ItemSection

logger = logging.getLogger(__name__)

# Balises que ``get_section_tag`` rend pour un label qui n'a pas de section à lui.
_CATEGORY_LIKE_TAGS = ("informations", "section", "metadata")


class InformationsSectionParser:
    """Parse les sections INFORMATIONS/AUTRES INFORMATIONS en XML hiérarchique.
    
    Gère:
    - Parsing du format "Label: Valeur" ligne par ligne
    - Catégorisation des champs (identity/metadata/relationships)
    - Déduplication des champs déjà présents dans sections structurées
    - Extraction récursive des champs depuis JSON/dicts
    """
    
    def __init__(
        self,
        section_mapper: Optional[SectionMapper] = None,
        field_normalizer: Optional[FieldNormalizer] = None,
        xml_builder: Optional[XmlElementBuilder] = None,
        json_parser: Optional[JsonParser] = None
    ):
        """Initialise le parser avec ses dépendances.
        
        Args:
            section_mapper: Mapper pour catégoriser les champs.
            field_normalizer: Normaliseur pour comparer les champs.
            xml_builder: Builder pour créer les éléments XML.
            json_parser: Parser pour détecter le JSON dans les sections.
        """
        self._field_normalizer = field_normalizer or FieldNormalizer()
        self._section_mapper = section_mapper or SectionMapper(self._field_normalizer)
        self._xml_builder = xml_builder or XmlElementBuilder(self._field_normalizer)
        self._json_parser = json_parser or JsonParser()
    
    def parse(
        self,
        content: str,
        parent_elem: ET.Element,
        already_processed_fields: AbstractSet[str] = frozenset(),
    ) -> None:
        """Range les lignes « Label: Valeur » d'une section "INFORMATIONS" dans l'élément de la fiche.

        Chaque champ rejoint sa catégorie (identity, metadata, relationships), créée au premier
        champ qui y va. Un champ déjà traité dans une section structurée, ou dont le label est
        celui d'une section, est laissé de côté.

        Args:
            content: Contenu de la section "INFORMATIONS" (format texte).
            parent_elem: Élément XML parent où ajouter la structure parsée.
            already_processed_fields: Noms de champs normalisés déjà traités dans des sections
                structurées.
        """
        category_elems: Dict[str, ET.Element] = {}
        for line in content.split("\n"):
            label, _, value = (part.strip() for part in line.partition(":"))
            if not label or not value:
                continue
            if self._field_normalizer.normalize_for_comparison(label) in already_processed_fields:
                logger.debug("Champ '%s' déjà traité dans une section structurée", label)
                continue
            category, tag = self._section_mapper.categorize_field(label)
            if category is None or tag is None:
                continue

            # Un JSON vide ne déstructure rien : il reste du texte.
            json_value = self._json_parser.parse(value) or None
            section_tag, _ = self._section_mapper.get_section_tag(label)
            if json_value and section_tag not in _CATEGORY_LIKE_TAGS:
                field_elem = ET.SubElement(parent_elem, section_tag)
            else:
                if category not in category_elems:
                    category_elems[category] = ET.SubElement(parent_elem, category)
                field_elem = ET.SubElement(category_elems[category], tag)

            if isinstance(json_value, dict):
                self._xml_builder.build_from_dict(field_elem, json_value, None)
            else:
                field_elem.text = clean_xml_text(value)

    def extract_fields_from_dict(self, data: Dict[str, Any]) -> Set[str]:
        """Extrait récursivement tous les noms de champs d'un dictionnaire.
        
        Args:
            data: Dictionnaire à analyser.
            
        Returns:
            Set de noms de champs normalisés extraits récursivement.
        """
        fields: set[str] = set()
        for key, value in data.items():
            # Ajouter la clé elle-même
            normalized_key = self._field_normalizer.normalize_for_comparison(key)
            fields.add(normalized_key)
            # Si la valeur est un dict, extraire récursivement
            if isinstance(value, dict):
                fields.update(self.extract_fields_from_dict(value))
            # Si la valeur est une liste, extraire depuis chaque élément dict
            elif isinstance(value, list):
                for item in value:
                    if isinstance(item, dict):
                        fields.update(self.extract_fields_from_dict(item))
        return fields
    
    def extract_structured_fields(self, item_section: 'ItemSection') -> Set[str]:
        """Extrait les noms de champs d'une section structurée (pas "AUTRES INFORMATIONS").
        
        Args:
            item_section: Section de l'item à analyser.
            
        Returns:
            Set de noms de champs normalisés extraits de la section.
        """
        fields: set[str] = set()
        section_title = item_section.title or ""
        section_title_lower = section_title.lower()
        
        # Ignorer les sections "INFORMATIONS" ou "AUTRES INFORMATIONS"
        if not section_title or section_title_lower in ("informations", "autres informations"):
            return fields
        
        content = item_section.content or ""
        
        # Si le contenu est du JSON, extraire les clés récursivement
        json_data = self._json_parser.parse(content)
        if json_data:
            if isinstance(json_data, dict):
                fields.update(self.extract_fields_from_dict(json_data))
            elif isinstance(json_data, list):
                for item in json_data:
                    if isinstance(item, dict):
                        fields.update(self.extract_fields_from_dict(item))
        else:
            # Si le contenu est du texte formaté "Label: Valeur", extraire les labels
            lines = content.split('\n')
            for line in lines:
                line = line.strip()
                if ':' in line:
                    parts = line.split(':', 1)
                    if len(parts) == 2:
                        field_label = parts[0].strip()
                        # Ignorer les marqueurs de section comme "--- CARACTÉRISATION ---"
                        if field_label and not field_label.startswith('---'):
                            fields.add(self._field_normalizer.normalize_for_comparison(field_label))
        
        return fields

