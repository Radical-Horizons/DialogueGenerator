"""Détection heuristique de « AI slop » sur le texte des nœuds de dialogue (FR43)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

from services.ai_slop_default_catalog import DEFAULT_GENERIC_PHRASES, DEFAULT_GPT_ISMS
from services.graph_choice_slots import split_test_node_id


def _normalize_phrase(text: str) -> str:
    """Normalise pour comparaison de répétitions (casse, espaces)."""
    t = text.strip().lower()
    t = re.sub(r"\s+", " ", t)
    return t


def _choices_of(node: Optional[Dict[str, Any]]) -> List[Any]:
    data = node.get("data") if node else None
    choices = data.get("choices") if isinstance(data, dict) else None
    return choices if isinstance(choices, list) else []


def _resolve_choice_index_from_stable_handle(choices: List[Any], stable: str) -> Optional[int]:
    """Retrouve l'index du choix pour un ``sourceHandle`` ``choice:{stableId}``."""
    for idx, ch in enumerate(choices):
        if not isinstance(ch, dict):
            continue
        cid = ch.get("choiceId")
        if cid == stable:
            return idx
        idx_m = re.match(r"^__idx_(\d+)$", stable)
        if idx_m and int(idx_m.group(1)) == idx:
            return idx
    return None


def _is_choice_edge(edge: Dict[str, Any], edge_data: Dict[str, Any]) -> bool:
    handle = edge.get("sourceHandle")
    return edge_data.get("edgeType") == "choice" or (isinstance(handle, str) and handle.startswith("choice:"))


def _choice_index_of_edge(
    edge: Dict[str, Any], edge_data: Dict[str, Any], nodes_by_id: Dict[str, Dict[str, Any]]
) -> Optional[int]:
    """Rang de la réponse d'où part l'arête : ``choiceIndex``, sinon l'id de la barre, sinon la poignée."""
    source, target = str(edge["source"]), str(edge["target"])
    index = edge_data.get("choiceIndex")
    if isinstance(index, (int, float)):
        return int(index)
    parsed = split_test_node_id(target)
    if parsed and parsed[0] == source:
        return parsed[1]
    handle = edge.get("sourceHandle")
    if isinstance(handle, str) and handle.startswith("choice:"):
        return _resolve_choice_index_from_stable_handle(_choices_of(nodes_by_id.get(source)), handle[7:])
    return None


def _build_test_node_parent_choice_map(
    nodes_by_id: Dict[str, Dict[str, Any]],
    edges: Sequence[Dict[str, Any]],
) -> Dict[str, Tuple[str, int]]:
    """Pour chaque TestNode : (id du dialogue parent, index du choix).

    Utilise les arêtes de type choix vers barre de test, puis repli sur le motif d'id
    ``test-node-…-choice-N`` si besoin (graphes sans ``choiceIndex`` sur l'arête).
    """
    test_ids = {node_id for node_id, node in nodes_by_id.items() if node_id and node.get("type") == "testNode"}
    mapping: Dict[str, Tuple[str, int]] = {}
    for edge in edges or ():
        if not isinstance(edge, dict) or not edge.get("source") or str(edge.get("target")) not in test_ids:
            continue
        data = edge.get("data")
        edge_data: Dict[str, Any] = data if isinstance(data, dict) else {}
        if not _is_choice_edge(edge, edge_data):
            continue
        index = _choice_index_of_edge(edge, edge_data, nodes_by_id)
        if index is not None:
            mapping[str(edge["target"])] = (str(edge["source"]), index)

    for node_id in test_ids - mapping.keys():
        parsed = split_test_node_id(node_id)
        if parsed:
            mapping[node_id] = parsed
    return mapping


def _copies_parent_choice(
    segment: TextSegment,
    nodes_by_id: Dict[str, Dict[str, Any]],
    test_parent_map: Dict[str, Tuple[str, int]],
) -> bool:
    """Vrai pour la ``line`` d'un TestNode qui recopie le libellé du choix parent.

    La barre de test est un nœud physique distinct dans React Flow / JSON, mais ce texte
    n'est pas une « répétition » narrative au sens AI slop.
    """
    parent = test_parent_map.get(segment.node_id)
    if segment.field != "line" or parent is None:
        return False
    parent_id, index = parent
    choices = _choices_of(nodes_by_id.get(parent_id))
    choice = choices[index] if 0 <= index < len(choices) else None
    text = choice.get("text") if isinstance(choice, dict) else None
    return isinstance(text, str) and _normalize_phrase(segment.text) == _normalize_phrase(text)


def _display_id(node: Dict[str, Any], data: Dict[str, Any], fallback: str) -> str:
    sid = data.get("stableId")
    if isinstance(sid, str) and sid.strip():
        return sid.strip()
    nid = data.get("id")
    if isinstance(nid, str) and nid.strip():
        return nid.strip()
    return fallback


@dataclass
class AiSlopDetectionOptionsData:
    """Options runtime alignées sur le schéma API."""

    include_gpt_isms: bool = True
    include_repetitions: bool = True
    include_generic_phrases: bool = True
    custom_keywords: List[str] = field(default_factory=list)


@dataclass
class TextSegment:
    """Segment textuel indexé dans un nœud."""

    node_id: str
    node_display_id: str
    field: str
    text: str


@dataclass
class SlopOccurrenceInternal:
    kind: Literal["gpt_ism", "repetition", "generic_phrase"]
    node_id: str
    node_display_id: str
    field: str
    excerpt: str
    matched_span: str
    suggestion: str


@dataclass
class RepetitionGroupInternal:
    normalized_phrase: str
    occurrence_count: int
    node_ids: List[str]
    sample_excerpt: str


@dataclass
class AiSlopDetectionResult:
    """Résultat interne du scan."""

    occurrences: List[SlopOccurrenceInternal] = field(default_factory=list)
    repetition_groups: List[RepetitionGroupInternal] = field(default_factory=list)
    message: Optional[str] = None


_EXCERPT_LEN = 400
_REPETITION_SUGGESTION = (
    "Varier la formulation ou fusionner les passages redondants pour éviter l’effet « copier-coller »."
)
_CUSTOM_KEYWORD_SUGGESTION = "Adapter ou retirer ce motif personnalisé selon le contexte de scène."

#: Famille, motif en minuscules, conseil.
_SearchTerm = Tuple[Literal["gpt_ism", "generic_phrase"], str, str]


def _search_terms(options: AiSlopDetectionOptionsData) -> List[_SearchTerm]:
    terms: List[_SearchTerm] = []
    if options.include_gpt_isms:
        terms.extend(("gpt_ism", pattern.lower(), suggestion) for pattern, suggestion in DEFAULT_GPT_ISMS)
    if options.include_generic_phrases:
        terms.extend(
            ("generic_phrase", pattern.lower(), suggestion) for pattern, suggestion in DEFAULT_GENERIC_PHRASES
        )
    keywords = (str(keyword).strip().lower() for keyword in options.custom_keywords)
    terms.extend(("gpt_ism", keyword, _CUSTOM_KEYWORD_SUGGESTION) for keyword in keywords if keyword)
    return terms


def _occurrence(
    kind: Literal["gpt_ism", "repetition", "generic_phrase"], segment: TextSegment, span: str, suggestion: str
) -> SlopOccurrenceInternal:
    return SlopOccurrenceInternal(
        kind=kind,
        node_id=segment.node_id,
        node_display_id=segment.node_display_id,
        field=segment.field,
        excerpt=segment.text[:_EXCERPT_LEN],
        matched_span=span,
        suggestion=suggestion,
    )


class AISlopDetector:
    """Scanne les nœuds pour GPT-isms, répétitions et phrases génériques."""

    _MIN_REPETITION_LEN: int = 12

    @classmethod
    def extract_segments(cls, nodes: Sequence[Dict[str, Any]]) -> List[TextSegment]:
        """Extrait les lignes et libellés de choix pertinents."""
        out: List[TextSegment] = []
        for node in nodes:
            if not isinstance(node, dict):
                continue
            nid = str(node.get("id", "") or "")
            data = node.get("data")
            if not isinstance(data, dict):
                continue
            disp = _display_id(node, data, nid)
            ntype = str(node.get("type", "") or "")
            if ntype != "dialogueNode" and "line" not in data:
                continue
            line = data.get("line")
            if isinstance(line, str) and line.strip():
                out.append(TextSegment(nid, disp, "line", line.strip()))
            choices = data.get("choices")
            if isinstance(choices, list):
                for i, c in enumerate(choices):
                    if isinstance(c, dict):
                        tx = c.get("text")
                        if isinstance(tx, str) and tx.strip():
                            out.append(TextSegment(nid, disp, f"choice_{i}", tx.strip()))
        return out

    @classmethod
    def detect(
        cls,
        nodes: Sequence[Dict[str, Any]],
        edges: Sequence[Dict[str, Any]],
        options: Optional[AiSlopDetectionOptionsData] = None,
    ) -> AiSlopDetectionResult:
        """Analyse le graphe.

        Les ``edges`` servent à relier les TestNodes au choix dialogue parent pour ne pas
        traiter comme « répétition » la recopie du libellé de choix sur la barre de test.
        """
        opts = options or AiSlopDetectionOptionsData()
        result = AiSlopDetectionResult()

        if not nodes:
            result.message = "Aucun nœud à analyser."
            return result

        segments = cls.extract_segments(nodes)
        if not segments:
            result.message = (
                "Aucun texte de dialogue ou de choix trouvé dans les nœuds (graphe vide ou "
                "sans contenu textuel)."
            )
            return result

        if not (
            opts.include_gpt_isms
            or opts.include_repetitions
            or opts.include_generic_phrases
            or opts.custom_keywords
        ):
            result.message = "Toutes les familles de détection sont désactivées."
            return result

        if opts.include_repetitions:
            nodes_by_id = {
                str(node["id"]): node
                for node in nodes
                if isinstance(node, dict) and node.get("id") is not None
            }
            test_parents = _build_test_node_parent_choice_map(nodes_by_id, edges)
            cls._add_repetitions(
                result,
                [seg for seg in segments if not _copies_parent_choice(seg, nodes_by_id, test_parents)],
            )
        cls._add_matches(result, segments, _search_terms(opts))
        return result

    @classmethod
    def _add_repetitions(cls, result: AiSlopDetectionResult, segments: Sequence[TextSegment]) -> None:
        by_phrase: Dict[str, List[TextSegment]] = {}
        for segment in segments:
            phrase = _normalize_phrase(segment.text)
            if len(phrase) >= cls._MIN_REPETITION_LEN:
                by_phrase.setdefault(phrase, []).append(segment)

        for phrase, repeated in by_phrase.items():
            if len(repeated) < 2:
                continue
            result.repetition_groups.append(
                RepetitionGroupInternal(
                    normalized_phrase=phrase,
                    occurrence_count=len(repeated),
                    node_ids=list(dict.fromkeys(segment.node_id for segment in repeated)),
                    sample_excerpt=repeated[0].text[:200],
                )
            )
            result.occurrences.extend(
                _occurrence("repetition", segment, segment.text[:_EXCERPT_LEN], _REPETITION_SUGGESTION)
                for segment in repeated
            )

    @staticmethod
    def _add_matches(
        result: AiSlopDetectionResult, segments: Sequence[TextSegment], terms: Sequence[_SearchTerm]
    ) -> None:
        for segment in segments:
            lowered = segment.text.lower()
            for kind, term, suggestion in terms:
                start = lowered.find(term)
                while start >= 0:
                    end = start + len(term)
                    result.occurrences.append(_occurrence(kind, segment, segment.text[start:end], suggestion))
                    start = lowered.find(term, end)
