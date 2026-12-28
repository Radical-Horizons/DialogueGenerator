"""Ce que l'Accueil montre de la scène d'exemple, et les fiches du GDD qu'elle cite."""

from __future__ import annotations

import re
from dataclasses import dataclass

from services.gdd_fiches_service import normalize_id
from services.sample_scene import SAMPLE_SCENE_ID, read_sample_scene
from services.unity_dialogue_search_fields import (
    count_replies,
    extract_explicit_title,
    extract_scene_cast,
    extract_scene_place,
)


@dataclass(frozen=True)
class SampleSceneSummary:
    """Carte de l'exemple à l'Accueil."""

    document_id: str
    title: str
    reply_count: int
    ending_count: int
    excerpt: str
    cast: list[dict[str, str | None]]
    place_name: str | None
    place_tint: str | None


def _ending_count(nodes: list[object]) -> int:
    """Réponses qui terminent la scène."""
    return sum(
        1
        for node in nodes
        if isinstance(node, dict)
        for choice in node.get("choices") or []
        if isinstance(choice, dict) and choice.get("targetNode") == "END"
    )


def _opening_speech(nodes: list[object]) -> str:
    """Première parole de la scène, sans sa didascalie ni ses guillemets, que la carte pose elle-même."""
    opening = nodes[0] if nodes else None
    line = opening.get("line") if isinstance(opening, dict) else None
    return re.sub(r"\*[^*]*\*", "", line).strip("«» \u00a0\u202f") if isinstance(line, str) else ""


def sample_scene_summary() -> SampleSceneSummary:
    """Carte de l'exemple, tirée de son fichier : un texte corrigé la corrige aussi."""
    sample = read_sample_scene()
    nodes = sample.document.get("nodes")
    nodes = nodes if isinstance(nodes, list) else []
    place_name, place_tint, _ = extract_scene_place(sample.scene)
    return SampleSceneSummary(
        document_id=SAMPLE_SCENE_ID,
        title=extract_explicit_title(sample.document) or "",
        reply_count=count_replies(nodes),
        ending_count=_ending_count(nodes),
        excerpt=_opening_speech(nodes),
        cast=extract_scene_cast(sample.scene) or [],
        place_name=place_name,
        place_tint=place_tint,
    )


def sample_scene_entry_ids() -> frozenset[str]:
    """Fiches du GDD dont l'exemple montre le portrait ou l'illustration, par id normalisé."""
    scene = read_sample_scene().scene
    _, _, place_entry_id = extract_scene_place(scene)
    entry_ids = [member["entry_id"] for member in extract_scene_cast(scene) or []]
    return frozenset(normalize_id(entry_id) for entry_id in [*entry_ids, place_entry_id] if entry_id)
