"""Historique local des versions d'entités GDD (Story 3.9 FR19), alimenté par la sync Notion."""
from __future__ import annotations

import difflib
import json
import logging
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from services.gdd_notion_atomic_io import write_json_atomic

logger = logging.getLogger(__name__)

_MAX_EVENTS_PER_ENTITY = 40
_MAX_DIFF_OUTPUT_LINES = 180

_HISTORY_ROOT = Path("data") / "GDD_entity_history"


def _safe_entity_key(name: str) -> str:
    """Nom de fichier sûr à partir du champ ``Nom`` GDD."""
    raw = (name or "unknown").strip() or "unknown"
    safe = re.sub(r"[^\w\-.]+", "_", raw, flags=re.UNICODE)
    return safe[:120] if len(safe) > 120 else safe


def entity_history_path(repo_root: Path, category_stem: str, entity_name: str) -> Path:
    """Chemin du fichier d'historique pour une entité."""
    stem = re.sub(r"[^\w\-.]+", "_", category_stem.strip() or "misc", flags=re.UNICODE)[:80]
    return repo_root / _HISTORY_ROOT / stem / f"{_safe_entity_key(entity_name)}.json"


def _serialized(snapshot: Any) -> str:
    """Contenu comparable d'une version : l'ordre des clés n'est pas un changement."""
    return json.dumps(snapshot, sort_keys=True, ensure_ascii=False, indent=2, default=str)


def _distinct_versions(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Retire les versions identiques à la précédente ; la première de chaque suite date le changement."""
    distinct: List[Dict[str, Any]] = []
    previous: Optional[str] = None
    for event in events:
        content = _serialized(event.get("snapshot"))
        if content != previous:
            distinct.append(event)
        previous = content
    return distinct


def _read_versions(path: Path) -> List[Dict[str, Any]]:
    """Versions successives d'un fichier, sans les copies identiques des anciens ; aucune s'il n'existe pas.

    Raises:
        OSError: Fichier illisible pour l'instant.
        ValueError: Contenu abîmé.
    """
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []
    if not isinstance(data, list):
        raise ValueError("l'historique n'est pas une liste")
    return _distinct_versions([event for event in data if isinstance(event, dict)])


def record_entity_change(
    repo_root: Path,
    category_stem: str,
    entity_name: str,
    snapshot: Dict[str, Any],
    *,
    source: str = "notion_sync",
    recorded_at: Optional[str] = None,
) -> None:
    """Ajoute une version à l'historique, sauf si la fiche n'a pas changé depuis la dernière.

    Chaque synchronisation passe ici, fiche modifiée ou non : sans cette comparaison, des copies
    identiques chassaient de vraies versions au plafond de ``_MAX_EVENTS_PER_ENTITY``.

    Args:
        repo_root: Racine du dépôt DialogueGenerator.
        category_stem: Fichier catégorie sans extension (ex. ``personnages``).
        entity_name: Valeur du champ ``Nom`` de l'entité.
        snapshot: Copie sérialisable du record GDD au moment de l'écriture.
        source: Origine de la modification.
        recorded_at: Horodatage ISO8601 ; défaut : UTC maintenant.

    Raises:
        OSError: Historique illisible ou non écrit ; ses versions restent telles quelles.
    """
    path = entity_history_path(repo_root, category_stem, entity_name)
    try:
        existing = _read_versions(path)
    except ValueError as error:
        # Repartir de zéro sur le même fichier effacerait les versions qu'on peut encore y retrouver.
        kept_as = path.with_name(f"{path.stem}_{datetime.now(timezone.utc):%Y%m%d%H%M%S%f}_abime.json")
        path.rename(kept_as)
        logger.warning("Historique abîmé (%s : %s), gardé sous le nom %s", path, error, kept_as.name)
        existing = []
    if existing and _serialized(existing[-1].get("snapshot")) == _serialized(snapshot):
        return
    at = recorded_at or datetime.now(timezone.utc).isoformat()
    entry = {
        "at": at,
        "source": source,
        "summary": f"Mise à jour ({source})",
        "snapshot": snapshot,
    }
    existing.append(entry)
    if len(existing) > _MAX_EVENTS_PER_ENTITY:
        existing = existing[-_MAX_EVENTS_PER_ENTITY :]
    write_json_atomic(path, existing, indent=2)


def load_entity_history(
    repo_root: Path,
    category_stem: str,
    entity_name: str,
) -> List[Dict[str, Any]]:
    """Charge les versions successives d'une fiche ; aucune si l'historique est illisible."""
    path = entity_history_path(repo_root, category_stem, entity_name)
    try:
        return _read_versions(path)
    except (OSError, ValueError) as error:
        logger.warning("Historique illisible (%s) : %s", path, error)
        return []


def diff_snapshots_json(before: Dict[str, Any], after: Dict[str, Any]) -> str:
    """Diff unifié lisible entre deux snapshots JSON (tronqué si très long)."""
    b_lines = _serialized(before).splitlines()
    a_lines = _serialized(after).splitlines()
    if b_lines == a_lines:
        return "(aucun changement de contenu sérialisé)"
    ud = list(
        difflib.unified_diff(
            b_lines,
            a_lines,
            fromfile="avant",
            tofile="après",
            lineterm="",
            n=2,
        )
    )
    if not ud:
        return "(aucun changement de contenu sérialisé)"
    if len(ud) <= _MAX_DIFF_OUTPUT_LINES:
        return "\n".join(ud)
    head = ud[: _MAX_DIFF_OUTPUT_LINES - 1]
    omitted = len(ud) - len(head)
    head.append(f"... ({omitted} lignes omises)")
    return "\n".join(head)
