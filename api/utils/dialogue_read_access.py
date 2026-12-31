"""Droit de lire un dialogue, tel que les routes qui le montrent ou l'exportent le vérifient."""

from __future__ import annotations

from pathlib import Path
from typing import Annotated

from fastapi import Depends

from api.dependencies import get_config_service, get_document_persistence_service, get_request_id
from api.exceptions import NotFoundException
from api.routers.auth import get_current_user
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError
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
        DialogueAccessDeniedError: Scène indexée dans un autre dossier.
    """
    resolved_id = validate_document_id(document_id)
    configured_path = config_service.get_unity_dialogues_path()
    persistence_service.access.require_access(
        resolved_id,
        current_user,
        Path(configured_path) / f"{resolved_id}.json" if configured_path else None,
    )
    return resolved_id


def readable_dialogue_id(
    dialogue_id: str,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    persistence_service: Annotated[DocumentPersistenceService, Depends(get_document_persistence_service)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> str:
    """Dépendance de route : le dialogue du paramètre ``dialogue_id``, identifiant normalisé.

    Raises:
        NotFoundException: Dialogue que l'utilisateur ne peut pas lire ; rien ne le distingue d'un absent.
    """
    try:
        return require_dialogue_read(dialogue_id, persistence_service, current_user, config_service)
    except (ValueError, DialogueAccessDeniedError) as exc:
        raise NotFoundException(resource_type="Scène", resource_id=dialogue_id, request_id=request_id) from exc
