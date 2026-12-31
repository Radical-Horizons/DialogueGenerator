"""Chemins canoniques vers les données GDD sur disque (Windows-first, pathlib)."""
from __future__ import annotations

import os
from pathlib import Path
from typing import List, Optional

#: Dossiers de la synchro Notion (archives, fichiers en cours) : jamais des fiches.
GDD_RESERVED_TOP_LEVEL: frozenset[str] = frozenset({".archive", ".staging"})


def resolve_gdd_categories_path(project_root: Optional[Path] = None) -> Path:
    """Retourne le répertoire des catégories GDD (env ``GDD_CATEGORIES_PATH`` ou ``data/GDD_categories``).

    Args:
        project_root: Racine du dépôt DialogueGenerator. Si None, parent du package ``services``.

    Returns:
        Chemin absolu vers les catégories GDD.
    """
    env = os.getenv("GDD_CATEGORIES_PATH", "").strip()
    if env:
        return Path(env)
    root = project_root or Path(__file__).resolve().parent.parent
    return root / "data" / "GDD_categories"


def gdd_json_files(gdd_root: Path) -> List[Path]:
    """Fichiers de fiches du GDD, monolithes et dossiers découpés, triés.

    Les archives de la synchro ne sont pas parcourues : elles peuvent peser plusieurs GDD.

    Args:
        gdd_root: Répertoire ``GDD_categories``.
    """
    found: List[Path] = []
    for folder, subfolders, names in os.walk(gdd_root):
        subfolders[:] = [name for name in subfolders if name not in GDD_RESERVED_TOP_LEVEL]
        found += [Path(folder, name) for name in names if name.lower().endswith(".json")]
    return sorted(found)
