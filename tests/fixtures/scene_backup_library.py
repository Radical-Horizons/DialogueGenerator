"""Bibliothèque de scènes sur le vrai disque et la vraie base, pour les tests de sauvegarde."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from typing import Any

from services.author_data_backup import AuthorData
from services.document_persistence_service import DocumentPersistenceService
from services.scene_files import scene_companion_paths
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.dialogues_index_repository import DialoguesIndexRepository
from services.scene_backup_heartbeat import SceneBackupHeartbeat
from services.scene_backup_remote import SceneBackupRemote
from services.scene_backup_service import SceneBackupService
from services.scene_version_service import SceneVersionService, scene_versions_dir

MARC: dict[str, object] = {"id": "marc-1", "username": "marc", "role": "writer", "is_active": True}
LEA: dict[str, object] = {"id": "lea-1", "username": "lea", "role": "writer", "is_active": True}
GUEST: dict[str, object] = {"id": "guest", "username": "invité", "role": "guest", "is_active": True}


class Clock:
    """Horloge avancée à la main ; part du 24 décembre 2026, 04:00 à Paris."""

    def __init__(self) -> None:
        self.now = datetime(2026, 12, 24, 3, 0, tzinfo=timezone.utc)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **delta: float) -> None:
        self.now += timedelta(**delta)


def document(line: str, title: str = "Le forgeron") -> dict[str, Any]:
    """Scène d'une réplique."""
    return {
        "schemaVersion": "1.2.0",
        "title": title,
        "nodes": [{"id": "START", "speaker": "PNJ", "line": line}],
    }


class SceneLibrary:
    """Dossier ``Assets`` complet, écrit par la vraie autorité de persistance."""

    def __init__(self, root: Path, database: DatabaseConnection) -> None:
        self.assets = root / "Assets"
        self.base_dir = self.assets / "Dialogue"
        self.base_dir.mkdir(parents=True)
        self.backups = root / "sauvegardes"
        self.clock = Clock()
        self.database = database
        self.author_data = AuthorData(root / "application", database.database_path)
        for user in (MARC, LEA):
            database.execute(
                """
                INSERT INTO users(id, username, role, is_active, created_at, updated_at)
                VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))
                """,
                (user["id"], user["username"]),
            )
        self.index = DialoguesIndexRepository(database)
        self.versions = SceneVersionService(
            resolve_username={"marc-1": "marc", "lea-1": "lea"}.get, clock=self.clock
        )
        self.persistence = DocumentPersistenceService(self.index, scene_versions=self.versions)
        self.service = self.backup_service()

    def backup_service(
        self,
        remote: SceneBackupRemote | None = None,
        heartbeat: SceneBackupHeartbeat | None = None,
    ) -> SceneBackupService:
        """Service sans mémoire : ce que voit un serveur redémarré."""
        return SceneBackupService(
            self.persistence.recovery,
            lambda: self.base_dir,
            self.author_data,
            self.backups,
            remote,
            heartbeat,
            clock=self.clock,
        )

    def write(self, scene_id: str, content: dict[str, Any], user: dict[str, object] = MARC) -> None:
        """Enregistre une scène à sa révision courante."""
        path = self.base_dir / f"{scene_id}.json"
        revision = (
            self.persistence.read_document(self.base_dir, scene_id, user).revision
            if path.exists()
            else 1
        )
        self.persistence.write_document(self.base_dir, scene_id, content, revision, user)

    def write_complete_scene(self, scene_id: str = "forgeron") -> None:
        """Scène avec fiche, positions, journal, versions et dates anciennes."""
        self.write(scene_id, {**document("Départ."), "scene": {"brief": "Une forge."}})
        self.clock.advance(minutes=20)
        self.write(scene_id, {**document("Approchez."), "scene": {"brief": "Une forge."}})
        self.persistence.write_layout(
            self.base_dir, self.assets / "Layouts", scene_id, {"nodesLR": {"START": [0, 0]}}, 1, MARC
        )
        self.persistence.journal.write(
            self.base_dir, self.assets / "Journal", scene_id, {"versions": {}}, 1, MARC
        )
        self.database.execute(
            """
            UPDATE dialogues_index
            SET created_at = '2026-11-02 08:00:00', updated_at = '2026-12-20 17:45:12'
            WHERE document_id = ?
            """,
            (scene_id,),
        )

    def delete(self, scene_id: str = "forgeron", user: dict[str, object] = MARC) -> None:
        """Supprime une scène comme le fait l'application."""
        self.persistence.delete_document(
            self.base_dir, self.assets / "Layouts", scene_id, user, self.assets / "Journal"
        )

    def files(self, scene_id: str = "forgeron") -> dict[str, bytes]:
        """Octets de tous les fichiers de la scène présents sur le disque."""
        found = {
            relative: (self.assets / relative).read_bytes()
            for relative in scene_companion_paths(scene_id)
            if (self.assets / relative).exists()
        }
        directory = scene_versions_dir(self.base_dir, scene_id)
        if directory.exists():
            for path in directory.iterdir():
                found[path.relative_to(self.assets).as_posix()] = path.read_bytes()
        return found

    def tree(self) -> dict[str, bytes]:
        """Octets de tout ``Assets``."""
        return {
            path.relative_to(self.assets).as_posix(): path.read_bytes()
            for path in self.assets.rglob("*")
            if path.is_file()
        }

    def folders(self) -> set[str]:
        """Dossiers sous ``Assets``."""
        return {
            path.relative_to(self.assets).as_posix()
            for path in self.assets.rglob("*")
            if path.is_dir()
        }

    def line(self, scene_id: str = "forgeron") -> str:
        """Texte de la première réplique."""
        content = json.loads((self.base_dir / f"{scene_id}.json").read_text(encoding="utf-8"))
        return content["nodes"][0]["line"]


def assert_recovered(before: dict[str, bytes], after: dict[str, bytes]) -> None:
    """Une scène récupérée revient à l'octet ; seuls ses ``.meta`` changent, d'une révision nouvelle.

    Args:
        before: Fichiers de la scène à la sauvegarde (``SceneLibrary.files``).
        after: Ses fichiers après la récupération.
    """
    metas = {name for name in before if name.endswith(".meta")}
    assert metas
    assert {name: content for name, content in after.items() if name not in metas} == {
        name: content for name, content in before.items() if name not in metas
    }
    for name in metas:
        archived, recovered = json.loads(before[name]), json.loads(after[name])
        assert recovered == {
            **archived,
            "revision": recovered["recovered_revision"],
            "recovered_revision": recovered["recovered_revision"],
            "recovered_from_revision": archived["revision"],
        }
        assert recovered["revision"] > archived["revision"]
