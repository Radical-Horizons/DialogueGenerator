"""Version de l'interface compilée que l'API sert depuis ``frontend/dist``."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

#: Écrit par le build (``frontend/vite.config.ts``).
VERSION_FILE = "version.json"


def stale_build_warning(dist: Path, app_version: str) -> Optional[str]:
    """Avertissement si l'interface compilée n'est pas celle de l'application, sinon ``None``.

    Args:
        dist: Dossier du build servi.
        app_version: Version de l'application (``package.json``).
    """
    try:
        built = json.loads((dist / VERSION_FILE).read_text(encoding="utf-8"))["version"]
    except (OSError, ValueError, KeyError, TypeError):
        # Build antérieur à ce fichier, ou abîmé.
        built = "inconnue"
    if built == app_version:
        return None
    return (
        f"Interface compilée périmée : version {built} dans {dist}, application en {app_version}. "
        "La recompiler : npm run build. En développement, ouvrir le port 3000."
    )
