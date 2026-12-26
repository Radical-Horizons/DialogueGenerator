"""Lecture sécurisée de documents Unity persistés sur disque (Story 5.2 / 5.3)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

from core.errors import AuthorFacingError
from services.configuration_service import ConfigurationService
from services.unity_document_format import to_canonical_document


def resolve_unity_dir(
    config_service: ConfigurationService,
    request_id: Optional[str] = None,
) -> Path:
    """Retourne le répertoire Unity dialogues ou lève une ``AuthorFacingError``.

    Args:
        config_service: Service de configuration.
        request_id: ID requête pour les exceptions.

    Returns:
        Chemin du répertoire Unity dialogues.

    Raises:
        AuthorFacingError: Si le chemin Unity n'est pas configuré.
    """
    unity_path = config_service.get_unity_dialogues_path()
    if not unity_path:
        raise AuthorFacingError(
            "Le chemin Unity dialogues n'est pas configuré.",
            status_code=422,
            code="VALIDATION_ERROR",
            details={"field": "unity_dialogues_path"},
            request_id=request_id,
        )
    return Path(unity_path)


def read_document_blob(base_dir: Path, document_id: str) -> dict:
    """Lit le fichier JSON document. Lève FileNotFoundError si absent.

    Args:
        base_dir: Répertoire contenant les fichiers ``{document_id}.json``.
        document_id: Identifiant sans extension.

    Returns:
        Document à la forme canonique, quel que soit l'âge du fichier.

    Raises:
        FileNotFoundError: Document absent.
        json.JSONDecodeError: JSON invalide.
        ValueError: Le JSON n'est ni un objet, ni une liste.
    """
    path = base_dir / f"{document_id}.json"
    if not path.is_file():
        raise FileNotFoundError(f"Document {document_id} non trouvé")
    return to_canonical_document(json.loads(path.read_text(encoding="utf-8")))
