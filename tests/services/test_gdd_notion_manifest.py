"""Tests manifeste incrémental GDD Notion."""
from pathlib import Path

from services.gdd_notion_manifest import (
    GddNotionManifest,
    content_digest,
    filter_stale_page_ids,
)


def test_filter_stale_unknown_page() -> None:
    m = GddNotionManifest()
    pages = [
        {"id": "p1", "last_edited_time": "2024-01-02T00:00:00.000Z"},
    ]
    ids, stale = filter_stale_page_ids(pages, m, force_full=False)
    assert stale == pages


def test_filter_stale_up_to_date() -> None:
    m = GddNotionManifest()
    m.set_edited("p1", "2024-01-02T00:00:00.000Z")
    pages = [
        {"id": "p1", "last_edited_time": "2024-01-02T00:00:00.000Z"},
    ]
    _, stale = filter_stale_page_ids(pages, m, force_full=False)
    assert stale == []


def test_filter_stale_newer_on_notion() -> None:
    m = GddNotionManifest()
    m.set_edited("p1", "2024-01-01T00:00:00.000Z")
    pages = [
        {"id": "p1", "last_edited_time": "2024-01-03T00:00:00.000Z"},
    ]
    _, stale = filter_stale_page_ids(pages, m, force_full=False)
    assert len(stale) == 1


def test_force_full_all_stale() -> None:
    m = GddNotionManifest()
    m.set_edited("p1", "2099-01-01T00:00:00.000Z")
    pages = [{"id": "p1", "last_edited_time": "2024-01-01T00:00:00.000Z"}]
    _, stale = filter_stale_page_ids(pages, m, force_full=True)
    assert len(stale) == 1


def test_manifest_round_trip_keeps_category_digests() -> None:
    m = GddNotionManifest(category_digests={"Personnages.json": "abc"})
    assert GddNotionManifest.from_dict(m.to_dict()) == m


def test_manifest_written_before_digests_has_none() -> None:
    assert GddNotionManifest.from_dict({"entries": {"p1": "x"}}).category_digests == {}


def test_content_digest_ignores_formatting(tmp_path: Path) -> None:
    """Fins de ligne et indentation sans effet ; le texte et le nom du shard comptent."""
    shard = tmp_path / "a.json"
    shard.write_bytes(b'{"Nom": "A",\n "x": 1}')
    reference = content_digest(tmp_path)

    shard.write_bytes(b'{\r\n  "Nom": "A",\r\n  "x": 1\r\n}\r\n')
    assert content_digest(tmp_path) == reference

    shard.write_bytes(b'{"Nom": "A", "x": 2}')
    assert content_digest(tmp_path) != reference

    shard.write_bytes(b'{"Nom": "A", "x": 1}')
    shard.rename(tmp_path / "b.json")
    assert content_digest(tmp_path) != reference


def test_content_digest_of_damaged_or_missing_file(tmp_path: Path) -> None:
    """Fichier illisible en JSON : empreinte différente, sans erreur ; absent : ``None``."""
    path = tmp_path / "Actes.json"
    assert content_digest(path) is None
    path.write_text('[{"Nom": "Acte I"}]', encoding="utf-8")
    reference = content_digest(path)
    path.write_text('<<<<<<< HEAD\n[{"Nom": "Acte I"}]', encoding="utf-8")
    assert content_digest(path) not in (None, reference)
