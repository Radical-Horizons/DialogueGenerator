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
            files = {spec.key: self._files(spec) for spec in SYSTEM_PAGE_SPECS}
            fingerprint = _fingerprint([path for paths in files.values() for path in paths])
            if self._cached is not None and self._cached[0] == fingerprint:
                return self._cached[1]
            pages = {spec.key: self._read(files[spec.key]) for spec in SYSTEM_PAGE_SPECS}
            self._cached = (fingerprint, pages)
            return pages

    def _files(self, spec: SystemPageSpec) -> List[Path]:
        """Fichiers d'une source : dossier de fiches s'il en contient, sinon monolithe."""
        folder = self._root / spec.stem
        if folder.is_dir():
            shards = sorted(p for p in folder.glob("*.json") if p.is_file())
            if shards:
                return shards
        monolith = self._root / f"{spec.stem}.json"
        return [monolith] if monolith.is_file() else []

    def _read(self, paths: List[Path]) -> List[Dict[str, Any]]:
        """Fiches nommées des fichiers d'une source ; un fichier illisible est journalisé."""
        if not paths:
            return []
        if paths[0].parent != self._root:
            records: Any = GDDLoader(categories_path=self._root).load_shard_json_records(paths[0].parent)
        else:
            try:
                records = json.loads(paths[0].read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                logger.error("Page système illisible %s : %s", paths[0].name, exc)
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
