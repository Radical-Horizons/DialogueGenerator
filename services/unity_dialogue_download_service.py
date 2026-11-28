"""Service téléchargement dialogues Unity exportés (Story 5.4 / FR52)."""
from __future__ import annotations

import io
import json
import re
import unicodedata
import zipfile
from pathlib import Path
from typing import Literal, Tuple
from urllib.parse import quote

from services.configuration_service import ConfigurationService
from services.unity_export_normalizer import normalize_unity_export_document
from services.unity_persisted_document_io import (
    LEGACY_LIST_SCHEMA_VERSION,
    resolve_unity_dir,
    safe_document_id,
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


def _render_export_copy(raw_content: str) -> str:
    """Rend la copie qui part dans le jeu ; le fichier lu n'est pas modifié.

    Le fichier est la source de l'auteur (réponses encore sans texte comprises) : la
    normalisation d'export ne s'applique qu'à ce qui est livré.

    Args:
        raw_content: Texte JSON du fichier dialogue.

    Returns:
        JSON normalisé, indent 2 et UTF-8 (``ensure_ascii=False``).

    Raises:
        ValueError: JSON illisible.
    """
    try:
        data = json.loads(raw_content)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Fichier JSON exporté invalide: {exc}") from exc
    if isinstance(data, list):
        data = {"schemaVersion": LEGACY_LIST_SCHEMA_VERSION, "nodes": data}
    if isinstance(data, dict):
        data = normalize_unity_export_document(data, in_place=True)
    return json.dumps(data, ensure_ascii=False, indent=2)


def _slug_entry_name(content: str, fallback: str) -> str:
    """Nom d'entrée d'archive tiré du titre, à défaut de la première réplique.

    Args:
        content: Copie d'export JSON.
        fallback: Nom du fichier source, gardé si rien ne permet un nom.

    Returns:
        Nom de fichier se terminant par ``.json``.
    """
    data = json.loads(content)
    if not isinstance(data, dict):
        return fallback
    source = data.get("title")
    if not isinstance(source, str) or not source.strip():
        nodes = data.get("nodes")
        source = next(
            (
                str(node["line"])
                for node in (nodes if isinstance(nodes, list) else [])
                if isinstance(node, dict) and node.get("line")
            ),
            None,
        )
    if not source:
        return fallback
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


def read_document_download_payload(
    config_service: ConfigurationService,
    document_id: str,
    request_id: str | None = None,
) -> Tuple[str, str]:
    """Rend la copie d'export d'un dialogue (téléchargement et aperçu).

    Args:
        config_service: Service de configuration.
        document_id: Identifiant sans extension ``.json``.
        request_id: ID requête pour exceptions.

    Returns:
        Tuple (copie d'export JSON, nom de fichier).

    Raises:
        FileNotFoundError: Document absent sur disque.
        ValueError: document_id invalide.
    """
    doc_id = safe_document_id(document_id)
    unity_dir = resolve_unity_dir(config_service, request_id)
    path = unity_dir / f"{doc_id}.json"
    if not path.is_file():
        raise FileNotFoundError(f"Document {doc_id} non trouvé")
    raw = path.read_text(encoding="utf-8")
    return _render_export_copy(raw), f"{doc_id}.json"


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
        ValueError: Nom de fichier invalide ou liste vide.
    """
    if not filenames:
        raise ValueError("Au moins un filename requis")
    unity_dir = resolve_unity_dir(config_service, request_id)
    zip_compression = zipfile.ZIP_STORED if compression == "store" else zipfile.ZIP_DEFLATED
    buffer = io.BytesIO()
    used_names: set[str] = set()
    with zipfile.ZipFile(buffer, mode="w", compression=zip_compression) as archive:
        for name in filenames:
            safe_name = safe_export_filename(name)
            path = unity_dir / safe_name
            if not path.is_file():
                raise FileNotFoundError(f"Fichier exporté {safe_name} non trouvé")
            content = _render_export_copy(path.read_text(encoding="utf-8"))
            entry_name = (
                _slug_entry_name(content, safe_name)
                if filename_strategy == "slug"
                else safe_name
            )
            archive.writestr(_unique_name(entry_name, used_names), content.encode("utf-8"))
    return buffer.getvalue(), "unity-dialogues-export.zip"
