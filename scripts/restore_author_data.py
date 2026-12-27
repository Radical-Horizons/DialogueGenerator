"""Remet les données d'auteur d'une archive : comptes, conversations, templates, profils, images, réglages.

Service arrêté (``sudo systemctl stop dialogue-generator``). Procédure complète :
``docs/deployment/SAUVEGARDES.md``. Les scènes reviennent ensuite par Réglages › Sauvegardes.

Usage ::

    python scripts/restore_author_data.py donnees <archive.zip>
    python scripts/restore_author_data.py compte <identifiant> <nom>

``donnees`` remplace les données en place par celles de l'archive et garde les anciennes dans
``data/avant-restauration-<date>``. ``compte`` ne sert qu'après une archive sortie du serveur
(dépôt privé, téléchargement) : ses comptes n'y ont plus ni nom ni mot de passe.
"""
from __future__ import annotations

import argparse
from collections.abc import Callable, Sequence
from datetime import datetime, timezone
from getpass import getpass
from pathlib import Path
import sqlite3
import sys

import bcrypt
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.utils.password_policy import PasswordPolicyError, validate_password  # noqa: E402
from services.author_data_backup import (  # noqa: E402
    AuthorData,
    DatabaseInUseError,
    default_author_data_root,
)
from services.repositories.sqlite.bootstrap import resolve_database_path  # noqa: E402
from services.repositories.sqlite.user_repository import canonicalize_username  # noqa: E402
from services.scene_backup_archive import (  # noqa: E402
    SceneArchiveUnreadableError,
    read_author_data,
)


def restore(data: AuthorData, archive: Path) -> int:
    """Remet les données d'une archive ; rend le code de sortie."""
    try:
        files = read_author_data(archive)
    except FileNotFoundError:
        print(f"Archive introuvable : {archive}")
        return 1
    except SceneArchiveUnreadableError as exc:
        print(f"{exc}. Rien n'a été modifié.")
        return 1
    if not files:
        print("Cette archive ne contient que des scènes. Rien n'a été modifié.")
        return 1
    try:
        replaced = data.restore(files, datetime.now(timezone.utc))
    except DatabaseInUseError:
        print("L'application utilise encore la base : arrêtez le service. Rien n'a été modifié.")
        return 1
    print(f"{len(files)} fichiers remis.")
    if replaced.exists():
        print(f"Données remplacées : {replaced}")
    dormant = data.dormant_accounts()
    if dormant:
        print("Comptes à rouvrir, l'administrateur d'abord et sous le nom admin :")
    for account in dormant:
        print(
            f"  {account.id}  {account.role}  "
            f"{account.scenes} scène(s), {account.conversations} conversation(s)"
        )
    return 0


def reopen(data: AuthorData, user_id: str, username: str, ask: Callable[[str], str]) -> int:
    """Rend un nom et un mot de passe à un compte ; rend le code de sortie."""
    password = ask(f"Nouveau mot de passe de {username} : ")
    if ask("Le même, encore : ") != password:
        print("Les deux saisies diffèrent. Rien n'a été modifié.")
        return 1
    try:
        validate_password(password)
        hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("ascii")
        data.reopen_account(user_id, canonicalize_username(username), hashed)
    except PasswordPolicyError as exc:
        print(f"{exc} Rien n'a été modifié.")
        return 1
    except LookupError:
        print("Aucun compte à rouvrir sous cet identifiant.")
        return 1
    except sqlite3.IntegrityError:
        print(f"Le nom {username} est déjà pris.")
        return 1
    print(f"Compte {username} rouvert.")
    return 0


def main(arguments: Sequence[str] | None = None) -> int:
    """Point d'entrée ; rend le code de sortie."""
    parser = argparse.ArgumentParser(description="Remet les données d'auteur d'une archive.")
    commands = parser.add_subparsers(dest="command", required=True)
    data_command = commands.add_parser("donnees", help="remettre les données d'une archive")
    data_command.add_argument("archive", type=Path)
    account_command = commands.add_parser("compte", help="rouvrir un compte sans mot de passe")
    account_command.add_argument("identifiant")
    account_command.add_argument("nom")
    options = parser.parse_args(arguments)
    data = AuthorData(default_author_data_root(), resolve_database_path())
    if options.command == "donnees":
        return restore(data, options.archive)
    return reopen(data, options.identifiant, options.nom, getpass)


if __name__ == "__main__":
    # ``APP_DATABASE`` y est peut-être.
    load_dotenv(ROOT / ".env")
    raise SystemExit(main())
