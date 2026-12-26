"""Noms de fichiers et archive ZIP des dialogues Unity exportés (Story 5.4 / FR52)."""
from __future__ import annotations

import io
import re
import unicodedata
import zipfile
from pathlib import Path
from typing import Literal, Tuple
from urllib.parse import quote

from services.configuration_service import ConfigurationService
from services.unity_export_rendering import (
    UnityExport,
    UnityExportRefusedError,
    render_persisted_export,
)

ZipCompression = Literal["store", "deflate"]
FilenameStrategy = Literal["preserve", "slug"]


def content_disposition_attachment(filename: str) -> str:
    """Construit un en-tête Content-Disposition sûr pour pièce jointe JSON.

    Args:
        filename: Nom de fichier (basename attendu).

    Returns:
        ``attachment; filename="<repli ASCII>"; filename*=UTF-8''<nom exact>``
        (RFC 6266) : un en-tête HTTP n'admet que du latin-1, le nom exact —
        accents, typographie, emoji — passe donc par ``filename*``.
    """
    safe_name = safe_export_filename(filename)
    header_value = safe_name.replace('"', "").replace("\r", "").replace("\n", "")
    ascii_fallback = (
        unicodedata.normalize("NFKD", header_value)
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    if ascii_fallback == header_value:
        return f'attachment; filename="{header_value}"'
    if not ascii_fallback.removesuffix(".json").strip("_ -"):
        ascii_fallback = "dialogue.json"
    return (
        f'attachment; filename="{ascii_fallback}"; '
        f"filename*=UTF-8''{quote(header_value, safe='')}"
    )


def safe_export_filename(filename: str) -> str:
    """Valide un nom de fichier export (basename uniquement, pas de path traversal).

    Args:
        filename: Nom de fichier avec ou sans extension ``.json``.

    Returns:
        Nom de fichier sécurisé se terminant par ``.json``.

    Raises:
        ValueError: Si le nom contient des séquences interdites.
    """
    if ".." in filename or "/" in filename or "\\" in filename:
        raise ValueError("filename invalide (path traversal)")
    basename = Path(filename).name.strip()
    if not basename:
        raise ValueError("filename requis")
    if not basename.lower().endswith(".json"):
        basename = f"{basename}.json"
    return basename


def _slug_entry_name(export: UnityExport) -> str:
    """Nom d'entrée d'archive tiré du titre, à défaut de la première réplique.

    Args:
        export: Copie d'export.

    Returns:
        Nom de fichier se terminant par ``.json`` ; celui du dialogue si rien n'en permet un.
    """
    source = export.document.get("title")
    if not isinstance(source, str) or not source.strip():
        source = next(
            (str(node["line"]) for node in export.document["nodes"] if node.get("line")), None
        )
    if not source:
        return export.filename
    slug = re.sub(r"[^\w\s-]", "", source.strip().lower())
    slug = re.sub(r"[-\s]+", "_", slug)
    return f"{slug[:100] or 'dialogue'}.json"


def _unique_name(name: str, used: set[str]) -> str:
    """Suffixe ``_2``, ``_3``… : deux dialogues de même titre restent deux entrées.

    Args:
        name: Nom d'entrée souhaité.
        used: Noms déjà pris (en minuscules), complété par la fonction.

    Returns:
        Nom libre.
    """
    candidate = name
    index = 2
    while candidate.lower() in used:
        candidate = f"{name.removesuffix('.json')}_{index}.json"
        index += 1
    used.add(candidate.lower())
    return candidate


def build_batch_download_zip(
    config_service: ConfigurationService,
    filenames: list[str],
    compression: ZipCompression = "deflate",
    request_id: str | None = None,
    filename_strategy: FilenameStrategy = "preserve",
) -> Tuple[bytes, str]:
    """Construit une archive ZIP des copies d'export.

    Args:
        config_service: Service de configuration.
        filenames: Noms de fichiers exportés (basename ``.json``).
        compression: ``store`` ou ``deflate`` (zipfile).
        request_id: ID requête pour exceptions.
        filename_strategy: Noms d'entrée : ceux des fichiers, ou tirés des titres.

    Returns:
        Tuple (bytes ZIP, nom archive).

    Raises:
        FileNotFoundError: Un fichier demandé est absent.
        UnityExportRefusedError: Un dialogue demandé est refusé par le schéma Unity : pas
            d'archive incomplète, chaque erreur nomme son dialogue.
        ValueError: Nom de fichier invalide ou liste vide.
    """
    if not filenames:
        raise ValueError("Au moins un filename requis")
    exports = [
        render_persisted_export(
            config_service, safe_export_filename(name).removesuffix(".json"), request_id
        )
        for name in filenames
    ]
    refused = [export for export in exports if not export.validation.is_valid]
    if refused:
        raise UnityExportRefusedError(
            f"Archive refusée : {len(refused)} dialogue(s) avec des erreurs de validation",
            [
                f"{export.document_id} : {error}"
                for export in refused
                for error in export.validation.errors
            ],
        )
    zip_compression = zipfile.ZIP_STORED if compression == "store" else zipfile.ZIP_DEFLATED
    buffer = io.BytesIO()
    used_names: set[str] = set()
    with zipfile.ZipFile(buffer, mode="w", compression=zip_compression) as archive:
        for export in exports:
            entry_name = (
                _slug_entry_name(export) if filename_strategy == "slug" else export.filename
            )
            archive.writestr(
                _unique_name(entry_name, used_names), export.json_content.encode("utf-8")
            )
    return buffer.getvalue(), "unity-dialogues-export.zip"
