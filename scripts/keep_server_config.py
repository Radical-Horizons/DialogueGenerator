"""Garde les réglages qu'un serveur avait écrits dans des fichiers versionnés.

Appelé par ``deploy-production.ps1`` juste après ``git reset --hard`` : ce que l'ancienne version
avait changé dans ``config/llm_config.json`` et ses voisins (copié dans la sauvegarde du
déploiement) passe dans la surcharge locale, que git ignore. Sans rien à convertir, ne fait rien.

Usage : ``python scripts/keep_server_config.py <dossier de sauvegarde du déploiement>``
"""
from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from services.layered_config import LAYERED_FILES, LayeredConfigFile, difference, merge  # noqa: E402

#: État pur, suivi par git jusqu'à la 1.15 : il se remet tel quel.
SYNC_STATUS = "data/gdd_notion_sync/status.json"


def _shipped(root: Path, commit: str, name: str) -> dict[str, Any]:
    """Version du fichier livrée par un commit ; vide si ce commit ne l'avait pas."""
    shown = subprocess.run(["git", "show", f"{commit}:{name}"], cwd=root, capture_output=True)
    return json.loads(shown.stdout) if shown.returncode == 0 else {}


def keep_server_config(root: Path, backup: Path) -> list[str]:
    """Convertit en surcharges ce que le serveur avait changé.

    Args:
        root: Dépôt du serveur, déjà à la nouvelle version.
        backup: Sauvegarde du déploiement (``commit.txt`` et ``fichiers/``).

    Returns:
        Une phrase par fichier traité, sans aucune valeur.

    Raises:
        OSError: Surcharge impossible à écrire.
    """
    commit = (backup / "commit.txt").read_text(encoding="utf-8").strip()
    report: list[str] = []
    for name, collections in LAYERED_FILES.items():
        saved = backup / "fichiers" / name
        if not saved.exists():
            continue
        try:
            changes = difference(
                _shipped(root, commit, name),
                json.loads(saved.read_text(encoding="utf-8")),
                collections,
            )
        except ValueError:
            report.append(f"{name} : illisible sur le serveur, laisse dans la sauvegarde")
            continue
        if not changes:
            continue
        file = LayeredConfigFile(root / name, collections)
        file.save(merge(file.load(), changes, collections))
        report.append(f"{name} : reglages du serveur gardes dans {file.local_path.name}")

    status = backup / "fichiers" / SYNC_STATUS
    if status.exists() and not (root / SYNC_STATUS).exists():
        shutil.copy2(status, root / SYNC_STATUS)
        report.append(f"{SYNC_STATUS} : remis")
    return report


if __name__ == "__main__":
    for line in keep_server_config(ROOT, Path(sys.argv[1])) or ["Aucun reglage a convertir"]:
        print(line)
