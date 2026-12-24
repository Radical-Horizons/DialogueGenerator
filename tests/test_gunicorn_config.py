"""Garde de la configuration gunicorn : un seul worker, jamais recyclé.

Les jobs de génération et leurs flux SSE vivent dans la mémoire du worker. Un
``max_requests`` non nul le redémarre au milieu d'un flux et coupe une génération
déjà payée.
"""

import re
import runpy
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
CONFIG_FILES = ["gunicorn.conf.py", "docs/deployment/gunicorn.conf.example"]


def _load(relative_path: str) -> dict[str, Any]:
    """Exécute un fichier de configuration gunicorn et rend ses réglages."""
    return runpy.run_path(str(ROOT / relative_path))


@pytest.mark.parametrize("relative_path", CONFIG_FILES)
def test_single_worker_is_never_recycled(relative_path: str) -> None:
    """Un worker unique n'est jamais redémarré après N requêtes."""
    config = _load(relative_path)

    assert config["workers"] == 1
    assert config.get("max_requests", 0) == 0
    assert config.get("max_requests_jitter", 0) == 0


@pytest.mark.parametrize("relative_path", CONFIG_FILES)
def test_api_listens_on_loopback_only(relative_path: str) -> None:
    """Seul nginx parle à l'API : le port n'est pas ouvert sur l'extérieur."""
    assert _load(relative_path)["bind"].startswith("127.0.0.1:")


def test_install_script_keeps_the_versioned_config() -> None:
    """Le script d'installation ne réécrit pas ``gunicorn.conf.py``."""
    script = (ROOT / "scripts/deploy-production.sh").read_text(encoding="utf-8")

    assert "max_requests" not in script
    assert not re.search(r">\s*\S*gunicorn\.conf\.py", script)
