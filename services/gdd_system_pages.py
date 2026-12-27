"""Pages système du GDD (flags, game design, règles, systèmes de jeu), hors ``GDDData``.

``ElementRepository`` ne connaît que les fiches narratives. Ce lecteur donne les autres
sources utiles à la sélection de contexte sans toucher à ``GDDData`` ni à son cache disque.
"""
from __future__ import annotations

from dataclasses import dataclass
import json
import logging
from pathlib import Path
import threading
from typing import Any, Dict, List, Optional, Tuple

from services.gdd_loader import GDDLoader
from services.gdd_notion_sync_utils import category_stem_to_list_category_key
from services.gdd_paths import resolve_gdd_categories_path

logger = logging.getLogger(__name__)

FLAGS = "flags"
GAME_DESIGN = "game_design"
CORE_SYSTEM = "core_system"
GAME_SYSTEMS = "game_systems"


@dataclass(frozen=True)
class SystemPageSpec:
    """Une source système : clé de sélection, libellé, nom sur disque sans extension."""

    key: str
    label: str
    stem: str


SYSTEM_PAGE_SPECS: Tuple[SystemPageSpec, ...] = (
    SystemPageSpec(FLAGS, "Flags", "Flags"),
    SystemPageSpec(GAME_DESIGN, "Game Design", "Game_Design"),
    SystemPageSpec(CORE_SYSTEM, "Rappel du Core System", "Rappel_du_Core_System"),
    SystemPageSpec(GAME_SYSTEMS, "Systèmes de jeu", "systemes_de_jeu"),
)

SystemPages = Dict[str, List[Dict[str, Any]]]
_Fingerprint = Tuple[Tuple[str, int, int], ...]


class GddSystemPagesReader:
    """Lit les pages système et les garde tant que les fichiers ne changent pas."""

    def __init__(self, gdd_root: Optional[Path] = None) -> None:
        """Prépare le lecteur.

        Args:
            gdd_root: Dossier ``GDD_categories`` ; ``None`` = chemin canonique du dépôt.
        """
        self._root = Path(gdd_root) if gdd_root is not None else resolve_gdd_categories_path()
        self._lock = threading.Lock()
        self._cached: Optional[Tuple[_Fingerprint, SystemPages]] = None

    def load(self) -> SystemPages:
        """Fiches par clé de source, dans l'ordre de ``SYSTEM_PAGE_SPECS``.

        Une source absente du disque est une catégorie vide. Le même objet est rendu tant que
        chemins, dates et tailles des fichiers sont inchangés.
        """
        with self._lock:
            fingerprint = _fingerprint(
                [path for spec in SYSTEM_PAGE_SPECS for path in gdd_base_files(self._root, spec.stem)]
            )
            if self._cached is not None and self._cached[0] == fingerprint:
                return self._cached[1]
            pages = {spec.key: read_gdd_base(self._root, spec.stem) for spec in SYSTEM_PAGE_SPECS}
            self._cached = (fingerprint, pages)
            return pages


def gdd_base_files(gdd_root: Path, stem: str) -> List[Path]:
    """Fichiers d'une base extraite : son dossier de fiches s'il en contient, sinon son monolithe.

    Args:
        gdd_root: Dossier ``GDD_categories``.
        stem: Nom de la base sur disque, sans extension (``Flags``, ``Axes_de_caractère``).
    """
    folder = gdd_root / (category_stem_to_list_category_key(stem) or stem)
    if folder.is_dir():
        shards = sorted(p for p in folder.glob("*.json") if p.is_file())
        if shards:
            return shards
    monolith = gdd_root / f"{stem}.json"
    return [monolith] if monolith.is_file() else []


def read_gdd_base(gdd_root: Path, stem: str) -> List[Dict[str, Any]]:
    """Fiches nommées d'une base, découpée ou non ; vide si elle est absente ou illisible."""
    paths = gdd_base_files(gdd_root, stem)
    if not paths:
        return []
    if paths[0].parent != gdd_root:
        records: Any = GDDLoader(categories_path=gdd_root).load_shard_json_records(paths[0].parent)
    else:
        try:
            records = json.loads(paths[0].read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            logger.error("Base du GDD illisible %s : %s", paths[0].name, exc)
            return []
    if isinstance(records, dict):
        records = [records]
    return [r for r in records if isinstance(r, dict) and r.get("Nom")] if isinstance(records, list) else []


def _fingerprint(paths: List[Path]) -> _Fingerprint:
    """Empreinte (chemin, date, taille) ; un fichier disparu entre-temps est ignoré."""
    entries: List[Tuple[str, int, int]] = []
    for path in paths:
        try:
            stat = path.stat()
        except OSError:
            continue
        entries.append((str(path), stat.st_mtime_ns, stat.st_size))
    return tuple(entries)
