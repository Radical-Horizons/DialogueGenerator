"""Liste des scènes visibles par un compte, avec ce que l'Accueil en montre."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, replace
from datetime import datetime, timezone
import logging
import os
from pathlib import Path

from services.dialogue_metadata_service import DialogueMetadataService
from services.dialogue_sharing_service import DialogueSharingService
from services.dialogue_access import DialogueCapabilities, is_guest
from services.document_persistence_service import (
    DialogueListingIndexFields,
    DocumentPersistenceService,
)
from services.sample_scene import is_sample_scene
from services.scene_files import (
    file_creation_time_iso,
    read_recorded_created_at,
    read_scene_sheet,
)
from services.gdd_fiches_service import normalize_id
from services.gdd_paths import resolve_gdd_categories_path
from services.gdd_speaker_entries import character_index, speaker_entry_ids
from services.repositories.sqlite import UserRepository
from services.unity_dialogue_search_fields import (
    SceneListingFields,
    encodable,
    extract_scene_cast,
    extract_scene_entry_id,
    extract_scene_place,
    read_listing_fields,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class DialogueListingItem:
    """Une scène de la liste ; ce qui n'a pu être lu reste ``None``."""

    filename: str
    file_path: str
    size_bytes: int
    modified_time: str
    created_at: str
    node_count: int | None
    title: str | None
    edge_count: int | None
    reply_count: int | None
    excerpt: str | None
    pending_count: int | None
    open_slot_count: int | None
    empty_choice_count: int | None
    cast: list[dict[str, str | None]] | None
    place_name: str | None
    place_tint: str | None
    place_entry_id: str | None
    scene_entry_id: str | None
    speaker_entries: dict[str, str] | None
    speakers: list[str] | None
    search_text: str | None
    owner_id: str | None
    owner_username: str | None
    share_count: int
    capabilities: DialogueCapabilities
    guest_visible: bool
    total_cost_eur: float | None = None
    last_modified_by: str | None = None
    last_modified_by_username: str | None = None


def _utc_iso(value: str) -> str:
    """Date de l'index, écrite en UTC sans le dire, telle que ``new Date`` la lit juste.

    Sans fuseau, le navigateur la prendrait pour une heure locale et décalerait les filtres de
    période.
    """
    normalized = value.replace(" ", "T", 1)
    has_offset = normalized[-1:] in ("Z", "z") or normalized[-6:-5] in ("+", "-")
    return normalized if has_offset else f"{normalized}Z"


def _for_guest(item: DialogueListingItem) -> DialogueListingItem:
    """Ligne d'une scène ouverte, sans qui l'écrit, où elle est rangée ni ce qu'il y reste à faire."""
    return replace(
        item,
        file_path=item.filename,
        owner_id=None,
        owner_username=None,
        share_count=0,
        pending_count=None,
        open_slot_count=None,
        empty_choice_count=None,
    )


class DialogueListingService:
    """Assemble la liste à partir des fichiers, de l'index, des partages et des coûts."""

    def __init__(
        self,
        *,
        persistence_service: DocumentPersistenceService,
        sharing_service: DialogueSharingService,
        user_repository: UserRepository,
        metadata_service: DialogueMetadataService,
    ) -> None:
        """Injecte les sources de la liste."""
        self._persistence = persistence_service
        self._sharing = sharing_service
        self._users = user_repository
        self._metadata = metadata_service

    def list_visible(
        self,
        unity_dir: Path,
        current_user: Mapping[str, object],
    ) -> list[DialogueListingItem]:
        """Scènes que le compte peut lire, la plus récemment modifiée d'abord.

        Un invité reçoit de quoi montrer les scènes qui lui sont ouvertes, sans les comptes de
        l'équipe, ses dépenses ni le chemin du serveur.

        Args:
            unity_dir: Dossier des scènes.
            current_user: Compte dont les droits filtrent la liste.
        """
        # Les documents techniques rangés à côté des scènes n'en sont pas.
        paths = [
            path
            for path in unity_dir.glob("*.json")
            if not path.name.endswith((".layout.json", ".json.json"))
            and not is_sample_scene(path.stem)
        ]
        share_counts = self._sharing.count_shares_by_document_ids([path.stem for path in paths])
        characters = self._characters()
        usernames: dict[str, str | None] = {}
        items: dict[str, DialogueListingItem] = {}
        for path in paths:
            try:
                capabilities = self._persistence.access.capabilities(path.stem, current_user, path)
                if capabilities.can_read:
                    items[path.stem] = self._item(
                        path, capabilities, characters, usernames, share_counts.get(path.stem, 0)
                    )
            except OSError as exc:
                logger.warning("Erreur lors de la lecture des métadonnées de %s: %s", path, exc)

        if is_guest(current_user):
            items = {document_id: _for_guest(item) for document_id, item in items.items()}
        else:
            for document_id, extra in self._metadata.get_listing_metadata(list(items)).items():
                items[document_id] = replace(
                    items[document_id],
                    total_cost_eur=extra.total_cost_eur,
                    last_modified_by=extra.last_modified_by,
                    last_modified_by_username=extra.last_modified_by_username,
                )
        # À date égale, le nom départage : sans lui, les pages changeraient d'une requête à l'autre.
        return sorted(
            items.values(), key=lambda item: (item.modified_time, item.filename), reverse=True
        )

    def shown_entry_ids(
        self, unity_dir: Path, current_user: Mapping[str, object]
    ) -> frozenset[str]:
        """Fiches du GDD dont ces scènes montrent le visage ou le lieu, par id normalisé."""
        shown: set[str | None] = set()
        for item in self.list_visible(unity_dir, current_user):
            shown |= {item.place_entry_id, item.scene_entry_id}
            shown |= {member["entry_id"] for member in item.cast or []}
            shown |= set((item.speaker_entries or {}).values())
        return frozenset(normalize_id(entry_id) for entry_id in shown if entry_id)

    @staticmethod
    def _characters() -> list[tuple[str, str]]:
        """Personnages du GDD, pour les portraits des locuteurs.

        Une synchro du GDD peut retirer une fiche pendant la lecture du dossier : la liste sort
        alors sans portraits plutôt que de ne pas sortir.
        """
        try:
            return character_index(resolve_gdd_categories_path())
        except OSError as exc:
            logger.warning("Index des personnages illisible au listing : %s", exc)
            return []

    def _item(
        self,
        path: Path,
        capabilities: DialogueCapabilities,
        characters: list[tuple[str, str]],
        usernames: dict[str, str | None],
        share_count: int,
    ) -> DialogueListingItem:
        """Ligne d'une scène visible.

        Raises:
            OSError: Le fichier a disparu depuis la lecture du dossier.
        """
        document_id = path.stem
        stat = path.stat()
        fields = self._fields(path, stat)
        index = self._index_fields(document_id)
        sheet = read_scene_sheet(path.parent, document_id)
        sheet_name = f"{document_id}.scene.json"
        place_name, place_tint, place_entry_id = (
            encodable(value, sheet_name) for value in extract_scene_place(sheet)
        )
        cast = encodable(extract_scene_cast(sheet), sheet_name)
        speaker_entries = None
        if fields.speakers is not None:
            free_names = [member["name"] or "" for member in cast or [] if not member["entry_id"]]
            speaker_entries = speaker_entry_ids(characters, [*fields.speakers, *free_names])
        aggregates = fields.aggregates
        return DialogueListingItem(
            filename=path.name,
            file_path=str(path.absolute()),
            size_bytes=stat.st_size,
            modified_time=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
            created_at=self._created_at(path, stat, index),
            node_count=fields.node_count,
            title=fields.title,
            edge_count=fields.edge_count,
            reply_count=fields.reply_count,
            excerpt=fields.excerpt,
            pending_count=aggregates.pending_count if aggregates else None,
            open_slot_count=aggregates.open_slot_count if aggregates else None,
            empty_choice_count=aggregates.empty_choice_count if aggregates else None,
            cast=cast,
            place_name=place_name,
            place_tint=place_tint,
            place_entry_id=place_entry_id,
            scene_entry_id=encodable(extract_scene_entry_id(sheet), sheet_name),
            speaker_entries=speaker_entries,
            speakers=fields.speakers,
            search_text=fields.search_text,
            owner_id=index.owner_id,
            owner_username=self._username(index.owner_id, usernames),
            share_count=share_count,
            capabilities=capabilities,
            guest_visible=index.guest_visible,
        )

    @staticmethod
    def _fields(path: Path, stat: os.stat_result) -> SceneListingFields:
        """Champs lus dans la scène ; un fichier illisible garde sa ligne, vide."""
        try:
            return read_listing_fields(path, stat)
        except OSError as exc:
            logger.warning("JSON Unity illisible lors du listing (%s): %s", path.name, exc)
            return SceneListingFields()

    def _index_fields(self, document_id: str) -> DialogueListingIndexFields:
        """Date et propriétaire indexés ; l'index en panne n'emporte pas la liste."""
        try:
            return self._persistence.get_listing_index_fields(document_id)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Index listing indisponible pour %s: %s", document_id, exc)
            return DialogueListingIndexFields(created_at=None, owner_id=None)

    def _created_at(
        self, path: Path, stat: os.stat_result, index: DialogueListingIndexFields
    ) -> str:
        """Date de création : l'index, sinon le document d'accompagnement, sinon le fichier."""
        recorded = index.created_at or read_recorded_created_at(
            path.parent, path.stem
        )
        return _utc_iso(recorded) if recorded else file_creation_time_iso(stat)

    def _username(self, owner_id: str | None, known: dict[str, str | None]) -> str | None:
        """Nom du propriétaire, lu une fois par compte."""
        if not owner_id:
            return None
        if owner_id not in known:
            try:
                record = self._users.find_by_id(owner_id)
                known[owner_id] = record["username"] if record else None
            except Exception as exc:  # noqa: BLE001
                logger.warning("Username owner indisponible pour %s: %s", owner_id, exc)
                known[owner_id] = None
        return known[owner_id]
