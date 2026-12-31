"""Rendu d'export d'un dialogue enregistré : le seul fichier que l'app valide, montre et livre.

Le verdict du schéma, l'aperçu, le téléchargement, l'archive et l'export par lot partent tous de
``render_persisted_export`` : ce qui est contrôlé est, au caractère près, ce qui part dans le jeu.
Le fichier de l'auteur n'est jamais modifié.
"""
from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from typing import Any, Optional

from services.configuration_service import ConfigurationService
from services.document_id_validation import validate_document_id
from services.unity_export_integrity import (
    IntegrityReport,
    answer_label,
    check_export_integrity,
    document_nodes,
    written_choice_indexes,
)
from services.unity_export_normalizer import normalize_unity_export_document
from services.unity_export_validation_service import (
    UnityExportValidationResult,
    validate_unity_export_document,
)
from services.unity_persisted_document_io import (
    DAMAGED_SCENE_MESSAGE,
    read_document_blob,
    resolve_unity_dir,
)
from utils.french_text import counted

logger = logging.getLogger(__name__)


class UnityExportRefusedError(ValueError):
    """Le schéma Unity refuse un dialogue demandé ; ``structured_errors`` dit tout ce qui est à corriger."""

    def __init__(self, message: str, structured_errors: list[dict[str, Any]]) -> None:
        """Garde le détail à montrer à l'auteur à côté du message court.

        Args:
            message: Phrase courte, avec le nombre d'erreurs ou de scènes.
            structured_errors: Erreurs de ``UnityExport.structured_errors``.
        """
        super().__init__(message)
        self.structured_errors = structured_errors

    @property
    def errors(self) -> list[str]:
        """Phrases des erreurs, pour qui n'affiche pas de lien vers la réplique."""
        return [error["message"] for error in self.structured_errors]


def export_refused_message(error_count: int) -> str:
    """Phrase d'une scène que le schéma refuse."""
    return f"Export refusé : {counted(error_count, 'erreur')} à corriger."


def archive_refused_message(scene_count: int) -> str:
    """Phrase d'une archive dont des scènes sont refusées."""
    return f"Archive refusée : {counted(scene_count, 'scène')} à corriger."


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

    @property
    def structured_errors(self) -> list[dict[str, Any]]:
        """Erreurs du schéma, chacune avec sa scène et, si elle en a une, sa réplique."""
        return [
            {
                "document_id": self.document_id,
                "node_id": error.get("node_id"),
                "code": error["code"],
                "message": error["message"],
                "path": error.get("path", ""),
            }
            for error in self.validation.errors_structured
        ]


_CHOICE_PATH = re.compile(r"^nodes\.(\d+)\.choices\.(\d+)")


def _with_answer_number(error: dict[str, Any], kept_choices: list[list[int]]) -> dict[str, Any]:
    """Erreur du schéma sur une réponse, avec le numéro que l'auteur lit à l'écran."""
    place = _CHOICE_PATH.match(error.get("path", ""))
    if place is None:
        return error
    node_index, choice_index = int(place[1]), int(place[2])
    return {**error, "message": f"{answer_label(kept_choices[node_index][choice_index])} : {error['message']}"}


def _whole_verdict(
    schema: UnityExportValidationResult, integrity: IntegrityReport, kept_choices: list[list[int]]
) -> UnityExportValidationResult:
    """Verdict du schéma et de la cohérence de la scène, réunis."""
    errors = [
        *(_with_answer_number(error, kept_choices) for error in schema.errors_structured),
        *(issue.to_dict() for issue in integrity.errors),
    ]
    return UnityExportValidationResult(
        is_valid=schema.is_valid and not integrity.errors,
        errors=[error["message"] for error in errors],
        errors_structured=errors,
        warnings=[*(issue.to_dict() for issue in integrity.warnings), *schema.warnings],
        error_count=len(errors),
    )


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
        ScenesFolderUnavailableError: Dossier des scènes inaccessible.
        ValueError: Identifiant invalide, ou fichier qui n'est pas un dialogue.
    """
    doc_id = validate_document_id(document_id)
    try:
        stored = read_document_blob(resolve_unity_dir(config_service, request_id), doc_id)
    except ValueError as exc:
        logger.warning("Fichier de scène abîmé (%s) : %s", doc_id, exc)
        raise ValueError(DAMAGED_SCENE_MESSAGE) from exc
    integrity = check_export_integrity(stored)
    kept_choices = [written_choice_indexes(node) for node in document_nodes(stored)]
    document = normalize_unity_export_document(stored, in_place=True)
    return UnityExport(
        document_id=doc_id,
        document=document,
        json_content=json.dumps(document, ensure_ascii=False, indent=2),
        validation=_whole_verdict(validate_unity_export_document(document), integrity, kept_choices),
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
            export_refused_message(export.validation.error_count), export.structured_errors
        )
    return export
