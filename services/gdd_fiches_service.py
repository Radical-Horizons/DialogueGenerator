"""Écran « Fiches du GDD » (story 20.25, lot B) : lecture seule des cinq catégories du board.

Liste par catégorie, détail d'une fiche (faits résolus, sections) et index d'usage : les
scènes dont la fiche de scène cite la fiche en PNJ, PJ, lieu ou fiche liée. Rien n'est
écrit ici ; la seule écriture du GDD reste ``sync-entity``.
"""
from __future__ import annotations

from dataclasses import dataclass, field
import json
import logging
from pathlib import Path
import re
import threading
import unicodedata
from typing import Any, Callable, Iterable, Mapping

from services.document_persistence_service import scene_sheet_path
from services.gdd_notion_sync_dates import SYNC_DATES_FILE, SyncDates, read_sync_dates, synced_at
from utils.text_folding import fold_search_text
from services.unity_dialogue_search_fields import count_replies, extract_explicit_title

logger = logging.getLogger(__name__)

_UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}$")
_DIGITS_RE = re.compile(r"^\d+$")
_MENTION_RE = re.compile(r'<mention-page\s+url="[^"]*?([0-9a-fA-F]{32}|[0-9a-fA-F-]{36})[^"]*"\s*/?>(?:(.*?)</mention-page>)?', re.S)
_DROPPED_BLOCK_RE = re.compile(
    r"<(pdf|file|embed|database|image|video|audio|colgroup)\b[^>]*?(?:/>|>.*?</\1>)", re.S
)
_DROPPED_EMPTY_RE = re.compile(r"<(pdf|file|embed|database|image|video|audio|empty-block|col)\b[^>]*/?>")
_CELL_GAP_RE = re.compile(r"</td>\s*<td\b[^>]*>")
_IMAGE_MD_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_BR_RE = re.compile(r"<br\s*/?>")
_TAG_RE = re.compile(r"</?[a-zA-Z][a-zA-Z0-9_-]*(?:\s[^>]*)?/?>")


@dataclass(frozen=True)
class FactSpec:
    """Un fait affiché en tête de fiche.

    Attributes:
        label: Libellé capitale du board (``ESPÈCE``).
        keys: Clés de ``values`` lues dans l'ordre (plusieurs : valeurs concaténées).
        relation: Vrai si les valeurs sont des ids Notion à résoudre en noms.
        nuees: Vrai si un nombre seul s'affiche « N Nuées ».
    """

    label: str
    keys: tuple[str, ...]
    relation: bool = False
    nuees: bool = False


@dataclass(frozen=True)
class FicheCategory:
    """Une catégorie de l'écran, dans l'ordre du board."""

    key: str
    label: str
    singular: str
    category_file: str
    context_key: str
    facts: tuple[FactSpec, ...] = field(default_factory=tuple)


FICHE_CATEGORIES: tuple[FicheCategory, ...] = (
    FicheCategory(
        key="personnages",
        label="Personnages",
        singular="Personnage",
        category_file="Personnages.json",
        context_key="characters",
        facts=(
            FactSpec("ESPÈCE", ("Espèce",), relation=True),
            FactSpec("OCCUPATION", ("Occupation",)),
            FactSpec("ÂGE", ("Âge ou Nuées depuis la naissance",), nuees=True),
            FactSpec("PRONOMS", ("Pronoms (pour dialogues)",)),
            FactSpec("COMMUNAUTÉS", ("Communautés",), relation=True),
            FactSpec("LIEUX DE VIE", ("Lieux de vie",), relation=True),
        ),
    ),
    FicheCategory(
        key="lieux",
        label="Lieux",
        singular="Lieu",
        category_file="Lieux.json",
        context_key="locations",
        facts=(
            FactSpec("TYPE", ("Type",)),
            FactSpec("RÔLE", ("Rôle",)),
            FactSpec("TAILLE", ("Taille",)),
            FactSpec("COMMUNAUTÉS PRÉSENTES", ("Communautés présentes",), relation=True),
            FactSpec("ESPÈCES PRÉSENTES", ("Espèces présentes",), relation=True),
        ),
    ),
    FicheCategory(
        key="objets",
        label="Objets",
        singular="Objet",
        category_file="Objets.json",
        context_key="items",
        facts=(
            FactSpec("TYPE", ("Type",)),
            FactSpec("TAILLE", ("Taille",)),
            FactSpec(
                "CRÉÉ PAR",
                ("Créé par (personne)", "Créé par (communauté)"),
                relation=True,
            ),
            FactSpec("LIEUX DE PRÉSENCE", ("Lieux de présence",), relation=True),
        ),
    ),
    FicheCategory(
        key="especes",
        label="Espèces",
        singular="Espèce",
        category_file="Espèces.json",
        context_key="species",
        facts=(
            FactSpec("TYPE", ("Type",)),
            FactSpec("RÈGNE", ("Règne (ou classe)",), relation=True),
            FactSpec("ESPÉRANCE DE VIE", ("Espérance de vie",), nuees=True),
        ),
    ),
    FicheCategory(
        key="communautes",
        label="Communautés",
        singular="Communauté",
        category_file="Communautés.json",
        context_key="communities",
        facts=(
            FactSpec("TYPE", ("Type",)),
            FactSpec("CLASSE SOCIALE", ("Classe sociale",)),
            FactSpec("LIEUX DE VIE", ("Lieux de vie",), relation=True),
            FactSpec("LANGUES", ("Langues",), relation=True),
        ),
    ),
)

CATEGORIES_BY_KEY: dict[str, FicheCategory] = {c.key: c for c in FICHE_CATEGORIES}
_CATEGORY_BY_CONTEXT_KEY: dict[str, str] = {c.context_key: c.key for c in FICHE_CATEGORIES}

ROLE_NPC = "PNJ"
ROLE_PC = "PJ"
ROLE_PLACE = "LIEU"
ROLE_LINKED = "FICHE LIÉE"
_ROLE_RANK = {ROLE_NPC: 0, ROLE_PC: 1, ROLE_PLACE: 2, ROLE_LINKED: 3}


@dataclass(frozen=True)
class SceneUse:
    """Une scène qui utilise une fiche."""

    scene_id: str
    title: str
    role: str
    reply_count: int


@dataclass(frozen=True)
class _SceneRef:
    """Une fiche citée par une fiche de scène."""

    category: str
    entry_id: str | None
    name: str
    role: str


@dataclass
class _Fiche:
    """Fiche lue sur disque, sans ses sections : ``read_full`` relit le fichier entier."""

    category: FicheCategory
    record: Mapping[str, Any]
    path: Path

    def read_full(self) -> Mapping[str, Any]:
        """Fiche entière ; vide si le fichier a disparu ou n'est plus lisible."""
        record = _read_json_or_none(self.path)
        return record if isinstance(record, dict) else {}

    @property
    def id(self) -> str:
        """``notion_page_id`` de la fiche."""
        return str(self.record.get("notion_page_id") or "")

    @property
    def name(self) -> str:
        """``Nom`` de la fiche."""
        return str(self.record.get("Nom") or "").strip()

    @property
    def values(self) -> Mapping[str, Any]:
        """Propriétés Notion de la fiche."""
        values = self.record.get("values")
        return values if isinstance(values, dict) else {}


def normalize_id(value: str | None) -> str:
    """Id Notion comparable : sans tirets, en minuscules."""
    return (value or "").replace("-", "").strip().lower()


def normalize_name(value: str | None) -> str:
    """Nom comparable : NFC, casse ignorée, apostrophes typographiques unifiées."""
    text = unicodedata.normalize("NFC", value or "").replace("’", "'").replace("‘", "'")
    return " ".join(text.split()).casefold()


def _text(value: Any) -> str:
    """Valeur scalaire de ``values`` en texte (vide si absente)."""
    if value is None:
        return ""
    if isinstance(value, list):
        return ", ".join(_text(v) for v in value if _text(v))
    return str(value).strip()


def _relation_tokens(value: Any) -> list[str]:
    """Découpe une valeur de relation Notion (``"id, id"``, ``"id; id; "`` ou liste)."""
    if value is None:
        return []
    raw = value if isinstance(value, list) else re.split(r"[;,]", str(value))
    tokens: list[str] = []
    for item in raw:
        token = str(item).strip()
        if token and token not in tokens:
            tokens.append(token)
    return tokens


def _read_json(path: Path) -> Any:
    """Lit un JSON ; ``None`` si son contenu est abîmé (journalisé).

    Raises:
        OSError: Fichier impossible à ouvrir ; l'échec peut n'être que passager.
    """
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        logger.warning("JSON illisible ignoré : %s", path, exc_info=True)
        return None


class _OpenFailures:
    """Ouvertures refusées depuis le démarrage.

    Un index construit pendant que ce nombre a bougé est incomplet : il sert une fois, sans être
    gardé, sinon une fiche tenue un instant par un autre processus y manquerait jusqu'à la
    prochaine modification du GDD.
    """

    def __init__(self) -> None:
        """Part de zéro."""
        self.count = 0

    def note(self, path: Path) -> None:
        """Compte et journalise un fichier impossible à ouvrir."""
        self.count += 1
        logger.warning("Fichier impossible à ouvrir, ignoré : %s", path, exc_info=True)


_OPEN_FAILURES = _OpenFailures()


def _read_json_or_none(path: Path) -> Any:
    """Comme ``_read_json``, ``None`` aussi pour un fichier impossible à ouvrir."""
    try:
        return _read_json(path)
    except OSError:
        _OPEN_FAILURES.note(path)
        return None


class _ParsedFiles:
    """Ce que la liste retient de chaque fichier, relu quand sa date ou sa taille change.

    Sans verrou : deux lectures simultanées d'un même fichier donnent la même valeur.
    """

    def __init__(self) -> None:
        """Initialise un cache vide."""
        self._entries: dict[Path, tuple[tuple[int, int], Any]] = {}

    def get(self, path: Path, parse: Callable[[Path], Any]) -> Any:
        """Valeur de ``parse(path)`` ; ``None`` si le fichier est absent ou impossible à ouvrir.

        Une ouverture refusée n'est pas gardée : un fichier tenu un instant par un autre processus
        resterait introuvable jusqu'à sa prochaine modification.
        """
        try:
            stat = path.stat()
            stamp = (stat.st_mtime_ns, stat.st_size)
            cached = self._entries.get(path)
            if cached and cached[0] == stamp:
                return cached[1]
            value = parse(path)
        except FileNotFoundError:
            return None
        except OSError:
            _OPEN_FAILURES.note(path)
            return None
        self._entries[path] = (stamp, value)
        return value


_PARSED = _ParsedFiles()


def _read_fiche_head(path: Path) -> dict[str, Any] | None:
    """Nom, id et propriétés d'une fiche ; ``None`` si elle est illisible ou sans id Notion.

    Les sections font l'essentiel du poids du GDD : elles ne restent pas en mémoire.
    """
    record = _read_json(path)
    if not (isinstance(record, dict) and record.get("Nom") and record.get("notion_page_id")):
        return None
    return {key: record.get(key) for key in ("Nom", "notion_page_id", "values")}


def _read_scene_head(path: Path) -> tuple[str, int]:
    """Titre et nombre de répliques d'une scène."""
    document = _read_json(path)
    return _scene_title(document, path.stem), count_replies(_document_nodes(document))


def _read_scene_refs(sheet_path: Path) -> list[_SceneRef]:
    """Fiches citées par une fiche de scène, avec leur rôle ; vide si elle est illisible."""
    sheet = _read_json(sheet_path)
    return _scene_refs(sheet) if isinstance(sheet, dict) else []


def _scene_refs(sheet: Mapping[str, Any]) -> list[_SceneRef]:
    """Fiches citées par le contenu d'une fiche de scène, avec leur rôle."""
    refs: list[_SceneRef] = []

    def add(raw: Any, category: str, role: str) -> None:
        if not isinstance(raw, dict):
            return
        name = raw.get("name")
        entry_id = raw.get("entryId")
        refs.append(
            _SceneRef(
                category=category,
                entry_id=entry_id if isinstance(entry_id, str) and entry_id.strip() else None,
                name=name if isinstance(name, str) else "",
                role=role,
            )
        )

    npcs = sheet.get("npcs")
    for npc in npcs if isinstance(npcs, list) else []:
        add(npc, "personnages", ROLE_NPC)
    add(sheet.get("pc"), "personnages", ROLE_PC)
    add(sheet.get("place"), "lieux", ROLE_PLACE)
    linked = sheet.get("linkedEntries")
    for entry in linked if isinstance(linked, list) else []:
        if isinstance(entry, dict):
            category = _CATEGORY_BY_CONTEXT_KEY.get(str(entry.get("category") or ""))
            if category:
                add(entry, category, ROLE_LINKED)
    return refs


def _scene_title(document: Any, document_id: str) -> str:
    """Titre de la scène : ``title`` du document, sinon le nom du dialogue mis en forme."""
    explicit = extract_explicit_title(document)
    if explicit:
        return explicit
    formatted = document_id.replace("_", " ")
    return formatted[:1].upper() + formatted[1:]


def _document_nodes(document: Any) -> list[Any]:
    """Nœuds d'un document (liste nue ou ``{nodes}``)."""
    if isinstance(document, list):
        return document
    if isinstance(document, dict) and isinstance(document.get("nodes"), list):
        return document["nodes"]
    return []


def clean_notion_markup(text: str, names: Mapping[str, str]) -> str:
    """Texte lisible d'une section Notion : mentions résolues, pièces jointes retirées.

    Le markdown Notion porte des balises (``<mention-page>``, ``<pdf>``, tableaux…). Une
    mention devient le nom de la fiche citée (rien si elle est inconnue), un tableau une
    ligne par rangée, les intégrations (PDF, base, embed) disparaissent.
    """

    def mention(match: re.Match[str]) -> str:
        inner = (match.group(2) or "").strip()
        return names.get(normalize_id(match.group(1)), inner)

    cleaned = _MENTION_RE.sub(mention, text)
    cleaned = _DROPPED_BLOCK_RE.sub("", cleaned)
    cleaned = _DROPPED_EMPTY_RE.sub("", cleaned)
    cleaned = _IMAGE_MD_RE.sub("", cleaned)
    cleaned = _CELL_GAP_RE.sub(" · ", cleaned)
    cleaned = _BR_RE.sub("\n", cleaned)
    cleaned = _TAG_RE.sub("", cleaned)
    lines = [line.rstrip() for line in cleaned.split("\n")]
    return "\n".join(line for line in lines if line.strip()).strip()


class _NameIndexCache:
    """Index id Notion → nom de tout le GDD sur disque, recalculé si un fichier change."""

    def __init__(self) -> None:
        """Initialise un cache vide."""
        self._lock = threading.Lock()
        self._entries: dict[Path, tuple[tuple[tuple[str, int, int], ...], dict[str, str]]] = {}

    @staticmethod
    def _files(root: Path) -> list[Path]:
        """Monolithes à la racine et fiches des dossiers de shards (un niveau)."""
        files: list[Path] = []
        for child in sorted(root.iterdir()):
            if child.is_file() and child.suffix.lower() == ".json":
                files.append(child)
            elif child.is_dir() and not child.name.startswith("."):
                files.extend(sorted(p for p in child.glob("*.json") if p.is_file()))
        return files

    def get(self, root: Path) -> dict[str, str]:
        """Retourne l'index pour ``root`` (vide si le dossier n'existe pas)."""
        if not root.is_dir():
            return {}
        files = self._files(root)
        fingerprint = _gdd_fingerprint(files)
        with self._lock:
            cached = self._entries.get(root)
            if cached and cached[0] == fingerprint:
                return cached[1]
        failures = _OPEN_FAILURES.count
        index: dict[str, str] = {}
        for path in files:
            payload = _read_json_or_none(path)
            records: Iterable[Any]
            if isinstance(payload, list):
                records = payload
            elif isinstance(payload, dict):
                records = [payload]
            else:
                continue
            for record in records:
                if not isinstance(record, dict):
                    continue
                page_id = normalize_id(str(record.get("notion_page_id") or ""))
                name = str(record.get("Nom") or "").strip()
                if page_id and name:
                    index.setdefault(page_id, name)
        if _OPEN_FAILURES.count == failures:
            with self._lock:
                self._entries[root] = (fingerprint, index)
        return index


_NAME_INDEX = _NameIndexCache()


def _gdd_fingerprint(files: list[Path]) -> tuple[tuple[str, int, int], ...]:
    """Empreinte (chemin, mtime, taille) d'une liste de fichiers.

    Un fichier supprimé entre le listage et le ``stat`` (sync en cours) est ignoré.
    """
    entries: list[tuple[str, int, int]] = []
    for path in files:
        try:
            stat = path.stat()
        except OSError:
            continue
        entries.append((str(path), stat.st_mtime_ns, stat.st_size))
    return tuple(entries)


_EXCERPT_BEFORE = 34
_EXCERPT_AFTER = 70


def search_excerpt(text: str, folded: str, query: str) -> str:
    """Extrait d'une ligne centré sur la première occurrence de ``query`` (déjà repliée)."""
    index = folded.find(query)
    if index < 0:
        return text
    start = max(0, index - _EXCERPT_BEFORE)
    if start > 0:
        space = text.find(" ", start)
        if 0 < space < index:
            start = space + 1
    end = min(len(text), index + len(query) + _EXCERPT_AFTER)
    return ("…" if start > 0 else "") + text[start:end] + ("…" if end < len(text) else "")


def question_words(question: str) -> list[str]:
    """Mots porteurs d'une question, repliés : 4 lettres ou plus, hors mots vides, sans doublon."""
    folded = fold_search_text(" ".join(question.split()))
    return [
        word
        for word in dict.fromkeys(_WORD_RE.findall(folded))
        if len(word) >= 4 and word not in _QUESTION_STOPWORDS
    ]


@dataclass(frozen=True)
class _SearchDoc:
    """Une fiche prête pour la recherche plein texte."""

    category: FicheCategory
    id: str
    name: str
    epithet: str
    subtitle: str
    body: str
    folded_name: str
    folded_epithet: str
    folded_body: str


class _SearchCorpusCache:
    """Corpus de recherche des cinq catégories, recalculé si un fichier du GDD change."""

    def __init__(self) -> None:
        """Initialise un cache vide."""
        self._lock = threading.Lock()
        self._entries: dict[Path, tuple[tuple[tuple[str, int, int], ...], list[_SearchDoc]]] = {}

    def get(self, root: Path, build: Callable[[], list[_SearchDoc]]) -> list[_SearchDoc]:
        """Corpus de ``root`` ; ``build`` n'est appelé que si l'empreinte a changé."""
        if not root.is_dir():
            return []
        fingerprint = _gdd_fingerprint(_NameIndexCache._files(root))
        with self._lock:
            cached = self._entries.get(root)
            if cached and cached[0] == fingerprint:
                return cached[1]
        failures = _OPEN_FAILURES.count
        corpus = build()
        if _OPEN_FAILURES.count == failures:
            with self._lock:
                self._entries[root] = (fingerprint, corpus)
        return corpus


_SEARCH_CORPUS = _SearchCorpusCache()
# Marques markdown sans texte (gras, code, titre, puce) : un extrait d'une ligne s'en passe.
_MARKDOWN_MARK_RE = re.compile(r"\*\*|__|`|^\s*(?:#+|[-*]|\d+\.)\s+")
_SEARCH_SKIPPED_VALUES = frozenset({"Nom", "Épithète", "Dernière modification", "État"})
# Mots d'une question (repliée) ; une apostrophe sépare (« l'arche » → « l », « arche »).
_WORD_RE = re.compile(r"[^\W_]+")
# Un mot de la question trouvé dans le nom ou l'épithète vaut autant de mentions dans le corps.
_NAME_WORD_WEIGHT = 25
# Mots de 4 lettres ou plus qui ne désignent aucune fiche (forme repliée, sans accents).
_QUESTION_STOPWORDS = frozenset(
    """
    alors aussi autre autres avant avec avoir bien cela celle celles cette ceux chez chose
    choses comme comment dans depuis dire dont donc elle elles encore entre etait etre faire
    fait font leur leurs mais meme moins nous notre parle parler peut peux plus pour pourquoi
    quand quel quelle quelles quels quelque quelques quoi sait sais savoir sans sera serait
    sont sous tous tout toute toutes tres vers votre vous connait connaitre existe explique
    expliquer raconte decris decrire fiche fiches parmi selon chaque dois doit sujet
    """.split()
)


class GddFichesService:
    """Lecture des fiches des cinq catégories et de leur usage dans les scènes."""

    def __init__(
        self,
        gdd_root: Path,
        dialogues_dir: Path | None,
        can_list: Callable[[str, Path], bool],
    ) -> None:
        """Prépare le service pour une requête.

        Args:
            gdd_root: Dossier ``data/GDD_categories``.
            dialogues_dir: Dossier des dialogues (``None`` si non configuré : aucun usage).
            can_list: Droit de l'utilisateur à lister un dialogue (id, chemin).
        """
        self._root = gdd_root
        self._dialogues_dir = dialogues_dir
        self._can_list = can_list

    def _load(self, category: FicheCategory) -> list[_Fiche]:
        """Fiches d'une catégorie (dossier de shards) ; fichiers illisibles ignorés."""
        folder = self._root / category.key
        if not folder.is_dir():
            return []
        fiches: list[_Fiche] = []
        for path in sorted(p for p in folder.glob("*.json") if p.is_file()):
            head = _PARSED.get(path, _read_fiche_head)
            if head:
                fiches.append(_Fiche(category=category, record=head, path=path))
        return fiches

    def usage_index(self, fiches: Iterable[_Fiche]) -> dict[str, list[SceneUse]]:
        """Scènes qui utilisent chaque fiche, clé = id normalisé.

        Une scène cite une fiche par ``entryId`` ; à défaut (ou id inconnu), par nom dans la
        même catégorie. Seuls les dialogues listables par l'utilisateur comptent.
        """
        by_id: dict[str, _Fiche] = {}
        by_name: dict[tuple[str, str], _Fiche] = {}
        for fiche in fiches:
            by_id[normalize_id(fiche.id)] = fiche
            by_name.setdefault((fiche.category.key, normalize_name(fiche.name)), fiche)

        uses: dict[str, dict[str, SceneUse]] = {}
        directory = self._dialogues_dir
        if directory is None or not directory.is_dir():
            return {}
        for path in sorted(directory.glob("*.json")):
            if path.name.endswith(".layout.json") or path.name.endswith(".json.json"):
                continue
            document_id = path.stem
            refs = _PARSED.get(scene_sheet_path(directory, document_id), _read_scene_refs)
            if not refs:
                continue
            try:
                if not self._can_list(document_id, path):
                    continue
            except (OSError, ValueError):
                logger.warning("Droit de lecture illisible pour %s", document_id, exc_info=True)
                continue
            scene = _PARSED.get(path, _read_scene_head)
            if scene is None:
                continue
            title, replies = scene
            for ref in refs:
                used = by_id.get(normalize_id(ref.entry_id)) if ref.entry_id else None
                if used is None or used.category.key != ref.category:
                    used = by_name.get((ref.category, normalize_name(ref.name)))
                if used is None:
                    continue
                key = normalize_id(used.id)
                per_scene = uses.setdefault(key, {})
                current = per_scene.get(document_id)
                if current is None or _ROLE_RANK[ref.role] < _ROLE_RANK[current.role]:
                    per_scene[document_id] = SceneUse(document_id, title, ref.role, replies)
        return {
            key: sorted(per_scene.values(), key=lambda use: normalize_name(use.title))
            for key, per_scene in uses.items()
        }

    def _sync_dates(self) -> SyncDates:
        """Dates posées par la synchro, vides si elle n'en a encore écrit aucune."""
        return _PARSED.get(self._root / SYNC_DATES_FILE, read_sync_dates) or {}

    @staticmethod
    def _summary(fiche: _Fiche, uses: list[SceneUse], dates: SyncDates) -> dict[str, Any]:
        """Résumé d'une fiche pour la liste."""
        values = fiche.values
        return {
            "id": fiche.id,
            "name": fiche.name,
            "type": _text(values.get("Type")),
            "epithet": _text(values.get("Épithète")),
            "occupation": _text(values.get("Occupation")),
            "notion_state": _text(values.get("État")),
            "notion_modified_at": _text(values.get("Dernière modification")) or None,
            "synced_at": synced_at(dates, fiche.category.key, fiche.id),
            "uses": [use.__dict__ for use in uses],
        }

    def list_fiches(self) -> dict[str, Any]:
        """Catégories du board, leurs fiches et l'usage de chacune."""
        loaded = [(category, self._load(category)) for category in FICHE_CATEGORIES]
        usage = self.usage_index(f for _, fiches in loaded for f in fiches)
        dates = self._sync_dates()
        categories = [
            {
                "key": category.key,
                "label": category.label,
                "singular": category.singular,
                "category_file": category.category_file,
                "count": len(fiches),
                "fiches": [
                    self._summary(f, usage.get(normalize_id(f.id), []), dates) for f in fiches
                ],
            }
            for category, fiches in loaded
        ]
        return {"total": sum(c["count"] for c in categories), "categories": categories}

    def _facts(self, fiche: _Fiche) -> list[dict[str, str]]:
        """Faits de la catégorie, relations résolues ; ids inconnus et champs vides omis."""
        names = _NAME_INDEX.get(self._root)
        facts: list[dict[str, str]] = []
        for spec in fiche.category.facts:
            parts: list[str] = []
            for key in spec.keys:
                raw = fiche.values.get(key)
                if spec.relation:
                    for token in _relation_tokens(raw):
                        if _UUID_RE.match(token):
                            resolved = names.get(normalize_id(token))
                            if resolved and resolved not in parts:
                                parts.append(resolved)
                        elif token not in parts:
                            parts.append(token)
                else:
                    text = _text(raw)
                    if text:
                        parts.append(f"{text} Nuées" if spec.nuees and _DIGITS_RE.match(text) else text)
            if parts:
                facts.append({"label": spec.label, "value": ", ".join(parts)})
        return facts

    def _sections(
        self, record: Mapping[str, Any], names: Mapping[str, str] | None = None
    ) -> list[dict[str, str]]:
        """Sections dans l'ordre de ``section_titles``, nettoyées ; vides omises.

        ``names`` : index id → nom déjà lu (sinon relu, empreinte comprise).
        """
        titles = record.get("section_titles")
        sections = record.get("sections")
        if not isinstance(titles, dict) or not isinstance(sections, dict):
            return []
        if names is None:
            names = _NAME_INDEX.get(self._root)
        out: list[dict[str, str]] = []
        for key, title in titles.items():
            raw = sections.get(key)
            text = clean_notion_markup(raw, names) if isinstance(raw, str) else ""
            if text:
                out.append({"title": str(title), "text": text})
        return out

    def _search_doc(self, fiche: _Fiche, names: Mapping[str, str]) -> _SearchDoc:
        """Nom, épithète et tout le texte de la fiche (valeurs et sections), sur une ligne."""
        values = fiche.values
        parts: list[str] = []
        for key, raw in values.items():
            if key in _SEARCH_SKIPPED_VALUES:
                continue
            tokens = _relation_tokens(raw)
            # Une relation n'est qu'une liste d'ids Notion : rien à chercher dedans.
            if tokens and all(_UUID_RE.match(t) for t in tokens):
                continue
            text = _text(raw)
            if text:
                parts.append(text)
        for section in self._sections(fiche.read_full(), names):
            parts.extend(_MARKDOWN_MARK_RE.sub("", line) for line in section["text"].split("\n"))
        body = " ".join(" ".join(parts).split())
        epithet = " ".join(_text(values.get("Épithète")).split())
        subtitle = epithet or _text(values.get("Occupation")) or _text(values.get("Type"))
        return _SearchDoc(
            category=fiche.category,
            id=fiche.id,
            name=fiche.name,
            epithet=epithet,
            subtitle=subtitle,
            body=body,
            folded_name=fold_search_text(fiche.name),
            folded_epithet=fold_search_text(epithet),
            folded_body=fold_search_text(body),
        )

    def _search_corpus(self) -> list[_SearchDoc]:
        """Corpus mis en cache par empreinte des fichiers du GDD."""

        def build() -> list[_SearchDoc]:
            names = _NAME_INDEX.get(self._root)
            return [self._search_doc(f, names) for c in FICHE_CATEGORIES for f in self._load(c)]

        return _SEARCH_CORPUS.get(self._root, build)

    def search(self, query: str, limit: int) -> dict[str, Any]:
        """Fiches dont le nom, l'épithète ou le texte contient ``query`` (sans accents ni casse).

        Les fiches dont le nom contient ``query`` passent en tête (choix de l'auteur,
        2026-12-04 : une fiche « Grish » ne doit pas être devancée par celles qui la citent),
        puis tri par nombre d'occurrences et par nom. ``total`` compte toutes les fiches
        trouvées ; ``results`` n'en garde que ``limit``.
        """
        folded_query = fold_search_text(" ".join(query.split()))
        if len(folded_query) < 2:
            return {"query": query, "total": 0, "results": []}
        hits: list[tuple[bool, int, _SearchDoc]] = []
        for doc in self._search_corpus():
            count = (
                doc.folded_name.count(folded_query)
                + doc.folded_epithet.count(folded_query)
                + doc.folded_body.count(folded_query)
            )
            if count:
                hits.append((folded_query in doc.folded_name, count, doc))
        hits.sort(key=lambda item: (not item[0], -item[1], normalize_name(item[2].name)))
        results: list[dict[str, Any]] = []
        for in_name, count, doc in hits[:limit]:
            if in_name:
                excerpt = doc.subtitle
            elif folded_query in doc.folded_epithet:
                excerpt = doc.epithet
            else:
                excerpt = search_excerpt(doc.body, doc.folded_body, folded_query)
            results.append(
                {
                    "id": doc.id,
                    "category": doc.category.key,
                    "category_label": doc.category.label,
                    "name": doc.name,
                    "excerpt": excerpt,
                    "hits": count,
                    "in_name": in_name,
                }
            )
        return {"query": query, "total": len(hits), "results": results}

    def find_for_question(self, question: str, limit: int) -> list[dict[str, Any]]:
        """Fiches qu'une question en langue naturelle désigne (sujet ``gdd_query``, story 20.22).

        ``search`` cherche la chaîne entière : inutilisable sur une question. Ici, d'abord les
        fiches dont le nom entier (replié) figure dans la question, puis celles qui contiennent
        ses mots de 4 lettres ou plus hors mots vides, au nombre d'occurrences (un mot présent
        dans le nom ou l'épithète pèse plus que dans le corps). Sans mot exploitable : rien.

        Returns:
            Au plus ``limit`` fiches ``{id, category, category_label, name, context_key}``.
        """
        folded = fold_search_text(" ".join(question.split()))
        padded = f" {' '.join(_WORD_RE.findall(folded))} "
        words = question_words(question)
        hits: list[tuple[bool, int, _SearchDoc]] = []
        for doc in self._search_corpus():
            name_words = " ".join(_WORD_RE.findall(doc.folded_name))
            in_question = len(name_words) >= 3 and f" {name_words} " in padded
            score = 0
            for word in words:
                score += _NAME_WORD_WEIGHT * (doc.folded_name.count(word) + doc.folded_epithet.count(word))
                score += doc.folded_body.count(word)
            if in_question or score:
                hits.append((in_question, score, doc))
        hits.sort(key=lambda item: (not item[0], -item[1], normalize_name(item[2].name)))
        return [
            {
                "id": doc.id,
                "category": doc.category.key,
                "category_label": doc.category.label,
                "name": doc.name,
                "context_key": doc.category.context_key,
            }
            for _, _, doc in hits[: max(0, limit)]
        ]

    def fiche_extracts(self, refs: Iterable[tuple[str, str]]) -> dict[tuple[str, str], str]:
        """Texte de chaque fiche ``(catégorie, id)`` tel que l'écran Fiches le montre.

        Nom, épithète, faits résolus puis sections nettoyées ; fiche introuvable omise. C'est
        l'extrait que le sujet ``gdd_query`` envoie au modèle : la source citée ouvre ce même texte.
        """
        wanted = list(dict.fromkeys(refs))
        by_category: dict[str, list[_Fiche]] = {}
        names = _NAME_INDEX.get(self._root)
        out: dict[tuple[str, str], str] = {}
        for category_key, entry_id in wanted:
            category = CATEGORIES_BY_KEY.get(category_key)
            if category is None:
                continue
            fiches = by_category.setdefault(category_key, self._load(category))
            target = normalize_id(entry_id)
            fiche = next((f for f in fiches if normalize_id(f.id) == target), None)
            if fiche is None:
                continue
            lines = [f"{fiche.name} ({category.singular})"]
            epithet = _text(fiche.values.get("Épithète"))
            if epithet:
                lines.append(epithet)
            lines.extend(f"{fact['label']} : {fact['value']}" for fact in self._facts(fiche))
            for section in self._sections(fiche.read_full(), names):
                lines.append(f"\n{section['title']}\n{section['text']}")
            out[(category_key, entry_id)] = "\n".join(lines).strip()
        return out

    def get_fiche(self, category_key: str, entry_id: str) -> dict[str, Any] | None:
        """Détail d'une fiche ; ``None`` si la catégorie ou la fiche est inconnue."""
        category = CATEGORIES_BY_KEY.get(category_key)
        if category is None:
            return None
        wanted = normalize_id(entry_id)
        fiches = self._load(category)
        fiche = next((f for f in fiches if normalize_id(f.id) == wanted), None)
        if fiche is None:
            return None
        all_fiches = [f for c in FICHE_CATEGORIES for f in (fiches if c is category else self._load(c))]
        uses = self.usage_index(all_fiches).get(wanted, [])
        summary = self._summary(fiche, uses, self._sync_dates())
        return {
            **summary,
            "category": category.key,
            "category_file": category.category_file,
            "aliases": _text(fiche.values.get("Alias")),
            "facts": self._facts(fiche),
            "sections": self._sections(fiche.read_full()),
        }
