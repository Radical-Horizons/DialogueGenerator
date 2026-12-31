"""Déploiement joué de bout en bout contre un faux serveur local.

``ssh`` et ``scp`` sont remplacés par des doublures qui exécutent les scripts distants dans un
dossier temporaire ; ``sudo``, ``systemctl``, ``curl`` et ``pip`` aussi. Rien ne sort du poste :
l'hôte est ``127.0.0.1:<port>``, que le vrai ``ssh`` refuserait comme nom d'hôte.
"""

import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
from collections.abc import Iterator
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/deploy-production.ps1"
SECRET = "contenu-qui-ne-doit-pas-s-afficher"
#: Suivi par git sur le serveur, plus dans la version déployée.
SYNC_STATUS = "data/gdd_notion_sync/status.json"


def _find_bash() -> str | None:
    """Bash natif, ou celui de Git sous Windows (le ``bash`` du PATH peut être WSL)."""
    if sys.platform != "win32":
        return shutil.which("bash")
    git = shutil.which("git")
    if git is None:
        return None
    candidates = (parent / "bin" / "bash.exe" for parent in Path(git).parents)
    return next((str(path) for path in candidates if path.exists()), None)


POWERSHELL = shutil.which("powershell") or shutil.which("pwsh")
BASH = _find_bash()
NODE = shutil.which("node")

pytestmark = pytest.mark.skipif(
    not (POWERSHELL and BASH and NODE), reason="PowerShell, bash ou node absent"
)


def _posix(path: Path) -> str:
    """Chemin tel que bash le lit (``/c/...`` pour Git Bash)."""
    if sys.platform != "win32":
        return str(path)
    return f"/{path.drive[0].lower()}{path.as_posix()[2:]}"


def _write(path: Path, content: str, *, executable: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", newline="\n")
    if executable:
        path.chmod(0o755)


@dataclass
class Sandbox:
    """Un dépôt local, son origine et un faux serveur."""

    root: Path
    port: int
    env: dict[str, str] = field(default_factory=dict)

    @property
    def local(self) -> Path:
        return self.root / "local"

    @property
    def server(self) -> Path:
        return self.root / "serveur"

    @property
    def backups(self) -> Path:
        return self.root / "serveur-backups"

    @property
    def state(self) -> Path:
        return self.root / "etat"

    def git(self, cwd: Path, *args: str) -> str:
        done = subprocess.run(
            ["git", *args], cwd=cwd, env=self.env, check=True, capture_output=True, encoding="utf-8"
        )
        return done.stdout.strip()

    def commit(self, message: str) -> None:
        self.git(self.local, "add", ".")
        self.git(self.local, "commit", "-q", "-m", message)

    def set_version(self, version: str) -> None:
        for package in ("package.json", "frontend/package.json"):
            _write(self.local / package, json.dumps({"name": "x", "version": version}))
        _write(self.local / "api/app_version.py", f'APP_VERSION: str = "{version}"\n')

    def deploy(self, *args: str, **env: str) -> subprocess.CompletedProcess[str]:
        """Lance le script du dépôt local ; ``env`` règle les pannes simulées."""
        assert POWERSHELL is not None
        return subprocess.run(
            [
                POWERSHELL, "-NoProfile", "-ExecutionPolicy", "Bypass",
                "-File", str(self.local / "scripts/deploy-production.ps1"),
                "-SkipBuild", "-SkipNginx",
                "-ServerHost", f"127.0.0.1:{self.port}",
                "-ServerPath", _posix(self.server),
                "-GitRemoteBranch", "hotfix/1.0.1",
                "-HealthTimeoutSeconds", "1",
                *args,
            ],
            env={**self.env, **env}, capture_output=True, encoding="utf-8", errors="replace", timeout=180,
        )  # fmt: skip

    def restarts(self) -> int:
        journal = self.state / "redemarrages"
        return len(journal.read_text().splitlines()) if journal.exists() else 0

    def settings(self) -> list[dict[str, object]]:
        """Réglages des modèles sur le serveur : base livrée, puis surcharge locale."""
        return [
            json.loads((self.server / "config" / name).read_text(encoding="utf-8"))
            for name in ("llm_config.json", "llm_config.local.json")
        ]

    def online(self, name: str) -> str:
        return (self.server / "frontend/dist" / name).read_text(encoding="utf-8")


def _install_stubs(box: Sandbox) -> None:
    """Doublures des commandes locales (ssh, scp) et de celles du serveur."""
    stubs, state, server = box.root / "bin", _posix(box.state), _posix(box.server)
    head = "#!/usr/bin/env bash\nset -eu\n"
    scripts = {
        # COUPURE : la liaison tombe juste après le script distant qui contient ce texte.
        "ssh": (
            f'{head}export PATH="{_posix(stubs)}:$PATH"\nCOMMANDE="${{@: -1}}"\n'
            'bash -c "$COMMANDE"\n'
            'if [ -n "${COUPURE:-}" ] && bash -c "${COMMANDE% | bash}" | grep -qF -- "$COUPURE"; '
            "then exit 255; fi\n"
        ),
        # scp -r -q -o BatchMode=yes <sources...> ubuntu@hote:port:/chemin/
        "scp": (
            f'{head}CIBLE="/${{*: -1:1}}"; CIBLE="/${{CIBLE#*:*:/}}"\n'
            'shift 4\nwhile [ $# -gt 1 ]; do cp -r "$1" "$CIBLE"; shift; done\n'
        ),
        "sudo": f'{head}[ "$1" = -n ] && shift\nexec "$@"\n',
        "systemctl": (
            f'{head}case "$1" in\n'
            f'show) cat "{state}/actif" ;;\n'
            f'restart) head -n 1 "{state}/en-cours" 2>/dev/null >> "{state}/redemarrages" '
            f'|| echo x >> "{state}/redemarrages"\n'
            '  [ -z "${PANNE_RESTART:-}" ] || exit 0\n'
            f'  echo "depuis $(date +%s%N)" > "{state}/actif"\n'
            f"  sed -n 's/.*\"\\(.*\\)\"/\\1/p' \"{server}/api/app_version.py\" > \"{state}/version\" ;;\n"
            "*) echo service ;;\nesac\n"
        ),
        "python": f'{head}exec "{_posix(Path(sys.executable))}" "$@"\n',
        "curl": (
            # Une ligne par lecture, la dernière reste : un compte, ou « sortie N », le code d'un échec.
            f'{head}COMPTE=""\nif [ -s "{state}/en-cours" ]; then\n'
            f'  LIGNE="$(head -n 1 "{state}/en-cours")"\n'
            f'  [ "$(wc -l < "{state}/en-cours")" -le 1 ] || sed -i 1d "{state}/en-cours"\n'
            '  case "$LIGNE" in "sortie "*) exit "${LIGNE#sortie }" ;; esac\n'
            '  COMPTE=", \\"active_operations\\": $LIGNE"\nfi\n'
            f'printf \'{{"status": "%s", "app_version": "%s"%s}}\' "${{PANNE_ETAT:-healthy}}" '
            f'"${{PANNE_VERSION:-$(cat "{state}/version")}}" "$COMPTE"\n'
        ),
    }
    for name, content in scripts.items():
        _write(stubs / name, content, executable=True)
        if sys.platform == "win32":
            _write(stubs / f"{name}.cmd", f'@"{BASH}" "{_posix(stubs / name)}" %*\n')
    if sys.platform == "win32":
        # Sans passer par bash, qui remettrait le vrai ssh de Git devant la doublure.
        _write(stubs / "python.cmd", f'@"{sys.executable}" %*\n')
    _write(
        box.server / ".venv/bin/python",
        f'{head}exec "{_posix(Path(sys.executable))}" "$@"\n',
        executable=True,
    )
    _write(
        box.server / ".venv/bin/pip", f"{head}exit ${{PANNE_PIP:-0}}\n", executable=True
    )


@pytest.fixture
def sandbox(tmp_path: Path) -> Iterator[Sandbox]:
    """Serveur en 1.0.0 avec des modifications locales, dépôt local en 1.0.1 prêt à partir."""

    class Health(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802 - nom imposé par http.server
            version = (tmp_path / "etat/version").read_text().strip()
            body = json.dumps({"status": "healthy", "app_version": version}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: object) -> None:
            """Silence : la sortie du test n'a pas besoin du journal HTTP."""

    http = ThreadingHTTPServer(("127.0.0.1", 0), Health)
    threading.Thread(target=http.serve_forever, daemon=True).start()

    empty_config = tmp_path / "gitconfig"
    _write(empty_config, "[user]\n\tname = t\n\temail = t@example.com\n[core]\n\tautocrlf = false\n")
    box = Sandbox(root=tmp_path, port=http.server_address[1])
    box.env = {
        **os.environ,
        "PATH": f"{tmp_path / 'bin'}{os.pathsep}{os.environ['PATH']}",
        "GIT_CONFIG_GLOBAL": str(empty_config),
        "GIT_CONFIG_NOSYSTEM": "1",
    }

    local = box.local
    (local / "scripts").mkdir(parents=True)
    shutil.copy(SCRIPT, local / "scripts")
    shutil.copy(ROOT / "scripts/verify-app-version.js", local / "scripts")
    for tool in ("keep_server_config.py", "send_notion_data.py", "getPythonPath.js"):
        shutil.copy(ROOT / "scripts" / tool, local / "scripts")
    (local / "services").mkdir()
    for module in ("layered_config.py", "atomic_io.py"):
        shutil.copy(ROOT / "services" / module, local / "services")
    _write(
        local / ".gitignore",
        "dist/\ndist.next/\n/data/app.db\n.env\n.venv/\n__pycache__/\nconfig/*.local.json\n"
        "data/notion_cache/\ndata/gdd_images/\n",
    )
    _write(local / "config/llm_config.json", json.dumps({"default_model": "a", "temperature": 0.7}))
    _write(local / "requirements.lock", "")
    _write(local / ".python-version", f"{sys.version_info.major}.{sys.version_info.minor}\n")
    _write(local / "data/presets/réglage un.json", "origine")
    _write(local / "data/a_supprimer.json", "origine")
    _write(local / SYNC_STATUS, "origine")
    box.set_version("1.0.0")
    box.git(local, "init", "-q", "-b", "hotfix/1.0.1")
    box.commit("1.0.0")
    box.git(tmp_path, "init", "-q", "--bare", "origine.git")
    box.git(local, "remote", "add", "origin", str(tmp_path / "origine.git"))
    box.git(local, "push", "-q", "origin", "hotfix/1.0.1")
    box.git(
        tmp_path, "clone", "-q", "-b", "hotfix/1.0.1", str(tmp_path / "origine.git"), "serveur"
    )

    box.set_version("1.0.1")
    _write(local / "data/nouveau.json", "version de la cible")
    (local / SYNC_STATUS).unlink()
    _write(local / "config/llm_config.json", json.dumps({"default_model": "b", "temperature": 0.7}))
    box.commit("1.0.1")
    box.git(local, "push", "-q", "origin", "hotfix/1.0.1")
    for name in ("index.html", "sw.js", "manifest.webmanifest", "assets/index-NOUVEAU.js"):
        _write(local / "frontend/dist" / name, "nouveau")

    server = box.server
    _write(server / "data/presets/réglage un.json", SECRET)
    (server / "data/a_supprimer.json").unlink()
    _write(server / "data/nouveau.json", "non suivi sur le serveur")
    _write(server / SYNC_STATUS, "dernière synchro du serveur")
    _write(server / "config/llm_config.json", json.dumps({"default_model": "a", "temperature": 0.2}))
    _write(server / ".env", SECRET)
    with sqlite3.connect(server / "data/app.db") as connection:
        connection.execute("CREATE TABLE t (v TEXT)")
        connection.execute("INSERT INTO t VALUES ('gardé')")
    connection.close()
    for name in ("index.html", "assets/index-ANCIEN.js"):
        _write(server / "frontend/dist" / name, "ancien")
    _write(box.state / "actif", "depuis toujours\n")
    _write(box.state / "version", "1.0.0\n")
    _install_stubs(box)

    yield box
    http.shutdown()
    http.server_close()


def _assert_refused(run: subprocess.CompletedProcess[str], reason: str) -> None:
    output = run.stdout + run.stderr
    assert run.returncode == 1, output
    assert reason in output, output
    assert "Deploiement termine" not in output


def test_script_is_readable_by_powershell_5() -> None:
    """Sans BOM, 5.1 lit en Windows-1252 : les octets 0x91-0x94 y deviennent des guillemets."""
    raw = SCRIPT.read_bytes()

    assert not re.search(rb"[\x91-\x94]", raw)


def test_dry_run_shows_the_remote_commands_in_order_and_contacts_nothing() -> None:
    """Avec un hôte introuvable, le moindre appel réseau ferait échouer ``-DryRun``."""
    assert POWERSHELL is not None
    run = subprocess.run(
        [
            POWERSHELL, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(SCRIPT),
            "-DryRun", "-ServerHost", "deploiement.invalid",
        ],
        capture_output=True, encoding="utf-8", errors="replace", timeout=120,
    )  # fmt: skip

    assert run.returncode == 0, run.stdout + run.stderr
    steps = [
        "npm run build", "scp -r", "active_operations", "'.backup app.db'",
        "$OUTIL/scripts/keep_server_config.py", "git reset --hard --quiet", "pip install -r",
        "systemctl restart", "Attente de /health", "Nouveau frontend en ligne",
        "send_notion_data.py envoyer",
    ]  # fmt: skip
    positions = [run.stdout.index(step) for step in steps]
    assert positions == sorted(positions)
    assert run.stdout.index("pip install -r") < run.stdout.rindex("active_operations")


@pytest.mark.slow
def test_full_deploy_saves_then_switches(sandbox: Sandbox) -> None:
    """Sauvegarde complète, code à jour, nouveau frontend, anciens assets toujours servis."""
    for day in range(10, 22):
        (sandbox.backups / f"202601{day}-120000").mkdir(parents=True)
    (sandbox.backups / "a-garder").mkdir()

    run = sandbox.deploy()

    assert run.returncode == 0, run.stdout + run.stderr
    assert SECRET not in run.stdout + run.stderr
    kept = sorted(path.name for path in sandbox.backups.iterdir())
    assert "a-garder" in kept
    stamped = [name for name in kept if name != "a-garder"]
    assert len(stamped) == 10
    backup = sandbox.backups / stamped[-1]
    saved = backup / "fichiers"
    assert (saved / "data/presets/réglage un.json").read_text(encoding="utf-8") == SECRET
    assert (saved / "data/nouveau.json").read_text() == "non suivi sur le serveur"
    assert not list(backup.rglob(".env"))
    assert (backup / "supprimes.txt").read_text().split() == ["data/a_supprimer.json"]
    connection = sqlite3.connect(backup / "app.db")
    assert connection.execute("SELECT v FROM t").fetchall() == [("gardé",)]
    connection.close()

    head = sandbox.git(sandbox.local, "rev-parse", "HEAD")
    assert sandbox.git(sandbox.server, "rev-parse", "HEAD") == head
    assert (sandbox.server / ".env").read_text(encoding="utf-8") == SECRET
    assert sandbox.settings() == [{"default_model": "b", "temperature": 0.7}, {"temperature": 0.2}]
    assert (sandbox.server / SYNC_STATUS).read_text(encoding="utf-8") == "dernière synchro du serveur"
    assert sandbox.restarts() == 1
    assert {sandbox.online(name) for name in ("index.html", "sw.js", "assets/index-NOUVEAU.js")} == {
        "nouveau"
    }
    assert sandbox.online("assets/index-ANCIEN.js") == "ancien"
    assert not (sandbox.server / "frontend/dist.next").exists()


@pytest.mark.slow
def test_failed_pip_never_restarts_the_service(sandbox: Sandbox) -> None:
    """Un ``pip install`` raté arrête tout : service et site inchangés."""
    _assert_refused(sandbox.deploy(PANNE_PIP="1"), "pip install a echoue")
    assert sandbox.restarts() == 0
    assert sandbox.online("index.html") == "ancien"


@pytest.mark.slow
@pytest.mark.parametrize(
    ("fault", "reason"),
    [
        ({"PANNE_RESTART": "1"}, "n'a pas redemarre"),
        ({"PANNE_VERSION": "1.0.0"}, "attendue : '1.0.1'"),
    ],
)
def test_unproven_restart_keeps_the_old_frontend(
    sandbox: Sandbox, fault: dict[str, str], reason: str
) -> None:
    """Sans redémarrage constaté ni bonne version, le frontend ne bascule pas."""
    _assert_refused(sandbox.deploy(**fault), reason)
    assert sandbox.online("index.html") == "ancien"


@pytest.mark.slow
@pytest.mark.parametrize("step", ["keep_server_config.py", "git reset --hard --quiet"])
def test_deploy_cut_around_the_reset_keeps_the_server_settings(sandbox: Sandbox, step: str) -> None:
    """Liaison perdue juste avant ou juste après ``git reset`` : relancer suffit."""
    _assert_refused(sandbox.deploy(COUPURE=step), "code 255")

    run = sandbox.deploy()

    assert run.returncode == 0, run.stdout + run.stderr
    assert sandbox.settings() == [{"default_model": "b", "temperature": 0.7}, {"temperature": 0.2}]


@pytest.mark.slow
def test_code_does_not_change_under_running_generations(sandbox: Sandbox) -> None:
    """Une API occupée au point de ne plus répondre n'est ni arrêtée ni trop ancienne : on l'attend."""
    _write(sandbox.state / "en-cours", "2\nsortie 28\n1\n0\n")

    run = sandbox.deploy()

    assert run.returncode == 0, run.stdout + run.stderr
    assert (sandbox.state / "redemarrages").read_text().split() == ["0"]
    waited = [run.stdout.index(text) for text in (
        "2 operation(s) en cours", "L'API en place ne repond pas : attente", "1 operation(s) en cours",
        "Aucune generation en cours", "Sauvegarde :", "Code : ", "Service actif depuis",
    )]  # fmt: skip
    assert waited == sorted(waited)


@pytest.mark.slow
def test_restart_waits_for_a_generation_started_meanwhile(sandbox: Sandbox) -> None:
    """Lancée pendant ``pip install``, elle finit elle aussi avant le redémarrage."""
    _write(sandbox.state / "en-cours", "0\n1\n0\n")

    run = sandbox.deploy()

    assert run.returncode == 0, run.stdout + run.stderr
    assert (sandbox.state / "redemarrages").read_text().split() == ["0"]
    assert run.stdout.index("Dependances Python a jour") < run.stdout.index("1 operation(s) en cours")


@pytest.mark.slow
def test_wait_for_generations_is_bounded(sandbox: Sandbox) -> None:
    """Une opération bloquée ne retient pas la mise à jour, et la coupure est annoncée."""
    _write(sandbox.state / "en-cours", "3\n")

    run = sandbox.deploy("-GenerationWaitSeconds", "2", PANNE_ETAT="degraded")

    assert run.returncode == 0, run.stdout + run.stderr
    assert run.stdout.count("ATTENTION: 3 operation(s) en cours, delai epuise") == 2
    # Un seul délai pour les deux attentes : la seconde ne repart pas de zéro.
    assert run.stdout.count("3 operation(s) en cours : attente") == 1
    assert "ATTENTION: l'API sert, mais il lui manque quelque chose" in run.stdout
    assert sandbox.restarts() == 1


@pytest.mark.slow
def test_stopped_api_is_not_waited_for(sandbox: Sandbox) -> None:
    """Connexion refusée : rien ne tourne, le déploiement la relance sans attendre."""
    _write(sandbox.state / "en-cours", "sortie 7\nsortie 7\n0\n")

    run = sandbox.deploy()

    assert run.returncode == 0, run.stdout + run.stderr
    assert run.stdout.count("API arretee : rien a attendre") == 2


@pytest.mark.slow
def test_other_python_version_is_refused_before_anything_changes(sandbox: Sandbox) -> None:
    """Le serveur doit tourner sur le Python que la CI teste (``.python-version``)."""
    _write(sandbox.local / ".python-version", "3.99\n")
    sandbox.commit("autre Python")
    sandbox.git(sandbox.local, "push", "-q", "origin", "hotfix/1.0.1")

    _assert_refused(sandbox.deploy(), "3.99 dans .python-version")

    assert not sandbox.backups.exists()
    assert not (sandbox.server / "frontend/dist.next").exists()
    assert "ATTENTION: Python" in sandbox.deploy("-SkipPreflight").stdout


@pytest.mark.slow
def test_preflight_refuses_what_is_not_on_origin(sandbox: Sandbox) -> None:
    """Arbre sale, puis commit non poussé : refus avant tout envoi."""
    _write(sandbox.local / "data/nouveau.json", "modifié")
    _assert_refused(sandbox.deploy(), "non commite")

    sandbox.commit("jamais poussé")
    _assert_refused(sandbox.deploy(), "differe de origin/hotfix/1.0.1")

    assert not sandbox.backups.exists()
    assert not (sandbox.server / "frontend/dist.next").exists()


@pytest.mark.slow
def test_newer_notion_data_reaches_the_server_and_nothing_else(sandbox: Sandbox) -> None:
    """Un guide neuf part, un vocabulaire plus récent en ligne reste, le reste de ``data/`` ne bouge pas."""
    _write(sandbox.local / "data/notion_cache/dialogue_guide.json", '{"content": "neuf"}')
    _write(sandbox.local / "data/notion_cache/vocabulary.json", '{"terms": ["poste"]}')
    os.utime(sandbox.local / "data/notion_cache/vocabulary.json", (1, 1))
    _write(sandbox.server / "data/notion_cache/vocabulary.json", '{"terms": ["serveur"]}')
    _write(sandbox.local / "data/app.db", "base du poste")

    run = sandbox.deploy()

    assert run.returncode == 0, run.stdout + run.stderr
    assert "Envoye, empreinte verifiee : notion_cache/dialogue_guide.json" in run.stdout
    assert "Garde sur le serveur : notion_cache/vocabulary.json" in run.stdout
    cache = sandbox.server / "data/notion_cache"
    assert {path.name: path.read_text() for path in cache.iterdir()} == {
        "dialogue_guide.json": '{"content": "neuf"}',
        "vocabulary.json": '{"terms": ["serveur"]}',
    }
    assert (sandbox.server / "data/app.db").read_bytes().startswith(b"SQLite")

    again = sandbox.deploy()

    assert "Rien a envoyer : 1 element(s) identique(s)" in again.stdout, again.stdout + again.stderr


@pytest.mark.slow
def test_failed_notion_data_warns_without_failing_the_deploy(sandbox: Sandbox) -> None:
    """La version est déjà en ligne : l'échec de cette étape se dit, et ne la fait pas passer pour ratée."""
    _write(sandbox.local / "data/notion_cache/vocabulary.json", '{"terms": []}')
    _write(sandbox.server / "data/notion_cache", "un fichier a la place du dossier")

    run = sandbox.deploy()

    assert run.returncode == 0, run.stdout + run.stderr
    assert "NON mis a jour sur le serveur" in run.stdout
    assert run.stdout.index("Deploiement termine") < run.stdout.index("NON mis a jour")
    assert sandbox.online("index.html") == "nouveau"
