"""Versions de la scène : quand garder, quoi élaguer, quoi relire (story 10.5, R6)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from typing import Any, Mapping

import pytest

from services.document_persistence_service import DocumentPersistenceService
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.dialogues_index_repository import (
    DialoguesIndexRepository,
)
from services.scene_version_service import (
    MAX_UNNAMED_VERSIONS,
    SceneVersion,
    SceneVersionNotFoundError,
    SceneVersionService,
    SceneVersionUnreadableError,
    scene_versions_dir,
)
from services.unity_document_format import UNITY_SCHEMA_VERSION

USER: dict[str, object] = {"id": "marc-1", "username": "marc", "role": "writer", "is_active": True}


class Clock:
    """Horloge avancée à la main."""

    def __init__(self) -> None:
        self.now = datetime(2026, 11, 20, 9, 0, tzinfo=timezone.utc)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **delta: float) -> None:
        self.now += timedelta(**delta)


def _node(node_id: str, line: str, **extra: Any) -> dict[str, Any]:
    return {"id": node_id, "speaker": "PNJ", "line": line, **extra}


def _choice(choice_id: str, text: str, target: str | None = None) -> dict[str, Any]:
    choice = {"choiceId": choice_id, "text": text}
    return choice if target is None else {**choice, "targetNode": target}


def _document(*nodes: dict[str, Any], **extra: Any) -> dict[str, Any]:
    return {"schemaVersion": UNITY_SCHEMA_VERSION, "title": "Scène", "nodes": list(nodes), **extra}


class Library:
    """Scène unique, écrite par la vraie autorité de persistance."""

    def __init__(self, tmp_path: Path, database: DatabaseConnection) -> None:
        self.base_dir = tmp_path / "Dialogue"
        self.base_dir.mkdir()
        self.layout_dir = tmp_path / "Layouts"
        self.clock = Clock()
        self.index = DialoguesIndexRepository(database)
        self.database = database
        self.versions = self.new_service()
        self.service = DocumentPersistenceService(self.index, scene_versions=self.versions)
        self.revision = 1
        self.layout_revision = 1

    def new_service(self) -> SceneVersionService:
        """Service sans mémoire : ce que voit un serveur redémarré."""
        return SceneVersionService(resolve_username={"marc-1": "marc"}.get, clock=self.clock)

    def modified_at(self, value: str, by: str | None = "marc-1") -> None:
        """Date de dernière modification lue dans l'index SQLite."""
        self.database.execute(
            "UPDATE dialogues_index SET updated_at = ?, last_modified_by = ?", (value, by)
        )

    def write(self, document: Mapping[str, Any], origin: Any = None) -> int:
        self.revision = self.service.write_document(
            self.base_dir, "scene", dict(document), self.revision, USER, version_origin=origin
        )
        return self.revision

    def write_layout(self, layout: dict[str, Any]) -> None:
        self.layout_revision = self.service.write_layout(
            self.base_dir, self.layout_dir, "scene", layout, self.layout_revision, USER
        )

    def list(self) -> list[SceneVersion]:
        return self.versions.list_versions(self.base_dir, "scene")

    def lines(self, version: SceneVersion) -> list[str]:
        _, state = self.versions.read_version(self.base_dir, "scene", version.id)
        return [node["line"] for node in state.document["nodes"]]

    @property
    def directory(self) -> Path:
        return scene_versions_dir(self.base_dir, "scene")


@pytest.fixture
def library(tmp_path: Path, isolated_app_database: DatabaseConnection) -> Library:
    """Scène créée, sans version."""
    isolated_app_database.execute(
        """
        INSERT INTO users(id, username, role, is_active, created_at, updated_at)
        VALUES ('marc-1', 'marc', 'writer', 1, datetime('now'), datetime('now'))
        """
    )
    scene = Library(tmp_path, isolated_app_database)
    scene.write(_document(_node("START", "Départ.")))
    return scene


def test_new_scene_has_no_version(library: Library) -> None:
    """La création ne remplace rien."""
    assert library.list() == []
    assert not library.directory.exists()


def test_writing_for_25_minutes_keeps_three_versions(library: Library) -> None:
    """Première modification, puis une version plus de 10 minutes après la dernière."""
    for second in range(0, 25 * 60, 30):
        library.write(_document(_node("START", f"Frappe {second}")))
        library.clock.advance(seconds=30)

    versions = library.list()
    assert [version.origin for version in versions] == ["writing"] * 3
    assert library.lines(versions[-1]) == ["Départ."]
    kept_at = [datetime.fromisoformat(version.kept_at) for version in reversed(versions)]
    assert all(b - a > timedelta(minutes=10) for a, b in zip(kept_at, kept_at[1:]))


def test_version_carries_the_date_and_author_of_its_state(library: Library) -> None:
    """Heure et auteur sont ceux de l'état gardé, pas le moment où il a été mis de côté."""
    library.modified_at("2026-11-19 18:40:00")
    library.write(_document(_node("START", "Autre jour.")))

    (version,) = library.list()
    assert (version.at, version.by) == ("2026-11-19T18:40:00Z", "marc")
    assert version.kept_at == "2026-11-20T09:00:00Z"
    assert version.reply_count == 1


def test_unknown_author_does_not_prevent_keeping(library: Library) -> None:
    """Un auteur introuvable laisse la version sans nom."""
    library.modified_at("2026-11-19 18:40:00", by=None)
    library.write(_document(_node("START", "Autre jour.")))
    assert library.list()[0].by is None


def test_fast_deletion_keeps_the_lines_with_their_links(library: Library) -> None:
    """Trois répliques écrites puis supprimées en moins de 10 minutes : aucune n'est perdue."""
    library.write(_document(_node("START", "Départ, corrigé.")))
    library.clock.advance(minutes=1)
    written = _document(
        _node("START", "Départ, corrigé.", nextNode="A"),
        _node("A", "Un.", choices=[_choice("oui", "Oui", "B"), _choice("non", "Non", "C")]),
        _node("B", "Deux."),
        _node("C", "Trois."),
    )
    library.write(written)
    library.clock.advance(minutes=1)

    # Une par une, chacune dans son enregistrement : une seule version suffit aux trois.
    library.write(
        _document(
            _node("START", "Départ, corrigé.", nextNode="A"),
            _node("A", "Un.", choices=[_choice("oui", "Oui", "B"), _choice("non", "Non")]),
            _node("B", "Deux."),
        )
    )
    library.write(
        _document(
            _node("START", "Départ, corrigé.", nextNode="A"),
            _node("A", "Un.", choices=[_choice("oui", "Oui"), _choice("non", "Non")]),
        )
    )
    library.write(_document(_node("START", "Départ, corrigé.")))

    versions = library.list()
    assert [version.origin for version in versions] == ["deletion", "writing"]
    _, state = library.versions.read_version(library.base_dir, "scene", versions[0].id)
    assert state.document == written


def test_deletion_of_a_line_whose_text_changed_since_the_last_version(library: Library) -> None:
    """La dernière version contient la réplique, mais avec un autre texte : elle ne suffit pas."""
    library.write(_document(_node("START", "Départ."), _node("A", "Ancien texte.")))
    library.clock.advance(minutes=11)
    library.write(_document(_node("START", "Départ !"), _node("A", "Ancien texte.")))
    library.write(_document(_node("START", "Départ !"), _node("A", "Nouveau texte.")))
    library.write(_document(_node("START", "Départ !")))

    latest = library.list()[0]
    assert latest.origin == "deletion"
    assert "Nouveau texte." in library.lines(latest)


def test_deleting_a_line_already_in_the_last_version_keeps_nothing_more(library: Library) -> None:
    """Réplique inchangée depuis la dernière version, statut mis à part."""
    library.write(_document(_node("START", "Départ."), _node("A", "Un.")))
    library.clock.advance(minutes=11)
    library.write(_document(_node("START", "Départ !"), _node("A", "Un.", status="pending")))
    count = len(library.list())
    library.write(_document(_node("START", "Départ !")))
    assert len(library.list()) == count


def test_deleting_an_empty_card_keeps_nothing(library: Library) -> None:
    """Une carte jamais écrite n'a rien à perdre."""
    library.write(_document(_node("START", "Départ !"), _node("A", "", choices=[{"text": ""}])))
    count = len(library.list())
    library.write(_document(_node("START", "Départ !")))
    assert len(library.list()) == count


@pytest.mark.parametrize("origin", ["lot", "rename", "restore", "merge", "conflict", "recovery"])
def test_requested_origin_is_kept_whatever_the_rhythm(library: Library, origin: str) -> None:
    """Le client dit ce qui remplace l'état ; la poursuite, sans origine, n'en garde pas d'autre."""
    library.write(_document(_node("START", "Départ !")))
    library.write(_document(_node("START", "Départ !"), _node("A", "Un.")), origin)
    library.write(_document(_node("START", "Départ !"), _node("A", "Un."), _node("B", "Deux.")))

    versions = library.list()
    assert [version.origin for version in versions] == [origin, "writing"]
    assert library.lines(versions[0]) == ["Départ !"]


def test_every_conflict_keeps_the_text_it_replaces(library: Library) -> None:
    """Deux collisions en deux secondes : chaque texte remplacé reste lisible, sans les 10 minutes."""
    library.write(_document(_node("START", "Départ, réécrit par Ana.")))
    library.clock.advance(seconds=1)
    library.write(_document(_node("START", "Départ, réécrit par Marc.")), "conflict")
    library.clock.advance(seconds=1)
    library.write(_document(_node("START", "Départ, repris par Ana.")), "conflict")

    versions = library.list()
    assert [version.origin for version in versions] == ["conflict", "conflict", "writing"]
    assert library.lines(versions[1]) == ["Départ, réécrit par Ana."]
    assert library.lines(versions[0]) == ["Départ, réécrit par Marc."]


def test_typing_over_each_other_keeps_every_text_once(library: Library) -> None:
    """Un conflit par frappe pendant une minute : la frappe se garde en entier, une fois par texte.

    Le texte d'une autre réplique, remplacé juste avant, n'est plus que dans sa version.
    """
    library.write(_document(_node("START", "Départ."), _node("N1", "Texte unique.")))
    library.write(_document(_node("START", "Départ."), _node("N1", "Second.")), "conflict")
    first, second = "Première main : on part à l'aube.", "Seconde main, qui préfère la nuit."
    for length in range(1, 300):
        library.clock.advance(milliseconds=200)
        text = first if length % 2 else second
        # Le premier écrit au milieu de sa réplique, le second à la fin.
        typed = text[: length // 10] + ("" if text is second else "…")
        library.write(_document(_node("START", typed), _node("N1", "Second.")), "conflict")

    kept = [library.lines(version) for version in library.list() if version.origin == "conflict"]
    assert kept == [
        [second[:29], "Second."],
        [first[:29] + "…", "Second."],
        ["Départ.", "Second."],
        ["Départ.", "Texte unique."],
    ]


@pytest.mark.parametrize("difference", ["erased", "other_author", "named", "ten_minutes_later"])
def test_only_the_same_typing_replaces_a_conflict(library: Library, difference: str) -> None:
    """Une lettre effacée, un autre auteur, un nom donné ou dix minutes : le premier état reste."""
    library.write(_document(_node("START", "Départ, ici")))
    library.write(_document(_node("START", "Autre texte.")), "conflict")
    if difference == "named":
        library.versions.name_version(library.base_dir, "scene", library.list()[0].id, "Gardée")
    if difference == "ten_minutes_later":
        library.clock.advance(minutes=11)
    typed_on = "Départ, ic, enfin." if difference == "erased" else "Départ, ici, enfin."
    library.write(_document(_node("START", typed_on)), "conflict")
    if difference == "other_author":
        library.modified_at("2026-11-20 09:00:01", by=None)
    library.write(_document(_node("START", "Autre texte encore.")), "conflict")

    lines = [library.lines(version) for version in library.list()]
    assert ["Départ, ici"] in lines
    assert [typed_on] in lines


def test_writing_together_keeps_one_merge_per_rhythm(library: Library) -> None:
    """À deux, chaque pause de frappe est une fusion : la première se garde, puis une par 10 minutes."""
    library.write(_document(_node("START", "Départ !")))
    for number in range(30):
        library.clock.advance(seconds=30)
        library.write(_document(_node("START", f"Frappe {number}")), "merge")

    versions = library.list()
    assert [version.origin for version in versions] == ["merge", "merge", "writing"]
    assert library.lines(versions[1]) == ["Départ !"]


def test_a_merge_that_drops_a_reply_still_keeps_it(library: Library) -> None:
    """La règle de suppression vaut aussi pour une fusion que le rythme n'aurait pas gardée."""
    library.write(_document(_node("START", "Départ !"), _node("A", "Un.")), "merge")
    library.write(_document(_node("START", "Départ !")), "merge")

    versions = library.list()
    assert versions[0].origin == "deletion"
    assert library.lines(versions[0]) == ["Départ !", "Un."]


def test_conflicts_never_push_the_history_out(library: Library) -> None:
    """Une rafale de conflits a son plafond à elle et ne suspend pas le rythme de l'écriture."""
    library.write(_document(_node("START", "Avant la rafale.")))
    for number in range(MAX_UNNAMED_VERSIONS + 40):
        library.clock.advance(seconds=1)
        library.write(_document(_node("START", f"Rafale {number:03}")), "conflict")
    library.clock.advance(minutes=11)
    library.write(_document(_node("START", "Après la rafale.")))

    origins = [version.origin for version in library.list()]
    assert origins == ["writing", *["conflict"] * MAX_UNNAMED_VERSIONS, "writing"]


def test_identical_state_is_not_kept_twice(library: Library) -> None:
    """Revenir à l'état de la dernière version puis le quitter n'en crée pas une seconde."""
    library.write(_document(_node("START", "Autre.")))
    library.write(_document(_node("START", "Départ.")))
    library.clock.advance(minutes=30)
    library.write(_document(_node("START", "Encore autre.")))
    assert len(library.list()) == 1


def test_save_without_change_keeps_nothing_and_does_not_move_the_date(library: Library) -> None:
    """Un enregistrement à l'identique rafraîchit l'index SQLite, pas la date de l'état."""
    library.modified_at("2026-11-19 18:40:00")
    library.write(_document(_node("START", "Départ.")))
    assert library.list() == []

    library.modified_at("2026-11-20 08:59:00")
    library.write(_document(_node("START", "Changée.")))
    assert library.list()[0].at == "2026-11-19T18:40:00Z"


def test_scene_sheet_and_positions_travel_with_the_version(library: Library) -> None:
    """Une version porte la fiche et les positions d'avant ; le document reste sans fiche."""
    library.write({**_document(_node("START", "Départ.")), "scene": {"brief": "Avant"}})
    library.write_layout({"nodesLR": {"START": {"x": 1, "y": 2}}})
    library.clock.advance(minutes=11)
    library.write({**_document(_node("START", "Départ.")), "scene": {"brief": "Après"}})

    _, state = library.versions.read_version(library.base_dir, "scene", library.list()[0].id)
    assert state.scene == {"brief": "Avant"}
    assert state.layout == {"nodesLR": {"START": {"x": 1, "y": 2}}}
    assert "scene" not in state.document


def test_moving_cards_follows_the_writing_rhythm(library: Library) -> None:
    """Un déplacement seul garde l'état d'avant ; la première disposition ne remplace rien."""
    library.write_layout({"nodesLR": {"START": {"x": 0, "y": 0}}})
    assert library.list() == []
    library.write_layout({"nodesLR": {"START": {"x": 0, "y": 0}}, "nodes": {}})
    assert library.list() == []

    library.write_layout({"nodesLR": {"START": {"x": 50, "y": 0}}, "nodes": {}})
    library.write_layout({"nodesLR": {"START": {"x": 90, "y": 0}}, "nodes": {}})

    (version,) = library.list()
    _, state = library.versions.read_version(library.base_dir, "scene", version.id)
    assert state.layout == {"nodesLR": {"START": {"x": 0, "y": 0}}, "nodes": {}}


def test_restoring_positions_only_is_kept_once(library: Library) -> None:
    """Le document ne change pas, l'état remplacé est gardé ; la relance du même PUT n'ajoute rien."""
    library.write_layout({"nodesLR": {"START": {"x": 5, "y": 0}}})
    library.write(_document(_node("START", "Départ.")), "restore")
    library.write(_document(_node("START", "Départ.")), "restore")
    library.write_layout({"nodesLR": {"START": {"x": 0, "y": 0}}})
    assert [version.origin for version in library.list()] == ["restore"]


def test_replayed_restore_keeps_nothing_more(library: Library) -> None:
    """Réponse perdue puis renvoi : l'état restauré n'est pas lui-même un état remplacé."""
    library.write_layout({"nodesLR": {"START": {"x": 0, "y": 0}}})
    library.write(_document(_node("START", "Départ, corrigé.")))
    library.write(_document(_node("START", "Départ.")), "restore")
    library.write_layout({"nodesLR": {"START": {"x": 9, "y": 0}}})
    library.write(_document(_node("START", "Départ.")), "restore")
    library.write_layout({"nodesLR": {"START": {"x": 9, "y": 0}}})
    # Le déplacement qui suit est de l'écriture ordinaire.
    library.write_layout({"nodesLR": {"START": {"x": 20, "y": 0}}})

    versions = library.list()
    assert [version.origin for version in versions] == ["restore", "writing"]
    assert library.lines(versions[0]) == ["Départ, corrigé."]


def test_unreadable_date_keeps_the_history(library: Library) -> None:
    """Une date illisible n'est pas un document neuf : les versions, nommées ou non, restent."""
    library.write(_document(_node("START", "Autre.")))
    version = library.list()[0]
    library.versions.name_version(library.base_dir, "scene", version.id, "Gardée")
    library.modified_at("date illisible")
    library.write(_document(_node("START", "Encore autre.")))
    assert [version.name for version in library.list()] == ["Gardée"]


def test_fifty_unnamed_versions_and_every_named_one(library: Library) -> None:
    """Soixante versions, une des plus anciennes nommée : 50 sans nom et elle."""
    for number in range(60):
        library.clock.advance(minutes=11)
        library.write(_document(_node("START", f"État {number}")))
        if number == 2:
            named = library.list()[0]
            library.versions.name_version(library.base_dir, "scene", named.id, "  Avant la scène 3 ")

    versions = library.list()
    assert len(versions) == MAX_UNNAMED_VERSIONS + 1
    assert (versions[-1].id, versions[-1].name) == (named.id, "Avant la scène 3")
    assert len(list(library.directory.glob("2*.json"))) == MAX_UNNAMED_VERSIONS + 1
    assert [version.id for version in versions] == sorted((v.id for v in versions), reverse=True)


def test_name_can_be_removed(library: Library) -> None:
    """Un nom vidé redevient l'origine."""
    library.write(_document(_node("START", "Autre.")))
    version = library.list()[0]
    library.versions.name_version(library.base_dir, "scene", version.id, "Essai")
    assert library.versions.name_version(library.base_dir, "scene", version.id, " ").name is None
    with pytest.raises(SceneVersionNotFoundError):
        library.versions.name_version(library.base_dir, "scene", "../../secret", "Essai")


@pytest.mark.parametrize("content", [None, "{coupé", "[]", '{"document": {"title": "sans nœuds"}}'])
def test_damaged_version_is_listed_but_unreadable(library: Library, content: str | None) -> None:
    """Fichier absent ou abîmé : la ligne reste, la lecture le dit."""
    library.write(_document(_node("START", "Autre.")))
    version = library.list()[0]
    path = library.directory / f"{version.id}.json"
    path.unlink() if content is None else path.write_text(content, encoding="utf-8")

    assert [v.id for v in library.list()] == [version.id]
    with pytest.raises(SceneVersionUnreadableError):
        library.versions.read_version(library.base_dir, "scene", version.id)


@pytest.mark.parametrize("damage", ["{coupé", '{"versions": [{"id": "x"}]}', None])
def test_damaged_index_is_rebuilt_from_readable_files(library: Library, damage: str | None) -> None:
    """Index abîmé ou absent : refait depuis les fichiers lisibles, noms compris."""
    for number in range(3):
        library.clock.advance(minutes=11)
        library.write(_document(_node("START", f"État {number}")))
    before = library.list()
    named = library.versions.name_version(library.base_dir, "scene", before[1].id, "Gardée")
    (library.directory / f"{before[0].id}.json").write_text("{coupé", encoding="utf-8")
    index = library.directory / "index.json"
    index.unlink() if damage is None else index.write_text(damage, encoding="utf-8")

    rebuilt = library.new_service().list_versions(library.base_dir, "scene")

    assert rebuilt == [named, before[2]]
    assert json.loads(index.read_text(encoding="utf-8"))["versions"]


def test_failure_to_keep_never_fails_the_save(
    library: Library, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Disque plein côté versions : l'enregistrement passe, l'échec est journalisé."""

    def refuse(*args: object, **kwargs: object) -> None:
        raise OSError("disque plein")

    monkeypatch.setattr(library.versions, "_write_version", refuse)
    assert library.write(_document(_node("START", "Sauvée."))) == 2
    assert "Version de scène non gardée" in caplog.text
    assert library.list() == []


def test_versions_leave_with_the_scene(library: Library) -> None:
    """Supprimer la scène emporte ses versions."""
    library.write(_document(_node("START", "Autre.")))
    assert library.directory.exists()
    library.service.delete_document(library.base_dir, library.layout_dir, "scene", USER)
    assert not library.directory.exists()


def test_new_scene_does_not_inherit_versions_left_behind(library: Library) -> None:
    """Un dossier resté d'une scène disparue ne devient pas l'historique d'une autre."""
    library.write(_document(_node("START", "Autre.")))
    library.service.delete_document(library.base_dir, None, "scene", USER)
    library.directory.mkdir(parents=True)
    (library.directory / "index.json").write_text('{"versions": []}', encoding="utf-8")
    library.revision = 1
    library.write(_document(_node("START", "Nouvelle scène.")))
    assert not library.directory.exists()


def test_legacy_list_document_is_kept_as_a_document(library: Library) -> None:
    """Un fichier hérité (liste de nœuds) donne une version au format courant."""
    (library.base_dir / "scene.json").write_text(
        json.dumps([_node("START", "Héritée.")]), encoding="utf-8"
    )
    library.write(_document(_node("START", "Convertie.")))
    _, state = library.versions.read_version(library.base_dir, "scene", library.list()[0].id)
    assert state.document == {
        "schemaVersion": UNITY_SCHEMA_VERSION,
        "nodes": [_node("START", "Héritée.")],
    }
