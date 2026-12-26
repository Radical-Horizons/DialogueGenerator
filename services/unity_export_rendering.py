"""Rendu d'export d'un dialogue enregistré : le seul fichier que l'app valide, montre et livre.

Le verdict du schéma, l'aperçu, le téléchargement, l'archive et l'export par lot partent tous de
``render_persisted_export`` : ce qui est contrôlé est, au caractère près, ce qui part dans le jeu.
Le fichier de l'auteur n'est jamais modifié.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Optional

from services.configuration_service import ConfigurationService
from services.document_id_validation import validate_document_id
from services.unity_export_normalizer import normalize_unity_export_document
from services.unity_export_validation_service import (
    UnityExportValidationResult,
    validate_unity_export_document,
)
from services.unity_persisted_document_io import read_document_blob, resolve_unity_dir


class UnityExportRefusedError(ValueError):
    """Le schéma Unity refuse un dialogue demandé ; ``errors`` dit tout ce qui est à corriger."""

    def __init__(self, message: str, errors: list[str]) -> None:
        """Garde le détail à montrer à l'auteur à côté du message court."""
        super().__init__(message)
        self.errors = errors


@dataclass(frozen=True)
class UnityExport:
    """Copie d'export d'un dialogue enregistré, avec le verdict du schéma Unity."""

    document_id: str
    document: dict[str, Any]
    json_content: str
    validation: UnityExportValidationResult

    @property
    def filename(self) -> str:
        """Nom du fichier livré."""
        return f"{self.document_id}.json"

    @property
    def size_bytes(self) -> int:
        """Taille du fichier livré, en UTF-8."""
        return len(self.json_content.encode("utf-8"))

    @property
    def node_count(self) -> int:
        """Nombre de répliques du fichier livré."""
        nodes = self.document.get("nodes")
        return len(nodes) if isinstance(nodes, list) else 0


def render_persisted_export(
    config_service: ConfigurationService,
    document_id: str,
    request_id: Optional[str] = None,
) -> UnityExport:
    """Rend la copie d'export d'un dialogue enregistré, sans rien écrire.

    Args:
        config_service: Service de configuration (chemin Unity).
        document_id: Identifiant sans extension ``.json``.
        request_id: ID requête pour les exceptions.

    Returns:
        La copie d'export et son verdict ; un dialogue refusé est rendu quand même, pour être
        montré avec ses erreurs. Pour le livrer : ``render_deliverable_export``.

    Raises:
        FileNotFoundError: Dialogue absent.
        AuthorFacingError: Chemin Unity non configuré.
        ValueError: Identifiant invalide, ou fichier qui n'est pas un dialogue.
    """
    doc_id = validate_document_id(document_id)
    try:
        stored = read_document_blob(resolve_unity_dir(config_service, request_id), doc_id)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Fichier JSON illisible : {exc}") from exc
    document = normalize_unity_export_document(stored, in_place=True)
    return UnityExport(
        document_id=doc_id,
        document=document,
        json_content=json.dumps(document, ensure_ascii=False, indent=2),
        validation=validate_unity_export_document(document),
    )


def render_deliverable_export(
    config_service: ConfigurationService,
    document_id: str,
    request_id: Optional[str] = None,
) -> UnityExport:
    """Comme ``render_persisted_export``, mais refuse ce que le schéma Unity n'accepte pas.

    Raises:
        UnityExportRefusedError: Dialogue non conforme : rien ne part sans que l'auteur ait vu
            les erreurs.
    """
    export = render_persisted_export(config_service, document_id, request_id)
    if not export.validation.is_valid:
        raise UnityExportRefusedError(
            "Le dialogue Unity contient des erreurs de validation", export.validation.errors
        )
    return export
