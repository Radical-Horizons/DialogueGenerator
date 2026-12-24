"""Locuteur d'une scène → fiche GDD Personnage, pour les portraits de l'accueil.

Une scène sans fiche de scène n'a que des noms de locuteurs (``speaker`` des nœuds) : sans ce
lien, aucun portrait ne peut s'afficher. Le nom écrit dans un dialogue diffère souvent du ``Nom``
de la fiche (« Avili » pour « Avili de l’Éternel Retour », « Voknir Esh'Maradel, le cartographe »),
d'où trois règles, de la plus sûre à la plus lâche, chacune exigeant une fiche unique :

1. nom identique (casse, apostrophes typographiques et espaces ignorés) ;
2. nom identique à la partie avant la première virgule (épithète retirée) ;
3. nom qui commence la fiche, mot entier (« Avili » → « Avili de l’Éternel Retour »).
"""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Iterable

from services.gdd_fiches_service import normalize_id, normalize_name

CHARACTERS_FOLDER = "personnages"

_Fingerprint = tuple[tuple[str, int, int], ...]


class _CharacterIndexCache:
    """``[(nom normalisé, id)]`` des fiches Personnages, recalculé si un fichier change."""

    def __init__(self) -> None:
        """Initialise un cache vide."""
        self._lock = threading.Lock()
        self._entries: dict[Path, tuple[_Fingerprint, list[tuple[str, str]]]] = {}

    def get(self, gdd_root: Path) -> list[tuple[str, str]]:
        """Index du dossier ``personnages`` de ``gdd_root`` (vide s'il n'existe pas)."""
        folder = gdd_root / CHARACTERS_FOLDER
        if not folder.is_dir():
            return []
        files = sorted(folder.glob("*.json"))
        stats = [path.stat() for path in files]
        fingerprint = tuple(
            (path.name, stat.st_mtime_ns, stat.st_size) for path, stat in zip(files, stats)
        )
        with self._lock:
            cached = self._entries.get(folder)
            if cached and cached[0] == fingerprint:
                return cached[1]
        index: list[tuple[str, str]] = []
        for path in files:
            try:
                record = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if not isinstance(record, dict):
                continue
            name = normalize_name(str(record.get("Nom") or ""))
            page_id = normalize_id(str(record.get("notion_page_id") or ""))
            if name and page_id:
                index.append((name, page_id))
        with self._lock:
            self._entries[folder] = (fingerprint, index)
        return index


_CACHE = _CharacterIndexCache()


def _unique(ids: Iterable[str]) -> str | None:
    """L'id si une seule fiche correspond, sinon ``None`` (ambigu ou absent)."""
    found = set(ids)
    return next(iter(found)) if len(found) == 1 else None


def resolve_speaker(name: str, index: list[tuple[str, str]]) -> str | None:
    """Id de la fiche Personnage d'un locuteur, ou ``None``.

    Args:
        name: Locuteur tel qu'écrit dans le dialogue.
        index: Index ``[(nom normalisé, id)]``.

    Returns:
        ``notion_page_id`` sans tirets, ou ``None`` si aucune fiche unique ne correspond.
    """
    wanted = normalize_name(name)
    if not wanted:
        return None
    exact = _unique(page_id for fiche, page_id in index if fiche == wanted)
    if exact:
        return exact
    head = wanted.split(",", 1)[0].strip()
    if head and head != wanted:
        before_comma = _unique(page_id for fiche, page_id in index if fiche == head)
        if before_comma:
            return before_comma
    if head:
        return _unique(page_id for fiche, page_id in index if fiche.startswith(head + " "))
    return None


def character_index(gdd_root: Path) -> list[tuple[str, str]]:
    """Index des fiches Personnages, à charger une fois pour toutes les scènes d'une liste.

    Args:
        gdd_root: Dossier ``data/GDD_categories``.

    Returns:
        ``[(nom normalisé, id)]``, vide sans dossier ``personnages``.

    Raises:
        OSError: Une fiche a disparu pendant la lecture du dossier.
    """
    return _CACHE.get(gdd_root)


def speaker_entry_ids(index: list[tuple[str, str]], names: Iterable[str]) -> dict[str, str]:
    """Locuteurs reconnus → id de leur fiche Personnage.

    Args:
        index: Index rendu par ``character_index``.
        names: Noms à résoudre (locuteurs du dialogue, noms libres de la fiche de scène).

    Returns:
        ``{nom tel qu'écrit: notion_page_id}``, sans les noms non reconnus.
    """
    resolved: dict[str, str] = {}
    for name in names:
        if not isinstance(name, str) or not name.strip() or name in resolved:
            continue
        page_id = resolve_speaker(name, index)
        if page_id:
            resolved[name] = page_id
    return resolved
