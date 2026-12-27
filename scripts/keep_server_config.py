"""Garde les réglages qu'un serveur avait écrits dans des fichiers versionnés.

Appelé par ``deploy-production.ps1`` juste avant ``git reset --hard`` : ce que l'application avait
changé dans ``config/llm_config.json`` et ses voisins passe dans la surcharge locale, que git
ignore. Avant et non après : coupé entre les deux, le déploiement se relance sans rien perdre.
Sans rien à convertir, ne fait rien.

Le script joué est celui de la version qui arrive ; celle en place peut ne pas l'avoir.

Usage : ``python scripts/keep_server_config.py <dépôt du serveur>``
"""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from services.layered_config import (  # noqa: E402
    LAYERED_FILES,
    ConfigUnreadableError,
    LayeredConfigFile,
)


def _shipped(root: Path, name: str) -> dict[str, Any]:
    """Version du fichier livrée par le commit en place ; vide si ce commit ne l'avait pas."""
    shown = subprocess.run(["git", "show", f"HEAD:{name}"], cwd=root, capture_output=True)
    return json.loads(shown.stdout) if shown.returncode == 0 else {}


def keep_server_config(root: Path) -> list[str]:
    """Convertit en surcharges ce que le serveur a changé depuis son commit.

    Une surcharge déjà là est plus récente que la base modifiée : elle garde le dernier mot.

    Args:
        root: Dépôt du serveur, encore à l'ancienne version.

    Returns:
        Une phrase par fichier traité, sans aucune valeur.

    Raises:
        OSError: Surcharge impossible à écrire.
    """
    report: list[str] = []
    for name, collections in LAYERED_FILES.items():
        file = LayeredConfigFile(root / name, collections)
        shipped = _shipped(root, name)
        if not file.base_path.exists() or file.load_base() == shipped:
            continue
        try:
            file.save(file.load(), shipped)
        except ConfigUnreadableError:
            report.append(f"{name} : illisible sur le serveur, laisse dans la sauvegarde")
        else:
            report.append(f"{name} : reglages du serveur gardes dans {file.local_path.name}")
    return report


if __name__ == "__main__":
    for line in keep_server_config(Path(sys.argv[1])) or ["Aucun reglage a convertir"]:
        print(line)
