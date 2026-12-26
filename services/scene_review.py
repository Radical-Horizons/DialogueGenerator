"""Relire la scène (story 20.14 lot B) : prompt d'une passe, ancrage des notes, slop joint.

Le corps du prompt cite chaque réplique et chaque réponse sur une ligne repérée
(``[node_id|line]``, ``[node_id|choice|clé]``) ; le modèle rend des notes qui citent un passage
mot pour mot (:class:`SceneReviewLLMResponse`). Le serveur retrouve chaque passage dans le texte
brut du champ visé et le convertit en positions UTF-16 ; une note dont le passage est introuvable
est écartée. Le relevé heuristique (`AISlopDetector`) s'ajoute sans coût, même si le modèle ne
rend rien.
"""

from __future__ import annotations

import hashlib
import logging
import re
from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Literal, Optional, Sequence, Tuple

from pydantic import BaseModel, Field

from utils.utf16 import utf16_length
from models.scene_review import SceneReviewNote, SceneReviewPassage
from models.llm_usage import SCENE_REVIEW_ENDPOINT
from services.ai_slop_detector import AISlopDetector, SlopOccurrenceInternal
from services.generation_stream import unusable_answer_message

logger = logging.getLogger(__name__)

SCENE_REVIEW_USAGE_ENDPOINT = SCENE_REVIEW_ENDPOINT
"""Libellé d'usage des appels de relecture."""

MAX_REVIEW_NOTES = 30
"""Notes du modèle gardées au plus par passe."""

MAX_SLOP_NOTES = 30
"""Notes heuristiques gardées au plus par passe."""

REVIEW_COMPLETION_TOKENS = 2500
"""Réponse attendue : une trentaine de notes courtes."""

REVIEW_INSTRUCTION = (
    "Relire la scène : qualité d'écriture et langue (fautes, accords, tournures répétées)."
)
"""Consigne de scène passée au contexte commun."""


class SceneReviewLLMRelated(BaseModel):
    """Autre passage concerné par une note."""

    ref: str = Field(..., description="Repère de la ligne, tel quel : `[node_id|line]` ou `[node_id|choice|clé]`")
    excerpt: str = Field(..., description="Passage cité mot pour mot dans cette ligne")


class SceneReviewLLMNote(BaseModel):
    """Note rendue par le modèle, sans positions."""

    ref: str = Field(..., description="Repère de la ligne qui contient le passage, tel quel")
    kind: Literal["quality", "language"] = Field(
        ..., description="`quality` : écriture (tournure, répétition, cliché) ; `language` : faute, accord, ponctuation"
    )
    title: str = Field(..., description="Titre court, ex. : Tournure fréquente « comme une … »")
    comment: str = Field(..., description="Une ou deux phrases pour l'auteur")
    excerpt: str = Field(..., description="Passage concerné, cité mot pour mot (quelques mots)")
    related: List[SceneReviewLLMRelated] = Field(
        ..., description="Autres passages concernés (tournure répétée) ; liste vide sinon"
    )


class SceneReviewLLMResponse(BaseModel):
    """Sortie structurée imposée au modèle."""

    notes: List[SceneReviewLLMNote] = Field(..., description=f"{MAX_REVIEW_NOTES} notes au plus ; liste vide si rien à relever")


@dataclass(frozen=True)
class ReviewField:
    """Texte d'une réplique ou d'une réponse, tel que repéré dans le prompt."""

    node_id: str
    field: Literal["line", "choice"]
    choice_id: Optional[str]
    text: str
    speaker: str

    @property
    def ref(self) -> str:
        """Repère de la ligne dans le prompt (sans crochets)."""
        if self.field == "line":
            return f"{self.node_id}|line"
        return f"{self.node_id}|choice|{self.choice_id}"


def choice_key(choice: Dict[str, Any], index: int) -> str:
    """Clé d'une réponse, comme ``choiceKeyOf`` du front : ``choiceId``, sinon ``__idx_<i>``."""
    choice_id = choice.get("choiceId")
    if isinstance(choice_id, str):
        return choice_id
    return f"__idx_{index}"


def review_fields(nodes: Sequence[Dict[str, Any]]) -> List[ReviewField]:
    """Champs non vides de la scène, dans l'ordre du document."""
    fields: List[ReviewField] = []
    for node in nodes:
        if not isinstance(node, dict) or node.get("id") is None:
            continue
        node_id = str(node["id"])
        speaker = str(node.get("speaker") or "PNJ")
        line = node.get("line")
        if isinstance(line, str) and line.strip():
            fields.append(ReviewField(node_id, "line", None, line, speaker))
        choices = node.get("choices")
        if not isinstance(choices, list):
            continue
        for index, choice in enumerate(choices):
            if not isinstance(choice, dict):
                continue
            text = choice.get("text")
            if isinstance(text, str) and text.strip():
                fields.append(ReviewField(node_id, "choice", choice_key(choice, index), text, "PJ"))
    return fields


def _one_line(text: str) -> str:
    return re.sub(r"\s*\n\s*", " ", text).strip()


def build_review_body(fields: Sequence[ReviewField], player_label: str = "PJ") -> str:
    """Corps du prompt (section instructions de scène) d'une passe de relecture.

    Args:
        fields: Champs de la scène.
        player_label: Nom du PJ, pour les réponses.

    Returns:
        Consigne, règles de sortie et le texte de la scène, une ligne repérée par champ.
    """
    lines = [
        "TÂCHE PARTICULIÈRE — RELIRE LA SCÈNE.",
        "Pour cette requête, n'écris pas de nœud de dialogue : ignore le format de nœud, de "
        "réponses et de tests décrit dans le contrat. Rends seulement des notes de relecture.",
        "",
        "Relève ce qui mérite l'attention de l'auteur :",
        "- qualité d'écriture (`quality`) : tournure qui revient d'une réplique à l'autre, cliché, "
        "lourdeur, incohérence de voix ;",
        "- langue (`language`) : faute d'orthographe, accord, conjugaison, ponctuation.",
        "",
        "Règles :",
        f"- {MAX_REVIEW_NOTES} notes au plus, les plus utiles d'abord ; aucune note si rien ne le mérite.",
        "- `ref` reprend le repère de la ligne tel quel, crochets compris.",
        "- `excerpt` cite le passage mot pour mot, tel qu'il est écrit dans cette ligne "
        "(quelques mots, astérisques exclus) ; jamais une correction.",
        "- `related` : les autres passages concernés (même tournure ailleurs), chacun avec son repère.",
        "- Titre court ; commentaire d'une ou deux phrases, en français.",
        "",
        "Texte de la scène :",
    ]
    for item in fields:
        who = player_label if item.field == "choice" else item.speaker
        lines.append(f"[{item.ref}] {who}: {_one_line(item.text)}")
    return "\n".join(lines)


def _parse_ref(ref: str) -> Optional[Tuple[str, str, Optional[str]]]:
    raw = ref.strip().strip("[]").strip()
    parts = raw.split("|")
    if len(parts) == 2 and parts[1] == "line" and parts[0]:
        return parts[0], "line", None
    if len(parts) >= 3 and parts[1] == "choice" and parts[0]:
        return parts[0], "choice", "|".join(parts[2:])
    return None


def find_passage(text: str, excerpt: str) -> Optional[Tuple[int, int]]:
    """Bornes Python du passage dans ``text`` : exact, puis sans la casse, puis espaces souples.

    Returns:
        ``(début, fin)`` de la première occurrence, ou ``None``.
    """
    needle = excerpt.strip().strip("*").strip()
    if not needle:
        return None
    index = text.find(needle)
    if index >= 0:
        return index, index + len(needle)
    index = text.lower().find(needle.lower())
    if index >= 0 and len(text.lower()) == len(text):
        return index, index + len(needle)
    words = needle.split()
    match = re.search(r"\s+".join(re.escape(word) for word in words), text, re.IGNORECASE)
    if match:
        return match.start(), match.end()
    return None


def _passage(item: ReviewField, excerpt: str) -> Optional[SceneReviewPassage]:
    found = find_passage(item.text, excerpt)
    if found is None:
        return None
    start, end = found
    return SceneReviewPassage(
        node_id=item.node_id,
        field=item.field,
        choice_id=item.choice_id,
        start=utf16_length(item.text[:start]),
        end=utf16_length(item.text[:end]),
        excerpt=item.text[start:end],
    )


def note_id(passage: SceneReviewPassage, kind: str) -> str:
    """Identifiant stable d'une note : nœud, champ, plage et sorte."""
    key = f"{passage.node_id}|{passage.field}|{passage.choice_id or ''}|{passage.start}|{passage.end}|{kind}"
    return hashlib.sha1(key.encode("utf-8")).hexdigest()[:16]


def _index(fields: Iterable[ReviewField]) -> Dict[Tuple[str, str, Optional[str]], ReviewField]:
    return {(f.node_id, f.field, f.choice_id): f for f in fields}


def _note(passage: SceneReviewPassage, kind: str, title: str, comment: str, related: List[SceneReviewPassage]) -> SceneReviewNote:
    return SceneReviewNote(
        **passage.model_dump(),
        id=note_id(passage, kind),
        kind=kind,  # type: ignore[arg-type]
        title=title.strip() or "Note de relecture",
        comment=comment.strip(),
        related=related,
    )


def anchor_llm_notes(raw: Sequence[Any], fields: Sequence[ReviewField]) -> List[SceneReviewNote]:
    """Notes du modèle ancrées sur le texte ; passage introuvable ⇒ note écartée.

    Args:
        raw: Notes rendues (modèles ou dicts).
        fields: Champs de la scène.

    Returns:
        Au plus :data:`MAX_REVIEW_NOTES` notes, sans doublon d'identifiant.
    """
    by_ref = _index(fields)
    notes: List[SceneReviewNote] = []
    seen: set[str] = set()
    for entry in raw:
        try:
            item = entry if isinstance(entry, SceneReviewLLMNote) else SceneReviewLLMNote.model_validate(entry)
        except Exception as exc:  # noqa: BLE001 — une note mal formée n'arrête pas la passe
            logger.warning("scene-review : note mal formée écartée (%s)", exc)
            continue
        parsed = _parse_ref(item.ref)
        target = by_ref.get(parsed) if parsed else None
        passage = _passage(target, item.excerpt) if target else None
        if passage is None:
            logger.info("scene-review : passage introuvable, note écartée (ref=%s)", item.ref)
            continue
        related: List[SceneReviewPassage] = []
        for other in item.related:
            other_ref = _parse_ref(other.ref)
            other_target = by_ref.get(other_ref) if other_ref else None
            other_passage = _passage(other_target, other.excerpt) if other_target else None
            if other_passage is not None and other_passage != passage:
                related.append(other_passage)
        note = _note(passage, item.kind, item.title, item.comment, related)
        if note.id in seen:
            continue
        seen.add(note.id)
        notes.append(note)
        if len(notes) == MAX_REVIEW_NOTES:
            break
    return notes


def notes_of_response(result: Any, fields: Sequence[ReviewField]) -> List[SceneReviewNote]:
    """Notes d'une réponse du client LLM.

    Raises:
        ValueError: Réponse inutilisable (phrase pour l'auteur).
    """
    if isinstance(result, SceneReviewLLMResponse):
        raw: Sequence[Any] = result.notes
    elif isinstance(result, dict) and isinstance(result.get("notes"), list):
        raw = result["notes"]
    else:
        logger.error("Relecture inutilisable (%s) : %.500s", type(result).__name__, result)
        raise ValueError(unusable_answer_message(result, length_is_a_setting=False))
    return anchor_llm_notes(raw, fields)


_SLOP_TITLES = {
    "gpt_ism": "Tournure de modèle « {span} »",
    "generic_phrase": "Formule toute faite « {span} »",
    "repetition": "Passage répété",
}


def _slop_field(occurrence: SlopOccurrenceInternal, nodes_by_id: Dict[str, Dict[str, Any]]) -> Optional[ReviewField]:
    node = nodes_by_id.get(occurrence.node_id)
    if node is None:
        return None
    if occurrence.field == "line":
        line = node.get("line")
        return ReviewField(occurrence.node_id, "line", None, line, "") if isinstance(line, str) else None
    match = re.fullmatch(r"choice_(\d+)", occurrence.field)
    choices = node.get("choices")
    if not match or not isinstance(choices, list):
        return None
    index = int(match.group(1))
    if index >= len(choices) or not isinstance(choices[index], dict):
        return None
    text = choices[index].get("text")
    if not isinstance(text, str):
        return None
    return ReviewField(occurrence.node_id, "choice", choice_key(choices[index], index), text, "PJ")


def slop_notes(nodes: Sequence[Dict[str, Any]]) -> List[SceneReviewNote]:
    """Relevé heuristique du slop sur les mêmes champs, ancré sur ``matched_span``, sans coût.

    Une répétition porte les autres occurrences du même texte en passages liés.
    """
    wrapped = [
        {"id": str(node["id"]), "type": "dialogueNode", "data": node}
        for node in nodes
        if isinstance(node, dict) and node.get("id") is not None
    ]
    nodes_by_id = {str(node["id"]): node for node in nodes if isinstance(node, dict) and node.get("id") is not None}
    try:
        result = AISlopDetector.detect(wrapped, [])
    except Exception:  # noqa: BLE001 — l'heuristique ne doit pas faire échouer une passe payée
        logger.exception("scene-review : relevé du slop en échec")
        return []
    anchored: List[Tuple[SlopOccurrenceInternal, SceneReviewPassage]] = []
    for occurrence in result.occurrences:
        item = _slop_field(occurrence, nodes_by_id)
        passage = _passage(item, occurrence.matched_span) if item else None
        if passage is not None:
            anchored.append((occurrence, passage))
    notes: List[SceneReviewNote] = []
    seen: set[str] = set()
    grouped: set[str] = set()
    for occurrence, passage in anchored:
        related: List[SceneReviewPassage] = []
        if occurrence.kind == "repetition":
            # Une note par groupe : la première copie l'ancre, les autres en sont les passages liés.
            same = " ".join(passage.excerpt.lower().split())
            if same in grouped:
                continue
            grouped.add(same)
            related = [
                other
                for other_occurrence, other in anchored
                if other_occurrence.kind == "repetition"
                and other != passage
                and " ".join(other.excerpt.lower().split()) == same
            ]
        title = _SLOP_TITLES.get(occurrence.kind, "Tournure relevée").format(span=passage.excerpt)
        note = _note(passage, "slop", title, occurrence.suggestion, related)
        if note.id in seen:
            continue
        seen.add(note.id)
        notes.append(note)
        if len(notes) == MAX_SLOP_NOTES:
            break
    return notes
