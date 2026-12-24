"""Catalogue des fiches du GDD où cherche la sélection de contexte d'une scène.

Fiches narratives (``ElementRepository``) et pages système (``GddSystemPagesReader``), nettoyées et
indexées une fois par GDD chargé. Une fiche se désigne par son ``notion_page_id`` ; une fiche que
l'auteur refuse n'y paraît jamais.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
import logging
import re
import threading
import time
from typing import Any, Collection, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple
import unicodedata

from services.element_repository import ElementCategory, ElementRepository
from services.gdd_fiches_service import clean_notion_markup, fold_search_text, normalize_id
from services.gdd_loader import GDDLoader
from services.gdd_notion_sync_utils import normalize_notion_id
from services.gdd_relation_resolver import (
    build_notion_page_id_index,
    looks_like_notion_uuid,
    parse_relation_tokens,
)
from services.gdd_system_pages import SYSTEM_PAGE_SPECS, GddSystemPagesReader, SystemPages
from services.gdd_text_search import Bm25Index

logger = logging.getLogger(__name__)

_UUID_HINT_RE = re.compile(r"[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}")

_NARRATIVE_LABELS: Dict[ElementCategory, str] = {
    ElementCategory.CHARACTERS: "Personnages",
    ElementCategory.LOCATIONS: "Lieux",
    ElementCategory.ITEMS: "Objets",
    ElementCategory.SPECIES: "Espèces",
    ElementCategory.COMMUNITIES: "Communautés",
    ElementCategory.QUESTS: "Quêtes",
    ElementCategory.DIALOGUES: "Exemples de dialogues",
    ElementCategory.NARRATIVE_STRUCTURES: "Structures narratives",
    ElementCategory.CHAPTERS: "Chapitres",
    ElementCategory.SCENES: "Scènes",
}
TYPE_LABELS: Dict[str, str] = {
    **{category.value: label for category, label in _NARRATIVE_LABELS.items()},
    **{spec.key: spec.label for spec in SYSTEM_PAGE_SPECS},
}
SYSTEM_TYPES: frozenset[str] = frozenset(spec.key for spec in SYSTEM_PAGE_SPECS)


def fold_key(text: str) -> str:
    """Nom comparable : espaces réduits, sans accents ni casse, apostrophes unifiées."""
    return fold_search_text(unicodedata.normalize("NFC", " ".join(text.split())))


def _type_aliases() -> Dict[str, str]:
    """Écritures admises d'un type (clé, libellé, dossier ou fichier du GDD) → clé."""
    aliases: Dict[str, str] = {}
    for key, label in TYPE_LABELS.items():
        aliases[fold_key(key)] = key
        aliases[fold_key(label)] = key
    for folder, config in GDDLoader.CATEGORIES_CONFIG.items():
        if config["attr"] in TYPE_LABELS:
            aliases[fold_key(folder)] = config["attr"]
    for spec in SYSTEM_PAGE_SPECS:
        aliases[fold_key(spec.stem)] = spec.key
    return aliases


_TYPE_ALIASES = _type_aliases()


def resolve_type(raw: str) -> Optional[str]:
    """Clé de type pour ``characters``, ``Personnages``, ``Flags``, ``Game_Design``… ; sinon ``None``."""
    return _TYPE_ALIASES.get(fold_key(raw))


class UnknownFicheError(ValueError):
    """Référence qui ne désigne aucune fiche visible, ou qui en désigne plusieurs."""


@dataclass(frozen=True)
class GddEntry:
    """Une fiche prête à être lue.

    Attributes:
        id: ``notion_page_id`` canonique (``type:nom`` pour une fiche qui n'en a pas).
        type: Clé de type (``characters``, ``flags``…).
        name: Nom de la fiche.
        fields: Chemin (``Nom``, ``values.X``, ``sections.x``) → texte nettoyé, vides omis.
        relations: Chemin d'une relation → ids Notion cités (texte construit à la lecture).
        aliases: Autres noms repliés (mêmes formes que ``ElementRepository``).
        titles: Chemin d'une section → titre écrit dans Notion.
    """

    id: str
    type: str
    name: str
    fields: Mapping[str, str]
    relations: Mapping[str, Tuple[str, ...]]
    aliases: frozenset[str] = frozenset()
    titles: Mapping[str, str] = field(default_factory=dict)


def _scalar(value: Any) -> str:
    """Valeur de ``values`` en texte."""
    if value is None:
        return ""
    if isinstance(value, list):
        return ", ".join(part for part in (_scalar(v) for v in value) if part)
    return str(value).strip()


def _entry_name(entry_type: str, record: Mapping[str, Any]) -> str:
    """Nom d'une fiche, selon les clés de nom de sa catégorie."""
    keys: Sequence[str] = ("Nom",)
    if entry_type not in SYSTEM_TYPES:
        keys = ElementRepository.NAME_KEYS_MAP[ElementCategory(entry_type)]
    return next((str(record[key]).strip() for key in keys if record.get(key)), "")


def _entry_id(entry_type: str, name: str, record: Mapping[str, Any]) -> str:
    """Id canonique d'une fiche ; repli ``type:nom`` sans id Notion."""
    try:
        return normalize_notion_id(str(record.get("notion_page_id") or ""))
    except ValueError:
        return f"{entry_type}:{name}"


def _build_entry(entry_type: str, name: str, record: Mapping[str, Any], names: Mapping[str, str]) -> GddEntry:
    """Nettoie une fiche : champs non vides, relations à part."""
    fields: Dict[str, str] = {"Nom": name}
    relations: Dict[str, Tuple[str, ...]] = {}
    values = record.get("values")
    for key, raw in (values if isinstance(values, dict) else {}).items():
        text, path = _scalar(raw), f"values.{key}"
        if not text:
            continue
        tokens = parse_relation_tokens(text) if _UUID_HINT_RE.match(text) else []
        if tokens and all(looks_like_notion_uuid(token) for token in tokens):
            relations[path] = tuple(dict.fromkeys(normalize_notion_id(token) for token in tokens))
            fields[path] = ""
        else:
            fields[path] = clean_notion_markup(text, names) if "<" in text else text
    sections, titles = record.get("sections"), record.get("section_titles")
    shown_titles: Dict[str, str] = {}
    for slug, raw in (sections if isinstance(sections, dict) else {}).items():
        text = clean_notion_markup(raw, names) if isinstance(raw, str) else ""
        if not text:
            continue
        path = f"sections.{slug}"
        fields[path] = text
        if isinstance(titles, dict) and titles.get(slug):
            shown_titles[path] = str(titles[slug]).strip()

    folded_name = fold_key(name)
    aliases: List[str] = []
    for alias in fields.get("values.Alias", "").split(","):
        token = fold_key(alias)
        if token:
            aliases += [token, f"{token} {folded_name}", f"{folded_name}, {token}"]
    return GddEntry(
        id=_entry_id(entry_type, name, record),
        type=entry_type,
        name=name,
        fields=fields,
        relations=relations,
        aliases=frozenset(aliases),
        titles=shown_titles,
    )


class _Corpus:
    """Toutes les fiches lisibles et leur index, partagés entre les sélections."""

    def __init__(self, sources: Mapping[str, List[Dict[str, Any]]]) -> None:
        """Nettoie et indexe les fiches, triées par type, nom puis id."""
        records = [r for items in sources.values() for r in items if isinstance(r, dict)]
        names = {normalize_id(k): v for k, v in build_notion_page_id_index(records).items()}
        found: Dict[str, GddEntry] = {}
        for entry_type, items in sources.items():
            for record in items:
                name = _entry_name(entry_type, record) if isinstance(record, dict) else ""
                if name:
                    entry = _build_entry(entry_type, name, record, names)
                    found.setdefault(entry.id, entry)
        order = {entry_type: rank for rank, entry_type in enumerate(sources)}
        ranked = sorted(found.values(), key=lambda e: (order[e.type], fold_key(e.name), e.id))
        self.entries: Dict[str, GddEntry] = {entry.id: entry for entry in ranked}
        self.name_counts = Counter((e.type, e.name) for e in ranked)
        self.index = Bm25Index((e.id, e.name, self._indexed_text(e)) for e in ranked)

    def _indexed_text(self, entry: GddEntry) -> str:
        """Texte cherché d'une fiche : champs et noms des fiches liées."""
        linked = (
            self.entries[target].name
            for targets in entry.relations.values()
            for target in targets
            if target in self.entries
        )
        return "\n".join([*entry.fields.values(), *linked])


_corpus_lock = threading.Lock()
_corpus_cache: Optional[Tuple[Dict[str, List[Dict[str, Any]]], _Corpus]] = None


def _load_corpus(repository: ElementRepository, pages: SystemPages) -> _Corpus:
    """Corpus des sources données ; reconstruit seulement si une liste du GDD a été rechargée.

    Les sources du dernier corpus sont gardées et comparées par identité : un rechargement du
    GDD ou d'une page système produit de nouvelles listes.
    """
    global _corpus_cache
    sources = {category.value: repository.get_all(category) for category in _NARRATIVE_LABELS}
    sources.update({spec.key: pages.get(spec.key, []) for spec in SYSTEM_PAGE_SPECS})
    with _corpus_lock:
        if _corpus_cache is not None:
            known, corpus = _corpus_cache
            if all(known[key] is items or not (known[key] or items) for key, items in sources.items()):
                return corpus
        started = time.perf_counter()
        corpus = _Corpus(sources)
        _corpus_cache = (sources, corpus)
        logger.info(
            "Corpus de sélection du contexte : %s fiches en %.1f s",
            len(corpus.entries), time.perf_counter() - started,
        )
        return corpus


class GddCatalog:
    """Fiches du GDD vues par une recherche : celles que l'auteur refuse en sont absentes."""

    def __init__(
        self,
        element_repository: ElementRepository,
        system_pages: Optional[GddSystemPagesReader] = None,
        *,
        exclude: Iterable[str] = (),
    ) -> None:
        """Ouvre le catalogue, indexé une seule fois par GDD chargé.

        Args:
            element_repository: Fiches narratives.
            system_pages: Lecteur des pages système ; ``None`` = aucune page système.
            exclude: Noms, alias ou ids que l'auteur refuse.
        """
        self._corpus = _load_corpus(element_repository, system_pages.load() if system_pages else {})
        excluded: set[str] = set()
        self.unknown_exclusions: List[str] = []
        for ref in exclude:
            matches = self._matches(ref, self._corpus.entries.values())
            excluded.update(entry.id for entry in matches)
            if not matches:
                self.unknown_exclusions.append(ref)
        self.entries: Dict[str, GddEntry] = {
            entry_id: entry for entry_id, entry in self._corpus.entries.items() if entry_id not in excluded
        }

    def search(self, query: str, allowed: Collection[str]) -> List[str]:
        """Ids de ``allowed`` qui contiennent un mot de ``query``, du plus proche au moins proche."""
        return [entry_id for entry_id, _ in self._corpus.index.search(query, allowed)]

    def resolve(self, ref: str) -> GddEntry:
        """Fiche désignée par un id ou un nom.

        Raises:
            UnknownFicheError: Fiche inconnue (ou exclue), ou nom porté par plusieurs fiches.
        """
        matches = self._matches(ref, self.entries.values())
        if len(matches) != 1:
            raise UnknownFicheError(f"{len(matches)} fiche(s) pour : {ref[:80]}")
        return matches[0]

    def find(self, entry_type: str, ref: str) -> List[GddEntry]:
        """Fiches non exclues d'un type que l'auteur désigne par un nom, un alias ou un id (homonymes compris)."""
        return [entry for entry in self._designated(entry_type, ref) if entry.id in self.entries]

    def is_excluded(self, entry_type: str, ref: str) -> bool:
        """Vrai si ``ref`` désigne des fiches de ce type et que l'auteur les a toutes exclues."""
        designated = self._designated(entry_type, ref)
        return bool(designated) and all(entry.id not in self.entries for entry in designated)

    def selection_key(self, entry: GddEntry) -> str:
        """Clé d'une fiche dans la sélection : son nom, ou son id s'il a un homonyme du même type."""
        return entry.name if self._corpus.name_counts[(entry.type, entry.name)] == 1 else entry.id

    def _designated(self, entry_type: str, ref: str) -> List[GddEntry]:
        """Fiches d'un type désignées par ``ref``, exclues comprises."""
        return self._matches(ref, (e for e in self._corpus.entries.values() if e.type == entry_type))

    @staticmethod
    def _matches(ref: str, entries: Iterable[GddEntry]) -> List[GddEntry]:
        """Fiches désignées par ``ref`` : id, sinon nom exact, sinon alias."""
        ref = ref.strip()
        candidates = list(entries)
        entry_id = normalize_notion_id(ref) if looks_like_notion_uuid(ref) else ref
        by_id = [e for e in candidates if e.id == entry_id]
        folded = fold_key(ref)
        if by_id or not folded:
            return by_id
        by_name = [e for e in candidates if fold_key(e.name) == folded]
        return by_name or [e for e in candidates if folded in e.aliases]
