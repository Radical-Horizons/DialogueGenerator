"""Lancement de l'API : chargée une seule fois, avec les mêmes arguments partout."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from api.serve import uvicorn_args

ROOT = Path(__file__).resolve().parents[2]

# uvicorn remplacé par un témoin : ce que verrait le processus de rechargement, sans rien ouvrir.
WITNESS = """
import json, runpy, sys, uvicorn
def main():
    print(json.dumps({
        "args": sys.argv[1:],
        "main": sys.modules["__main__"].__spec__.name,
        "loaded": [name for name in ("fastapi", "api.startup") if name in sys.modules],
    }))
uvicorn.main = main
runpy.run_module("api.main", run_name="__main__", alter_sys=True)
"""


@pytest.mark.parametrize("reload", [True, False])
def test_python_m_api_main_hands_over_to_uvicorn_without_loading_the_app(reload: bool) -> None:
    """Avant, l'application se chargeait dans le lanceur, puis deux fois dans son enfant."""
    completed = subprocess.run(
        [sys.executable, "-c", WITNESS],
        cwd=ROOT,
        env={**os.environ, "API_PORT": "4650", "RELOAD": str(reload).lower()},
        capture_output=True, text=True, check=True, timeout=60,
    )

    seen = json.loads(completed.stdout)
    # ``multiprocessing`` ne rejoue pas un module principal nommé ``….__main__``.
    assert (seen["main"], seen["loaded"]) == ("uvicorn.__main__", [])
    assert seen["args"] == uvicorn_args("4650", reload=reload)
    assert ("--reload" in seen["args"]) is reload


def test_reload_ignores_whole_folders() -> None:
    """Un test modifié ne redémarre pas l'API, même dans un sous-dossier."""
    excluded = [arg.split("=", 1)[1] for arg in uvicorn_args("4650", reload=True) if "exclude" in arg]

    assert str(ROOT / "tests") in excluded
    assert all(Path(path).is_dir() for path in excluded)


@pytest.mark.skipif(shutil.which("node") is None, reason="node absent")
@pytest.mark.parametrize("reload", [True, False])
def test_npm_run_dev_uses_the_same_arguments(reload: bool) -> None:
    """``scripts/dev-services.js`` et ``python -m api.main`` lancent la même commande."""
    script = (
        f"const s = require({json.dumps(str(ROOT / 'scripts' / 'dev-services.js'))});"
        f"process.stdout.write(JSON.stringify(s.uvicornArgs(4650, {str(reload).lower()})));"
    )
    completed = subprocess.run(
        ["node", "-e", script], capture_output=True, text=True, encoding="utf-8", check=True, timeout=30
    )

    assert json.loads(completed.stdout) == uvicorn_args("4650", reload=reload)
