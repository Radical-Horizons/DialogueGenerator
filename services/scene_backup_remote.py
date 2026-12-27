"""Copie des archives dans un dépôt Git privé (story 10.3, R4).

Un commit par archive : l'arbre du dépôt est le contenu de l'archive sans compte ni secret
(``read_outside_tree``), donc ``git archive --format=zip`` en rend une que l'application sait lire.
Le clone est nu : les commits se construisent par ``git fast-import``, sans arbre de travail ni
conversion de fins de ligne.

Ni l'adresse du dépôt, ni le chemin de la clé, ni la sortie de ``git`` ne vont dans un journal ou
une erreur : seule la raison en clair sort d'ici.
"""

from __future__ import annotations

from datetime import datetime
import hashlib
import logging
import os
from pathlib import Path
import shlex
import shutil
import signal
import stat
import subprocess
import sys
from typing import Callable, Mapping, Sequence

from services.scene_backup_archive import (
    GIT_ATTRIBUTES_NAME,
    MANIFEST_NAME,
    SceneArchiveUnreadableError,
    parse_manifest,
    read_outside_tree,
)

logger = logging.getLogger(__name__)

CLONE_DIRECTORY = "depot.git"
UNREACHABLE = "Dépôt injoignable"
ACCESS_DENIED = "Accès refusé"
PUSH_REFUSED = "Envoi refusé par le dépôt"
GIT_MISSING = "Git absent du serveur"
SEND_FAILED = "Envoi impossible"

_COMMAND_TIMEOUT_SECONDS = 120
_TRANSFER_TIMEOUT_SECONDS = 900
_DEFAULT_BRANCH = "main"
_ATTRIBUTES = b"* -text\n"
_IDENTITY = "DialogueGenerator <sauvegardes@dialogue-generator.invalid>"
_POSIX_PATH = ("/usr/local/bin", "/usr/bin", "/bin")
_FIXED_OPTIONS = (
    "credential.helper=",
    f"core.hooksPath={os.devnull}",
    "core.autocrlf=false",
    "commit.gpgSign=false",
    "push.gpgSign=false",
    # Un nettoyage détaché survivrait au serveur et garderait le clone ouvert.
    "gc.autoDetach=false",
    "maintenance.autoDetach=false",
)
# Dans cet ordre : ssh ajoute « correct access rights » à toute panne, même de réseau.
_REASONS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        ACCESS_DENIED,
        (
            "permission denied",
            "authentication failed",
            "could not read username",
            "could not read password",
            "error: 403",
            "error: 401",
            "repository not found",
            "write access",
            "read only",
            "read-only",
            "host key verification failed",
        ),
    ),
    (PUSH_REFUSED, ("rejected]", "hook declined", "protected branch")),
    (
        UNREACHABLE,
        (
            "could not resolve",
            "connection refused",
            "connection reset",
            "connection closed",
            "timed out",
            "unreachable",
            "no route to host",
            "failed to connect",
            "unable to access",
            "does not appear to be a git repository",
            "does not exist",
            "could not read from remote",
            "unable to find remote helper",
        ),
    ),
)


class SceneBackupRemoteError(RuntimeError):
    """Envoi impossible ; ``reason`` est montrable telle quelle."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class SceneBackupRemote:
    """Clone persistant et envoi des archives, jamais forcé."""

    def __init__(
        self,
        directory: Path,
        url: str,
        ssh_key: Path | None = None,
        *,
        branch_date: Callable[[datetime], int] = lambda moment: int(moment.timestamp()),
    ) -> None:
        """Prépare l'accès ; rien n'est lancé avant ``send``.

        Args:
            directory: Dossier des sauvegardes, qui porte le clone.
            url: Adresse du dépôt privé.
            ssh_key: Clé privée réservée à ce dépôt.
            branch_date: Date de commit d'une archive, en secondes.
        """
        self._clone = directory / CLONE_DIRECTORY
        self._url = url
        self._ssh_key = ssh_key
        self._branch_date = branch_date

    @property
    def key(self) -> str:
        """Empreinte de l'adresse : l'état d'envoi d'un autre dépôt ne vaut pas pour celui-ci."""
        return hashlib.sha256(self._url.encode("utf-8")).hexdigest()

    def send(self, archives: Sequence[tuple[datetime, Path]]) -> None:
        """Envoie, dans l'ordre, les archives plus récentes que l'état du dépôt.

        Raises:
            SceneBackupRemoteError: Rien n'est perdu ; l'envoi se retente tel quel.
        """
        try:
            self._send(archives)
        except SceneBackupRemoteError as exc:
            if exc.reason != SEND_FAILED or not self._clone.exists():
                raise
            logger.warning("Clone des sauvegardes inutilisable : il est refait.")
            self._discard_clone()
            self._send(archives)

    def _send(self, archives: Sequence[tuple[datetime, Path]]) -> None:
        self._prepare_clone()
        self._git("fetch", "--quiet", "--prune", "--no-tags", "origin", timeout=_TRANSFER_TIMEOUT_SECONDS)
        branch = self._remote_branch()
        reference = f"refs/heads/{branch}"
        tip = self._resolve(f"refs/remotes/origin/{branch}")
        sent_until = self._sent_until(tip)
        pending = sorted(
            (item for item in archives if sent_until is None or item[0] > sent_until),
            key=lambda item: item[0],
        )
        # Repartir du dépôt distant : un commit resté là d'un envoi manqué se reconstruit.
        if tip is not None:
            self._git("update-ref", reference, tip)
        elif self._resolve(reference) is not None:
            self._git("update-ref", "-d", reference)
        parent = tip
        for created_at, path in pending:
            try:
                tree = read_outside_tree(path)
            except (SceneArchiveUnreadableError, FileNotFoundError):
                logger.warning("Archive %s non envoyée : illisible ou retirée.", path.name)
                continue
            self._git(
                "fast-import",
                "--quiet",
                "--done",
                stdin=self._commit_stream(reference, parent, created_at, tree),
                timeout=_TRANSFER_TIMEOUT_SECONDS,
            )
            parent = self._resolve(reference)
        if parent is not None and parent != tip:
            self._git(
                "push", "--quiet", "origin", f"{reference}:{reference}", timeout=_TRANSFER_TIMEOUT_SECONDS
            )

    def _prepare_clone(self) -> None:
        try:
            if not (self._clone / "HEAD").exists():
                self._discard_clone()
                self._clone.mkdir(parents=True)
                self._git("init", "--quiet", "--bare")
            # Écrite dans le fichier : en argument, l'adresse serait visible des autres processus.
            escaped = self._url.replace("\\", "\\\\").replace('"', '\\"')
            config = self._clone / "config"
            config.write_text(
                "[core]\n\trepositoryformatversion = 0\n\tbare = true\n"
                f'[remote "origin"]\n\turl = "{escaped}"\n'
                "\tfetch = +refs/heads/*:refs/remotes/origin/*\n",
                encoding="utf-8",
                newline="\n",
            )
            if sys.platform != "win32":
                config.chmod(0o600)
        except OSError as exc:
            logger.error("Clone des sauvegardes impossible à préparer : %s", type(exc).__name__)
            raise SceneBackupRemoteError(SEND_FAILED) from None

    def _discard_clone(self) -> None:
        if not self._clone.exists():
            return
        if sys.platform == "win32":
            # Sous Windows, les objets Git sont en lecture seule, donc ineffaçables.
            for path in self._clone.rglob("*"):
                path.chmod(stat.S_IWRITE)
        shutil.rmtree(self._clone)

    def _remote_branch(self) -> str:
        output = self._git("ls-remote", "--symref", "origin", "HEAD").decode("utf-8", "replace")
        prefix = "ref: refs/heads/"
        for line in output.splitlines():
            if line.startswith(prefix):
                return line.removeprefix(prefix).split("\t")[0]
        return _DEFAULT_BRANCH

    def _resolve(self, reference: str) -> str | None:
        output = self._git("for-each-ref", "--format=%(objectname)", reference)
        return output.decode("ascii").strip() or None

    def _sent_until(self, tip: str | None) -> datetime | None:
        if tip is None or not self._git("ls-tree", "--name-only", tip, MANIFEST_NAME).strip():
            return None
        try:
            return parse_manifest(self._git("cat-file", "blob", f"{tip}:{MANIFEST_NAME}")).created_at
        except SceneArchiveUnreadableError:
            logger.warning("Manifeste du dépôt de sauvegarde illisible : tout est renvoyé.")
            return None

    def _commit_stream(
        self, reference: str, parent: str | None, created_at: datetime, tree: Mapping[str, bytes]
    ) -> bytes:
        message = f"Sauvegarde du {created_at:%Y-%m-%dT%H:%M:%SZ}".encode("utf-8")
        parts = [
            f"commit {reference}\n".encode("utf-8"),
            f"committer {_IDENTITY} {self._branch_date(created_at)} +0000\n".encode("utf-8"),
            b"data %d\n" % len(message),
            message,
            b"\n",
        ]
        if parent is not None:
            parts.append(f"from {parent}\n".encode("ascii"))
        parts.append(b"deleteall\n")
        for path, content in {GIT_ATTRIBUTES_NAME: _ATTRIBUTES, **tree}.items():
            parts += [
                f"M 100644 inline {path}\n".encode("utf-8"),
                b"data %d\n" % len(content),
                content,
                b"\n",
            ]
        parts.append(b"done\n")
        return b"".join(parts)

    def _environment(self) -> dict[str, str]:
        environment = {
            name: value for name, value in os.environ.items() if not name.upper().startswith("GIT_")
        }
        if sys.platform != "win32":
            # L'unité systemd réduit PATH au venv.
            known = [part for part in environment.get("PATH", "").split(os.pathsep) if part]
            environment["PATH"] = os.pathsep.join(
                [*known, *(part for part in _POSIX_PATH if part not in known)]
            )
        ssh = [
            "ssh",
            "-o BatchMode=yes",
            "-o IdentitiesOnly=yes",
            "-o StrictHostKeyChecking=accept-new",
            "-o ConnectTimeout=20",
            "-o ServerAliveInterval=15",
            "-o ServerAliveCountMax=4",
        ]
        if self._ssh_key is not None:
            ssh.append(f"-i {shlex.quote(self._ssh_key.as_posix())}")
        environment.update(
            GIT_TERMINAL_PROMPT="0",
            GIT_CONFIG_GLOBAL=os.devnull,
            GIT_ALLOW_PROTOCOL="ssh:https:file",
            GIT_SSH_COMMAND=" ".join(ssh),
            LC_ALL="C",
        )
        return environment

    def _git(
        self, *arguments: str, stdin: bytes | None = None, timeout: int = _COMMAND_TIMEOUT_SECONDS
    ) -> bytes:
        environment = self._environment()
        executable = shutil.which("git", path=environment.get("PATH"))
        if executable is None:
            raise SceneBackupRemoteError(GIT_MISSING)
        options = [part for option in _FIXED_OPTIONS for part in ("-c", option)]
        try:
            process = subprocess.Popen(
                [executable, f"--git-dir={self._clone}", *options, *arguments],
                stdin=subprocess.PIPE if stdin is not None else subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=environment,
                start_new_session=sys.platform != "win32",
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except OSError:
            raise SceneBackupRemoteError(GIT_MISSING) from None
        try:
            output, errors = process.communicate(stdin, timeout=timeout)
        except subprocess.TimeoutExpired:
            self._kill(process)
            logger.warning("git %s interrompu après %s s.", arguments[0], timeout)
            raise SceneBackupRemoteError(UNREACHABLE) from None
        if process.returncode != 0:
            reason = _reason_of(errors)
            logger.warning(
                "git %s a échoué (code %s) : %s", arguments[0], process.returncode, reason
            )
            raise SceneBackupRemoteError(reason)
        return output

    @staticmethod
    def _kill(process: subprocess.Popen[bytes]) -> None:
        """Arrête git et, sous POSIX, le ssh qu'il a lancé."""
        if sys.platform != "win32":
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        else:
            process.kill()
        try:
            process.communicate(timeout=10)
        except subprocess.TimeoutExpired:
            logger.warning("git ne rend pas la main après son arrêt.")


def _reason_of(errors: bytes) -> str:
    text = errors.decode("utf-8", "replace").lower()
    for reason, clues in _REASONS:
        if any(clue in text for clue in clues):
            return reason
    return SEND_FAILED
