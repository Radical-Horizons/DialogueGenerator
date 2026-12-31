"""Envoie au serveur les données tirées de Notion que git ignore, à la fin d'un déploiement.

Le serveur n'a pas de jeton Notion : images des fiches, vocabulaire et guides n'y arrivent que par ici.
Rien d'autre de ``data/`` ne part, et une copie du serveur plus récente n'est jamais remplacée.

Trois rôles, dans un seul fichier pour que les deux côtés décident de la même façon :

- ``envoyer <utilisateur@hôte> <dépôt du serveur>`` : sur le poste ; appelle les deux autres par ``ssh`` ;
- ``inventaire <data>`` : sur le serveur, ce qu'il a (une ligne de JSON) ;
- ``recevoir <data>`` : sur le serveur, écrit ce qui arrive par l'entrée standard, puis rend l'inventaire relu.

Messages en ASCII, comme ceux de ``deploy-production.ps1`` qui les affiche.
"""
from __future__ import annotations

import base64
import contextlib
import hashlib
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import uuid
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from services.atomic_io import replace_with_retry  # noqa: E402

CACHE_ITEMS = tuple(
    f"notion_cache/{key}.json" for key in ("vocabulary", "dialogue_guide", "narrative_guide")
)
IMAGES_DIR = "gdd_images"
#: ``meta.json`` en dernier : il porte la date, une écriture interrompue se refait donc au passage suivant.
IMAGE_FILES = ("portrait.webp", "cover.webp", "meta.json")
_IMAGE_ITEM_RE = re.compile(rf"{IMAGES_DIR}/[0-9a-f]{{32}}")

Files = dict[str, bytes]


@dataclass(frozen=True)
class Copy:
    """État d'un élément (un fichier de cache, ou les images d'une fiche) d'un côté ou de l'autre."""

    fingerprint: str
    date: float
    manual: bool = False


@dataclass(frozen=True)
class Plan:
    """Ce qui part, et ce que le serveur garde avec la raison."""

    send: list[str]
    kept: dict[str, str]


def item_files(name: str) -> list[str]:
    """Fichiers d'un élément, relatifs à ``data/``.

    Args:
        name: ``notion_cache/<clé>.json`` ou ``gdd_images/<id de fiche>``.

    Returns:
        Les chemins, celui qui porte la date en dernier.

    Raises:
        ValueError: Tout autre nom ; aucun chemin ne se construit sur lui.
    """
    if name in CACHE_ITEMS:
        return [name]
    if _IMAGE_ITEM_RE.fullmatch(name):
        return [f"{name}/{file}" for file in IMAGE_FILES]
    raise ValueError(f"element refuse : {name!r}")


def fingerprint(files: Mapping[str, bytes]) -> str:
    """Empreinte d'un élément : noms, tailles et contenus."""
    digest = hashlib.sha256()
    for name, content in files.items():
        digest.update(f"{name}:{len(content)}\n".encode())
        digest.update(content)
    return digest.hexdigest()


def load_items(data: Path) -> dict[str, Files]:
    """Contenu des éléments complets et lisibles d'un dossier ``data/``.

    Args:
        data: Dossier ``data/`` du poste ou du serveur.

    Returns:
        Par élément, ses fichiers. Un JSON illisible ou une image incomplète compte comme absent.
    """
    images = data / IMAGES_DIR
    folders = sorted(images.iterdir()) if images.is_dir() else []
    names = [f"{IMAGES_DIR}/{folder.name}" for folder in folders]
    items: dict[str, Files] = {}
    for name in [*CACHE_ITEMS, *filter(_IMAGE_ITEM_RE.fullmatch, names)]:
        try:
            files = {file: (data / file).read_bytes() for file in item_files(name)}
            json.loads(list(files.values())[-1])
        except (FileNotFoundError, NotADirectoryError, ValueError):
            continue
        items[name] = files
    return items


def _describe(data: Path, files: Files) -> Copy:
    """Date de synchronisation portée par le contenu ; sans elle (anciens caches), celle du fichier."""
    last = list(files)[-1]
    payload: Any = json.loads(files[last])
    meta = payload if isinstance(payload, dict) else {}
    try:
        date = datetime.fromisoformat(str(meta.get("updated_at") or meta.get("synced_at"))).timestamp()
    except ValueError:
        date = (data / last).stat().st_mtime
    return Copy(fingerprint(files), date, manual=meta.get("source") == "manual")


def inventory(data: Path) -> dict[str, Copy]:
    """État de chaque élément présent dans un dossier ``data/``."""
    return {name: _describe(data, files) for name, files in load_items(data).items()}


def _show(date: float) -> str:
    """Date lisible, en temps universel."""
    return datetime.fromtimestamp(date, timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def make_plan(local: Mapping[str, Copy], server: Mapping[str, Copy]) -> Plan:
    """Décide ce qui part.

    Args:
        local: Éléments du poste.
        server: Éléments du serveur.

    Returns:
        Les éléments à envoyer (absents du serveur, ou plus récents ici) et ceux que le serveur garde.
    """
    plan = Plan([], {})
    for name, mine in local.items():
        theirs = server.get(name)
        if theirs is None:
            plan.send.append(name)
        elif theirs.fingerprint == mine.fingerprint:
            continue
        elif theirs.manual and not mine.manual:
            # Même règle que la synchro : une copie de Notion ne remplace pas un dépôt d'auteur.
            plan.kept[name] = "image deposee a la main sur le serveur"
        elif theirs.date >= mine.date:
            plan.kept[name] = f"copie du serveur du {_show(theirs.date)}, celle du poste du {_show(mine.date)}"
        else:
            plan.send.append(name)
    return plan


def _own_like(path: Path, model: os.stat_result, mode: int) -> None:
    """Donne à un fichier ou un dossier neuf les droits voulus et le propriétaire du modèle."""
    path.chmod(mode)
    if sys.platform != "win32":
        created = path.stat()
        if (created.st_uid, created.st_gid) != (model.st_uid, model.st_gid):
            os.chown(path, model.st_uid, model.st_gid)


def _install(target: Path, content: bytes, date: float) -> None:
    """Remplace un fichier d'un seul coup, droits et propriétaire gardés.

    Raises:
        OSError: Écriture impossible ; l'ancien fichier est intact.
    """
    for folder in (target.parent.parent, target.parent):
        if not folder.exists():
            folder.mkdir()
            _own_like(folder, folder.parent.stat(), 0o755)
    model = target.stat() if target.exists() else None
    temporary = target.with_name(f"{target.name}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        with open(temporary, "wb") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        _own_like(
            temporary, model or target.parent.stat(), model.st_mode & 0o777 if model else 0o644
        )
        os.utime(temporary, (date, date))
        replace_with_retry(temporary, target)
    finally:
        with contextlib.suppress(OSError):
            temporary.unlink(missing_ok=True)


def pack(items: Mapping[str, Files], copies: Mapping[str, Copy], names: list[str]) -> str:
    """Envoi en JSON : tronqué, il ne se lit pas, et rien ne s'écrit."""
    return json.dumps(
        {
            name: {
                "copy": asdict(copies[name]),
                "files": [base64.b64encode(content).decode() for content in items[name].values()],
            }
            for name in names
        }
    )


def receive(data: Path, payload: str) -> None:
    """Écrit sur le serveur ce qui y est toujours absent ou plus ancien.

    Args:
        data: Dossier ``data/`` du serveur.
        payload: Texte produit par ``pack``.

    Raises:
        ValueError: Envoi illisible, élément inattendu ou empreinte fausse ; rien n'est écrit.
        OSError: Écriture impossible.
    """
    items: dict[str, Files] = {}
    copies: dict[str, Copy] = {}
    for name, entry in json.loads(payload).items():
        contents = [base64.b64decode(text, validate=True) for text in entry["files"]]
        items[name] = dict(zip(item_files(name), contents, strict=True))
        copies[name] = Copy(**entry["copy"])
        if fingerprint(items[name]) != copies[name].fingerprint:
            raise ValueError(f"empreinte fausse a l'arrivee : {name}")
    for name in make_plan(copies, inventory(data)).send:
        for file, content in items[name].items():
            _install(data / file, content, copies[name].date)


def _ask_server(target: str, server_path: str, role: str, payload: str = "") -> dict[str, Copy]:
    """Joue un rôle sur le serveur par ``ssh`` et rend l'inventaire qu'il imprime.

    Raises:
        OSError: ``ssh`` absent, ou commande distante en échec.
        ValueError: Réponse illisible.
    """
    ssh = shutil.which("ssh")
    if ssh is None:
        raise OSError("ssh introuvable")
    command = shlex.join(
        [
            f"{server_path}/.venv/bin/python",
            f"{server_path}/scripts/{Path(__file__).name}",
            role,
            f"{server_path}/data",
        ]
    )
    options = ["BatchMode=yes", "ConnectTimeout=15", "ServerAliveInterval=15"]
    done = subprocess.run(
        [ssh, *(part for option in options for part in ("-o", option)), target, command],
        input=payload.encode("ascii"),
        stdout=subprocess.PIPE,
    )
    if done.returncode != 0:
        raise OSError(f"'{role}' refuse par le serveur (code {done.returncode})")
    answer = done.stdout.decode("ascii").strip().splitlines()
    return {name: Copy(**copy) for name, copy in json.loads(answer[-1] if answer else "").items()}


def send(data: Path, target: str, server_path: str) -> list[str]:
    """Compare, envoie ce qui manque ou a vieilli sur le serveur, et relit ce qu'il a écrit.

    Args:
        data: Dossier ``data/`` du poste.
        target: ``utilisateur@hôte``.
        server_path: Dépôt du serveur.

    Returns:
        Le compte rendu, une ligne par fait.

    Raises:
        OSError: Serveur injoignable, écriture refusée ou empreinte différente après l'envoi.
        ValueError: Réponse ou envoi illisible.
    """
    items = load_items(data)
    local = {name: _describe(data, files) for name, files in items.items()}
    missing = [name for name in CACHE_ITEMS if name not in local]
    if not any(name.startswith(IMAGES_DIR) for name in local):
        missing.append(IMAGES_DIR)
    report = [f"Absent ou illisible sur ce poste : data/{name}" for name in missing]
    if not local:
        return [*report, "Rien a envoyer"]

    plan = make_plan(local, _ask_server(target, server_path, "inventaire"))
    report += [f"Garde sur le serveur : {name} ({reason})" for name, reason in plan.kept.items()]
    if not plan.send:
        same = len(local) - len(plan.kept)
        return [*report, f"Rien a envoyer : {same} element(s) identique(s) sur le serveur"]

    received = _ask_server(target, server_path, "recevoir", pack(items, local, plan.send))
    wrong = [
        name
        for name in plan.send
        if name not in received or received[name].fingerprint != local[name].fingerprint
    ]
    if wrong:
        raise OSError(f"empreinte differente apres l'envoi : {', '.join(wrong)}")
    return [*report, *(f"Envoye, empreinte verifiee : {name}" for name in plan.send)]


def main(arguments: list[str]) -> int:
    """Joue un rôle ; rend 1 en cas d'échec, avec sa raison sur la sortie d'erreur."""
    try:
        match arguments:
            case ["envoyer", target, server_path]:
                print("\n".join(send(ROOT / "data", target, server_path)))
                return 0
            case ["recevoir", data]:
                receive(Path(data), sys.stdin.read())
            case ["inventaire", data]:
                pass
            case _:
                raise ValueError("usage : envoyer <hote> <depot> | inventaire <data> | recevoir <data>")
        print(json.dumps({name: asdict(copy) for name, copy in inventory(Path(data)).items()}))
    except (OSError, ValueError, TypeError, KeyError) as error:
        print(f"ECHEC: {ascii(str(error))}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
