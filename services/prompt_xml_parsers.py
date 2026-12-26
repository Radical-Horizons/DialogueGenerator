"""Parseurs XML purs pour les sections de prompts (guides narratifs, vocabulaire).

Ces fonctions sont pures (pas de side-effects, pas de dépendances externes)
et peuvent être réutilisées par PromptEngine et PromptBuilder.
"""
from typing import List, Optional
import xml.etree.ElementTree as ET

from utils.xml_utils import clean_xml_text

_GUIDE_HEADERS = {
    "--- GUIDE DES DIALOGUES ---": "dialogue_guide",
    "--- GUIDE DE NARRATION ---": "narrative_guide",
}


def build_narrative_guides_xml(guides_text: str) -> ET.Element:
    """Parse le texte des guides narratifs et crée une structure XML.

    Le guide des dialogues est découpé par titre (``#`` ou ``##``) ; le guide de narration
    reste d'un bloc.

    Args:
        guides_text: Texte des guides, tel que ``NarrativeGuidesService.format_for_prompt`` l'écrit.

    Returns:
        Élément XML <narrative_guides> avec structure hiérarchique.
    """
    guides_elem = ET.Element("narrative_guides")
    guide: Optional[ET.Element] = None
    part: Optional[ET.Element] = None
    content: List[str] = []

    for raw_line in guides_text.split("\n"):
        line = raw_line.strip()
        guide_tag = next((tag for header, tag in _GUIDE_HEADERS.items() if line.startswith(header)), None)
        if guide_tag:
            _set_text(part, content)
            guide, part, content = ET.SubElement(guides_elem, guide_tag), None, []
        elif guide is None:
            continue
        elif guide.tag == "dialogue_guide" and line.startswith(("# ", "## ")):
            if part is not None:
                _set_text(part, content)
                content = []
            part = ET.SubElement(guide, _dialogue_guide_part_tag(line))
        elif line or content:
            content.append(raw_line)

    if part is None and guide is not None and guide.tag == "narrative_guide":
        part = guide
    _set_text(part, content)
    return guides_elem


def _set_text(element: Optional[ET.Element], lines: List[str]) -> None:
    """Pose les lignes lues comme texte de l'élément ; sans élément ou sans ligne, ne fait rien."""
    if element is not None and lines:
        element.text = clean_xml_text("\n".join(lines))


def _dialogue_guide_part_tag(title_line: str) -> str:
    """Balise d'une partie du guide des dialogues, d'après son titre."""
    title = title_line.lstrip("# ").strip().lower()
    if "habillage" in title:
        return "habillage"
    if "technique" in title:
        return "technique"
    if "interactivité" in title or "interactivite" in title:
        return "interactivity"
    return title.replace(" ", "_").replace("é", "e")


def build_vocabulary_xml(vocab_text: str) -> ET.Element:
    """Parse le texte du vocabulaire et crée une structure XML.

    Args:
        vocab_text: Texte tel que ``VocabularyService.format_for_prompt`` l'écrit : un en-tête
            entre crochets, puis une ligne « Terme: Définition » par terme.

    Returns:
        Élément XML <vocabulary>, tous les termes sous un même <scope>.
    """
    vocab_elem = ET.Element("vocabulary")
    scope: Optional[ET.Element] = None

    for raw_line in vocab_text.split("\n"):
        line = raw_line.strip()
        name, separator, definition = (part.strip() for part in line.partition(":"))
        if line.startswith("[VOCABULAIRE") or not separator or not name:
            continue
        if scope is None:
            scope = ET.SubElement(vocab_elem, "scope", level="mondial")
        term = ET.SubElement(scope, "term", name=clean_xml_text(name))
        if definition:
            term.text = clean_xml_text(definition)

    return vocab_elem
