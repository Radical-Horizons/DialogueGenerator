"""Export par lot : ce qui peut partir dans le jeu, et ce qui l'en empêche (Story 5.2 / FR50).

Rien n'est écrit : le dossier d'export est celui des dialogues, et le fichier garde tout ce que
l'auteur a créé. La copie livrée au jeu est rendue au téléchargement
(``unity_dialogue_download_service``), par le même rendu que celui contrôlé ici.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from services.configuration_service import ConfigurationService
from services.export_log_service import ExportLogService, build_export_log_metadata
from services.llm_usage_service import LLMUsageService
from services.unity_export_rendering import UnityExport, render_persisted_export
from services.unity_persisted_document_io import UNREADABLE_SCENE_MESSAGE, resolve_unity_dir

logger = logging.getLogger(__name__)


@dataclass
class BatchExportFailedItem:
    """Échec d'export pour un document du batch."""

    id: str
    errors: List[str] = field(default_factory=list)
    structured_errors: List[Dict[str, Any]] = field(default_factory=list)


@dataclass
class BatchExportResult:
    """Résultat agrégé d'un export batch."""

    exported: List[str] = field(default_factory=list)
    failed: List[BatchExportFailedItem] = field(default_factory=list)
    cancelled: bool = False


def _render_item(
    config_service: ConfigurationService, document_id: str, request_id: Optional[str]
) -> Tuple[Optional[UnityExport], List[str]]:
    """Copie d'export d'un dialogue du lot, et les erreurs qui l'empêchent de partir."""
    try:
        export = render_persisted_export(config_service, document_id, request_id)
    except FileNotFoundError:
        return None, ["Scène introuvable : elle a été supprimée."]
    except OSError as exc:
        logger.warning("Batch export lecture disque échouée pour %s: %s", document_id, exc)
        return None, [UNREADABLE_SCENE_MESSAGE]
    except ValueError as exc:
        return None, [str(exc)]
    return export, export.validation.errors


def batch_export_documents(
    config_service: ConfigurationService,
    document_ids: List[str],
    *,
    request_id: Optional[str] = None,
    export_log_service: Optional[ExportLogService] = None,
    llm_usage_service: Optional[LLMUsageService] = None,
) -> BatchExportResult:
    """Contrôle plusieurs documents persistés ; continue après échecs individuels.

    Args:
        config_service: Service de configuration.
        document_ids: Liste d'identifiants document (sans ``.json``).
        request_id: ID requête pour les exceptions.
        export_log_service: Journal des exports ; ``None`` pour ne rien journaliser.
        llm_usage_service: Coûts LLM à inscrire au journal.

    Returns:
        Résultat agrégé : fichiers à télécharger / échecs.

    Raises:
        ScenesFolderUnavailableError: Dossier des scènes inaccessible, avant ou pendant le lot.
    """
    resolve_unity_dir(config_service, request_id)
    result = BatchExportResult()

    for document_id in document_ids:
        export, errors = _render_item(config_service, document_id, request_id)
        if export is not None and not errors:
            result.exported.append(export.filename)
        else:
            result.failed.append(
                BatchExportFailedItem(
                    id=document_id,
                    errors=errors,
                    structured_errors=export.structured_errors if export is not None else [],
                )
            )
        if export_log_service is not None:
            export_log_service.log_export(
                build_export_log_metadata(
                    dialogue_id=document_id,
                    file_size_bytes=export.size_bytes if export is not None and not errors else None,
                    errors=errors,
                    warnings_gdd=export.validation.warnings if export is not None else [],
                    llm_usage_service=llm_usage_service,
                )
            )

    logger.info(
        "Export par lot : %s prêts, %s refusés", len(result.exported), len(result.failed)
    )
    return result
