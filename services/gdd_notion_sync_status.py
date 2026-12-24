"""Résultat d'une passe de synchro GDD Notion et ``status.json``, le dernier connu."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from services.gdd_notion_atomic_io import read_json_file, write_json_atomic


@dataclass
class GddNotionSyncResult:
    """Résultat agrégé d'une passe de synchronisation."""

    success: bool
    message: str
    updated_entities: int = 0
    partial_errors: List[str] = field(default_factory=list)
    last_archive_relative: Optional[str] = None
    mirror_rebuild_used: bool = False
    #: True si le staging complet est prêt mais la promotion a été reportée (erreurs partielles).
    mirror_promotion_pending: bool = False


def _write_status(status_path: Path, payload: Dict[str, Any]) -> None:
    """Remplace ``status.json`` (écriture atomique)."""
    status_path.parent.mkdir(parents=True, exist_ok=True)
    write_json_atomic(status_path, payload)


def write_started_status(status_path: Path, started: str) -> None:
    """Note qu'une passe est en cours.

    Args:
        status_path: Fichier ``status.json``.
        started: Début de la passe (ISO UTC).
    """
    _write_status(
        status_path,
        {
            "last_started_at": started,
            "last_finished_at": None,
            "last_success": None,
            "message": "Synchronisation en cours…",
            "updated_entities": 0,
            "partial_errors": [],
            "mirror_promotion_pending": False,
        },
    )


def write_finished_status(
    status_path: Path, started: str, result: GddNotionSyncResult
) -> None:
    """Note le résultat d'une passe terminée (50 erreurs partielles au plus).

    Args:
        status_path: Fichier ``status.json``.
        started: Début de la passe (ISO UTC).
        result: Résultat de la passe.
    """
    finished = datetime.now(timezone.utc).isoformat()
    _write_status(
        status_path,
        {
            "last_started_at": started,
            "last_finished_at": finished,
            "last_success": result.success,
            "message": result.message,
            "updated_entities": result.updated_entities,
            "partial_errors": result.partial_errors[:50],
            "last_archive_relative": result.last_archive_relative,
            "last_mirror_rebuild_used": result.mirror_rebuild_used,
            "mirror_promotion_pending": result.mirror_promotion_pending,
        },
    )


def read_status_file(status_path: Path) -> Dict[str, Any]:
    """Lit le dernier statut persisté (aucun secret)."""
    default: Dict[str, Any] = {
        "last_started_at": None,
        "last_finished_at": None,
        "last_success": None,
        "message": "",
        "updated_entities": 0,
        "partial_errors": [],
        "last_archive_relative": None,
        "last_mirror_rebuild_used": None,
        "mirror_promotion_pending": False,
    }
    data = read_json_file(status_path, default=default)
    return data if isinstance(data, dict) else default
