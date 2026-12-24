"""Utilitaires XML partagés pour la construction de prompts.

Ce module fournit des fonctions réutilisables pour :
- Le nettoyage de texte destiné à un élément XML
- L'indentation d'éléments XML
- La localisation d'une erreur XML
- La création de documents XML complets
"""
import xml.etree.ElementTree as ET
import re
import logging
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)


_CONTROL_CHARACTERS = re.compile(r"[\x00-\x08\x0B\x0C\x0E-\x1F]")
_XML_LINE_BREAK = re.compile(r"\r\n|\r|\n")  # les fins de ligne que compte l'analyseur XML


def clean_xml_text(text: Optional[str]) -> str:
    """Retire d'un texte les caractères de contrôle interdits en XML.

    À poser sur ``.text`` ou un attribut d'un élément ``ElementTree``, qui échappe lui-même
    ``&``, ``<`` et ``>`` à l'écriture : les échapper ici ferait lire ``&amp;gt;`` au modèle.
    Ne suffit donc pas pour du XML assemblé par concaténation de chaînes.

    Args:
        text: Texte source.

    Returns:
        Texte source sans caractères de contrôle ; tabulation et fins de ligne gardées.
    """
    return _CONTROL_CHARACTERS.sub("", text) if text else ""


def indent_xml_element(elem: ET.Element, level: int = 0) -> None:
    """Indente récursivement un élément XML.
    
    Modifie l'élément en place en ajoutant des sauts de ligne et des espaces
    pour une indentation lisible.
    
    Args:
        elem: Élément XML à indenter.
        level: Niveau d'indentation initial (0 par défaut).
    """
    i = "\n" + "  " * level
    if len(elem):
        # Ne pas modifier le texte existant s'il contient du contenu
        # Seulement ajouter l'indentation si le texte est None ou vide
        if elem.text is None or (elem.text and not elem.text.strip()):
            elem.text = i + "  "
        # Ne pas toucher au texte s'il existe déjà
        if not elem.tail or not elem.tail.strip():
            elem.tail = i
        for child in elem:
            indent_xml_element(child, level + 1)
            # Toujours définir le tail pour l'indentation après chaque enfant
            # Le tail est le texte après la balise fermante de l'enfant
            child.tail = i
        if not elem.tail or not elem.tail.strip():
            elem.tail = i
    else:
        # Élément sans enfants : définir le tail pour l'indentation
        if level and (not elem.tail or not elem.tail.strip()):
            elem.tail = i


def describe_xml_error(xml_str: str) -> Optional[Dict[str, Any]]:
    """Dit où un document XML casse, ou ``None`` s'il se relit.

    Args:
        xml_str: Document XML, avec ou sans déclaration.

    Returns:
        ``line`` et ``column`` de l'erreur (comptées sans la déclaration), ligne fautive
        (``error_line``), son passage à 10 caractères près (``problematic_char``), début et longueur
        du document ; ``None`` si le XML est valide.
    """
    content = xml_str.split("?>", 1)[-1].strip() if xml_str.startswith("<?xml") else xml_str
    try:
        ET.fromstring(content)
        return None
    except ET.ParseError as error:
        line, column = error.position
        error_line = _XML_LINE_BREAK.split(content)[line - 1]
        return {
            "line": line,
            "column": column,
            "error_line": error_line,
            "problematic_char": error_line[max(0, column - 10):column + 10],
            "raw_xml_preview": xml_str[:2000],
            "raw_xml_length": len(xml_str),
        }


def create_xml_document(root_elem: ET.Element) -> str:
    """Crée un document XML complet avec déclaration.
    
    Args:
        root_elem: Élément racine du document XML.
        
    Returns:
        Document XML complet avec déclaration XML et encodage UTF-8.
    """
    # Indenter l'élément racine
    indent_xml_element(root_elem)
    
    # Convertir en string
    xml_str = ET.tostring(root_elem, encoding='unicode', method='xml')
    
    # Ajouter la déclaration XML
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + xml_str


def parse_xml_element(xml_str: str) -> Optional[ET.Element]:
    """Parse une chaîne XML et retourne l'élément racine.
    
    Gère automatiquement la présence ou l'absence de déclaration XML.
    
    Args:
        xml_str: Chaîne XML à parser.
        
    Returns:
        Élément racine XML, ou None si le parsing échoue.
    """
    if not xml_str or not xml_str.strip():
        return None
    
    try:
        # Enlever la déclaration XML si présente
        xml_content = xml_str
        if xml_content.startswith('<?xml'):
            xml_content = xml_content.split('?>', 1)[-1].strip()
        
        return ET.fromstring(xml_content)
    except ET.ParseError as e:
        logger.warning(f"Erreur de parsing XML: {e}")
        return None
    except Exception as e:
        logger.warning(f"Erreur lors du parsing XML: {e}")
        return None


def extract_text_from_element(elem: ET.Element) -> str:
    """Extrait récursivement tout le texte d'un élément XML.
    
    Parcourt récursivement l'élément et ses enfants pour extraire
    tout le texte (`.text` et `.tail` de chaque élément).
    Préserve les sauts de ligne et la structure.
    
    Args:
        elem: Élément XML dont on veut extraire le texte.
        
    Returns:
        Texte brut sans balises XML, avec sauts de ligne préservés.
    """
    if elem is None:
        return ""
    
    parts = []
    
    # Ajouter le texte de l'élément lui-même
    if elem.text:
        parts.append(elem.text)
    
    # Parcourir récursivement les enfants
    for child in elem:
        child_text = extract_text_from_element(child)
        if child_text:
            parts.append(child_text)
        
        # Ajouter le texte après l'enfant (tail)
        if child.tail:
            parts.append(child.tail)
    
    return "".join(parts)
