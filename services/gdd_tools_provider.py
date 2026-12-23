"""Outils de lecture du GDD offerts au modèle qui choisit le contexte d'une génération.

Treize outils en lecture seule sur les fiches narratives (``ElementRepository``) et les pages
système (``GddSystemPagesReader``). Trois garanties tiennent pour tous :

- une fiche se désigne par son ``notion_page_id`` ; un nom porté par plusieurs fiches rend les
  candidats, jamais un choix silencieux ;
- une fiche exclue par l'auteur n'est jamais rendue, même comme cible d'une relation ;
- un résultat est borné en taille, dans un ordre fixe, et dit combien d'éléments il omet.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
import json
import logging
import re
import threading
import time
from typing import Any, Callable, Collection, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple, Type
import unicodedata

from pydantic import BaseModel, ConfigDict, Field, ValidationError
import regex

from core.llm.openai.parameter_builder import OpenAIParameterBuilder
from services.element_repository import ElementCategory, ElementRepository
from services.gdd_fiches_service import clean_notion_markup, fold_search_text, normalize_id, search_excerpt
from services.gdd_loader import GDDLoader
from services.gdd_notion_sync_utils import normalize_notion_id
from services.gdd_relation_resolver import (
    build_notion_page_id_index,
    looks_like_notion_uuid,
    parse_relation_tokens,
)
from services.gdd_system_pages import FLAGS, SYSTEM_PAGE_SPECS, GddSystemPagesReader, SystemPages
from services.gdd_text_search import Bm25Index, tokenize

logger = logging.getLogger(__name__)

MAX_RESULT_CHARS = 4000
"""Taille maximale d'un résultat : chaque tour renvoie toute la conversation au modèle."""

REGEX_TIMEOUT_SECONDS = 2.0
"""Temps total d'une recherche regex : un motif du modèle ne doit pas bloquer le serveur."""

MAX_EXPANSION_RADIUS = 2

_MAX_PATTERN_CHARS = 200
_MAX_LIST = 60
_MAX_HITS = 20
_MAX_TABLE_ROWS = 20
_MAX_FIELDS = 10
_MAX_CELL_CHARS = 200
_MAX_FIELD_CHARS = 1200
_MAX_SNIPPET_CHARS = 3000
_UUID_HINT_RE = re.compile(r"[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}")
_VALUE_SPLIT_RE = re.compile(r"[,;\n]+")
_EMPTY = "(vide)"
_FLAG_SCOPE = "values.Portée"
_FLAG_VALUE_TYPE = "values.Type de valeur"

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


class ToolInputError(ValueError):
    """Argument refusé : le message et ``details`` sont rendus au modèle, l'exploration continue."""

    def __init__(self, message: str, **details: Any) -> None:
        """Garde les valeurs possibles ou les candidats à montrer au modèle."""
        super().__init__(message)
        self.details = details


@dataclass(frozen=True)
class ToolResult:
    """Résultat d'un outil : contenu JSON, fiches citées, réussite."""

    payload: Dict[str, Any]
    entry_ids: Tuple[str, ...] = ()
    ok: bool = True


@dataclass(frozen=True)
class GddEntry:
    """Une fiche prête à être lue.

    Attributes:
        id: ``notion_page_id`` canonique (``type:nom`` pour une fiche qui n'en a pas).
        type: Clé de type (``characters``, ``flags``…).
        name: Nom de la fiche.
        fields: Chemin (``Nom``, ``values.X``, ``sections.x``) → texte nettoyé, vides omis.
        relations: Chemin d'une relation → ids Notion cités (texte construit à la lecture).
        lookup: Écritures repliées d'un champ (chemin, slug, titre) → chemin.
        aliases: Autres noms repliés (mêmes formes que ``ElementRepository``).
        titles: Chemin d'une section → titre écrit dans Notion.
    """

    id: str
    type: str
    name: str
    fields: Mapping[str, str]
    relations: Mapping[str, Tuple[str, ...]]
    lookup: Mapping[str, str]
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
    """Nettoie une fiche : champs non vides, relations à part, écritures admises des champs."""
    fields: Dict[str, str] = {"Nom": name}
    relations: Dict[str, Tuple[str, ...]] = {}
    lookup: Dict[str, str] = {}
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
        lookup.setdefault(fold_key(str(key)), path)
    sections, titles = record.get("sections"), record.get("section_titles")
    shown_titles: Dict[str, str] = {}
    for slug, raw in (sections if isinstance(sections, dict) else {}).items():
        text = clean_notion_markup(raw, names) if isinstance(raw, str) else ""
        if not text:
            continue
        path = f"sections.{slug}"
        fields[path] = text
        lookup.setdefault(fold_key(str(slug)), path)
        if isinstance(titles, dict) and titles.get(slug):
            lookup.setdefault(fold_key(str(titles[slug])), path)
            shown_titles[path] = str(titles[slug]).strip()
    lookup.update({fold_key(path): path for path in fields})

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
        lookup=lookup,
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


# --- Arguments des outils : une classe par outil, d'où viennent schéma et validation. ---


class _Args(BaseModel):
    """Arguments d'un outil ; un argument inconnu est refusé."""

    model_config = ConfigDict(extra="forbid")


class _NodeArgs(_Args):
    id: str = Field(description="Id de la fiche, ou son nom exact.")


class _FieldsArgs(_NodeArgs):
    fields: List[str] = Field(description="Chemins, ex. values.Occupation, sections.biographie.")


class _ListArgs(_Args):
    type: Optional[str] = None
    where_field_exists: Optional[str] = Field(None, description="Champ non vide exigé.")
    scope: Optional[str] = Field(None, description="Flags : portée.")
    value_type: Optional[str] = Field(None, description="Flags : type de valeur.")
    limit: Optional[int] = None


class _OverviewArgs(_Args):
    pass


class _Bm25Args(_Args):
    query: str = Field(description="Mots-clés français.")
    top_k: Optional[int] = None
    filter_type: Optional[str] = None


class _RegexArgs(_Args):
    pattern: str
    field: Optional[str] = None
    top_k: Optional[int] = None


class _KeyValueArgs(_Args):
    key: str = Field(description="Nom du champ, ex. Personnage lié.")
    value: str
    exact: Optional[bool] = Field(None, description="Défaut true.")


class _SnippetArgs(_NodeArgs):
    field: str
    max_chars: Optional[int] = None
    around: Optional[str] = Field(None, description="Texte sur lequel centrer l'extrait.")


class _RelatedArgs(_NodeArgs):
    relation_keys: Optional[List[str]] = Field(None, description="Champs de relation ; null = tous.")
    depth: Optional[int] = None


class _Filter(_Args):
    type: Optional[str] = None
    where_field_exists: Optional[str] = None
    scope: Optional[str] = None
    value_type: Optional[str] = None


class _CountArgs(_Args):
    filter: Optional[_Filter] = None


class _GroupArgs(_CountArgs):
    field: str


class _TableArgs(_Args):
    ids: List[str]
    columns: List[str]


class _DiffArgs(_Args):
    id_a: str
    id_b: str
    fields: List[str]


@dataclass(frozen=True)
class _Tool:
    """Un outil : description pour le modèle, arguments, méthode qui l'exécute."""

    description: str
    args: Type[_Args]
    run: Callable[["GDDToolsProvider", Any], Dict[str, Any]]


def strict_function(name: str, description: str, args: Type[BaseModel]) -> Dict[str, Any]:
    """Définition de fonction en mode strict, débarrassée des titres et défauts (tokens payés à chaque tour)."""
    schema = OpenAIParameterBuilder._enforce_strict_schema(_slim(args.model_json_schema()))
    schema.setdefault("properties", {})
    schema.setdefault("required", [])
    return {
        "type": "function",
        "name": name,
        "description": description,
        "parameters": schema,
        "strict": True,
    }


def _slim(schema: Any, *, named: bool = False) -> Any:
    """Retire ``title``, ``default`` et docstrings d'objets ; ``named`` : les clés sont des noms de champs."""
    if isinstance(schema, list):
        return [_slim(item) for item in schema]
    if not isinstance(schema, dict):
        return schema
    dropped = set() if named else {"title", "default"}
    if not named and schema.get("type") == "object":
        dropped.add("description")
    return {
        key: _slim(value, named=not named and key in ("properties", "$defs"))
        for key, value in schema.items()
        if key not in dropped
    }


def _dumps(value: Any) -> str:
    """JSON compact, tel qu'envoyé au modèle."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _fit(payload: Dict[str, Any], key: str, counter: str = "omitted", total: Optional[int] = None) -> Dict[str, Any]:
    """Retire les derniers éléments de ``payload[key]`` jusqu'à tenir dans ``MAX_RESULT_CHARS``.

    Args:
        payload: Résultat dont ``key`` porte une liste ou un dictionnaire.
        key: Conteneur à réduire.
        counter: Clé où écrire le nombre d'éléments omis (absente si zéro).
        total: Nombre réel d'éléments, avant toute borne ; ``None`` = taille du conteneur.
    """
    items = payload[key]
    total = len(items) if total is None else total
    excess = len(_dumps(payload)) + 40 - MAX_RESULT_CHARS
    while excess > 0 and items:
        last = items.pop() if isinstance(items, list) else dict([items.popitem()])
        excess -= len(_dumps(last)) + 1
    if total > len(items):
        payload[counter] = total - len(items)
    return payload


def _clamp(value: Optional[int], default: int, high: int, low: int = 1) -> int:
    """Entier demandé par le modèle, ramené dans ses bornes."""
    return default if value is None else max(low, min(high, value))


def _cut(text: str, limit: int) -> str:
    """Texte coupé à ``limit`` caractères, avec le nombre de caractères omis."""
    return text if len(text) <= limit else f"{text[:limit]}… [+{len(text) - limit} car.]"


class GDDToolsProvider:
    """Les treize outils de lecture, pour une sélection donnée."""

    def __init__(
        self,
        element_repository: ElementRepository,
        system_pages: Optional[GddSystemPagesReader] = None,
        *,
        exclude: Iterable[str] = (),
        expansion_radius: int = 1,
    ) -> None:
        """Prépare les outils d'une sélection.

        Args:
            element_repository: Fiches narratives.
            system_pages: Lecteur des pages système ; ``None`` = aucune page système.
            exclude: Noms, alias ou ids que l'auteur refuse.
            expansion_radius: Profondeur maximale de ``get_related`` (0 à 2).
        """
        self._corpus = _load_corpus(element_repository, system_pages.load() if system_pages else {})
        self._radius = max(0, min(MAX_EXPANSION_RADIUS, expansion_radius))
        excluded: set[str] = set()
        self.unknown_exclusions: List[str] = []
        for ref in exclude:
            matches = self._matches(ref, self._corpus.entries.values())
            excluded.update(entry.id for entry in matches)
            if not matches:
                self.unknown_exclusions.append(ref)
        self._visible: Dict[str, GddEntry] = {
            entry_id: entry for entry_id, entry in self._corpus.entries.items() if entry_id not in excluded
        }
        self._name_counts = Counter((e.type, e.name) for e in self._corpus.entries.values())

    # --- Accès du sélecteur ---

    @staticmethod
    def definitions() -> List[Dict[str, Any]]:
        """Définitions des treize fonctions, en ordre fixe."""
        return [strict_function(name, tool.description, tool.args) for name, tool in _TOOLS.items()]

    def execute(self, name: str, arguments: str) -> ToolResult:
        """Exécute un appel du modèle ; un appel invalide rend une erreur, jamais une exception.

        Args:
            name: Nom de l'outil.
            arguments: Arguments JSON bruts.
        """
        tool = _TOOLS.get(name)
        if tool is None:
            return _failure(f"Outil inconnu : {name}", possible_values=list(_TOOLS))
        try:
            payload = tool.run(self, tool.args.model_validate_json(arguments or "{}"))
        except ValidationError as exc:
            problems = [f"{'.'.join(map(str, e['loc'])) or 'arguments'} : {e['msg']}" for e in exc.errors()[:5]]
            return _failure("Arguments invalides", problems=problems)
        except ToolInputError as exc:
            return _failure(str(exc), **exc.details)
        except Exception:  # noqa: BLE001 - une panne d'outil ne doit pas interrompre la sélection
            logger.exception("Outil GDD %s en échec", name)
            return _failure("Outil en échec")
        return ToolResult(payload, tuple(dict.fromkeys(self._cited_ids(payload))))

    def resolve(self, ref: str) -> GddEntry:
        """Fiche désignée par un id ou un nom.

        Raises:
            ToolInputError: Fiche inconnue (ou exclue), ou nom porté par plusieurs fiches.
        """
        matches = self._matches(ref, self._visible.values())
        if not matches:
            close = self._corpus.index.search(ref, self._visible)[:3]
            raise ToolInputError(
                f"Fiche inconnue : {_cut(ref, 80)}",
                candidates=[self._ref(self._visible[entry_id]) for entry_id, _ in close],
            )
        if len(matches) > 1:
            raise ToolInputError(
                f"Plusieurs fiches portent le nom {ref} : utilise un id",
                candidates=[self._ref(entry) for entry in matches[:_MAX_HITS]],
            )
        return matches[0]

    def find(self, entry_type: str, ref: str) -> List[GddEntry]:
        """Fiches non exclues d'un type que l'auteur désigne par un nom, un alias ou un id (homonymes compris)."""
        return [entry for entry in self._designated(entry_type, ref) if entry.id in self._visible]

    def is_excluded(self, entry_type: str, ref: str) -> bool:
        """Vrai si ``ref`` désigne des fiches de ce type et que l'auteur les a toutes exclues."""
        designated = self._designated(entry_type, ref)
        return bool(designated) and all(entry.id not in self._visible for entry in designated)

    def selection_key(self, entry: GddEntry) -> str:
        """Clé d'une fiche dans la sélection : son nom, ou son id s'il a un homonyme du même type."""
        return entry.name if self._name_counts[(entry.type, entry.name)] == 1 else entry.id

    @staticmethod
    def field_path(entry: GddEntry, raw: str) -> Optional[str]:
        """Chemin réel d'un champ de la fiche (chemin, slug ou titre admis) ; ``None`` s'il n'existe pas."""
        return raw if raw in entry.fields else entry.lookup.get(fold_key(raw))

    def text(self, entry: GddEntry, path: str) -> str:
        """Texte d'un champ ; une relation devient les noms des fiches liées, exclues omises."""
        targets = entry.relations.get(path)
        if targets is None:
            return entry.fields.get(path, "")
        names = [self._visible[t].name for t in targets if t in self._visible]
        outside = sum(1 for t in targets if t not in self._corpus.entries)
        if outside:
            names.append(f"({outside} page(s) hors catalogue)")
        return ", ".join(names)

    # --- Outils ---

    def _schema_overview(self, _: _OverviewArgs) -> Dict[str, Any]:
        """Types disponibles, comptes réels, exemples et sections fréquentes.

        Trop gros, il perd des détails dans un ordre fixe, listés sous ``omitted`` ; types et
        comptes restent toujours.
        """
        groups: Dict[str, List[Dict[str, Any]]] = {"narrative_categories": [], "system_pages": []}
        for entry_type, label in TYPE_LABELS.items():
            entries = [e for e in self._visible.values() if e.type == entry_type]
            sections = Counter(p for e in entries for p in e.fields if p.startswith("sections."))
            frequent = sorted(sections.items(), key=lambda item: (-item[1], item[0]))[:4]
            summary: Dict[str, Any] = {
                "type": entry_type,
                "label": label,
                "count": len(entries),
                "examples": [e.name for e in entries[:2]],
            }
            if frequent:
                summary["sections"] = [path for path, _ in frequent]
            if entry_type == FLAGS and entries:
                summary["scope"] = self._facet(entries, _FLAG_SCOPE)
                summary["value_type"] = self._facet(entries, _FLAG_VALUE_TYPE)
            groups["system_pages" if entry_type in SYSTEM_TYPES else "narrative_categories"].append(summary)
        payload: Dict[str, Any] = dict(groups)
        for details in (("examples",), ("sections",), ("scope", "value_type")):
            if len(_dumps(payload)) <= MAX_RESULT_CHARS:
                break
            for key in details:
                removed = [row.pop(key) for rows in groups.values() for row in rows if key in row]
                if removed:
                    payload.setdefault("omitted", []).append(key)
        return payload

    def _get_node(self, args: _NodeArgs) -> Dict[str, Any]:
        """Carte d'une fiche : valeurs courtes et taille de chaque section, sans leur texte."""
        entry = self.resolve(args.id)
        payload = {
            **self._ref(entry),
            "values": {p: _cut(self.text(entry, p), 120) for p in entry.fields if p.startswith("values.")},
            "section_chars": {p: len(t) for p, t in entry.fields.items() if p.startswith("sections.")},
        }
        return _fit(_fit(payload, "values", "omitted_values"), "section_chars", "omitted_sections")

    def _get_fields(self, args: _FieldsArgs) -> Dict[str, Any]:
        """Texte de plusieurs champs d'une fiche, chacun coupé."""
        entry = self.resolve(args.id)
        wanted = args.fields[:_MAX_FIELDS]
        limit = min(_MAX_FIELD_CHARS, (MAX_RESULT_CHARS - 400) // max(1, len(wanted)))
        found: Dict[str, str] = {}
        unknown: List[str] = []
        for raw in wanted:
            path = self.field_path(entry, raw)
            if path is None:
                unknown.append(_cut(raw, 80))
            else:
                found[path] = _cut(self.text(entry, path), limit)
        if not found:
            raise ToolInputError("Aucun de ces champs sur cette fiche", fields=self._paths(entry))
        payload: Dict[str, Any] = {**self._ref(entry), "fields": found}
        if unknown:
            payload["unknown_fields"] = unknown
        return _fit(payload, "fields", total=len(found) + len(args.fields) - len(wanted))

    def _list_ids(self, args: _ListArgs) -> Dict[str, Any]:
        """Fiches d'un type, filtrées ; total réel et liste bornée."""
        entries = self._filtered(args)
        limit = _clamp(args.limit, 30, _MAX_LIST)
        return _fit(
            {"total": len(entries), "items": [self._ref(e) for e in entries[:limit]]}, "items", total=len(entries)
        )

    def _search_bm25(self, args: _Bm25Args) -> Dict[str, Any]:
        """Recherche plein texte ; chaque résultat montre le champ le plus parlant."""
        words = tokenize(args.query)
        if not words:
            raise ToolInputError("Requête sans mot utile")
        allowed: Collection[str] = self._visible
        if args.filter_type is not None:
            wanted = self._type(args.filter_type)
            allowed = {e.id for e in self._visible.values() if e.type == wanted}
        hits = self._corpus.index.search(args.query, allowed)
        results = []
        for entry_id, score in hits[: _clamp(args.top_k, 10, _MAX_HITS)]:
            entry = self._visible[entry_id]
            path, snippet = self._best_passage(entry, words)
            results.append({**self._ref(entry), "score": round(score, 2), "field": path, "snippet": snippet})
        return _fit({"total": len(hits), "results": results}, "results", total=len(hits))

    def _search_regex(self, args: _RegexArgs) -> Dict[str, Any]:
        """Première correspondance de chaque fiche ; motif trop lent refusé."""
        if len(args.pattern) > _MAX_PATTERN_CHARS:
            raise ToolInputError(f"Motif trop long ({_MAX_PATTERN_CHARS} caractères au plus)")
        try:
            compiled = regex.compile(args.pattern, regex.IGNORECASE)
        except regex.error as exc:
            raise ToolInputError(f"Expression régulière invalide : {exc}") from exc
        deadline = time.monotonic() + REGEX_TIMEOUT_SECONDS
        limit = _clamp(args.top_k, 10, _MAX_HITS)
        total, matches, field_seen = 0, [], args.field is None
        for entry in self._visible.values():
            path = None if args.field is None else self.field_path(entry, args.field)
            if args.field is not None and path is None:
                continue
            field_seen = True
            for candidate in entry.fields if path is None else (path,):
                text = self.text(entry, candidate)
                try:
                    # concurrent=True rend le GIL : les autres requêtes du serveur avancent.
                    match = compiled.search(
                        text, timeout=max(0.001, deadline - time.monotonic()), concurrent=True
                    )
                except TimeoutError as exc:
                    raise ToolInputError("Expression régulière trop lente : simplifie le motif") from exc
                if match is None:
                    continue
                total += 1
                if len(matches) < limit:
                    start, end = max(0, match.start() - 60), min(len(text), match.end() + 60, match.start() + 200)
                    matches.append({**self._ref(entry), "field": candidate, "match": text[start:end]})
                break
        if not field_seen:
            raise ToolInputError(f"Champ inconnu : {_cut(args.field or '', 80)}")
        return _fit({"total": total, "matches": matches}, "matches", total=total)

    def _search_by_key_value(self, args: _KeyValueArgs) -> Dict[str, Any]:
        """Fiches dont un champ vaut (ou contient) une valeur ; les relations se cherchent par nom."""
        wanted = fold_key(args.value)
        if not wanted:
            raise ToolInputError("Valeur vide")
        exact = args.exact is not False
        found: List[Dict[str, str]] = []
        total, key_seen = 0, False
        for entry in self._visible.values():
            path = self.field_path(entry, args.key)
            if path is None:
                continue
            key_seen = True
            text = self.text(entry, path)
            if exact:
                parts = [text, *_VALUE_SPLIT_RE.split(text)] if path.startswith("values.") else [text]
                matched = any(fold_key(part) == wanted for part in parts)
            else:
                matched = wanted in fold_key(text)
            if matched:
                total += 1
                if len(found) < _MAX_LIST:
                    found.append({**self._ref(entry), "field": path, "value": _cut(text, 100)})
        if not key_seen:
            raise ToolInputError(f"Champ inconnu : {_cut(args.key, 80)}", possible_values=self._value_names())
        return _fit({"total": total, "items": found}, "items", total=total)

    def _get_snippet(self, args: _SnippetArgs) -> Dict[str, Any]:
        """Extrait d'un champ, centré sur ``around`` s'il s'y trouve."""
        entry = self.resolve(args.id)
        path = self._existing_path(entry, args.field)
        text = self.text(entry, path)
        size = _clamp(args.max_chars, 2000, _MAX_SNIPPET_CHARS, low=100)
        payload: Dict[str, Any] = {**self._ref(entry), "field": path, "total_chars": len(text)}
        start = 0
        if args.around and args.around.strip():
            position = fold_search_text(text).find(fold_search_text(args.around.strip()))
            if position < 0:
                payload["note"] = "Texte de « around » introuvable : début du champ."
            else:
                start = max(0, min(position - size // 2, len(text) - size))
        payload.update(offset=start, text=text[start : start + size])
        # Les retours à la ligne et guillemets s'allongent en JSON.
        while len(_dumps(payload)) > MAX_RESULT_CHARS and payload["text"]:
            payload["text"] = payload["text"][: len(payload["text"]) - 200]
        omitted = len(text) - len(payload["text"])
        if omitted:
            payload["omitted_chars"] = omitted
        return payload

    def _get_related(self, args: _RelatedArgs) -> Dict[str, Any]:
        """Fiches liées, au plus à ``expansion_radius`` sauts."""
        if self._radius == 0:
            raise ToolInputError("Relations désactivées par l'auteur (expansion_radius = 0)")
        root = self.resolve(args.id)
        keys: Optional[set[str]] = None
        if args.relation_keys:
            keys = {p for p in (self.field_path(root, raw) for raw in args.relation_keys) if p in root.relations}
            if not keys:
                raise ToolInputError("Aucune de ces relations sur cette fiche", possible_values=list(root.relations))
        depth = _clamp(args.depth, 1, self._radius)
        seen, frontier = {root.id}, [root]
        related: List[Dict[str, Any]] = []
        outside = 0
        for hop in range(1, depth + 1):
            following: List[GddEntry] = []
            for source in frontier:
                for path, targets in source.relations.items():
                    if keys is not None and path not in keys:
                        continue
                    for target in targets:
                        outside += target not in self._corpus.entries
                        entry = self._visible.get(target)
                        if entry is None or entry.id in seen:
                            continue
                        seen.add(entry.id)
                        following.append(entry)
                        link = {**self._ref(entry), "via": path}
                        if depth > 1:
                            link.update(depth=hop, source=source.name)
                        related.append(link)
            frontier = following
        payload: Dict[str, Any] = {"of": root.name, "depth": depth, "total": len(related), "related": related}
        if args.depth is not None and args.depth > self._radius:
            payload["note"] = f"Profondeur limitée à {self._radius} par l'auteur."
        if outside:
            payload["outside_catalog"] = outside
        return _fit(payload, "related")

    def _count(self, args: _CountArgs) -> Dict[str, Any]:
        """Nombre de fiches qui passent le filtre."""
        return {"count": len(self._filtered(args.filter or _Filter()))}

    def _group_by(self, args: _GroupArgs) -> Dict[str, Any]:
        """Nombre de fiches par valeur d'un champ, des plus fréquentes aux plus rares."""
        entries = self._filtered(args.filter or _Filter())
        if not any(self.field_path(e, args.field) for e in entries):
            raise ToolInputError(f"Champ absent de ces fiches : {_cut(args.field, 80)}", possible_values=self._value_names(entries))
        counts: Counter[str] = Counter()
        for entry in entries:
            path = self.field_path(entry, args.field)
            if path in entry.relations:
                linked = [self._visible[t].name for t in entry.relations[path] if t in self._visible]
                counts.update(linked or [_EMPTY])
            else:
                counts[_cut(self.text(entry, path), 80) if path else _EMPTY] += 1
        groups = [
            {"value": value, "count": count}
            for value, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))
        ]
        return _fit({"entries": len(entries), "groups": groups[:_MAX_LIST]}, "groups", total=len(groups))

    def _build_table(self, args: _TableArgs) -> Dict[str, Any]:
        """Mêmes champs de plusieurs fiches, une ligne par fiche (``null`` = champ absent)."""
        rows: List[Dict[str, Any]] = []
        errors: List[str] = []
        columns = list(dict.fromkeys(args.columns))[:_MAX_FIELDS]
        wanted = list(dict.fromkeys(args.ids))
        for ref in wanted[:_MAX_TABLE_ROWS]:
            try:
                entry = self.resolve(ref)
            except ToolInputError as exc:
                errors.append(str(exc))
                continue
            row: Dict[str, Any] = self._ref(entry)
            row["cells"] = [
                _cut(self.text(entry, path), _MAX_CELL_CHARS) if path else None
                for path in (self.field_path(entry, column) for column in columns)
            ]
            rows.append(row)
        if not rows:
            raise ToolInputError("Aucune fiche connue dans cette liste", problems=errors[:5])
        payload: Dict[str, Any] = {"columns": columns, "rows": rows}
        if errors:
            payload["problems"] = errors[:5]
        if len(args.columns) > len(columns):
            payload["omitted_columns"] = len(set(args.columns)) - len(columns)
        return _fit(payload, "rows", total=len(rows) + max(0, len(wanted) - _MAX_TABLE_ROWS))

    def _diff(self, args: _DiffArgs) -> Dict[str, Any]:
        """Champs identiques ou différents entre deux fiches."""
        first, second = self.resolve(args.id_a), self.resolve(args.id_b)
        wanted = list(dict.fromkeys(args.fields))
        rows: List[Dict[str, Any]] = []
        for raw in wanted[:_MAX_FIELDS]:
            paths = self.field_path(first, raw), self.field_path(second, raw)
            if paths == (None, None):
                rows.append({"field": _cut(raw, 80), "unknown": True})
                continue
            left = self.text(first, paths[0]) if paths[0] else None
            right = self.text(second, paths[1]) if paths[1] else None
            if left == right:
                rows.append({"field": paths[0], "same": True})
            else:
                rows.append({
                    "field": paths[0] or paths[1],
                    "a": left and _cut(left, 400),
                    "b": right and _cut(right, 400),
                })
        return _fit(
            {"a": self._ref(first), "b": self._ref(second), "fields": rows}, "fields", total=len(wanted)
        )

    # --- Aides ---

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

    @staticmethod
    def _ref(entry: GddEntry) -> Dict[str, Any]:
        """Désignation courte d'une fiche."""
        return {"id": entry.id, "type": entry.type, "name": entry.name}

    def _cited_ids(self, value: Any) -> Iterable[str]:
        """Ids de fiches présents dans un résultat."""
        if isinstance(value, dict):
            if value.get("id") in self._visible:
                yield value["id"]
            for item in value.values():
                yield from self._cited_ids(item)
        elif isinstance(value, list):
            for item in value:
                yield from self._cited_ids(item)

    @staticmethod
    def _type(raw: str) -> str:
        """Clé d'un type demandé, ou erreur avec les types possibles."""
        found = resolve_type(raw)
        if found is None:
            raise ToolInputError(f"Type inconnu : {_cut(raw, 80)}", possible_values=list(TYPE_LABELS))
        return found

    def _facet(self, entries: Iterable[GddEntry], path: str) -> Dict[str, int]:
        """Valeurs d'un champ et leur nombre de fiches."""
        counts = Counter(e.fields[path] for e in entries if e.fields.get(path))
        return dict(sorted(counts.items(), key=lambda item: (-item[1], item[0])))

    def _filtered(self, criteria: "_ListArgs | _Filter") -> List[GddEntry]:
        """Fiches qui passent un filtre ; valeur inconnue ⇒ erreur avec les valeurs possibles."""
        facets = [
            (path, wanted, label)
            for path, wanted, label in (
                (_FLAG_SCOPE, criteria.scope, "scope"),
                (_FLAG_VALUE_TYPE, criteria.value_type, "value_type"),
            )
            if wanted is not None
        ]
        wanted_type = self._type(criteria.type) if criteria.type is not None else (FLAGS if facets else None)
        if facets and wanted_type != FLAGS:
            raise ToolInputError("scope et value_type ne filtrent que les flags", possible_values=[FLAGS])
        entries = [e for e in self._visible.values() if wanted_type is None or e.type == wanted_type]
        pool = entries
        for path, wanted, label in facets:
            possible = self._facet(pool, path)
            folded = fold_key(wanted)
            if folded not in {fold_key(value) for value in possible}:
                raise ToolInputError(f"{label} inconnu : {_cut(wanted, 80)}", possible_values=list(possible))
            entries = [e for e in entries if fold_key(e.fields.get(path, "")) == folded]
        if criteria.where_field_exists is not None:
            name = criteria.where_field_exists
            kept = [e for e in entries if self.field_path(e, name)]
            if not kept and not any(self.field_path(e, name) for e in pool):
                raise ToolInputError(f"Champ inconnu : {_cut(name, 80)}", possible_values=self._value_names(pool))
            entries = kept
        return entries

    def _value_names(self, entries: Optional[Iterable[GddEntry]] = None) -> List[str]:
        """Champs ``values`` les plus fréquents, pour corriger un nom inconnu."""
        pool = self._visible.values() if entries is None else entries
        counts = Counter(p for e in pool for p in e.fields if p.startswith("values."))
        return [path for path, _ in sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:40]]

    @staticmethod
    def _paths(entry: GddEntry) -> List[str]:
        """Chemins d'une fiche, sans dépasser la taille d'un résultat."""
        return _fit({"fields": list(entry.fields)}, "fields")["fields"][:40]

    def _existing_path(self, entry: GddEntry, raw: str) -> str:
        """Chemin d'un champ demandé, ou erreur avec ceux de la fiche."""
        path = self.field_path(entry, raw)
        if path is None:
            raise ToolInputError(f"Champ inconnu sur {entry.name} : {_cut(raw, 80)}", fields=self._paths(entry))
        return path

    def _best_passage(self, entry: GddEntry, words: Sequence[str]) -> Tuple[str, str]:
        """Champ qui contient le plus de mots cherchés, et la ligne où ils se trouvent."""
        wanted = set(words)
        best: Tuple[int, str, str] = (0, "Nom", entry.name)
        for path in entry.fields:
            if path == "Nom":
                continue
            for line in self.text(entry, path).split("\n"):
                found = len(wanted.intersection(tokenize(line)))
                if found > best[0]:
                    best = (found, path, line.strip())
        folded = fold_search_text(best[2])
        first = min((w for w in words if w in folded), key=folded.find, default="")
        excerpt = search_excerpt(best[2], folded, first) if first else best[2]
        return best[1], _cut(excerpt, 160)


def _failure(message: str, **details: Any) -> ToolResult:
    """Erreur rendue au modèle, elle aussi bornée."""
    payload: Dict[str, Any] = {"error": message, **details}
    for key, value in details.items():
        if isinstance(value, list):
            _fit(payload, key)
    return ToolResult(payload, ok=False)


_TOOLS: Dict[str, _Tool] = {
    "schema_overview": _Tool(
        "Types de fiches narratives et pages système : comptes, exemples, sections fréquentes.",
        _OverviewArgs, GDDToolsProvider._schema_overview,
    ),
    "search_bm25": _Tool(
        "Recherche plein texte classée (top_k 10, max 20), avec extrait. À préférer pour trouver des fiches.",
        _Bm25Args, GDDToolsProvider._search_bm25,
    ),
    "get_node": _Tool(
        "Carte d'une fiche : valeurs courtes, chemins et tailles des sections, sans leur texte.",
        _NodeArgs, GDDToolsProvider._get_node,
    ),
    "get_fields": _Tool(
        "Texte de quelques champs d'une fiche, chacun coupé.", _FieldsArgs, GDDToolsProvider._get_fields
    ),
    "get_snippet": _Tool(
        "Extrait d'un champ (2000 caractères, max 3000).", _SnippetArgs, GDDToolsProvider._get_snippet
    ),
    "get_related": _Tool(
        "Fiches liées par les relations Notion.", _RelatedArgs, GDDToolsProvider._get_related
    ),
    "list_ids": _Tool(
        "Fiches d'un type (limit 30, max 60).", _ListArgs, GDDToolsProvider._list_ids
    ),
    "search_by_key_value": _Tool(
        "Fiches dont un champ vaut une valeur ; une relation se cherche par le nom de la fiche liée.",
        _KeyValueArgs, GDDToolsProvider._search_by_key_value,
    ),
    "search_regex": _Tool(
        "Recherche par expression régulière, casse ignorée (top_k 10, max 20).",
        _RegexArgs, GDDToolsProvider._search_regex,
    ),
    "count": _Tool("Nombre de fiches qui passent un filtre.", _CountArgs, GDDToolsProvider._count),
    "group_by": _Tool("Nombre de fiches par valeur d'un champ.", _GroupArgs, GDDToolsProvider._group_by),
    "build_table": _Tool(
        "Mêmes champs de plusieurs fiches (20 au plus), en tableau.", _TableArgs, GDDToolsProvider._build_table
    ),
    "diff": _Tool("Compare des champs entre deux fiches.", _DiffArgs, GDDToolsProvider._diff),
}
