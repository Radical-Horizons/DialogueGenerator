"""Guides d'auteur (story 20.22) : liste blanche ``docs/guides/auteur/``, découpés en sections.

Seuls les fichiers ``*.md`` posés directement dans ce dossier sont des guides : un identifiant
qui n'y figure pas n'est jamais lu, quel que soit le chemin qu'il décrit. C'est la seule source
du sujet de conversation ``ui_help`` et de la page ``/aide`` ; rien d'autre de ``docs/``
(sécurité, déploiement, développement) n'est servi ni envoyé au modèle.

Format attendu : ``# Titre`` puis des sections ``## Titre de section`` en markdown simple
(paragraphes, listes, tableaux, images livrées avec l'app, liens entre guides). Le texte d'avant
la première section devient la section « En bref ». ``## Titre {#ancre}`` fixe l'ancre d'une
section : un titre peut changer sans casser les liens déjà enregistrés dans les conversations.
"""
from __future__ import annotations

import logging
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

GUIDE_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
SCREENS_GUIDE_ID = "ecrans"
INTRO_SECTION_TITLE = "En bref"

# Ordre de lecture des guides ; un guide absent de la liste vient à la suite, par identifiant.
GUIDE_ORDER: tuple[str, ...] = (
    "premiers-pas",
    "accueil",
    "scene-et-vues",
    "ecrire-et-generer",
    "mecaniques",
    "lot-et-revue",
    "discussion-et-questions",
    "jouer",
    "fiches-et-contexte",
    "reglages-et-profils",
    SCREENS_GUIDE_ID,
)

_EXPLICIT_ANCHOR_RE = re.compile(r"^(?P<title>.*?)\s*\{#(?P<anchor>[a-z0-9][a-z0-9-]*)\}$")
_IMAGE_RE = re.compile(r"!\[([^\]]*)\]\([^)]*\)")
_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]*\)")

# Écrans que le front peut annoncer, et leur section dans le guide « ecrans ».
SCREEN_SECTIONS: dict[str, str] = {
    "scene.script": "scene-vue-script",
    "scene.graphe": "scene-vue-graphe",
    "scene.jouer": "scene-vue-jouer",
    "accueil": "accueil",
    "fiches": "fiches-du-gdd",
    "reglages": "reglages",
    "profils": "profils-d-auteur",
    "aide": "aide",
}


@dataclass(frozen=True)
class GuideSection:
    """Une section d'un guide (ancre stable, titre, texte markdown)."""

    id: str
    title: str
    text: str


@dataclass(frozen=True)
class Guide:
    """Un guide de la liste blanche."""

    id: str
    title: str
    sections: tuple[GuideSection, ...]


def default_guides_dir() -> Path:
    """Dossier des guides d'auteur, à la racine du dépôt."""
    return Path(__file__).resolve().parent.parent / "docs" / "guides" / "auteur"


def section_slug(title: str) -> str:
    """Ancre d'une section : sans accents, minuscules, mots séparés par des tirets."""
    decomposed = unicodedata.normalize("NFD", title)
    ascii_text = "".join(c for c in decomposed if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text).strip("-") or "section"


def split_heading(heading: str) -> tuple[str, str]:
    """Titre affiché et ancre d'un ``## …`` : ``{#ancre}`` l'emporte sur l'ancre tirée du titre."""
    match = _EXPLICIT_ANCHOR_RE.match(heading)
    if match and match["title"]:
        return match["title"], match["anchor"]
    return heading, section_slug(heading)


def plain_guide_text(text: str) -> str:
    """Texte d'une section pour le modèle : images et liens réduits à leur texte."""
    return _LINK_RE.sub(r"\1", _IMAGE_RE.sub(r"\1", text))


def whitelisted_guide_ids(guides_dir: Path) -> list[str]:
    """Identifiants des guides de la liste blanche, dans l'ordre de lecture (``GUIDE_ORDER``).

    Un fichier dont le nom ne suit pas ``GUIDE_ID_PATTERN`` (ou un sous-dossier) est ignoré.
    """
    if not guides_dir.is_dir():
        return []
    ids = [
        path.stem
        for path in guides_dir.glob("*.md")
        if path.is_file() and GUIDE_ID_PATTERN.match(path.stem)
    ]
    rank = {guide_id: index for index, guide_id in enumerate(GUIDE_ORDER)}
    return sorted(ids, key=lambda guide_id: (rank.get(guide_id, len(rank)), guide_id))


def parse_guide(guide_id: str, text: str) -> Guide:
    """Découpe un guide markdown en titre et sections (ancres uniques)."""
    title = guide_id
    sections: list[GuideSection] = []
    current_title: Optional[str] = None
    lines: list[str] = []
    seen: set[str] = set()

    def flush() -> None:
        """Range la section en cours (titre et lignes lues) dans le guide."""
        body = "\n".join(lines).strip()
        if current_title is None and not body:
            return
        heading, slug = split_heading(current_title or INTRO_SECTION_TITLE)
        base, n = slug, 2
        while slug in seen:
            slug = f"{base}-{n}"
            n += 1
        seen.add(slug)
        sections.append(GuideSection(id=slug, title=heading, text=body))

    for raw in text.splitlines():
        line = raw.rstrip()
        if line.startswith("# ") and not sections and current_title is None and not lines:
            title = line[2:].strip() or guide_id
            continue
        if line.startswith("## "):
            flush()
            current_title = line[3:].strip()
            lines = []
            continue
        lines.append(line)
    flush()
    return Guide(id=guide_id, title=title, sections=tuple(sections))


def read_guide(guides_dir: Path, guide_id: str) -> Optional[Guide]:
    """Guide de la liste blanche, ou ``None`` s'il n'y figure pas (ou est illisible).

    L'identifiant n'est jamais joint au chemin tel quel : il doit d'abord figurer dans le
    listage du dossier.
    """
    if guide_id not in whitelisted_guide_ids(guides_dir):
        return None
    path = guides_dir / f"{guide_id}.md"
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        logger.warning("Guide d'auteur illisible : %s", path, exc_info=True)
        return None
    return parse_guide(guide_id, text)


def read_all_guides(guides_dir: Path) -> list[Guide]:
    """Tous les guides de la liste blanche, dans l'ordre de lecture."""
    guides: list[Guide] = []
    for guide_id in whitelisted_guide_ids(guides_dir):
        guide = read_guide(guides_dir, guide_id)
        if guide is not None:
            guides.append(guide)
    return guides


def screen_section(guides_dir: Path, screen: str) -> Optional[tuple[Guide, GuideSection]]:
    """Section du guide « ecrans » qui décrit ``screen`` (``None`` si absente)."""
    anchor = SCREEN_SECTIONS.get(screen)
    if anchor is None:
        return None
    guide = read_guide(guides_dir, SCREENS_GUIDE_ID)
    if guide is None:
        return None
    for section in guide.sections:
        if section.id == anchor:
            return guide, section
    return None
