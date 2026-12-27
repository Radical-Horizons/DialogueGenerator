"""Tests unitaires DialogueIndexService / FTS (Story 8.6)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from services.dialogue_index_service import (
    DialogueIndexService,
    DialogueReindexConflictError,
)
from services.repositories.sqlite.bootstrap import initialize_database
from services.repositories.sqlite.dialogues_search_repository import (
    DialoguesSearchRepository,
)


def test_index_search_delete_roundtrip(tmp_path: Path) -> None:
    """Index → MATCH → delete retire le hit."""
    database = initialize_database(tmp_path / "search.db")
    assert database is not None
    service = DialogueIndexService(DialoguesSearchRepository(database))
    doc = {
        "schemaVersion": "1.2.0",
        "nodes": [
            {"id": "START", "speaker": "Hero", "line": "Bonjour monde secret"},
        ],
    }
    service.index_document("doc1", doc)
    result = service.search("secret")
    assert [hit.document_id for hit in result.hits] == ["doc1"]
    service.remove_document("doc1")
    assert service.search("secret").hits == []


def test_begin_rebuild_conflict(tmp_path: Path) -> None:
    """Deux begin_rebuild consécutifs → conflit."""
    database = initialize_database(tmp_path / "search.db")
    assert database is not None
    service = DialogueIndexService(DialoguesSearchRepository(database))
    service.begin_rebuild()
    with pytest.raises(DialogueReindexConflictError):
        service.begin_rebuild()


def test_rebuild_from_directory(tmp_path: Path) -> None:
    """Rebuild scanne le dossier Unity."""
    database = initialize_database(tmp_path / "search.db")
    assert database is not None
    unity = tmp_path / "Dialogues"
    unity.mkdir()
    (unity / "a.json").write_text(
        json.dumps(
            {
                "schemaVersion": "1.2.0",
                "nodes": [{"id": "START", "speaker": "A", "line": "pomme rouge"}],
            }
        ),
        encoding="utf-8",
    )
    service = DialogueIndexService(DialoguesSearchRepository(database))
    service.begin_rebuild()
    count = service.rebuild_from_directory(unity)
    assert count == 1
    assert service.search("pomme").hits[0].document_id == "a"
    stats = service.get_stats()
    assert stats.rebuild_status == "done"
    assert stats.indexed_count == 1


def _long_scene(tail: str) -> dict[str, object]:
    """Scène dont la dernière réplique arrive bien après 2 000 caractères."""
    nodes = [{"id": f"n{i}", "speaker": "A", "line": "remplissage " * 10} for i in range(40)]
    return {"schemaVersion": "1.2.0", "nodes": [*nodes, {"id": "fin", "speaker": "A", "line": tail}]}


def test_last_line_of_a_long_scene_is_found(tmp_path: Path) -> None:
    """La recherche lit toute la scène, pas ses 2 000 premiers caractères."""
    database = initialize_database(tmp_path / "search.db")
    assert database is not None
    service = DialogueIndexService(DialoguesSearchRepository(database))
    service.index_document("longue", _long_scene("mandragore"))
    assert [hit.document_id for hit in service.search("mandragore").hits] == ["longue"]


def test_rebuild_keeps_scenes_searchable_and_drops_missing_files(tmp_path: Path) -> None:
    """Pendant la reconstruction, l'index déjà en place répond toujours."""
    database = initialize_database(tmp_path / "search.db")
    assert database is not None
    unity = tmp_path / "Dialogues"
    unity.mkdir()
    for name in ("a", "b"):
        (unity / f"{name}.json").write_text(
            json.dumps({"nodes": [{"id": "START", "speaker": "A", "line": f"pomme {name}"}]}),
            encoding="utf-8",
        )
    service = DialogueIndexService(DialoguesSearchRepository(database))
    for name in ("a", "b", "supprimee"):
        service.index_document(name, {"nodes": [{"id": "START", "line": "pomme"}]})

    seen: list[int] = []
    index_document = service.index_document

    def spy(document_id: str, document: object) -> None:
        seen.append(len(service.search("pomme").hits))
        index_document(document_id, document)

    service.index_document = spy  # type: ignore[method-assign]
    service.rebuild_from_directory(unity)

    assert seen == [3, 3]
    assert {hit.document_id for hit in service.search("pomme").hits} == {"a", "b"}


def test_index_is_built_once_when_never_done(tmp_path: Path) -> None:
    """Au démarrage : reconstruit si ce n'a jamais été fait, sinon rien."""
    database = initialize_database(tmp_path / "search.db")
    assert database is not None
    unity = tmp_path / "Dialogues"
    unity.mkdir()
    (unity / "ancienne.json").write_text(json.dumps(_long_scene("mandragore")), encoding="utf-8")
    service = DialogueIndexService(DialoguesSearchRepository(database))

    assert service.rebuild_if_needed(unity) == 1
    assert [hit.document_id for hit in service.search("mandragore").hits] == ["ancienne"]
    assert service.rebuild_if_needed(unity) is None


def test_failed_first_build_is_reported_and_retried(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Un échec se voit dans l'état de l'index et n'empêche pas la reprise suivante."""
    database = initialize_database(tmp_path / "search.db")
    assert database is not None
    service = DialogueIndexService(DialoguesSearchRepository(database))
    with monkeypatch.context() as patch:
        patch.setattr(service, "rebuild_from_directory", lambda _dir: (_ for _ in ()).throw(OSError("disque")))
        assert service.rebuild_if_needed(tmp_path) is None
    assert service.get_stats().rebuild_status == "error"
    assert service.rebuild_if_needed(tmp_path) == 0


@pytest.mark.parametrize("built_before", [False, True])
def test_rebuild_cut_by_a_crash_is_resumed_at_startup(tmp_path: Path, built_before: bool) -> None:
    """Serveur tué pendant une construction : le démarrage suivant la refait, rien ne reste bloqué."""
    database = initialize_database(tmp_path / "search.db")
    assert database is not None
    unity_dir = tmp_path / "dialogues"
    unity_dir.mkdir()
    (unity_dir / "forge.json").write_text(json.dumps(_long_scene("enclume")), encoding="utf-8")
    service = DialogueIndexService(DialoguesSearchRepository(database))
    if built_before:
        service.rebuild_from_directory(unity_dir)
    service.begin_rebuild()

    assert service.rebuild_if_needed(unity_dir) == 1
    assert [hit.document_id for hit in service.search("enclume").hits] == ["forge"]
    service.begin_rebuild()
