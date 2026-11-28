"""Service batch export Unity JSON depuis documents persistés (Story 5.2 / FR50).

Pipeline par document : lire le JSON → normaliser une copie d'export → validation schéma
(optionnelle). Rien n'est écrit : le dossier d'export est celui des dialogues, et le
fichier garde tout ce que l'auteur a créé. La copie livrée au jeu est rendue au
téléchargement (``unity_dialogue_download_service``).
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from typing import List, Optional

from api.exceptions import ValidationException
from services.configuration_service import ConfigurationService
from services.export_log_recorder import extract_validation_errors, record_batch_export_item
from services.export_log_service import ExportLogService
from services.llm_usage_service import LLMUsageService
from services.unity_export_normalizer import normalize_unity_export_document
from services.unity_export_validation_service import unity_export_schema_validator
from services.unity_persisted_document_io import (
    read_document_blob,
    resolve_unity_dir,
    safe_document_id,
)

logger = logging.getLogger(__name__)


@dataclass
class BatchExportFailedItem:
    """Échec d'export pour un document du batch."""

    id: str
    errors: List[str] = field(default_factory=list)


@dataclass
class BatchExportResult:
    """Résultat agrégé d'un export batch."""

    exported: List[str] = field(default_factory=list)
    failed: List[BatchExportFailedItem] = field(default_factory=list)
    cancelled: bool = False


def export_persisted_document(
    config_service: ConfigurationService,
    document_id: str,
    *,
    skip_validation: bool = False,
    request_id: Optional[str] = None,
) -> str:
    """Contrôle qu'un document persisté peut partir dans le jeu, sans le réécrire.

    Args:
        config_service: Service de configuration (chemin Unity).
        document_id: Identifiant sans extension ``.json``.
        skip_validation: Si True, n'applique pas le validateur schéma Unity.
        request_id: ID requête pour les exceptions.

    Returns:
        Nom du fichier à télécharger.

    Raises:
        ValidationException: Chemin Unity non configuré, document sans ``nodes`` ou
            copie d'export non conforme au schéma.
        FileNotFoundError: Document absent.
    """
    doc_id = safe_document_id(document_id)
    unity_dir = resolve_unity_dir(config_service, request_id)
    document = read_document_blob(unity_dir, doc_id)
    if not isinstance(document, dict) or not isinstance(document.get("nodes"), list):
        raise ValidationException(
            message="Le document doit contenir un tableau 'nodes'",
            details={"json_content": "nodes doit être un tableau []"},
            request_id=request_id,
        )
    if not skip_validation:
        is_valid, errors = unity_export_schema_validator(
            normalize_unity_export_document(document)
        )
        if not is_valid:
            raise ValidationException(
                message="Le dialogue Unity contient des erreurs de validation",
                details={"validation_errors": errors},
                request_id=request_id,
            )
    return f"{doc_id}.json"


def batch_export_documents(
    config_service: ConfigurationService,
    document_ids: List[str],
    *,
    skip_validation: bool = False,
    request_id: Optional[str] = None,
    export_log_service: Optional[ExportLogService] = None,
    llm_usage_service: Optional[LLMUsageService] = None,
) -> BatchExportResult:
    """Contrôle plusieurs documents persistés ; continue après échecs individuels.

    Args:
        config_service: Service de configuration.
        document_ids: Liste d'identifiants document (sans ``.json``).
        skip_validation: Désactive la validation schéma Unity par item.
        request_id: ID requête pour les exceptions.

    Returns:
        Résultat agrégé : fichiers à télécharger / échecs.

    Raises:
        ValidationException: Si le chemin Unity n'est pas configuré (avant boucle).
    """
    resolve_unity_dir(config_service, request_id)
    result = BatchExportResult()

    for doc_id in document_ids:
        document: Optional[dict] = None
        output_filename: Optional[str] = None
        try:
            doc_id_safe = safe_document_id(doc_id)
            unity_dir = resolve_unity_dir(config_service, request_id)
            document = read_document_blob(unity_dir, doc_id_safe)
            output_filename = f"{doc_id_safe}.json"
            filename = export_persisted_document(
                config_service,
                doc_id,
                skip_validation=skip_validation,
                request_id=request_id,
            )
            result.exported.append(filename)
            logger.info("Batch export OK: %s → %s", doc_id, filename)
            if export_log_service is not None and llm_usage_service is not None:
                record_batch_export_item(
                    export_log_service,
                    llm_usage_service,
                    document_id=doc_id_safe,
                    filename=filename,
                    export_status="success",
                    document=document,
                    skip_validation=skip_validation,
                )
        except FileNotFoundError:
            err = [f"Document {doc_id} non trouvé"]
            result.failed.append(BatchExportFailedItem(id=doc_id, errors=err))
            if export_log_service is not None and llm_usage_service is not None:
                record_batch_export_item(
                    export_log_service,
                    llm_usage_service,
                    document_id=doc_id,
                    filename=f"{safe_document_id(doc_id)}.json",
                    export_status="failure",
                    errors=err,
                    skip_validation=skip_validation,
                )
        except ValidationException as exc:
            errors = extract_validation_errors(exc)
            result.failed.append(BatchExportFailedItem(id=doc_id, errors=errors))
            if export_log_service is not None and llm_usage_service is not None:
                record_batch_export_item(
                    export_log_service,
                    llm_usage_service,
                    document_id=doc_id,
                    filename=output_filename or f"{doc_id}.json",
                    export_status="failure",
                    errors=errors,
                    document=document,
                    skip_validation=skip_validation,
                )
        except ValueError as exc:
            err = [str(exc)]
            result.failed.append(BatchExportFailedItem(id=doc_id, errors=err))
            if export_log_service is not None and llm_usage_service is not None:
                record_batch_export_item(
                    export_log_service,
                    llm_usage_service,
                    document_id=doc_id,
                    filename=output_filename or f"{doc_id}.json",
                    export_status="failure",
                    errors=err,
                    document=document,
                    skip_validation=skip_validation,
                )
        except json.JSONDecodeError as exc:
            err = [f"JSON invalide: {exc}"]
            result.failed.append(BatchExportFailedItem(id=doc_id, errors=err))
            if export_log_service is not None and llm_usage_service is not None:
                record_batch_export_item(
                    export_log_service,
                    llm_usage_service,
                    document_id=doc_id,
                    filename=f"{doc_id}.json",
                    export_status="failure",
                    errors=err,
                    skip_validation=skip_validation,
                )
        except OSError as exc:
            logger.warning("Batch export lecture disque échouée pour %s: %s", doc_id, exc)
            err = [f"Erreur de lecture disque: {exc}"]
            result.failed.append(BatchExportFailedItem(id=doc_id, errors=err))
            if export_log_service is not None and llm_usage_service is not None:
                record_batch_export_item(
                    export_log_service,
                    llm_usage_service,
                    document_id=doc_id,
                    filename=output_filename or f"{doc_id}.json",
                    export_status="failure",
                    errors=err,
                    document=document,
                    skip_validation=skip_validation,
                )

    return result
