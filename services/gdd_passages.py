"""Découpe des fiches du GDD en passages, et envoi des seuls passages choisis.

Un passage est un groupe de lignes voisines d'une section. Le choix garde son texte ; au moment
d'écrire le prompt, chaque ligne est retrouvée dans la fiche du jour. Une ligne corrigée depuis part
dans sa nouvelle version, une ligne disparue ne part plus : le texte envoyé est toujours celui du GDD.
"""
from __future__ import annotations

from typing import Any, Dict, List, Mapping, Optional, Sequence, TYPE_CHECKING

from services.gdd_fiches_service import clean_notion_markup, normalize_id
from services.gdd_text_search import tokenize

if TYPE_CHECKING:
    from api.schemas.context_selection import SectionFilters

PASSAGE_CHARS = 480
"""Taille visée d'un passage ; une ligne plus longue reste entière."""

GAP = "[…]"
"""Entre deux passages qui ne se suivent pas dans la fiche."""

_SAME_LINE = 0.6
"""Part de mots communs à partir de laquelle une ligne modifiée reste la même."""

_SECTION_PREFIX = "sections."


def split_passages(text: str) -> List[str]:
    """Passages d'une section, dans l'ordre, sans lignes vides ni traits ; un intertitre reste avec sa suite."""
    passages: List[str] = []
    current: List[str] = []
    for line in (raw.strip() for raw in text.split("\n")):
        if not any(char.isalnum() for char in line):
            continue
        if current and sum(map(len, current)) + len(line) > PASSAGE_CHARS:
            headings: List[str] = []
            while len(current) > 1 and current[-1].startswith("#"):
                headings.insert(0, current.pop())
            passages.append("\n".join(current))
            current = headings
        current.append(line)
    return [*passages, "\n".join(current)] if current else passages


def keep_passages(text: str, passages: Sequence[str]) -> str:
    """Lignes de ``text`` que désignent des passages, dans l'ordre de la fiche ; vide si aucune n'y est plus.

    Args:
        text: Texte actuel de la section, nettoyé.
        passages: Passages gardés au jour du choix.
    """
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    words = [tokenize(line) for line in lines]
    kept: set[int] = set()
    for passage in passages:
        previous = -1
        for line in passage.split("\n"):
            found = _find_line(tokenize(line), words, previous)
            if found is not None:
                kept.add(found)
                previous = found
    output: List[str] = []
    last = -1
    for index in sorted(kept):
        if output and any(words[between] or lines[between] == GAP for between in range(last + 1, index)):
            output.append(GAP)
        output.append(lines[index])
        last = index
    return "\n".join(output)


def keep_record_passages(
    record: Dict[str, Any],
    section_filters: Optional["SectionFilters"],
    relation_index: Optional[Mapping[str, str]] = None,
) -> Dict[str, Any]:
    """Fiche dont les sections choisies par passages ne gardent qu'eux ; la même fiche s'il n'y en a pas.

    Une section dont aucun passage n'existe plus disparaît de la copie. ``record`` n'est pas modifiée.

    Args:
        record: Données GDD de la fiche.
        section_filters: Sections et passages choisis.
        relation_index: Index ``{uuid: Nom}``, pour nommer les pages citées comme au jour du choix.
    """
    sections = record.get("sections")
    if section_filters is None or not section_filters.passages or not isinstance(sections, dict):
        return record
    names = {normalize_id(page_id): name for page_id, name in (relation_index or {}).items()}
    cut = dict(sections)
    for path, passages in section_filters.passages.items():
        slug = path.removeprefix(_SECTION_PREFIX)
        raw = cut.get(slug)
        if not isinstance(raw, str):
            continue
        text = keep_passages(clean_notion_markup(raw, names), passages)
        if text:
            cut[slug] = text
        else:
            del cut[slug]
    return {**record, "sections": cut}


def _find_line(wanted: Sequence[str], lines: Sequence[Sequence[str]], previous: int) -> Optional[int]:
    """Rang de la ligne qui porte ces mots : la même, après ``previous`` d'abord, sinon la plus proche."""
    if not wanted:
        return None
    same = [index for index, words in enumerate(lines) if words == wanted]
    if same:
        return next((index for index in same if index > previous), same[0])
    best, best_score = None, _SAME_LINE
    target = set(wanted)
    for index, words in enumerate(lines):
        found = set(words)
        score = 2 * len(target & found) / (len(target) + len(found)) if found else 0.0
        if score > best_score:
            best, best_score = index, score
    return best
