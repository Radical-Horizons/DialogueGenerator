"""Guides narratifs (Guide des dialogues, Guide de narration) : texte synchronisé et parties envoyées au modèle."""
import logging
import re
from dataclasses import dataclass
from datetime import datetime
from typing import Dict, Iterator, List, Mapping, Optional, Protocol, Tuple

from services.notion_cache import get_notion_cache
from utils.text_folding import comparable_name

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class _GuideSelection:
    """Ce qu'un guide envoie au modèle : des titres de Notion, avec tout ce qu'ils contiennent."""

    label: str
    sent: Tuple[str, ...]
    left_out: Tuple[str, ...] = ()
    """Sous-parties d'un titre envoyé qui ne partent pas."""


# Seulement ce qui sert à écrire une réplique (décision de l'auteur, 2026-12-30) : ni animation, ni son,
# ni caméra, ni « La Prémisse », qui raconte les secrets de l'intrigue à tous les PNJ.
GUIDE_SELECTIONS: Mapping[str, _GuideSelection] = {
    "dialogue_guide": _GuideSelection(
        label="Guide des dialogues",
        sent=("Niveau de langue", "Complexité de langage", "Structure type", "Choix dans les dialogues"),
    ),
    "narrative_guide": _GuideSelection(
        label="Guide de narration",
        sent=("Narration systémique",),
        left_out=("Les caméras",),
    ),
}

#: Rang d'un titre de callout (première ligne en gras) : sous tous les titres « # » de la page.
_CALLOUT_TITLE_LEVEL = 7

_HEADING = re.compile(r"^(#{1,6})\s+(.*)$")
_BOLD_LINE = re.compile(r"^\*\*(.+?)\*\*$")
_CITED_PAGE = re.compile(r"\s*\(cf\.\s*<mention-[^)]*\)")
_SUBPAGE_LINK = re.compile(r"<page\b[^>]*>.*?</page>")
# « <100ms » n'est pas une balise : sans la lettre exigée, tout partait jusqu'au « > » suivant,
# 3 811 caractères du vrai guide. « \<color=…\> » est un exemple que l'auteur montre.
_TAG = re.compile(r"(?<!\\)</?[a-zA-Z][^<>]*>")
_ESCAPED = re.compile(r"\\([^\w\s])")


class _Cache(Protocol):
    """Ce que le service lit du cache Notion."""

    def get(self, key: str, /) -> Optional[Mapping[str, str]]:
        """Entrée du cache, ``None`` si elle n'a jamais été synchronisée."""

    def synced_at(self, key: str, /) -> Optional[str]:
        """Date ISO de la synchronisation, ``None`` si elle n'a jamais eu lieu."""


@dataclass(frozen=True)
class GuideCoverage:
    """Ce que le prompt reçoit d'un guide, montré dans Réglages › Notion."""

    label: str
    synchronized: bool
    sent: List[str]
    missing: List[str]
    """Titres attendus que la page Notion n'a plus : rien ne part à leur place."""


@dataclass(frozen=True)
class _Part:
    """Un titre du guide et le texte qui le suit, jusqu'au titre suivant."""

    level: int
    title: str
    lines: List[str]


class NarrativeGuidesService:
    """Service pour gérer les guides narratifs.
    
    Charge les guides depuis le cache Notion et en tire les parties envoyées dans les prompts.
    """
    
    def __init__(self, cache: Optional[_Cache] = None) -> None:
        """Initialise le service des guides narratifs.
        
        Args:
            cache: Instance de NotionCache. Si None, utilise le singleton.
        """
        # IMPORTANT: ne pas résoudre le singleton au __init__ pour faciliter les tests.
        # Certains tests patchent `get_notion_cache` après l'initialisation du container FastAPI.
        self.cache = cache
        logger.info("NarrativeGuidesService initialisé")
    
    def last_sync(self) -> Optional[str]:
        """Date ISO du guide synchronisé il y a le plus longtemps, None si l'un ne l'a jamais été."""
        cache = get_notion_cache() if self.cache is None else self.cache
        dates = [cache.synced_at(key) for key in ("dialogue_guide", "narrative_guide")]
        known = [date for date in dates if date is not None]
        return min(known, key=datetime.fromisoformat) if len(known) == len(dates) else None

    def load_guides(self) -> Dict[str, str]:
        """Charge les guides depuis le cache.
        
        Returns:
            Dictionnaire avec les guides (dialogue_guide, narrative_guide).
        """
        cache = self.cache
        if cache is None:
            cache = get_notion_cache()

        guides = {name: (cache.get(name) or {}).get("content", "") for name in GUIDE_SELECTIONS}
        logger.info(
            f"Guides chargés: dialogue ({len(guides['dialogue_guide'])} chars), "
            f"narration ({len(guides['narrative_guide'])} chars)"
        )
        
        return guides
    
    def load_for_prompt(self) -> Dict[str, str]:
        """Guides tels que le modèle les lit : les seules parties utiles à l'écriture, sans balises Notion.

        Returns:
            Textes ``dialogue_guide`` et ``narrative_guide``, vides s'ils n'ont pas été synchronisés
            ou n'ont plus aucun des titres attendus.
        """
        texts: Dict[str, str] = {}
        for name, content in self.load_guides().items():
            selection = GUIDE_SELECTIONS[name]
            parts = list(_parts(content))
            missing = _missing_titles(parts, selection)
            if content.strip() and missing:
                logger.warning("%s : titres introuvables, rien n'est envoyé pour %s", selection.label, missing)
            texts[name] = "\n\n".join(_render(part) for part in _selected_parts(parts, selection)).strip()
        return texts

    def coverage(self) -> List[GuideCoverage]:
        """Par guide, les titres envoyés au modèle et ceux que la page Notion n'a plus."""
        report: List[GuideCoverage] = []
        for name, content in self.load_guides().items():
            selection = GUIDE_SELECTIONS[name]
            synchronized = bool(content.strip())
            missing = _missing_titles(list(_parts(content)), selection) if synchronized else []
            report.append(
                GuideCoverage(
                    label=selection.label,
                    synchronized=synchronized,
                    sent=[title for title in selection.sent if synchronized and title not in missing],
                    missing=missing,
                )
            )
        return report


def _parts(content: str) -> Iterator[_Part]:
    """Découpe une page Notion par titre : « # » de la page et première ligne en gras d'un callout."""
    part = _Part(0, "", [])
    opens_callout = False
    for raw_line in content.split("\n"):
        line = raw_line.strip()
        heading = _HEADING.match(line)
        bold = _BOLD_LINE.match(_clean(line).strip()) if opens_callout else None
        if heading or bold:
            yield part
            part = (
                _Part(len(heading.group(1)), _title(heading.group(2)), [])
                if heading
                else _Part(_CALLOUT_TITLE_LEVEL, _title(line), [])
            )
        else:
            part.lines.append(raw_line.removeprefix("\t"))
        opens_callout = line.startswith("<callout") or (opens_callout and not line)
    yield part


def _title(line: str) -> str:
    """Titre sans balise ni gras."""
    return _clean(line).strip().strip("*").strip().rstrip(":").strip()


def _clean(text: str) -> str:
    """Texte sans balise Notion ; une page citée garde son nom, sauf dans un renvoi « (cf. …) »."""
    return _ESCAPED.sub(r"\1", _TAG.sub("", _SUBPAGE_LINK.sub("", _CITED_PAGE.sub("", text))))


def _render(part: _Part) -> str:
    """Partie telle que le modèle la lit : titre « # » ou « ## », puis son texte."""
    body = re.sub(r"\n{3,}", "\n\n", _clean("\n".join(part.lines)))
    body = re.sub(r"(?<=\S) {2,}", " ", body).strip("\n").removesuffix("---").rstrip()
    heading = "#" if part.level < _CALLOUT_TITLE_LEVEL else "##"
    return f"{heading} {part.title}\n{body}".strip()


def _selected_parts(parts: List[_Part], selection: _GuideSelection) -> Iterator[_Part]:
    """Parties envoyées, chacune avec les sous-parties que la sélection n'écarte pas."""
    sent = {comparable_name(title) for title in selection.sent}
    left_out = {comparable_name(title) for title in selection.left_out}
    enclosing: List[Tuple[int, bool]] = []
    for part in parts:
        while enclosing and enclosing[-1][0] >= part.level:
            enclosing.pop()
        title = comparable_name(part.title)
        inherited = bool(enclosing) and enclosing[-1][1]
        kept = title in sent or (inherited and title not in left_out)
        enclosing.append((part.level, kept))
        if kept:
            yield part


def _missing_titles(parts: List[_Part], selection: _GuideSelection) -> List[str]:
    """Titres à envoyer que le guide n'a pas."""
    found = {comparable_name(part.title) for part in parts}
    return [title for title in selection.sent if comparable_name(title) not in found]
