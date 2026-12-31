"""``python -m api.main`` : passe la main à ``python -m uvicorn api.main:app``.

Ce module n'importe pas l'application. Lancée depuis ``api.main``, uvicorn la chargeait une
deuxième fois, et une troisième dans le processus que surveille le rechargement automatique.

Les arguments sont dans ``uvicorn_args.json``, que lit aussi ``scripts/dev-services.js``
(``npm run dev``).
"""
from __future__ import annotations

import json
import os
import runpy
import sys
from pathlib import Path
from typing import NoReturn

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PORT = "4242"


def uvicorn_args(port: str, *, reload: bool) -> list[str]:
    """Arguments de la commande ``uvicorn``.

    Un dossier exclu du rechargement se donne en chemin absolu : d'un motif comme ``tests/*``,
    uvicorn n'écarte pas les sous-dossiers. Il plante si le dossier n'existe pas.

    Args:
        port: Port d'écoute.
        reload: Redémarre l'API quand un fichier Python change.
    """
    args: dict[str, list[str]] = json.loads(
        (Path(__file__).parent / "uvicorn_args.json").read_text(encoding="utf-8")
    )
    command = [*args["serve"], f"--port={port}"]
    if reload:
        excluded = (PROJECT_ROOT / name for name in args["reload_excluded_dirs"])
        command += args["reload"]
        command += [f"--reload-exclude={path}" for path in excluded if path.is_dir()]
    return command


def serve() -> NoReturn:
    """Lance uvicorn à la place du module en cours, selon ``API_PORT`` et ``RELOAD``."""
    # ``API_PORT`` et ``RELOAD`` peuvent venir du ``.env``.
    from dotenv import load_dotenv

    load_dotenv()
    reload = os.getenv("RELOAD", "true").lower() not in ("false", "0", "no", "off")
    sys.argv[1:] = uvicorn_args(os.getenv("API_PORT", DEFAULT_PORT), reload=reload)
    # ``alter_sys`` : le processus de rechargement relit le module principal, qui doit être uvicorn.
    runpy.run_module("uvicorn", run_name="__main__", alter_sys=True)
    sys.exit()
