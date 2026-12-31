"""Catalogue caractéristiques + compétences pour tests Unity et prompts LLM."""
from __future__ import annotations

import csv
import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from services.gdd_paths import resolve_gdd_categories_path
from services.gdd_system_pages import gdd_base_files, read_gdd_base

logger = logging.getLogger(__name__)

# 8 caractéristiques canoniques (GDD Caractéristiques & Compétences / Core System).
CORE_ATTRIBUTE_ENTRIES: tuple[tuple[str, str], ...] = (
    ("Puissance", "Puissance"),
    ("Agilité", "Agilité"),
    ("Perception", "Perception"),
    ("Intelligence", "Intelligence"),
    ("Créativité", "Créativité"),
    ("Sociabilité", "Sociabilité"),
    ("Technique", "Technique"),
    ("Volonté", "Volonté"),
)

_ATTRIBUTE_IDS_FOR_PROMPT: List[str] = [entry_id for entry_id, _ in CORE_ATTRIBUTE_ENTRIES]

_SKILLS_STEM = "Compétences"
_WITHDRAWN = "Retirée"

_FORBIDDEN_TOKEN_CHARS = re.compile(r"[\s:+]+")


@dataclass(frozen=True)
class SkillCheckCatalogEntry:
    """Entrée catalogue : identifiant Unity (sans espace) + libellé affiché."""

    id: str
    label: str


def unity_token_from_label(label: str, export_id: str = "") -> str:
    """Dérive l'identifiant Unity d'un libellé (sans espaces ni séparateurs test).

    Args:
        label: Libellé CSV ou saisi.
        export_id: Valeur colonne « ID export » si présente.

    Returns:
        Token utilisable dans ``Attribut+Compétence:DD``.
    """
    cleaned_export = (export_id or "").strip()
    if cleaned_export:
        return cleaned_export
    compact = "".join(label.split())
    if not compact:
        return ""
    if _FORBIDDEN_TOKEN_CHARS.search(compact):
        compact = _FORBIDDEN_TOKEN_CHARS.sub("", compact)
    return compact


def load_attribute_entries() -> List[SkillCheckCatalogEntry]:
    """Retourne les 8 caractéristiques fondamentales."""
    return [SkillCheckCatalogEntry(id=entry_id, label=label) for entry_id, label in CORE_ATTRIBUTE_ENTRIES]


def skills_in_game(records: Iterable[Any]) -> List[Dict[str, Any]]:
    """Fiches Notion des compétences que le jeu garde, celles au statut « Retirée » ôtées."""
    return [
        record
        for record in records
        if isinstance(record, dict)
        and str(record.get("Nom") or "").strip()
        and str((record.get("values") or {}).get("Statut") or "").strip() != _WITHDRAWN
    ]


_Fingerprint = Tuple[Tuple[str, int, int], ...]
_gdd_entries: Dict[Path, Tuple[_Fingerprint, List[SkillCheckCatalogEntry]]] = {}


def load_gdd_skill_entries(gdd_root: Optional[Path] = None) -> List[SkillCheckCatalogEntry]:
    """Compétences de la base Notion « Compétences », relues quand la synchro en change les fiches.

    Args:
        gdd_root: Dossier ``GDD_categories`` ; ``None`` = chemin canonique du dépôt.
    """
    root = gdd_root if gdd_root is not None else resolve_gdd_categories_path()
    try:
        stats = [(path, path.stat()) for path in gdd_base_files(root, _SKILLS_STEM)]
    except OSError as exc:
        logger.warning("Base des compétences illisible : %s", exc)
        return []
    fingerprint = tuple((str(path), stat.st_mtime_ns, stat.st_size) for path, stat in stats)
    cached = _gdd_entries.get(root)
    if cached is not None and cached[0] == fingerprint:
        return cached[1]
    by_id: Dict[str, SkillCheckCatalogEntry] = {}
    for record in skills_in_game(read_gdd_base(root, _SKILLS_STEM)):
        label = str(record["Nom"]).strip()
        token = unity_token_from_label(label, str((record.get("values") or {}).get("ID export") or ""))
        if token:
            by_id[token] = SkillCheckCatalogEntry(id=token, label=label)
    entries = sorted(by_id.values(), key=lambda item: item.label.lower())
    _gdd_entries[root] = (fingerprint, entries)
    return entries


def load_skill_entries(csv_path: Optional[Path] = None) -> List[SkillCheckCatalogEntry]:
    """Charge les compétences avec identifiants Unity : celles de Notion, sinon celles du CSV.

    Args:
        csv_path: CSV à lire seul ; ``None`` = base Notion synchronisée, et
            ``data/UnityData/SkillCatalog.csv`` si elle est absente.

    Returns:
        Liste triée par label, dédupliquée par ``id``.
    """
    if csv_path is None:
        entries = load_gdd_skill_entries()
        if entries:
            return entries
        csv_path = Path(__file__).resolve().parent.parent / "data" / "UnityData" / "SkillCatalog.csv"
    return _read_skill_csv(csv_path)


def _read_skill_csv(csv_path: Path) -> List[SkillCheckCatalogEntry]:
    """Compétences du CSV ; vide s'il est absent ou illisible."""
    if not csv_path.exists():
        logger.warning("SkillCatalog.csv introuvable: %s", csv_path)
        return []

    entries: dict[str, SkillCheckCatalogEntry] = {}
    try:
        with csv_path.open("r", encoding="utf-8") as handle:
            reader = csv.DictReader(handle)
            if not reader.fieldnames or "Compétence" not in reader.fieldnames:
                logger.warning("Colonne Compétence absente dans %s", csv_path)
                return []
            for row in reader:
                label = (row.get("Compétence") or "").strip()
                if not label:
                    continue
                export_id = (row.get("ID export") or "").strip()
                token = unity_token_from_label(label, export_id)
                if not token:
                    continue
                entries[token] = SkillCheckCatalogEntry(id=token, label=label)
    except csv.Error as exc:
        logger.error("Erreur parsing SkillCatalog.csv: %s", exc)
        return []

    return sorted(entries.values(), key=lambda item: item.label.lower())


def load_skill_ids_for_prompt(csv_path: Optional[Path] = None) -> List[str]:
    """Identifiants compétences pour injection prompt (sans espaces)."""
    return [entry.id for entry in load_skill_entries(csv_path)]


def load_attribute_ids_for_prompt() -> List[str]:
    """Identifiants caractéristiques pour injection prompt."""
    return _ATTRIBUTE_IDS_FOR_PROMPT
