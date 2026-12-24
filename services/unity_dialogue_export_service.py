"""Séquence d'enregistrement d'un dialogue exporté depuis le graphe (ADR-006).

L'écriture du dialogue, de sa révision et de sa séquence appartient à
``DocumentPersistenceService`` ; ce module relit la séquence pour refuser un envoi déjà reconnu.
"""
import logging
from pathlib import Path

from services.unity_export_validation_service import (
    unity_export_schema_validator as unity_export_schema_validator,
)

logger = logging.getLogger(__name__)

# Nom du fichier sidecar pour last_seq (ADR-006): {stem}.seq à côté du .json
SEQ_SUFFIX = ".seq"


def read_last_seq(unity_dir: Path, document_key: str) -> int:
    """Lit le last_seq persisté pour un document (ADR-006).

    Args:
        unity_dir: Répertoire Unity dialogues.
        document_key: Clé document (stem du fichier, ex. "my_dialogue").

    Returns:
        Dernier seq connu, ou 0 si aucun sidecar.
    """
    sidecar = unity_dir / (document_key + SEQ_SUFFIX)
    if not sidecar.is_file():
        return 0
    try:
        raw = sidecar.read_text(encoding="utf-8").strip()
        return int(raw) if raw else 0
    except (ValueError, OSError) as e:
        logger.warning("Lecture last_seq ignorée pour %s: %s", document_key, e)
        return 0
