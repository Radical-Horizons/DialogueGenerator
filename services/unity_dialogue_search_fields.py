"""Extraction partagée des champs cherchables Unity (Story 8.6 / FR85)."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import json
import logging
import os
from pathlib import Path
from typing import Any, TypeVar

from services.graph_choice_slots import count_open_slots

logger = logging.getLogger(__name__)

# Borne du texte joint à la liste des scènes ; l'index de recherche, lui, garde tout.
SEARCH_TEXT_MAX_CHARS = 2000

# Extrait de la bibliothèque (story 20.26) : l'Accueil n'en montre que deux lignes.
EXCERPT_MAX_CHARS = 280
OPENING_NODE_ID = "START"
PENDING_STATUS = "pending"

# Une entrée pèse 2 à 3 Ko ; les versions remplacées d'une scène sortent par l'ancienneté.
_LISTING_CACHE_SIZE = 2048

_T = TypeVar("_T")


@dataclass(frozen=True)
class UnitySearchFields:
    """Champs indexables dérivés d'un document Unity."""

    title: str | None
    speakers: list[str]
    search_text: str | None
    node_count: int | None


def _as_nodes(document: Any) -> list[Any]:
    """Normalise liste legacy ou document ``{nodes}`` en liste de nœuds."""
    if isinstance(document, list):
        return document
    if isinstance(document, dict):
        nodes = document.get("nodes")
        if isinstance(nodes, list):
            return nodes
    return []


def extract_title_from_nodes(nodes: list[Any]) -> str | None:
    """Extrait un titre potentiel (START.line ou première réplique)."""
    for node in nodes:
        if isinstance(node, dict):
            node_id = node.get("id", "")
            line = node.get("line", "")
            if node_id == "START" and isinstance(line, str) and line.strip():
                return line.strip()[:50]
    for node in nodes:
        if isinstance(node, dict):
            line = node.get("line")
            if isinstance(line, str) and line.strip():
                return line.strip()[:50]
    return None


def extract_explicit_title(document: Any) -> str | None:
    """Titre posé sur le document (``title``), sans repli sur une réplique.

    La bibliothèque s'en sert pour afficher un vrai titre, et retombe sur le nom du
    dialogue quand il n'y en a pas — plutôt que sur le début du premier nœud.
    """
    if isinstance(document, dict):
        title = document.get("title")
        if isinstance(title, str) and title.strip():
            return title.strip()
    return None


def extract_document_title(document: Any) -> str | None:
    """Titre affichable : ``title`` du document s'il est renseigné, sinon la 1re réplique."""
    if isinstance(document, dict):
        title = document.get("title")
        if isinstance(title, str) and title.strip():
            return title.strip()
    return extract_title_from_nodes(_as_nodes(document))


def count_nodes(document: Any) -> int | None:
    """Compte les nœuds dict d'un document Unity."""
    nodes = _as_nodes(document)
    if not nodes and not isinstance(document, (list, dict)):
        return None
    return sum(1 for node in nodes if isinstance(node, dict))


def count_replies(nodes: list[Any]) -> int:
    """Compte les répliques écrites : nœuds dont la ``line`` n'est pas vide.

    Un nœud de test ou un nœud encore vide n'est pas une réplique ; c'est le
    « N RÉPLIQUES » du classeur de la scène.
    """
    return sum(
        1
        for node in nodes
        if isinstance(node, dict)
        and isinstance(node.get("line"), str)
        and node["line"].strip()
    )


_EDGE_TARGET_FIELDS = (
    "targetNode",
    "nextNode",
    "testSuccessNode",
    "testFailureNode",
    "testCriticalSuccessNode",
    "testCriticalFailureNode",
)


def count_edges(nodes: list[Any]) -> int:
    """Compte les liens sortants (choix ciblés + enchaînements directs).

    Une cible ``END`` compte : c'est une arête réelle du graphe, elle mène
    au nœud de fin.
    """
    edge_count = 0
    for node in nodes:
        if not isinstance(node, dict):
            continue
        if node.get("nextNode"):
            edge_count += 1
        for choice in node.get("choices") or []:
            if not isinstance(choice, dict):
                continue
            edge_count += sum(1 for field in _EDGE_TARGET_FIELDS if choice.get(field))
    return edge_count


@dataclass(frozen=True)
class SceneAggregates:
    """Comptes d'état d'une scène pour l'Accueil (story 20.26).

    Miroir de ``scriptCounters`` (``frontend/src/utils/scriptPath.ts``) : mêmes nœuds
    retenus (objet à ``id`` texte), mêmes réponses (objets), mêmes définitions.
    """

    pending_count: int
    open_slot_count: int
    empty_choice_count: int


def _script_nodes(nodes: list[Any]) -> list[dict[str, Any]]:
    """Nœuds que lit la vue Script : objets dont l'``id`` est une chaîne (``readNodes``)."""
    return [
        node
        for node in nodes
        if isinstance(node, dict) and isinstance(node.get("id"), str)
    ]


def _choices_of(node: dict[str, Any]) -> list[dict[str, Any]]:
    """Réponses objets d'un nœud (``choicesOf`` côté front)."""
    choices = node.get("choices")
    if not isinstance(choices, list):
        return []
    return [choice for choice in choices if isinstance(choice, dict)]


def _choice_is_empty(choice: dict[str, Any]) -> bool:
    """Réponse vide : texte absent, non textuel ou blanc (``choiceIsEmpty``)."""
    text = choice.get("text")
    return not (isinstance(text, str) and text.strip())


def count_scene_aggregates(nodes: list[Any]) -> SceneAggregates:
    """Compte répliques à valider, suites à écrire et réponses vides d'une scène.

    Args:
        nodes: Nœuds du document Unity déjà parsé.

    Returns:
        Les trois comptes ; une suite à écrire suit ``count_open_slots`` (fin voulue exclue).
    """
    pending = 0
    open_slots = 0
    empty_choices = 0
    for node in _script_nodes(nodes):
        if node.get("status") == PENDING_STATUS:
            pending += 1
        for choice in _choices_of(node):
            open_slots += count_open_slots(choice)
            if _choice_is_empty(choice):
                empty_choices += 1
    return SceneAggregates(
        pending_count=pending,
        open_slot_count=open_slots,
        empty_choice_count=empty_choices,
    )


def extract_excerpt(nodes: list[Any]) -> str | None:
    """Réplique d'ouverture (``START``, sinon premier nœud), bornée à ``EXCERPT_MAX_CHARS``.

    Une réplique plus longue est coupée et finit par « … » ; le front referme une
    didascalie que la coupe a laissée ouverte.

    Args:
        nodes: Nœuds du document Unity déjà parsé.

    Returns:
        L'extrait, ou ``None`` si l'ouverture n'a pas de réplique écrite.
    """
    script_nodes = _script_nodes(nodes)
    opening = next(
        (node for node in script_nodes if node.get("id") == OPENING_NODE_ID),
        script_nodes[0] if script_nodes else None,
    )
    if opening is None:
        return None
    line = opening.get("line")
    if not isinstance(line, str) or not line.strip():
        return None
    text = line.strip()
    if len(text) <= EXCERPT_MAX_CHARS:
        return text
    return text[: EXCERPT_MAX_CHARS - 1].rstrip() + "…"


def _sheet_ref_name(ref: Any) -> str | None:
    """Nom d'une référence de fiche (``{entryId, name}``), ``None`` s'il est vide."""
    if not isinstance(ref, dict):
        return None
    name = ref.get("name")
    if isinstance(name, str) and name.strip():
        return name.strip()
    return None


def _sheet_ref_entry_id(ref: Any) -> str | None:
    """``entryId`` d'une référence de fiche (``notion_page_id``), ``None`` pour un nom libre."""
    if not isinstance(ref, dict):
        return None
    entry_id = ref.get("entryId")
    return entry_id.strip() if isinstance(entry_id, str) and entry_id.strip() else None


def extract_scene_cast(sheet: dict[str, Any] | None) -> list[dict[str, str | None]] | None:
    """Distribution de la fiche de scène : PNJ (``npcs``) puis PJ (``pc``).

    Args:
        sheet: Fiche ``Scenes/{id}.scene.json`` déjà lue, ou ``None``.

    Returns:
        ``[{"name", "role", "entry_id"}]`` (``role`` : ``npc`` ou ``pc`` ; ``entry_id`` : id de la
        fiche GDD, ``None`` pour un nom libre — portraits de l'accueil, story 20.20 lot B),
        ``None`` sans fiche, ou quand la fiche laisse sa distribution déduite du dialogue
        (``castDeduced`` : fiche née d'un lieu retrouvé, ``services/scene_place_inference.py``).
    """
    if sheet is None or sheet.get("castDeduced") is True:
        return None
    cast: list[dict[str, str | None]] = []
    npcs = sheet.get("npcs")
    for ref in npcs if isinstance(npcs, list) else []:
        name = _sheet_ref_name(ref)
        if name:
            cast.append({"name": name, "role": "npc", "entry_id": _sheet_ref_entry_id(ref)})
    pc = sheet.get("pc")
    pc_name = _sheet_ref_name(pc)
    if pc_name:
        cast.append({"name": pc_name, "role": "pc", "entry_id": _sheet_ref_entry_id(pc)})
    return cast


def extract_scene_place(
    sheet: dict[str, Any] | None,
) -> tuple[str | None, str | None, str | None]:
    """Lieu de la fiche de scène, sa teinte choisie et sa fiche GDD (story 20.20, ``place``).

    La teinte est rendue telle qu'écrite : le front la valide contre ses huit teintes et retombe
    sur la teinte tirée du nom du lieu si elle est absente ou inconnue. Sans lieu, ni teinte ni
    fiche. L'``entryId`` du lieu désigne l'illustration de sa couverture à l'accueil (lot C).

    Args:
        sheet: Fiche ``Scenes/{id}.scene.json`` déjà lue, ou ``None``.

    Returns:
        ``(nom du lieu, teinte, entry_id)``, chacun ``None`` s'il est absent ou vide.
    """
    if sheet is None:
        return None, None, None
    place = sheet.get("place")
    name = _sheet_ref_name(place)
    if name is None or not isinstance(place, dict):
        return None, None, None
    tint = place.get("tint")
    return (
        name,
        tint.strip() if isinstance(tint, str) and tint.strip() else None,
        _sheet_ref_entry_id(place),
    )


def extract_scene_entry_id(sheet: dict[str, Any] | None) -> str | None:
    """Fiche GDD **Scène** liée à la fiche de scène (Contexte › Scènes), pour sa couverture.

    Première ``linkedEntries`` de catégorie ``scenes`` qui porte un ``entryId`` (story 20.20
    lot C) : l'illustration propre à la scène est l'image de cette fiche, aucune autre source.

    Args:
        sheet: Fiche ``Scenes/{id}.scene.json`` déjà lue, ou ``None``.

    Returns:
        L'``entryId`` (``notion_page_id``), ``None`` sans fiche Scène liée par id.
    """
    if sheet is None:
        return None
    linked = sheet.get("linkedEntries")
    for entry in linked if isinstance(linked, list) else []:
        if isinstance(entry, dict) and entry.get("category") == "scenes":
            entry_id = _sheet_ref_entry_id(entry)
            if entry_id:
                return entry_id
    return None


def extract_speakers_and_text(
    nodes: list[Any],
    *,
    max_chars: int | None = SEARCH_TEXT_MAX_CHARS,
) -> tuple[list[str], str | None]:
    """Extrait speakers uniques et corps cherchable (``max_chars=None`` : en entier)."""
    speakers: list[str] = []
    seen: set[str] = set()
    lines: list[str] = []
    for node in nodes:
        if not isinstance(node, dict):
            continue
        speaker = node.get("speaker")
        if isinstance(speaker, str):
            normalized = speaker.strip()
            if normalized and normalized not in seen:
                seen.add(normalized)
                speakers.append(normalized)
        line = node.get("line")
        if isinstance(line, str) and line.strip():
            lines.append(line.strip())
    search_text = " ".join(lines).lower()[:max_chars] if lines else None
    return speakers, search_text


def extract_search_fields(document: Any) -> UnitySearchFields:
    """Construit les champs indexables depuis un document Unity parsé."""
    nodes = _as_nodes(document)
    speakers, search_text = extract_speakers_and_text(nodes, max_chars=None)
    return UnitySearchFields(
        title=extract_document_title(document),
        speakers=speakers,
        search_text=search_text,
        node_count=count_nodes(document),
    )


def encodable(value: _T, source: str) -> _T | None:
    """Rend ``value``, ou ``None`` si un de ses textes ne peut pas partir en UTF-8.

    ``"\\ud83d"`` sans sa seconde moitié est du JSON valide, mais il ferait échouer la réponse
    entière, donc la liste de toutes les scènes.

    Args:
        value: Valeur lue dans un fichier JSON.
        source: Fichier nommé au journal.
    """
    try:
        json.dumps(value, ensure_ascii=False).encode("utf-8")
    except UnicodeEncodeError:
        logger.warning("Texte non encodable ignoré au listing (%s)", source)
        return None
    return value


@dataclass(frozen=True)
class SceneListingFields:
    """Champs du listing tirés du seul fichier d'une scène ; ce qui n'a pu être lu reste ``None``."""

    node_count: int | None = None
    title: str | None = None
    speakers: list[str] | None = None
    search_text: str | None = None
    edge_count: int | None = None
    reply_count: int | None = None
    excerpt: str | None = None
    aggregates: SceneAggregates | None = None


def read_listing_fields(path: Path, stat: os.stat_result) -> SceneListingFields:
    """Champs du listing d'une scène, relus seulement si son fichier a changé.

    Ne dépend que du contenu du fichier : ni les droits ni la fiche de scène n'y entrent.

    Args:
        path: Fichier de la scène.
        stat: État du fichier relevé avant la lecture ; relevé après, une écriture entre les
            deux garderait l'ancien contenu sous la nouvelle date.

    Returns:
        Les champs lus, partiels si le JSON est illisible ou de forme inattendue.

    Raises:
        OSError: Fichier impossible à ouvrir.
    """
    return _read_listing_fields(path, stat.st_mtime_ns, stat.st_size)


@lru_cache(maxsize=_LISTING_CACHE_SIZE)
def _read_listing_fields(path: Path, _mtime_ns: int, _size: int) -> SceneListingFields:
    fields: dict[str, Any] = {}
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
        fields["node_count"] = count_nodes(document)
        nodes = document.get("nodes") if isinstance(document, dict) else document
        if isinstance(nodes, list):
            fields["title"] = encodable(extract_explicit_title(document), path.name)
            speakers, search_text = extract_speakers_and_text(nodes)
            fields["speakers"] = encodable(speakers, path.name)
            fields["search_text"] = encodable(search_text, path.name)
            fields["edge_count"] = count_edges(nodes)
            fields["reply_count"] = count_replies(nodes)
            fields["excerpt"] = encodable(extract_excerpt(nodes), path.name)
            fields["aggregates"] = count_scene_aggregates(nodes)
    except (ValueError, TypeError, AttributeError) as parse_error:
        logger.warning("JSON Unity illisible lors du listing (%s): %s", path.name, parse_error)
    return SceneListingFields(**fields)
