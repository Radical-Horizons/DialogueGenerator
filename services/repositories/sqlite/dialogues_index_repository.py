"""Repository SQLite transactionnel pour l'index propriétaire des dialogues."""

from __future__ import annotations

from typing import Any
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
import sqlite3

from services.repositories.sqlite.connection import DatabaseConnection


@dataclass(frozen=True)
class DialogueIndexEntry:
    """Entrée persistée reliant un document fichier à son propriétaire."""

    document_id: str
    owner_id: str | None
    storage_path: str
    last_modified_by: str | None
    created_at: str
    updated_at: str
    guest_visible: bool = False


def index_timestamp(value: str) -> str:
    """Date ISO au format de ``datetime('now')``, celui des lignes de l'index."""
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


_COLUMNS = (
    "document_id, owner_id, storage_path, last_modified_by, created_at, updated_at, guest_visible"
)


class DialoguesIndexRepository:
    """Fournit le CRUD transactionnel de ``dialogues_index``."""

    def __init__(self, database: DatabaseConnection) -> None:
        """Initialise le repository avec une connexion injectée."""
        self._database = database

    @staticmethod
    def _from_row(row: tuple[Any, ...] | None) -> DialogueIndexEntry | None:
        """Convertit une ligne SQLite en entrée typée."""
        if row is None:
            return None
        return DialogueIndexEntry(
            document_id=str(row[0]),
            owner_id=str(row[1]) if row[1] is not None else None,
            storage_path=str(row[2]),
            last_modified_by=str(row[3]) if row[3] is not None else None,
            created_at=str(row[4]),
            updated_at=str(row[5]),
            guest_visible=bool(row[6]),
        )

    def create(
        self,
        *,
        document_id: str,
        owner_id: str | None,
        storage_path: Path | str,
        last_modified_by: str | None,
    ) -> DialogueIndexEntry:
        """Crée une entrée propriétaire sans écraser un document existant."""
        normalized_path = str(Path(storage_path).resolve())
        try:
            with self._database.transaction(immediate=True) as connection:
                connection.execute(
                    """
                    INSERT INTO dialogues_index(
                        document_id, owner_id, storage_path, last_modified_by,
                        created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
                    """,
                    (document_id, owner_id, normalized_path, last_modified_by),
                )
                row = connection.execute(
                    f"""
                    SELECT {_COLUMNS}
                    FROM dialogues_index
                    WHERE document_id = ?
                    """,
                    (document_id,),
                ).fetchone()
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"Dialogue déjà indexé: {document_id}") from exc
        entry = self._from_row(row)
        if entry is None:
            raise RuntimeError(f"Création de l'index dialogue impossible: {document_id}")
        return entry

    def put(self, entry: DialogueIndexEntry) -> None:
        """Écrit une entrée avec ses dates d'origine, en reprenant celle qui porterait déjà cet id.

        Mise à jour sur place : supprimer d'abord emporterait les collections.
        """
        with self._database.transaction(immediate=True) as connection:
            connection.execute(
                f"""
                INSERT INTO dialogues_index({_COLUMNS})
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(document_id) DO UPDATE SET
                    owner_id = excluded.owner_id,
                    storage_path = excluded.storage_path,
                    last_modified_by = excluded.last_modified_by,
                    created_at = excluded.created_at,
                    updated_at = excluded.updated_at,
                    guest_visible = excluded.guest_visible
                """,
                (
                    entry.document_id,
                    entry.owner_id,
                    str(Path(entry.storage_path).resolve()),
                    entry.last_modified_by,
                    entry.created_at,
                    entry.updated_at,
                    int(entry.guest_visible),
                ),
            )

    def set_guest_visible(self, document_id: str, visible: bool) -> None:
        """Ouvre ou ferme un document indexé aux invités ; ses dates et son auteur ne bougent pas."""
        with self._database.transaction(immediate=True) as connection:
            connection.execute(
                "UPDATE dialogues_index SET guest_visible = ? WHERE document_id = ?",
                (int(visible), document_id),
            )

    def follow_moved_folder(self, directory: Path) -> list[str]:
        """Rattache au dossier des scènes celles dont le fichier enregistré n'existe plus ailleurs.

        Le chemin est absolu : après un déplacement du projet, plus aucun droit ne vaudrait sur ces
        scènes, et l'Accueil les cacherait. Tant que l'ancien fichier existe, son homonyme ici est
        une autre scène : il garde sa ligne.

        Args:
            directory: Dossier actuel des scènes.

        Returns:
            Identifiants des scènes rattachées.
        """
        folder = directory.resolve()
        rows = self._database.execute_fetchall(
            "SELECT document_id, storage_path FROM dialogues_index"
        )
        moved = [
            (str(folder / f"{document_id}.json"), str(document_id))
            for document_id, storage_path in rows
            if not Path(storage_path).exists() and (folder / f"{document_id}.json").is_file()
        ]
        if moved:
            with self._database.transaction(immediate=True) as connection:
                connection.executemany(
                    "UPDATE dialogues_index SET storage_path = ? WHERE document_id = ?", moved
                )
        return [document_id for _, document_id in moved]

    def find_by_document_id(self, document_id: str) -> DialogueIndexEntry | None:
        """Retourne l'entrée d'un document, si elle existe."""
        rows = self._database.execute_fetchall(
            f"""
            SELECT {_COLUMNS}
            FROM dialogues_index
            WHERE document_id = ?
            """,
            (document_id,),
        )
        return self._from_row(rows[0] if rows else None)

    def user_exists(self, user_id: str) -> bool:
        """Indique si un identifiant utilisateur est référencé dans SQLite."""
        return bool(
            self._database.execute_scalar(
                "SELECT 1 FROM users WHERE id = ?",
                (user_id,),
            )
        )

    def list_for_owner(self, owner_id: str) -> list[DialogueIndexEntry]:
        """Liste les dialogues appartenant à un utilisateur."""
        rows = self._database.execute_fetchall(
            f"""
            SELECT {_COLUMNS}
            FROM dialogues_index
            WHERE owner_id = ?
            ORDER BY updated_at DESC, document_id ASC
            """,
            (owner_id,),
        )
        return [entry for row in rows if (entry := self._from_row(row)) is not None]

    def update_after_write(
        self,
        document_id: str,
        last_modified_by: str | None,
    ) -> DialogueIndexEntry | None:
        """Actualise le dernier éditeur d'une entrée existante."""
        with self._database.transaction(immediate=True) as connection:
            cursor = connection.execute(
                """
                UPDATE dialogues_index
                SET last_modified_by = ?, updated_at = datetime('now')
                WHERE document_id = ?
                """,
                (last_modified_by, document_id),
            )
            if cursor.rowcount == 0:
                return None
            row = connection.execute(
                f"""
                SELECT {_COLUMNS}
                FROM dialogues_index
                WHERE document_id = ?
                """,
                (document_id,),
            ).fetchone()
        return self._from_row(row)

    def delete(self, document_id: str) -> bool:
        """Supprime l'entrée d'un document."""
        with self._database.transaction(immediate=True) as connection:
            cursor = connection.execute(
                "DELETE FROM dialogues_index WHERE document_id = ?",
                (document_id,),
            )
        return cursor.rowcount > 0
