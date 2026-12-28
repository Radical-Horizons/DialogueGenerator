"""Sections du prompt tirées des références d'écriture : guides narratifs et vocabulaire du monde."""
from itertools import groupby
from typing import Any, List, Mapping, Optional, Sequence
import xml.etree.ElementTree as ET

from services.context_serializer.field_normalizer import FieldNormalizer
from utils.xml_utils import clean_xml_text

_LEVEL_LABELS = {
    "Mondialement": "mondial",
    "Régionalement": "régional",
    "Localement": "local",
    "Communautaire": "communautaire",
    "Intra-spécifique": "propre à une espèce",
    "Occulte": "occulte",
}


def build_narrative_guides_xml(guides: Mapping[str, str]) -> Optional[ET.Element]:
    """Section ``<narrative_guides>``.

    Le guide des dialogues est découpé par titre (``#`` ou ``##``) ; sans titre, il reste d'un
    bloc, comme le guide de narration.

    Args:
        guides: Textes ``dialogue_guide`` et ``narrative_guide`` (``NarrativeGuidesService.load_for_prompt``).

    Returns:
        L'élément, ou ``None`` si aucun guide n'a de texte.
    """
    guides_elem = ET.Element("narrative_guides")
    if guides.get("dialogue_guide"):
        _add_dialogue_guide(ET.SubElement(guides_elem, "dialogue_guide"), guides["dialogue_guide"])
    if guides.get("narrative_guide"):
        ET.SubElement(guides_elem, "narrative_guide").text = clean_xml_text(guides["narrative_guide"])
    return guides_elem if len(guides_elem) else None


def _add_dialogue_guide(guide: ET.Element, text: str) -> None:
    """Range le guide des dialogues par titre ; le texte d'avant le premier titre va avec sa partie."""
    part = guide
    content: List[str] = []
    for raw_line in text.split("\n"):
        line = raw_line.strip()
        if line.startswith(("# ", "## ")):
            if part is not guide:
                _set_text(part, content)
                content = []
            part = ET.SubElement(guide, _dialogue_guide_part_tag(line))
        elif line or content:
            content.append(raw_line)
    _set_text(part, content)


def _set_text(element: ET.Element, lines: List[str]) -> None:
    """Pose les lignes lues comme texte de l'élément, sans les lignes vides de la fin."""
    text = "\n".join(lines).rstrip("\n")
    if text:
        element.text = clean_xml_text(text)


def _dialogue_guide_part_tag(title_line: str) -> str:
    """Balise d'une partie du guide des dialogues, d'après son titre."""
    title = title_line.lstrip("# ").strip().lower()
    if "habillage" in title:
        return "habillage"
    if "technique" in title:
        return "technique"
    if "interactivité" in title or "interactivite" in title:
        return "interactivity"
    return FieldNormalizer().normalize_for_xml_tag(title)


def build_vocabulary_xml(terms: Sequence[Mapping[str, Any]]) -> Optional[ET.Element]:
    """Section ``<vocabulary>`` : un ``<scope>`` par niveau de popularité.

    Le niveau dit au modèle qui, dans le monde, connaît ces termes.

    Args:
        terms: Termes retenus, rangés par niveau (``VocabularyService.filter_by_config``).

    Returns:
        L'élément, ou ``None`` sans terme.
    """
    vocab_elem = ET.Element("vocabulary")
    for level, level_terms in groupby(terms, key=lambda term: str(term.get("popularité") or "")):
        scope = ET.SubElement(vocab_elem, "scope", level=_LEVEL_LABELS.get(level, level))
        for term in level_terms:
            element = ET.SubElement(scope, "term", name=clean_xml_text(term["term"]))
            element.text = clean_xml_text(term.get("definition") or "(définition non disponible)")
    return vocab_elem if len(vocab_elem) else None
