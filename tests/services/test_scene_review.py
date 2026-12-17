"""Relire la scène (story 20.14 lot B) : corps du prompt, ancrage UTF-16, slop joint."""

from __future__ import annotations

from typing import Any, Dict, List

from api.schemas.graph_rewrite import utf16_offset_to_index
from core.llm.llm_client import DummyLLMClient
from services.scene_review import (
    MAX_REVIEW_NOTES,
    SceneReviewLLMResponse,
    anchor_llm_notes,
    build_review_body,
    find_passage,
    note_id,
    review_fields,
    slop_notes,
)

LINE = "Ha. 😀 *Il pose la lime.* Vous ne cédez pas la toile,\nMaîtresse."


def _nodes() -> List[Dict[str, Any]]:
    return [
        {
            "id": "START",
            "speaker": "Grish",
            "line": LINE,
            "choices": [
                {"choiceId": "c1", "text": "Je la garde comme une rune.", "targetNode": "N1"},
                {"text": "Lie l'objet à ma tapeisserie.", "targetNode": "END"},
                {"text": ""},
            ],
        },
        {"id": "N1", "speaker": "Grish", "line": "Je recouds comme une signature.", "choices": []},
        {"id": "EMPTY", "speaker": "Grish", "line": "  ", "choices": []},
    ]


def test_body_lists_each_field_on_a_marked_line() -> None:
    """Chaque réplique et réponse non vide sur une ligne repérée, clé `choiceKeyOf`."""
    body = build_review_body(review_fields(_nodes()), "Uresaïr")
    assert "[START|line] Grish: Ha. 😀 *Il pose la lime.* Vous ne cédez pas la toile, Maîtresse." in body
    assert "[START|choice|c1] Uresaïr: Je la garde comme une rune." in body
    assert "[START|choice|__idx_1] Uresaïr: Lie l'objet à ma tapeisserie." in body
    assert "__idx_2" not in body
    assert "[EMPTY|line]" not in body
    assert f"{MAX_REVIEW_NOTES} notes au plus" in body
    assert "mot pour mot" in body


def test_anchor_converts_to_utf16_and_keeps_related() -> None:
    """Passage après un emoji : positions UTF-16 ; passage lié retrouvé ailleurs."""
    fields = review_fields(_nodes())
    notes = anchor_llm_notes(
        [
            {
                "ref": "[START|line]",
                "kind": "quality",
                "title": "Image",
                "comment": "c",
                "excerpt": "pas la toile",
                "related": [
                    {"ref": "[N1|line]", "excerpt": "comme une signature"},
                    {"ref": "[N1|line]", "excerpt": "introuvable"},
                ],
            }
        ],
        fields,
    )
    assert len(notes) == 1
    note = notes[0]
    assert note.excerpt == "pas la toile"
    python_start = utf16_offset_to_index(LINE, note.start)
    assert LINE[python_start : utf16_offset_to_index(LINE, note.end)] == "pas la toile"
    assert note.start == LINE.index("pas la toile") + 1  # l'emoji compte deux unités
    assert [(r.node_id, r.excerpt) for r in note.related] == [("N1", "comme une signature")]


def test_missing_passage_or_unknown_ref_is_dropped() -> None:
    """Passage introuvable, repère inconnu : note écartée."""
    fields = review_fields(_nodes())
    raw = [
        {"ref": "[START|line]", "kind": "language", "title": "t", "comment": "c", "excerpt": "absent ici", "related": []},
        {"ref": "[NOPE|line]", "kind": "language", "title": "t", "comment": "c", "excerpt": "Ha.", "related": []},
        {"ref": "[START|choice|__idx_1]", "kind": "language", "title": "Faute", "comment": "c", "excerpt": "tapeisserie", "related": []},
    ]
    notes = anchor_llm_notes(raw, fields)
    assert [(n.node_id, n.field, n.choice_id, n.excerpt) for n in notes] == [("START", "choice", "__idx_1", "tapeisserie")]


def test_case_and_line_breaks_are_tolerated() -> None:
    """Casse différente, puis passage cité d'une ligne sur un retour à la ligne."""
    assert find_passage("Vous ne Cédez pas", "vous ne cédez") == (0, 13)
    start, end = find_passage(LINE, "la toile, Maîtresse") or (0, 0)
    assert LINE[start:end] == "la toile,\nMaîtresse"


def test_note_id_is_stable() -> None:
    """Même nœud, champ, plage et sorte : même id."""
    fields = review_fields(_nodes())
    raw = [{"ref": "[N1|line]", "kind": "quality", "title": "t", "comment": "c", "excerpt": "comme une", "related": []}]
    first = anchor_llm_notes(raw, fields)[0]
    second = anchor_llm_notes(raw, fields)[0]
    assert first.id == second.id == note_id(first, "quality")


def test_slop_notes_are_anchored_and_free() -> None:
    """Le relevé heuristique donne des notes `slop` ancrées sur un passage réel."""
    nodes = _nodes()
    nodes[1]["line"] = "Permettez-moi de vous recoudre."
    notes = slop_notes(nodes)
    assert notes, "au moins une tournure du catalogue attendue"
    for note in notes:
        assert note.kind == "slop"
        text = nodes[1]["line"] if note.node_id == "N1" and note.field == "line" else None
        if text is not None:
            assert text[note.start : note.end] == note.excerpt


def test_repetition_gives_one_note_with_other_copies_related() -> None:
    """Un groupe de répétitions = une note ancrée sur la première copie, les autres liées."""
    phrase = "La forge ne dort jamais vraiment."
    nodes = [
        {"id": "START", "line": phrase, "choices": []},
        {"id": "N1", "line": phrase, "choices": []},
        {"id": "N2", "line": phrase, "choices": []},
    ]
    repeated = [note for note in slop_notes(nodes) if note.title == "Passage répété"]
    assert len(repeated) == 1
    note = repeated[0]
    assert note.node_id == "START"
    assert sorted(p.node_id for p in note.related) == ["N1", "N2"]
    for passage in [note, *note.related]:
        assert phrase[passage.start : passage.end] == passage.excerpt


async def test_dummy_client_returns_notes_on_real_passages() -> None:
    """Le client factice cite de vrais passages : ses notes s'ancrent toutes."""
    fields = review_fields(_nodes())
    prompt = build_review_body(fields)
    result = (await DummyLLMClient(delay_seconds=0).generate_variants(prompt, 1, SceneReviewLLMResponse))[0]
    assert isinstance(result, SceneReviewLLMResponse)
    notes = anchor_llm_notes(result.notes, fields)
    assert {n.kind for n in notes} == {"quality", "language"}
    quality = next(n for n in notes if n.kind == "quality")
    assert quality.related
