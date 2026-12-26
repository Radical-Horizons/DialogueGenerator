"""Droit de lire un dialogue, tel que les routes qui le montrent ou l'exportent le vérifient."""

from __future__ import annotations

from pathlib import Path

from services.configuration_service import ConfigurationService
from services.document_id_validation import validate_document_id
from services.document_persistence_service import DocumentPersistenceService


def require_dialogue_read(
    document_id: str,
    persistence_service: DocumentPersistenceService,
    current_user: dict[str, object],
    config_service: ConfigurationService,
) -> str:
    """Identifiant normalisé d'un dialogue que l'utilisateur peut lire.

    Chaque route traduit le refus à sa façon : 403 pour un export, 404 pour des métadonnées, ligne
    « refusé » dans un lot.

    Raises:
        ValueError: Identifiant invalide.
        DialogueAccessDeniedError: Dialogue d'un autre, non partagé.
    """
    resolved_id = validate_document_id(document_id)
    configured_path = config_service.get_unity_dialogues_path()
    persistence_service.access.require_access(
        resolved_id,
        current_user,
        Path(configured_path) / f"{resolved_id}.json" if configured_path else None,
    )
    return resolved_id
