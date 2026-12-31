"""gunicorn avec la vraie configuration : ses réglages, puis un vrai démarrage.

Les jobs de génération et leurs flux SSE vivent dans la mémoire du worker. Un
``max_requests`` non nul le redémarre au milieu d'un flux et coupe une génération
déjà payée.
"""

import json
import os
import re
import runpy
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from api.app_version import APP_VERSION

ROOT = Path(__file__).resolve().parents[1]
CODE_FOLDERS = ("api", "config", "core", "factories", "models", "services", "utils")
CODE_FILES = ("constants.py", "context_config.json", "gunicorn.conf.py", "package.json")
STARTUP_SECONDS = 60


@pytest.fixture
def config() -> dict[str, Any]:
    """Réglages du fichier versionné."""
    return runpy.run_path(str(ROOT / "gunicorn.conf.py"))


def test_single_worker_is_never_recycled(config: dict[str, Any]) -> None:
    """Un worker unique n'est jamais redémarré après N requêtes."""
    assert (config["workers"], config["max_requests"], config["max_requests_jitter"]) == (1, 0, 0)


def test_api_listens_on_loopback_only(config: dict[str, Any]) -> None:
    """Seul nginx parle à l'API : le port n'est pas ouvert sur l'extérieur."""
    assert config["bind"].startswith("127.0.0.1:")


def test_install_script_keeps_the_versioned_config() -> None:
    """Le script d'installation ne réécrit pas ``gunicorn.conf.py``."""
    script = (ROOT / "scripts/deploy-production.sh").read_text(encoding="utf-8")

    assert "max_requests" not in script
    assert not re.search(r">\s*\S*gunicorn\.conf\.py", script)


@pytest.fixture
def server(tmp_path: Path) -> Iterator[tuple[subprocess.Popen[str], str, Path]]:
    """gunicorn en mode production, sur une copie du code : ses données restent dans ``tmp_path``."""
    app = tmp_path / "app"
    for folder in CODE_FOLDERS:
        shutil.copytree(ROOT / folder, app / folder, ignore=shutil.ignore_patterns("__pycache__"))
    for name in CODE_FILES:
        shutil.copy2(ROOT / name, app / name)
    (app / "data" / "GDD_categories").mkdir(parents=True)
    # Catalogues versionnés : sans eux, ``/health`` répond « degraded ».
    shutil.copytree(ROOT / "data" / "UnityData", app / "data" / "UnityData")
    (app / "data" / "Vision.json").write_text("{}", encoding="utf-8")

    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        address = f"127.0.0.1:{probe.getsockname()[1]}"
    log_path = tmp_path / "gunicorn.log"
    environment = {
        "PATH": os.environ["PATH"],
        "ENVIRONMENT": "production",
        "PUBLIC_ORIGIN": "https://exemple.test",
        "JWT_SECRET_KEY": "cle-de-test-sans-valeur-0123456789",
        "ADMIN_PASSWORD": "mot-de-passe-de-test",
    }
    with log_path.open("w", encoding="utf-8") as log:
        process = subprocess.Popen(
            [sys.executable, "-m", "gunicorn", "-c", str(app / "gunicorn.conf.py"),
             "--bind", address, "api.main:app"],
            # Lancé d'ailleurs : c'est la configuration qui se place dans le dossier de l'app.
            cwd=tmp_path, env=environment, stdout=log, stderr=subprocess.STDOUT, text=True,
        )
        yield process, f"http://{address}", log_path
        if process.poll() is None:
            process.kill()
            process.wait()


def _wait_for_health(process: subprocess.Popen[str], url: str, log_path: Path) -> dict[str, Any]:
    """Première réponse de ``/health``, ou le journal de gunicorn s'il ne démarre pas."""
    deadline = time.monotonic() + STARTUP_SECONDS
    while process.poll() is None and time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{url}/health", timeout=5) as response:
                body: dict[str, Any] = json.load(response)
                return body
        except (urllib.error.URLError, ConnectionError, TimeoutError):
            time.sleep(0.2)
    pytest.fail(f"gunicorn n'a pas répondu :\n{log_path.read_text(encoding='utf-8')[-4000:]}")


@pytest.mark.skipif(sys.platform == "win32", reason="gunicorn n'existe pas sous Windows")
def test_gunicorn_serves_the_application_with_the_real_configuration(
    server: tuple[subprocess.Popen[str], str, Path],
) -> None:
    """Démarrage en production, réponse saine, arrêt propre sur le signal de systemd."""
    process, url, log_path = server

    body = _wait_for_health(process, url, log_path)
    process.send_signal(signal.SIGTERM)

    assert (body["status"], body["reasons"], body["app_version"]) == ("healthy", [], APP_VERSION)
    assert process.wait(timeout=30) == 0
    log = log_path.read_text(encoding="utf-8")
    assert "Using worker: uvicorn_worker.UvicornWorker" in log
    assert log.count("Booting worker with pid") == 1
    assert "deprecated" not in log.lower()
