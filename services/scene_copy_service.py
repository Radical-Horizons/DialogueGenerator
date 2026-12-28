"""Copier une scène : un dialogue neuf, sa fiche et ses positions, sans rien de son passé.

Seule façon de copier : « Dupliquer la scène » et « Copier la scène » de l'exemple passent ici.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
import re
import secrets
import threading
from typing import TYPE_CHECKING

from services.dialogue_access import DialogueAccess, DialogueAccessDeniedError, is_guest
from services.repositories.sqlite.dialogues_index_repository import DialoguesIndexRepository
from services.sample_scene import is_sample_scene, read_sample_scene
from services.scene_files import (
    DialogueNotFoundError,
    capture,
    create_file,
    json_bytes,
    layout_paths,
    meta_bytes,
    replace_file,
    restored_on_failure,
    scene_sheet_path,
    without_scene,
)
from services.unity_dialogue_search_fields import extract_explicit_title, read_listing_fields
from services.unity_document_format import to_canonical_document

if TYPE_CHECKING:
    from services.audit_log_service import AuditLogService

logger = logging.getLogger(__name__)

#: Ce qu'une réplique garde de l'appel qui l'a écrite : la copie n'en vient pas.
_GENERATION_NODE_FIELDS = frozenset({"lastGenerationInstructions", "regenerationHistory"})

_COPY_SUFFIX = re.compile(r" \(copie(?: \d+)?\)$")
_ID_ATTEMPTS = 5


@dataclass(frozen=True)
class CopiedScene:
    """La scène née de la copie."""

    document_id: str
    title: str


@dataclass(frozen=True)
class _Source:
    document: dict[str, object]
    scene: dict[str, object] | None
    layout: dict[str, object] | None


def shown_title(scene_id: str) -> str:
    """Nom d'une scène sans titre, tel que l'écran l'affiche (`formatDialogueTitle`)."""
    spaced = scene_id.replace("_", " ")
    return spaced[:1].upper() + spaced[1:]


def copy_title(title: str, taken: set[str]) -> str:
    """Titre d'une copie : « Titre (copie) », puis « (copie 2) », « (copie 3) ».

    Copier « Titre (copie) » compte à la suite, sans empiler les suffixes.

    Args:
        title: Titre de la scène copiée.
        taken: Titres déjà portés, en ``casefold``.
    """
    base = _COPY_SUFFIX.sub("", title.strip())
    rank = 1
    while True:
        candidate = f"{base} (copie)" if rank == 1 else f"{base} (copie {rank})"
        if candidate.casefold() not in taken:
            return candidate
        rank += 1


def _read_object(path: Path) -> dict[str, object] | None:
    """Objet JSON d'un fichier compagnon, ``None`` s'il n'existe pas.

    Raises:
        ValueError: Fichier abîmé : une copie sans lui passerait pour entière.
    """
    if not path.exists():
        return None
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError(f"Objet attendu dans {path.name}")
    return payload


def _without_generation(document: dict[str, object]) -> dict[str, object]:
    """Document sans la trace des appels au modèle ; textes, statuts et identifiants restent."""
    nodes = document.get("nodes")
    if not isinstance(nodes, list):
        return document
    return {
        **document,
        "nodes": [
            {key: value for key, value in node.items() if key not in _GENERATION_NODE_FIELDS}
            if isinstance(node, dict)
            else node
            for node in nodes
        ],
    }


def _without_search_cost(scene: dict[str, object] | None) -> dict[str, object] | None:
    """Fiche dont la recherche de fiches est gardée, sans ce qu'elle a coûté à l'autre scène."""
    search = scene.get("gddSearch") if scene is not None else None
    if scene is None or not isinstance(search, dict):
        return scene
    return {**scene, "gddSearch": {k: v for k, v in search.items() if k != "costEur"}}


class SceneCopyService:
    """Copie une scène sous le verrou des enregistrements, entière ou pas du tout."""

    def __init__(
        self,
        repository: DialoguesIndexRepository,
        access: DialogueAccess,
        lock: threading.RLock,
        index_document: Callable[[str, dict[str, object]], None],
        audit_log_service: AuditLogService | None,
    ) -> None:
        """Injecte ce que la copie partage avec l'enregistrement.

        Args:
            repository: Index des scènes.
            access: Droits.
            lock: Verrou d'écriture des scènes : deux copies lancées ensemble se suivent, donc la
                seconde voit le titre de la première.
            index_document: Met la recherche à jour, sans jamais lever.
            audit_log_service: Journal d'audit.
        """
        self._repository = repository
        self._access = access
        self._lock = lock
        self._index_document = index_document
        self._audit_log_service = audit_log_service

    def copy(
        self,
        base_dir: Path,
        layout_base_dir: Path,
        source_id: str,
        current_user: Mapping[str, object],
    ) -> CopiedScene:
        """Copie une scène que le compte peut écrire, ou l'exemple ; il devient propriétaire de la copie.

        Repris : dialogue avec ses identifiants, fiche de scène, positions des deux dispositions.
        Laissés : versions, journal, discussions, partages, ouverture aux invités, collections,
        consignes de génération et coûts, tous rangés sous l'identifiant de l'original.

        Args:
            base_dir: Dossier des documents (``Assets/Dialogue``).
            layout_base_dir: Dossier des positions (``Assets/Layouts``).
            source_id: Scène copiée.
            current_user: Auteur de la copie.

        Raises:
            DialogueAccessDeniedError: Invité, ou compte sans droit d'écrire la scène.
            DialogueNotFoundError: Scène absente.
            ValueError: Un fichier de la scène est abîmé.
        """
        if is_guest(current_user):
            raise DialogueAccessDeniedError("Copie refusée : elle demande un compte.")
        with self._lock:
            source = self._read_source(base_dir, layout_base_dir, source_id, current_user)
            title = copy_title(
                extract_explicit_title(source.document) or shown_title(source_id),
                self._taken_titles(base_dir, current_user),
            )
            document = _without_generation({**source.document, "title": title})
            document_id = self._write(
                base_dir,
                layout_base_dir,
                document,
                _without_search_cost(source.scene),
                source.layout,
                self._access.referenced_actor_id(current_user),
            )
            self._index_document(document_id, document)
            if self._audit_log_service is not None:
                self._audit_log_service.log_action(
                    action="dialogue.copied",
                    target_type="dialogue",
                    target_id=document_id,
                    actor=current_user,
                    metadata={"from": source_id},
                )
        return CopiedScene(document_id=document_id, title=title)

    def _read_source(
        self,
        base_dir: Path,
        layout_base_dir: Path,
        source_id: str,
        current_user: Mapping[str, object],
    ) -> _Source:
        if is_sample_scene(source_id):
            sample = read_sample_scene()
            return _Source(to_canonical_document(sample.document), sample.scene, sample.layout)
        path = base_dir / f"{source_id}.json"
        self._access.require_edit(source_id, current_user, path)
        if not path.exists():
            raise DialogueNotFoundError(source_id)
        return _Source(
            document=without_scene(
                to_canonical_document(json.loads(path.read_text(encoding="utf-8")))
            ),
            scene=_read_object(scene_sheet_path(base_dir, source_id)),
            layout=_read_object(layout_paths(layout_base_dir, source_id)[0]),
        )

    def _taken_titles(self, base_dir: Path, current_user: Mapping[str, object]) -> set[str]:
        """Titres des scènes que voit ce compte : les numéros des autres n'ont pas de sens pour lui."""
        titles: set[str] = set()
        for path in base_dir.glob("*.json"):
            if not self._access.can_list(path.stem, current_user, path):
                continue
            try:
                title = read_listing_fields(path, path.stat()).title
            except OSError as exc:
                logger.warning("Titre illisible à la copie (%s) : %s", path.name, exc)
                continue
            if title:
                titles.add(title.casefold())
        return titles

    def _write(
        self,
        base_dir: Path,
        layout_base_dir: Path,
        document: dict[str, object],
        scene: dict[str, object] | None,
        layout: dict[str, object] | None,
        owner_id: str | None,
    ) -> str:
        """Écrit la scène neuve, l'index en dernier ; un échec ne laisse aucun fichier.

        Returns:
            L'identifiant tiré, de la même forme que celui de « Nouvelle scène ».
        """
        for _ in range(_ID_ATTEMPTS):
            document_id = f"scene_{secrets.token_hex(4)}"
            document_path = base_dir / f"{document_id}.json"
            if self._repository.find_by_document_id(document_id) is not None:
                continue
            layout_path, layout_meta_path = layout_paths(layout_base_dir, document_id)
            contents = {
                scene_sheet_path(base_dir, document_id): scene,
                layout_path: layout,
            }
            metas = {
                base_dir / f"{document_id}.meta": meta_bytes(
                    1, datetime.now(timezone.utc).isoformat()
                )
            }
            if layout is not None:
                metas[layout_meta_path] = meta_bytes(1)
            before = capture([document_path, *contents, *metas])
            if any(content is not None for content in before.values()):
                # Un reste d'une scène disparue : ne pas le mêler à la copie.
                continue
            try:
                # Hors compensation : le fichier d'une scène créée entre-temps doit rester.
                create_file(document_path, json_bytes(document))
            except FileExistsError:
                continue
            with restored_on_failure(before, f"copie vers {document_id}"):
                for path, content in contents.items():
                    if content is not None:
                        replace_file(path, json_bytes(content))
                for path, meta in metas.items():
                    replace_file(path, meta)
                self._repository.create(
                    document_id=document_id,
                    owner_id=owner_id,
                    storage_path=document_path,
                    last_modified_by=owner_id,
                )
            return document_id
        raise RuntimeError("Aucun identifiant libre pour la copie")
