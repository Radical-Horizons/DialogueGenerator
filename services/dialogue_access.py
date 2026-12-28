"""Droits sur un dialogue : qui peut le lire, l'écrire, le supprimer."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
import logging
import os
from pathlib import Path

from services.repositories.sqlite.dialogue_shares_repository import (
    DialogueSharesRepository,
)
from services.repositories.sqlite.dialogues_index_repository import (
    DialoguesIndexRepository,
)
from services.sample_scene import is_sample_scene
from services.scene_files import DialogueNotFoundError


logger = logging.getLogger(__name__)

SAMPLE_SCENE_READ_ONLY = "La scène d'exemple est en lecture seule. La copier pour la modifier."


class DialogueAccessDeniedError(PermissionError):
    """Signale qu'un utilisateur ne possède pas le dialogue demandé."""


def _denied(action: str, document_id: str) -> DialogueAccessDeniedError:
    """Refus dont le texte peut s'afficher ; le geste et la scène vont au journal."""
    logger.info("%s refusée pour le dialogue %s", action, document_id)
    if is_sample_scene(document_id):
        return DialogueAccessDeniedError(SAMPLE_SCENE_READ_ONLY)
    return DialogueAccessDeniedError("Droits insuffisants sur cette scène.")


def refuse_sample_scene(document_id: str) -> None:
    """Refuse la scène d'exemple là où le droit d'écrire n'est pas demandé.

    ``capabilities`` suffit partout ailleurs. Ici : créer une scène sous un identifiant libre, générer
    dans une scène jamais enregistrée, récupérer une archive, exporter ce qu'on ne fait que lire.

    Raises:
        DialogueAccessDeniedError: C'est la scène d'exemple, quel que soit le compte.
    """
    if is_sample_scene(document_id):
        raise _denied("Action", document_id)


@dataclass(frozen=True)
class DialogueCapabilities:
    """Capacités calculées par l'autorité d'accès."""

    can_read: bool
    can_edit: bool
    can_delete: bool
    is_owner: bool


def is_guest(current_user: Mapping[str, object]) -> bool:
    """Indique si l'acteur est une session invité JWT (hors table users)."""
    return current_user.get("role") == "guest"


def _is_admin(current_user: Mapping[str, object]) -> bool:
    """Indique si l'acteur est un administrateur actif."""
    return current_user.get("role") == "admin" and current_user.get("is_active") is True


def _actor_id(current_user: Mapping[str, object]) -> str:
    """Retourne l'identifiant stable de l'acteur."""
    actor_id = str(current_user.get("id") or "").strip()
    if not actor_id:
        raise DialogueAccessDeniedError("Utilisateur sans identifiant stable")
    return actor_id


def _normalized_path(path: Path | str) -> str:
    """Normalise un chemin pour une comparaison fiable sous Windows."""
    return os.path.normcase(str(Path(path).resolve()))


class DialogueAccess:
    """Autorité d'accès : propriétaire, administrateur, invité et co-éditeurs."""

    def __init__(
        self,
        repository: DialoguesIndexRepository,
        shares_repository: DialogueSharesRepository | None = None,
    ) -> None:
        """Injecte l'index, qui dit le propriétaire, et les partages."""
        self._repository = repository
        self._shares_repository = shares_repository

    def referenced_actor_id(
        self,
        current_user: Mapping[str, object],
    ) -> str | None:
        """Retourne un acteur référençable, avec bypass admin local nullable."""
        actor_id = _actor_id(current_user)
        if self._repository.user_exists(actor_id):
            return actor_id
        if _is_admin(current_user):
            return None
        raise DialogueAccessDeniedError("Utilisateur absent du référentiel SQLite")

    def capabilities(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> DialogueCapabilities:
        """Calcule les capacités owner/admin/co-éditeur/invité sans divulguer le propriétaire.

        Un invité ne lit qu'une scène que son propriétaire ou un administrateur lui a ouverte. La
        scène d'exemple se lit par tous et ne s'écrit par personne, administrateur compris.
        """
        if is_sample_scene(document_id):
            return DialogueCapabilities(
                can_read=True, can_edit=False, can_delete=False, is_owner=False
            )
        entry = self._repository.find_by_document_id(document_id)
        path_matches = (
            entry is None
            or document_path is None
            or _normalized_path(entry.storage_path)
            == _normalized_path(document_path)
        )
        if is_guest(current_user):
            return DialogueCapabilities(
                can_read=path_matches and entry is not None and entry.guest_visible,
                can_edit=False,
                can_delete=False,
                is_owner=False,
            )
        actor_id = _actor_id(current_user)
        is_owner = (
            path_matches
            and entry is not None
            and entry.owner_id == actor_id
        )
        if path_matches and (_is_admin(current_user) or is_owner):
            return DialogueCapabilities(
                can_read=True,
                can_edit=True,
                can_delete=True,
                is_owner=is_owner,
            )
        is_shared_writer = (
            path_matches
            and entry is not None
            and self._shares_repository is not None
            and self._shares_repository.has_writer_share(document_id, actor_id)
        )
        if is_shared_writer:
            return DialogueCapabilities(
                can_read=True,
                can_edit=True,
                can_delete=False,
                is_owner=False,
            )
        return DialogueCapabilities(
            can_read=False,
            can_edit=False,
            can_delete=False,
            is_owner=False,
        )

    def require_access(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> DialogueCapabilities:
        """Rend les capacités de qui peut lire le dialogue.

        Raises:
            DialogueAccessDeniedError: Compte qui n'en a pas le droit.
            DialogueNotFoundError: Invité devant une scène fermée : elle répond comme une scène
                absente, pour qu'un visiteur n'apprenne pas qu'elle existe.
        """
        capabilities = self.capabilities(document_id, current_user, document_path)
        if not capabilities.can_read:
            if is_guest(current_user):
                raise DialogueNotFoundError(document_id)
            raise _denied("Lecture", document_id)
        return capabilities

    def is_registered(self, document_id: str) -> bool:
        """Vrai si le dialogue a déjà été enregistré (il a donc un propriétaire)."""
        return self._repository.find_by_document_id(document_id) is not None

    def require_edit(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> DialogueCapabilities:
        """Autorise une mutation d'édition (owner/admin/co-éditeur writer)."""
        capabilities = self.require_access(document_id, current_user, document_path)
        if not capabilities.can_edit:
            raise _denied("Écriture", document_id)
        return capabilities

    def require_delete(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> DialogueCapabilities:
        """Autorise uniquement la suppression (owner/admin, pas co-éditeur)."""
        capabilities = self.require_access(document_id, current_user, document_path)
        if not capabilities.can_delete:
            raise _denied("Suppression", document_id)
        return capabilities

    def can_list(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> bool:
        """Indique si le dialogue entre dans une liste ou un total ; l'exemple, jamais."""
        return not is_sample_scene(document_id) and self.capabilities(
            document_id,
            current_user,
            document_path,
        ).can_read
