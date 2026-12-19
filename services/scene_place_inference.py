"""Lieu des scènes qui n'en ont pas : celui gardé par les traces, sinon déduit par un LLM.

Le lieu se choisit à l'écriture d'une scène, dans sa fiche (``Scenes/<id>.scene.json``). Les
scènes écrites avant la fiche n'en ont pas, donc ni décor, ni teinte, ni filigrane à l'accueil.
Ce module rend à chacune un lieu, sans jamais toucher une scène qui en a déjà un :

1. **gardé** : les prompts de génération du dialogue (``data/llm_usage``) citent le lieu choisi
   à la création (bloc ``<location>`` du contexte, ou ``Lieu : …``). S'ils n'en citent qu'un,
   c'est lui, écrit tel quel ;
2. **déduit** : sinon, un LLM lit le début de la scène face aux fiches Lieux du GDD et en
   choisit une ; le lieu est écrit avec ``inferred: true`` (marque « DÉDUIT » dans la fiche,
   qui disparaît dès que l'auteur choisit un lieu).

Une scène sans fiche en reçoit une qui ne porte que le lieu, avec ``castDeduced: true`` : sa
distribution reste déduite du dialogue par le front, comme avant (voir ``utils/sceneSheet.ts``).
"""

from __future__ import annotations

import json
import logging
import os
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Literal, Mapping, Optional, Protocol, Sequence
from uuid import uuid4

from pydantic import BaseModel, Field

from services.document_persistence_service import scene_sheet_path

logger = logging.getLogger(__name__)

PlaceSource = Literal["fiche", "trace", "deduit"]

OPENING_MAX_LINES = 8
OPENING_MAX_CHARS = 3000
SUMMARY_MAX_CHARS = 420

_TAG = re.compile(r"<[^>]+>")
_SPACES = re.compile(r"\s+")
_LOCATION_BLOCK = re.compile(r"<location>(.*?)</location>", re.S)
_LOCATION_NAME = re.compile(r"<nom>(.*?)</nom>", re.S)
_LIEU_LINE = re.compile(r"^\s*Lieu\s*:\s*(.+?)\s*$", re.M)


@dataclass(frozen=True)
class PlaceCandidate:
    """Fiche Lieux du GDD proposée au LLM."""

    entry_id: str
    name: str
    kind: str
    summary: str


@dataclass(frozen=True)
class PlaceDecision:
    """Lieu retenu pour une scène, ou la raison de n'en écrire aucun."""

    document_id: str
    source: Optional[PlaceSource]
    place: Optional[PlaceCandidate]
    reason: str


class ScenePlaceGuess(BaseModel):
    """Réponse structurée du LLM : le numéro d'une fiche de la liste."""

    index: int = Field(..., description="Numéro du lieu choisi dans la liste")
    reason: str = Field(..., description="Une phrase : ce qui, dans la scène, désigne ce lieu")


class PlaceGuesser(Protocol):
    """Appel LLM qui choisit un lieu (injectable pour les tests)."""

    async def __call__(self, prompt: str) -> ScenePlaceGuess:
        """Rend le choix du LLM pour ce prompt."""
        ...


def normalize_place_name(value: str) -> str:
    """Nom comparable : sans accents, casse, apostrophes typographiques ni espaces doubles."""
    folded = unicodedata.normalize("NFKD", value.replace("’", "'"))
    plain = "".join(char for char in folded if not unicodedata.combining(char))
    return _SPACES.sub(" ", plain).strip().lower()


def _clean(text: Any) -> str:
    """Texte d'une section GDD sans balises Notion ni espaces superflus."""
    return _SPACES.sub(" ", _TAG.sub("", str(text or ""))).strip()


def _mapping(record: Mapping[str, Any], key: str) -> Mapping[str, Any]:
    """Sous-objet ``key`` d'une fiche, vide s'il manque ou n'est pas un objet."""
    value = record.get(key)
    return value if isinstance(value, Mapping) else {}


def _summary(record: Mapping[str, Any]) -> str:
    """Résumé court d'une fiche Lieux : résumé IA, sinon résumé de la fiche."""
    values = _mapping(record, "values")
    sections = _mapping(record, "sections")
    for text in (
        values.get("Résumé IA"),
        sections.get("re_sume__ia"),
        sections.get("re_sume__de_la_fiche"),
    ):
        cleaned = _clean(text)
        if cleaned:
            return cleaned[:SUMMARY_MAX_CHARS]
    return ""


def load_place_candidates(gdd_root: Path) -> list[PlaceCandidate]:
    """Fiches Lieux du GDD (shards ``lieux/*.json``), triées par nom.

    Args:
        gdd_root: Dossier ``data/GDD_categories``.

    Returns:
        Une entrée par fiche qui porte un nom et un ``notion_page_id`` ; fichiers illisibles ignorés.
    """
    folder = gdd_root / "lieux"
    candidates: list[PlaceCandidate] = []
    for path in sorted(folder.glob("*.json")) if folder.is_dir() else []:
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            logger.warning("Fiche Lieux illisible ignorée : %s", path)
            continue
        if not isinstance(record, dict):
            continue
        name = str(record.get("Nom") or "").strip()
        entry_id = str(record.get("notion_page_id") or "").strip()
        if not name or not entry_id:
            continue
        values = _mapping(record, "values")
        kind = " · ".join(
            str(values.get(key)).strip() for key in ("Type", "Taille") if values.get(key)
        )
        candidates.append(PlaceCandidate(entry_id, name, kind, _summary(record)))
    return sorted(candidates, key=lambda candidate: normalize_place_name(candidate.name))


def _nodes(document: Any) -> list[Mapping[str, Any]]:
    """Nœuds d'un document Unity (liste historique ou objet ``{nodes}``)."""
    raw = document.get("nodes") if isinstance(document, Mapping) else document
    return [node for node in raw if isinstance(node, Mapping)] if isinstance(raw, list) else []


def scene_opening(document: Any) -> str:
    """Début de la scène dans l'ordre de lecture : ``START``, puis la suite ou la première réponse.

    Args:
        document: Document Unity déjà parsé.

    Returns:
        Les premières répliques, ``Locuteur : texte``, bornées à ``OPENING_MAX_CHARS``.
    """
    nodes = _nodes(document)
    by_id = {str(node.get("id")): node for node in nodes}
    current = by_id.get("START") or (nodes[0] if nodes else None)
    lines: list[str] = []
    seen: set[str] = set()
    while current is not None and len(lines) < OPENING_MAX_LINES:
        node_id = str(current.get("id"))
        if node_id in seen:
            break
        seen.add(node_id)
        line = str(current.get("line") or "").strip()
        if line:
            speaker = str(current.get("speaker") or "").strip()
            lines.append(f"{speaker} : {line}" if speaker else line)
        following = current.get("nextNode")
        if not following:
            choices = current.get("choices")
            first = choices[0] if isinstance(choices, list) and choices else None
            following = first.get("targetNode") if isinstance(first, Mapping) else None
        current = by_id.get(str(following)) if following else None
    return "\n".join(lines)[:OPENING_MAX_CHARS]


def kept_place_from_prompts(
    prompts: Iterable[Optional[str]], candidates: Sequence[PlaceCandidate]
) -> Optional[PlaceCandidate]:
    """Lieu cité par les prompts de génération du dialogue, s'il n'y en a qu'un.

    Le lieu choisi à la création entre dans le contexte du prompt : bloc ``<location>`` d'une
    fiche (``<nom>``), ou ligne ``Lieu : …`` sans contexte structuré. Plusieurs lieux cités
    (fiches liées en plus du lieu de la scène) : rien n'est sûr, la déduction tranche.

    Args:
        prompts: Prompts complets des appels LLM du dialogue.
        candidates: Fiches Lieux connues.

    Returns:
        La fiche, ou ``None`` si aucun lieu connu, ou plusieurs, n'est cité.
    """
    by_name = {normalize_place_name(candidate.name): candidate for candidate in candidates}
    found: dict[str, PlaceCandidate] = {}
    for prompt in prompts:
        if not prompt:
            continue
        names = [
            match.group(1)
            for block in _LOCATION_BLOCK.findall(prompt)
            for match in _LOCATION_NAME.finditer(block)
        ]
        names += _LIEU_LINE.findall(prompt)
        for name in names:
            candidate = by_name.get(normalize_place_name(_clean(name)))
            if candidate is not None:
                found[candidate.entry_id] = candidate
    return next(iter(found.values())) if len(found) == 1 else None


def build_place_prompt(
    title: str, opening: str, candidates: Sequence[PlaceCandidate]
) -> str:
    """Prompt de déduction : la scène, puis la liste numérotée des lieux du GDD.

    Args:
        title: Titre de la scène (nom du fichier).
        opening: Début de la scène (:func:`scene_opening`).
        candidates: Fiches Lieux, dans l'ordre de leur numéro.

    Returns:
        Le prompt utilisateur.
    """
    listing = "\n".join(
        f"[{index}] {candidate.name}"
        + (f" ({candidate.kind})" if candidate.kind else "")
        + (f" — {candidate.summary}" if candidate.summary else "")
        for index, candidate in enumerate(candidates)
    )
    return (
        "Voici le début d'une scène de dialogue d'un RPG, puis la liste des lieux de son univers.\n"
        "Choisis le lieu où se déroule la scène. Préfère le lieu le plus précis qui convient "
        "(une salle ou un secteur nommé plutôt que la région qui le contient). "
        "Si la scène ne le dit pas, choisis le plus vraisemblable d'après les personnages, "
        "le décor décrit et les mots employés.\n\n"
        f"TITRE : {title}\n\nDÉBUT DE LA SCÈNE :\n{opening}\n\nLIEUX :\n{listing}\n\n"
        "Réponds par le numéro du lieu et une phrase de justification."
    )


PLACE_SYSTEM_PROMPT = (
    "Tu es l'archiviste d'un univers de fiction. Tu rattaches une scène au lieu du GDD où elle "
    "se déroule. Tu choisis toujours un numéro de la liste fournie."
)


def scene_sheet_place(sheet: Optional[Mapping[str, Any]]) -> Optional[str]:
    """Nom du lieu d'une fiche de scène, ``None`` sans fiche ou sans lieu."""
    place = sheet.get("place") if isinstance(sheet, Mapping) else None
    name = place.get("name") if isinstance(place, Mapping) else None
    return name.strip() if isinstance(name, str) and name.strip() else None


def read_sheet(path: Path) -> Optional[dict[str, Any]]:
    """Fiche de scène sur disque ; ``None`` si absente. Illisible : erreur (on n'écrase rien)."""
    if not path.exists():
        return None
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError(f"Fiche de scène inattendue (objet attendu) : {path}")
    return payload


def sheet_with_place(
    sheet: Optional[Mapping[str, Any]], place: PlaceCandidate, source: PlaceSource
) -> dict[str, Any]:
    """Fiche avec ce lieu ; une fiche absente naît avec le lieu seul et sa distribution déduite.

    Args:
        sheet: Fiche existante (sans lieu), ou ``None``.
        place: Lieu retenu.
        source: ``trace`` (gardé tel quel) ou ``deduit`` (marqué ``inferred``).

    Returns:
        La fiche à écrire.
    """
    written: dict[str, Any] = {"entryId": place.entry_id, "name": place.name}
    if source == "deduit":
        written["inferred"] = True
    if sheet is None:
        return {
            "npcs": [],
            "pc": None,
            "place": written,
            "brief": "",
            "linkedEntries": [],
            "castDeduced": True,
        }
    return {**sheet, "place": written}


def write_sheet(path: Path, sheet: Mapping[str, Any]) -> None:
    """Écrit la fiche atomiquement (fichier temporaire puis remplacement)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    try:
        temporary.write_text(json.dumps(sheet, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


async def decide_scene_place(
    document_id: str,
    document: Any,
    sheet: Optional[Mapping[str, Any]],
    prompts: Iterable[Optional[str]],
    candidates: Sequence[PlaceCandidate],
    guess: Optional[PlaceGuesser],
) -> PlaceDecision:
    """Lieu d'une scène : celui de sa fiche, sinon celui des traces, sinon la déduction.

    Args:
        document_id: Identifiant de la scène.
        document: Document Unity parsé.
        sheet: Fiche de scène existante, ou ``None``.
        prompts: Prompts des générations du dialogue.
        candidates: Fiches Lieux du GDD.
        guess: Appel LLM ; ``None`` = ne rien déduire (plan sans dépense).

    Returns:
        La décision ; ``source == "fiche"`` signifie qu'il n'y a rien à écrire.
    """
    existing = scene_sheet_place(sheet)
    if existing:
        return PlaceDecision(document_id, "fiche", None, f"lieu déjà choisi : {existing}")
    kept = kept_place_from_prompts(prompts, candidates)
    if kept is not None:
        return PlaceDecision(document_id, "trace", kept, "cité par le prompt de génération")
    if not candidates:
        return PlaceDecision(document_id, None, None, "aucune fiche Lieux dans le GDD")
    opening = scene_opening(document)
    if not opening:
        return PlaceDecision(document_id, None, None, "scène vide")
    if guess is None:
        return PlaceDecision(document_id, None, None, "à déduire")
    answer = await guess(build_place_prompt(document_id, opening, candidates))
    if not 0 <= answer.index < len(candidates):
        return PlaceDecision(document_id, None, None, f"réponse hors liste : {answer.index}")
    return PlaceDecision(document_id, "deduit", candidates[answer.index], answer.reason.strip())


def apply_decision(base_dir: Path, decision: PlaceDecision) -> bool:
    """Écrit le lieu décidé dans la fiche, en relisant la fiche juste avant (jamais d'écrasement).

    Args:
        base_dir: Dossier des documents (``Assets/Dialogue``).
        decision: Décision de :func:`decide_scene_place`.

    Returns:
        ``True`` si la fiche a été écrite.
    """
    if decision.place is None or decision.source not in ("trace", "deduit"):
        return False
    path = scene_sheet_path(base_dir, decision.document_id)
    current = read_sheet(path)
    if scene_sheet_place(current):
        return False
    write_sheet(path, sheet_with_place(current, decision.place, decision.source))
    return True
