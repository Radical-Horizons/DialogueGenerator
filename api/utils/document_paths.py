"""Dossiers des fichiers d'un dialogue (document, disposition, journal), 422 s'ils manquent."""

from __future__ import annotations

from pathlib import Path

from api.exceptions import ValidationException
from services.configuration_service import ConfigurationService
from services.document_id_validation import validate_document_id
from services.unity_persisted_document_io import resolve_unity_dir


def require_document_id(document_id: str, request_id: str) -> str:
    """Identifiant normalisé, 422 s'il est vide ou sort du dossier des dialogues."""
    try:
        return validate_document_id(document_id)
    except ValueError as exc:
        raise ValidationException(
            message="Identifiant de document invalide",
            details={"document_id": document_id},
            request_id=request_id,
        ) from exc


def _sibling_dir(path: str | Path | None, request_id: str) -> Path:
    """Dossier frère de ``Dialogue`` : absent dès que le chemin des dialogues l'est."""
    if not path:
        raise ValidationException(
            message="Le chemin Unity dialogues n'est pas configuré.",
            details={"field": "unity_dialogues_path"},
            request_id=request_id,
        )
    return Path(path)


def resolve_document_base(
    document_id: str,
    config_service: ConfigurationService,
    request_id: str,
) -> tuple[Path, str]:
    """Valide ``document_id`` et retourne ``(dossier des dialogues, identifiant)``.

    Raises:
        ValidationException: Identifiant invalide ou chemin Unity absent.
    """
    doc_id = require_document_id(document_id, request_id)
    return resolve_unity_dir(config_service, request_id), doc_id


def resolve_layout_base(
    document_id: str,
    config_service: ConfigurationService,
    request_id: str,
) -> tuple[Path, str]:
    """Comme :func:`resolve_document_base`, pour le dossier ``Layouts``."""
    doc_id = require_document_id(document_id, request_id)
    return _sibling_dir(config_service.get_unity_layouts_path(), request_id), doc_id


def resolve_journal_dir(config_service: ConfigurationService, request_id: str) -> Path:
    """Dossier des journaux d'édition (``Journal``, frère de ``Dialogue``)."""
    return _sibling_dir(config_service.get_unity_journal_path(), request_id)
