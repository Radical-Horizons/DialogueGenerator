"""Renommer une mécanique (story 20.19 lot B, R21) : occurrences, renommage, cible, documents.

Les attendus du document partagé (``tests/fixtures/mechanics_occurrences.json``) sont aussi relus
par ``frontend/src/utils/mechanicsOccurrences.test.ts`` : serveur et front comptent pareil.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List, Mapping, Optional

import pytest

from services.dialogue_access import DialogueCapabilities
from services.document_persistence_service import PersistedDocument
from services.edit_journal_service import PersistedEditJournal
from services.scene_files import DialogueRevisionConflictError
from services.mechanics_rename import (
    MechanicRenameSourceError,
    MechanicsRenameService,
    MechanicTargetNotInCatalogError,
    find_occurrences,
    fold,
    rename_in_document,
    resolve_target,
    split_test,
    trait_catalog_names,
)

FIXTURE: Dict[str, Any] = json.loads(
    (Path(__file__).resolve().parents[1] / "fixtures" / "mechanics_occurrences.json").read_text(encoding="utf-8")
)
CASES = FIXTURE["cases"]


@pytest.mark.parametrize("case", CASES, ids=[f"{c['kind']}:{c['from']}" for c in CASES])
def test_shared_fixture_occurrences_and_rename(case: Dict[str, Any]) -> None:
    """Occurrences, document renommé et compte : ceux des attendus partagés avec le front."""
    occurrences = [item.to_dict() for item in find_occurrences(FIXTURE["document"], case["kind"], case["from"], case["to"])]
    renamed, count = rename_in_document(FIXTURE["document"], case["kind"], case["from"], case["to"])

    assert occurrences == case["occurrences"]
    assert renamed == case["renamed"]
    assert count == case["count"]


def test_rename_never_mutates_the_input() -> None:
    """Le document reçu reste intact : le renommage travaille sur une copie."""
    before = json.dumps(FIXTURE["document"], sort_keys=True)
    rename_in_document(FIXTURE["document"], "flag", "DETTE_REGLEE", "CADRAN_EMPORTE")
    assert json.dumps(FIXTURE["document"], sort_keys=True) == before


def test_skill_rename_keeps_attribute_and_difficulty() -> None:
    """Seule la compétence d'un test change ; caractéristique et DD restent."""
    document = {"nodes": [{"id": "START", "choices": [{"text": "x", "test": "Raison+Rhetorik:8"}]}]}
    renamed, count = rename_in_document(document, "skill", "rhetorik", "Rhetorique")
    assert count == 1
    assert renamed["nodes"][0]["choices"][0]["test"] == "Raison+Rhetorique:8"


def test_flag_declaration_merges_into_an_existing_target() -> None:
    """Une déclaration renommée vers un flag déjà déclaré disparaît (pas de doublon)."""
    case = next(c for c in CASES if c["to"] == "CADRAN_EMPORTE")
    ids = [item["flagId"] for item in case["renamed"]["dialogueFlags"]]
    assert ids == ["CADRAN_EMPORTE", "PLAYER_KILLED_BOSS"]


def test_value_already_equal_to_target_is_not_an_occurrence() -> None:
    """« empathique » → `Empathique` ne compte pas les `Empathique` déjà écrits."""
    document = {
        "nodes": [
            {
                "id": "START",
                "choices": [
                    {"text": "a", "traitRequirements": [{"trait": "Empathique", "minValue": 1}]},
                    {"text": "b", "traitRequirements": [{"trait": "empathique", "minValue": 1}]},
                ],
            }
        ]
    }
    occurrences = find_occurrences(document, "trait", "empathique", "Empathique")
    assert [item.path for item in occurrences] == ["nodes.0.choices.1.traitRequirements.0.trait"]


def test_fold_ignores_case_accents_and_spaces() -> None:
    """Même pliage que le front : casse, accents et espaces ignorés."""
    assert fold(" Rhé torik ") == fold("rhetorik")


def test_split_test_without_skill_is_none() -> None:
    """Un test sans « + » n'a pas de compétence à renommer."""
    assert split_test("Raison:8") is None
    parts = split_test(" Raison+Rhetorik:8 ")
    assert parts is not None and parts.skill == "Rhetorik"


TRAITS = trait_catalog_names(
    [{"positive": "Empathique", "negative": "Froide"}, {"positive": "Loyale", "negative": "Traîtresse"}]
)


def test_target_alias_is_written_under_its_label() -> None:
    """Un alias de genre de la cible s'écrit sous le libellé du catalogue."""
    assert resolve_target("loyal", TRAITS).value == "Loyale"


def test_target_out_of_catalog_is_refused_with_suggestion() -> None:
    """Cible hors catalogue : refusée, avec la valeur la plus proche."""
    with pytest.raises(MechanicTargetNotInCatalogError) as refused:
        MechanicsRenameService.validate("Empatique", "Empatiqe", TRAITS)
    assert refused.value.suggestion == "Empathique"


@pytest.mark.parametrize("source", ["", "   ", "Empathique"])
def test_empty_source_or_source_equal_to_target_is_refused(source: str) -> None:
    """« De » vide ou déjà égal à la cible : 422 côté route."""
    with pytest.raises(MechanicRenameSourceError):
        MechanicsRenameService.validate(source, "empathique", TRAITS)


# ---------------------------------------------------------------------------
# Plusieurs documents : droits et révisions
# ---------------------------------------------------------------------------


def _document(trait: str) -> Dict[str, Any]:
    """Scène d'une réplique dont la réponse exige ``trait``."""
    return {
        "schemaVersion": "1.1.0",
        "title": f"Scène {trait}",
        "nodes": [{"id": "START", "line": "Bonjour", "choices": [{"choiceId": "c0", "text": "x", "traitRequirements": [{"trait": trait, "minValue": 3}]}]}],
    }


@dataclass
class FakePersistence:
    """Autorité de persistance minimale : documents en mémoire, droits et révisions."""

    documents: Dict[str, Dict[str, Any]]
    revisions: Dict[str, int]
    editable: Dict[str, bool]
    writes: List[str] = field(default_factory=list)
    bump_before_write: Optional[str] = None

    @property
    def access(self) -> "FakePersistence":
        """Le double répond aussi des droits."""
        return self

    def can_list(self, document_id: str, current_user: Mapping[str, object], path: Path) -> bool:
        """Listable si le document existe en mémoire."""
        return document_id in self.documents

    def read_document(self, base_dir: Path, document_id: str, current_user: Mapping[str, object]) -> PersistedDocument:
        """Copie du document, avec sa révision et ses droits."""
        editable = self.editable.get(document_id, True)
        return PersistedDocument(
            document=json.loads(json.dumps(self.documents[document_id])),
            revision=self.revisions[document_id],
            capabilities=DialogueCapabilities(can_read=True, can_edit=editable, can_delete=editable, is_owner=editable),
        )

    def write_document(
        self,
        base_dir: Path,
        document_id: str,
        document: Dict[str, Any],
        client_revision: int,
        current_user: Mapping[str, object],
        must_exist: bool = False,
        version_origin: Optional[str] = None,
    ) -> int:
        """Écrit à la révision attendue, sinon conflit ; ``bump_before_write`` simule une écriture concurrente."""
        if self.bump_before_write == document_id:
            self.revisions[document_id] += 1
        if client_revision != self.revisions[document_id]:
            raise DialogueRevisionConflictError(payload=self.documents[document_id], revision=self.revisions[document_id])
        assert must_exist
        assert version_origin == "rename"
        self.writes.append(document_id)
        self.documents[document_id] = document
        self.revisions[document_id] += 1
        return self.revisions[document_id]


@pytest.fixture
def library(tmp_path: Path) -> FakePersistence:
    """Quatre scènes : deux modifiables, une en lecture seule, une sans le trait."""
    ids = ["scene-a", "scene-b", "scene-lecture", "scene-sans"]
    for document_id in ids:
        (tmp_path / f"{document_id}.json").write_text("{}", encoding="utf-8")
    return FakePersistence(
        documents={
            "scene-a": _document("Empatique"),
            "scene-b": _document("empatique"),
            "scene-lecture": _document("Empatique"),
            "scene-sans": _document("Loyale"),
        },
        revisions={document_id: 3 for document_id in ids},
        editable={"scene-lecture": False},
    )


USER = {"id": "writer-a", "role": "writer", "is_active": True}


def test_preview_lists_documents_with_rights_and_skips_the_open_one(library: FakePersistence, tmp_path: Path) -> None:
    """Aperçu « toutes les scènes » : documents porteurs seulement, droits dits, document ouvert exclu."""
    service = MechanicsRenameService(library, tmp_path)
    listed = service.preview("trait", "Empatique", "Empathique", "all", "scene-a", "scene-a", USER)

    assert [(item.document_id, item.writable, len(item.occurrences)) for item in listed] == [
        ("scene-b", True, 1),
        ("scene-lecture", False, 1),
    ]
    assert library.writes == []


def test_apply_writes_writable_documents_only_and_reports_the_others(library: FakePersistence, tmp_path: Path) -> None:
    """Lecture seule : listée, jamais écrite ; révision changée depuis l'aperçu : conflit, non écrit."""
    service = MechanicsRenameService(library, tmp_path)
    library.bump_before_write = None
    library.revisions["scene-b"] = 4  # modifiée par quelqu'un depuis l'aperçu (révision 3)
    rows = service.apply(
        "trait",
        "Empatique",
        "Empathique",
        {"scene-a": 3, "scene-b": 3, "scene-lecture": 3},
        None,
        USER,
    )

    statuses = {document_id: status for document_id, _title, status, _count, _revision in rows}
    assert statuses == {"scene-a": "renamed", "scene-b": "conflict", "scene-lecture": "forbidden"}
    assert library.writes == ["scene-a"]
    assert library.documents["scene-a"]["nodes"][0]["choices"][0]["traitRequirements"][0]["trait"] == "Empathique"
    assert library.documents["scene-lecture"]["nodes"][0]["choices"][0]["traitRequirements"][0]["trait"] == "Empatique"


def test_apply_never_writes_the_open_document(library: FakePersistence, tmp_path: Path) -> None:
    """Le document ouvert est renommé par le front : le serveur ne l'écrit jamais."""
    service = MechanicsRenameService(library, tmp_path)
    rows = service.apply("trait", "Empatique", "Empathique", {"scene-a": 3}, "scene-a", USER)
    assert rows == []
    assert library.writes == []


def test_open_document_is_excluded_whatever_the_case(library: FakePersistence, tmp_path: Path) -> None:
    """L'id du document ouvert se compare sans casse, à l'aperçu comme à l'écriture."""
    service = MechanicsRenameService(library, tmp_path)
    listed = service.preview("trait", "Empatique", "Empathique", "all", "Scene-A", "SCENE-A", USER)
    assert "scene-a" not in [item.document_id for item in listed]
    assert service.apply("trait", "Empatique", "Empathique", {"scene-a": 3}, "Scene-A", USER) == []
    assert library.writes == []


def test_apply_reports_a_conflict_raised_at_write_time(library: FakePersistence, tmp_path: Path) -> None:
    """Révision changée entre la lecture et l'écriture : conflit, rien d'écrit."""
    library.bump_before_write = "scene-a"
    service = MechanicsRenameService(library, tmp_path)
    rows = service.apply("trait", "Empatique", "Empathique", {"scene-a": 3}, None, USER)
    assert [(document_id, status) for document_id, _t, status, _c, _r in rows] == [("scene-a", "conflict")]
    assert library.writes == []


def test_apply_renames_hidden_reply_options_of_the_journal(library: FakePersistence, tmp_path: Path) -> None:
    """Options masquées du journal renommées, même si le journal change pendant l'écriture."""
    option = lambda trait: {  # noqa: E731
        "line": "Autre version.",
        "choices": [{"text": "Oui", "traitRequirements": [{"trait": trait, "minValue": 1}]}],
    }
    journal = {"entries": {"START": {"variants": {"shown": 0, "options": [option("Empatique"), option("Loyale")]}}}}
    state = {"journal": journal, "revision": 5, "conflicts": 1}

    def read(base: Path, journal_base: Path, document_id: str, user: Mapping[str, object]) -> PersistedEditJournal:
        assert journal_base == tmp_path / "Journal"
        return PersistedEditJournal(journal=state["journal"], revision=state["revision"])

    def write(
        base: Path, journal_base: Path, document_id: str, renamed: Dict[str, Any], revision: int, user: Mapping[str, object]
    ) -> int:
        if state["conflicts"]:
            state["conflicts"] -= 1
            state["revision"] += 1
            raise DialogueRevisionConflictError(payload=state["journal"], revision=state["revision"])
        assert revision == state["revision"]
        state["journal"] = renamed
        return revision + 1

    library.journal = SimpleNamespace(read=read, write=write)
    service = MechanicsRenameService(library, tmp_path, tmp_path / "Journal")
    rows = service.apply("trait", "Empatique", "Empathique", {"scene-a": 3}, None, USER)

    assert [row[2] for row in rows] == ["renamed"]
    options = state["journal"]["entries"]["START"]["variants"]["options"]
    assert [o["choices"][0]["traitRequirements"][0]["trait"] for o in options] == ["Empathique", "Loyale"]
