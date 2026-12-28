"""Journal d'édition d'une scène (A12) : versions et options de ses répliques, à sa révision propre."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
import json
import logging
from pathlib import Path
import threading

from services.dialogue_access import DialogueAccess
from services.scene_files import (
    DialogueNotFoundError,
    DialogueRevisionConflictError,
    capture,
    edit_journal_paths,
    json_bytes,
    meta_bytes,
    read_meta_revision,
    read_revision,
    replace_file,
    restored_on_failure,
    scene_exists,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class PersistedEditJournal:
    """Journal d'édition lu avec sa révision propre (A12)."""

    journal: dict[str, object]
    revision: int
    recovered_revision: int | None = None


def _empty_edit_journal() -> dict[str, object]:
    """Journal d'un dialogue qui n'en a pas encore."""
    return {"entries": {}}


class EditJournalService:
    """Lit et écrit le journal d'édition ; ni le document ni l'index ne bougent."""

    def __init__(self, access: DialogueAccess, lock: threading.RLock) -> None:
        """Injecte les droits et le verrou d'écriture des scènes."""
        self._access = access
        self._lock = lock

    def read(
        self,
        document_base_dir: Path,
        journal_base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> PersistedEditJournal:
        """Lit le journal d'édition après contrôle de lecture.

        Un journal absent vaut ``{"entries": {}}`` à la révision 1 ; seul un document
        absent lève ``DialogueNotFoundError``.
        """
        with self._lock:
            document_path = document_base_dir / f"{document_id}.json"
            if not scene_exists(document_base_dir, document_id):
                raise DialogueNotFoundError(document_id)
            self._access.require_access(document_id, current_user, document_path)
            return self._read_unlocked(journal_base_dir, document_id)

    def read_option_calls(
        self,
        journal_base_dir: Path,
        document_id: str,
    ) -> dict[str, str]:
        """``call_id → réplique`` des options du journal, sans contrôle d'accès : aucun texte n'en sort."""
        with self._lock:
            entries = self._read_unlocked(journal_base_dir, document_id).journal.get("entries")
        calls: dict[str, str] = {}
        for node_id, entry in entries.items() if isinstance(entries, Mapping) else ():
            variants = entry.get("variants") if isinstance(entry, Mapping) else None
            options = variants.get("options") if isinstance(variants, Mapping) else None
            for option in options if isinstance(options, list) else ():
                call_id = option.get("callId") if isinstance(option, Mapping) else None
                if isinstance(call_id, str):
                    calls[call_id] = str(node_id)
        return calls

    def _read_unlocked(
        self,
        journal_base_dir: Path,
        document_id: str,
    ) -> PersistedEditJournal:
        """Lit le journal et sa révision, sans verrou ni contrôle d'accès."""
        journal_path, meta_path = edit_journal_paths(journal_base_dir, document_id)
        if not journal_path.exists():
            return PersistedEditJournal(journal=_empty_edit_journal(), revision=1)
        revision = read_revision(meta_path)
        try:
            journal = json.loads(journal_path.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            journal = None
        if not isinstance(journal, dict):
            # Un historique illisible ne doit pas bloquer le dialogue : il repart vide à sa
            # révision, et la prochaine écriture le remplace.
            logger.warning("Journal d'édition illisible pour %s : repart vide", document_id)
            journal = _empty_edit_journal()
        return PersistedEditJournal(
            journal=journal,
            revision=revision,
            recovered_revision=read_meta_revision(meta_path, "recovered_revision"),
        )

    def write(
        self,
        document_base_dir: Path,
        journal_base_dir: Path,
        document_id: str,
        journal: dict[str, object],
        client_revision: int,
        current_user: Mapping[str, object],
    ) -> int:
        """Écrit le journal d'édition à sa révision propre.

        Ne touche ni au document, ni à son sidecar, ni à l'index : écrire une version
        ne fait jamais monter la révision ni la date de modification du dialogue.

        Raises:
            DialogueRevisionConflictError: révision cliente périmée (porte l'état serveur).
        """
        with self._lock:
            document_path = document_base_dir / f"{document_id}.json"
            if not scene_exists(document_base_dir, document_id):
                raise DialogueNotFoundError(document_id)
            self._access.require_edit(document_id, current_user, document_path)
            current = self._read_unlocked(journal_base_dir, document_id)
            if client_revision != current.revision:
                raise DialogueRevisionConflictError(
                    payload=current.journal,
                    revision=current.revision,
                    recovered_revision=current.recovered_revision,
                )
            new_revision = current.revision + 1
            journal_path, meta_path = edit_journal_paths(journal_base_dir, document_id)
            before = capture([journal_path, meta_path])
            with restored_on_failure(before, f"persistance du journal d'édition {document_id}"):
                replace_file(journal_path, json_bytes(journal))
                replace_file(
                    meta_path,
                    meta_bytes(new_revision, recovered_revision=current.recovered_revision),
                )
            return new_revision
