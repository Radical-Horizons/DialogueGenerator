"""Extraction partagée des champs cherchables Unity (Story 8.6 / FR85)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

SEARCH_TEXT_MAX_CHARS = 2000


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


def extract_speakers_and_text(
    nodes: list[Any],
) -> tuple[list[str], str | None]:
    """Extrait speakers uniques et corps cherchable borné."""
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
    search_text = (
        " ".join(lines).lower()[:SEARCH_TEXT_MAX_CHARS] if lines else None
    )
    return speakers, search_text


def extract_search_fields(document: Any) -> UnitySearchFields:
    """Construit les champs indexables depuis un document Unity parsé."""
    nodes = _as_nodes(document)
    speakers, search_text = extract_speakers_and_text(nodes)
    return UnitySearchFields(
        title=extract_document_title(document),
        speakers=speakers,
        search_text=search_text,
        node_count=count_nodes(document),
    )
