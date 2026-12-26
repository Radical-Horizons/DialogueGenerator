"""Sync ciblée d'une entité GDD : son nom, sa page Notion, ses fichiers."""
from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Tuple

from services.element_repository import ElementCategory
from services.gdd_category_entity_lookup import _find_shard_dir
from services.gdd_loader import GDDLoader
from services.gdd_name_resolver import GddNameResolver
from services.gdd_notion_manifest import load_manifest, save_manifest
from services.gdd_notion_sync_dates import record_synced
from services.gdd_notion_sync_config_store import GddNotionSyncConfigStore
from services.gdd_notion_sync_errors import SYNC_RECOVERABLE_ERRORS
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mapper import extract_page_title, is_record_empty_for_sync
from services.gdd_notion_sync_reader import (
    FetchedRecord,
    fetch_pages,
    fetch_record,
    find_notion_query_row,
    is_compact_table_database,
)
from services.gdd_notion_sync_retry import SyncBackoffPolicy, read_notion_with_retries
from services.gdd_notion_sync_scope import data_source_ids_from_settings_source
from services.gdd_notion_sync_utils import (
    category_stem_to_list_category_key,
    redact_notion_token_from_text,
)
from services.gdd_notion_sync_workspace import (
    GddSyncWorkspace,
    append_entity_history,
    write_category_records,
)
from services.gdd_shard_filenames import build_gdd_shard_filename, notion_page_id_from_shard_stem
from services.notion_api_client import NotionAPIClient

logger = logging.getLogger(__name__)

_CATEGORY_STEM_TO_ELEMENT: Dict[str, ElementCategory] = {
    "personnages": ElementCategory.CHARACTERS,
    "lieux": ElementCategory.LOCATIONS,
    "objets": ElementCategory.ITEMS,
    "especes": ElementCategory.SPECIES,
    "communautes": ElementCategory.COMMUNITIES,
    "dialogues": ElementCategory.DIALOGUES,
    "structure_narrative": ElementCategory.NARRATIVE_STRUCTURES,
    "chapitres": ElementCategory.CHAPTERS,
    "scènes": ElementCategory.SCENES,
    "quetes": ElementCategory.QUESTS,
}


@dataclass(frozen=True)
class EntityPageResolution:
    """Résultat de la résolution nom → page Notion."""

    query_name: str
    resolved_name: Optional[str]
    notion_page_id: Optional[str]
    matched_from: Optional[str]
    gdd_relative_path: Optional[str] = None


class EntityNotWrittenError(Exception):
    """La fiche lue n'a pas pu être écrite sur le disque."""


def category_stem_from_file(category_file: str) -> str:
    """Retourne le stem normalisé d'un ``category_file`` (ex. personnages)."""
    from pathlib import PurePath

    return PurePath((category_file or "").strip()).stem.lower()


def resolve_canonical_name(
    gdd_root: Path,
    category_stem: str,
    search_name: str,
) -> Optional[str]:
    """Résout un libellé vers le ``Nom`` canonique GDD (exact, alias, fuzzy)."""
    cleaned = (search_name or "").strip()
    if not cleaned:
        return None
    element_cat = _CATEGORY_STEM_TO_ELEMENT.get(category_stem)
    if element_cat is None:
        return cleaned
    loader = GDDLoader(categories_path=gdd_root, project_root_dir=gdd_root.parent.parent)
    gdd_data = loader.load_all()
    resolver = GddNameResolver(gdd_data)
    return resolver.resolve(element_cat, cleaned)


def _notion_id_from_shard_path(path: Path) -> Optional[str]:
    """Extrait l'UUID Notion depuis un fichier shard (legacy ou ``nom_uuid``)."""
    return notion_page_id_from_shard_stem(path.stem.strip())


def find_notion_page_id_on_disk(
    gdd_root: Path,
    category_stem: str,
    canonical_name: str,
) -> Optional[tuple[str, str]]:
    """Cherche ``notion_page_id`` et chemin relatif GDD pour un ``Nom`` canonique.

    Returns:
        Tuple ``(notion_page_id, gdd_relative_path)`` ou ``None``.
    """
    name = (canonical_name or "").strip()
    if not name:
        return None
    shard_dir = _find_shard_dir(gdd_root, category_stem)
    if shard_dir is not None:
        for shard_path in sorted(shard_dir.glob("*.json")):
            try:
                with open(shard_path, "r", encoding="utf-8") as handle:
                    record = json.load(handle)
            except (OSError, json.JSONDecodeError) as exc:
                logger.debug("Shard GDD illisible %s: %s", shard_path, exc)
                continue
            if not isinstance(record, dict):
                continue
            if str(record.get("Nom", "")).strip() != name:
                continue
            page_id = str(record.get("notion_page_id") or "").strip()
            if not page_id:
                page_id = _notion_id_from_shard_path(shard_path) or ""
            if not page_id:
                return None
            rel = f"{shard_dir.name}/{shard_path.name}"
            return page_id, rel

    list_key = category_stem_to_list_category_key(category_stem)
    if list_key is None:
        mono = gdd_root / f"{category_stem}.json"
        if mono.is_file():
            try:
                with open(mono, "r", encoding="utf-8") as handle:
                    raw = json.load(handle)
            except (OSError, json.JSONDecodeError):
                return None
            records = raw if isinstance(raw, list) else [raw] if isinstance(raw, dict) else []
            for record in records:
                if isinstance(record, dict) and str(record.get("Nom", "")).strip() == name:
                    page_id = str(record.get("notion_page_id") or "").strip()
                    if page_id:
                        return page_id, mono.name
    return None


def find_notion_page_id_in_database_rows(
    pages: List[Mapping[str, Any]],
    search_name: str,
    *,
    canonical_name: Optional[str] = None,
) -> Optional[tuple[str, str]]:
    """Fuzzy match sur les titres Notion d'une base.

    Returns:
        Tuple ``(notion_page_id, resolved_title)`` ou ``None``.
    """
    cleaned = (search_name or "").strip()
    if not cleaned or not pages:
        return None

    labels: List[tuple[str, str]] = []
    for page in pages:
        pid = str(page.get("id") or "").strip()
        title = extract_page_title(page)
        if pid and title:
            labels.append((title, pid))

    if not labels:
        return None

    from services.gdd_loader import GDDData

    resolver = GddNameResolver(GDDData())
    target = (canonical_name or cleaned).strip()
    matched_title = resolver._fuzzy_match(target, [(label, label) for label, _ in labels])
    if matched_title:
        for label, pid in labels:
            if label == matched_title:
                return pid, label

    matched_title = resolver._fuzzy_match(cleaned, [(label, label) for label, _ in labels])
    if matched_title:
        for label, pid in labels:
            if label == matched_title:
                return pid, label
    return None


def resolve_entity_page(
    gdd_root: Path,
    category_file: str,
    search_name: str,
    notion_pages: Optional[List[Mapping[str, Any]]] = None,
) -> EntityPageResolution:
    """Résout une entité GDD vers une page Notion (disque puis titres Notion)."""
    query = (search_name or "").strip()
    stem = category_stem_from_file(category_file)
    if not query:
        return EntityPageResolution(
            query_name=query,
            resolved_name=None,
            notion_page_id=None,
            matched_from=None,
        )

    canonical = resolve_canonical_name(gdd_root, stem, query) or query
    disk_hit = find_notion_page_id_on_disk(gdd_root, stem, canonical)
    if disk_hit is not None:
        page_id, rel = disk_hit
        return EntityPageResolution(
            query_name=query,
            resolved_name=canonical,
            notion_page_id=page_id,
            matched_from="disk",
            gdd_relative_path=rel,
        )

    if notion_pages:
        notion_hit = find_notion_page_id_in_database_rows(
            notion_pages,
            query,
            canonical_name=canonical,
        )
        if notion_hit is not None:
            page_id, title = notion_hit
            list_key = category_stem_to_list_category_key(stem) or stem
            rel = f"{list_key}/{build_gdd_shard_filename(title, page_id)}"
            return EntityPageResolution(
                query_name=query,
                resolved_name=title,
                notion_page_id=page_id,
                matched_from="notion",
                gdd_relative_path=rel,
            )

    return EntityPageResolution(
        query_name=query,
        resolved_name=canonical if canonical != query else None,
        notion_page_id=None,
        matched_from=None,
    )


def _database_source(settings: Mapping[str, Any], cat_file: str) -> Optional[Dict[str, Any]]:
    """Source ``database`` réglée pour ce ``category_file``, ou ``None``."""
    for source in settings.get("sources") or []:
        if (
            isinstance(source, dict)
            and str(source.get("category_file", "")).strip() == cat_file
            and str(source.get("kind", "")).strip().lower() == "database"
        ):
            return source
    return None


def _write_entity(
    workspace: GddSyncWorkspace,
    cat_file: str,
    page_id: str,
    fetched: FetchedRecord,
    *,
    request_id: Optional[str],
) -> Tuple[str, List[str]]:
    """Écrit une fiche dans le GDD servi, puis met à jour ce qui en dépend.

    Returns:
        Chemin de la fiche relatif au GDD, et avertissements pour l'opérateur.

    Raises:
        EntityNotWrittenError: La fiche n'a pas pu être écrite ; rien d'autre n'a bougé.
    """
    manifest = load_manifest(workspace.manifest_path)
    changed_outside_sync = workspace.category_changed_outside_sync(cat_file, manifest)
    records = [(page_id, fetched.record)]
    try:
        [relative_path] = write_category_records(workspace.gdd_root, cat_file, records)
    except SYNC_RECOVERABLE_ERRORS as exc:
        raise EntityNotWrittenError(str(exc)) from exc

    edited = fetched.page.get("last_edited_time")
    if edited:
        manifest.set_edited(page_id, str(edited))
    if not changed_outside_sync:
        # Sinon l'empreinte dirait à jour les autres fiches de la base, qui ne le sont pas.
        workspace.record_category_digests([cat_file], manifest)
    save_manifest(workspace.manifest_path, manifest)
    record_synced(workspace.gdd_root, cat_file, [page_id])
    append_entity_history(cat_file, records)
    warnings = workspace.refresh_gdd_context()
    if fetched.image_url:
        for warning in workspace.copy_record_images([(page_id, fetched.image_url)]):
            log_sync_event(f"Sync entité {cat_file}: {warning}", request_id=request_id)
    return relative_path, warnings


async def sync_entity(
    name: str,
    category_file: str,
    *,
    config_store: GddNotionSyncConfigStore,
    client_factory: Callable[[str], NotionAPIClient],
    workspace: GddSyncWorkspace,
    request_id: Optional[str],
) -> Dict[str, Any]:
    """Relit une seule fiche dans Notion et l'écrit dans le GDD servi à l'application.

    La base n'est listée que si la fiche n'est pas déjà connue sur le disque.

    Args:
        name: Nom cherché (exact, alias ou approché).
        category_file: ``category_file`` de la base où la chercher.
        config_store: Réglages et token de la synchro.
        client_factory: Fabrique du client Notion.
        workspace: Disque de la synchro.
        request_id: ID de requête pour la corrélation des logs de sync.

    Returns:
        Dict sérialisable : ``success``, ``message``, nom résolu, page et chemin écrits.
    """
    query = (name or "").strip()
    cat_file = (category_file or "").strip()

    def answer(message: str, *, success: bool = False, **known: Any) -> Dict[str, Any]:
        """Réponse, avec ce qui est déjà connu de la fiche."""
        return {
            "success": success,
            "message": redact_notion_token_from_text(message),
            "query_name": query,
            "resolved_name": None,
            "notion_page_id": None,
            "gdd_relative_path": None,
            "last_edited_time": None,
            **known,
        }

    if not query:
        return answer("Le paramètre name est requis.")
    if not cat_file:
        return answer("Le paramètre category_file est requis.")
    token = config_store.read_token()
    if not token:
        return answer("Token Notion absent : configurez notion_token.secret ou NOTION_API_KEY.")
    source = _database_source(config_store.load_settings(), cat_file)
    if source is None:
        return answer(f"Aucune source Notion database pour category_file={cat_file!r}.")

    client = client_factory(token)
    retry_policy = SyncBackoffPolicy()
    notion_id = str(source.get("notion_id", "")).strip()
    data_source_ids = data_source_ids_from_settings_source(source)
    pages: Sequence[Mapping[str, Any]] = []
    resolution = resolve_entity_page(workspace.gdd_root, cat_file, query)
    if not resolution.notion_page_id:

        async def _load_pages() -> Sequence[Mapping[str, Any]]:
            return await fetch_pages(client, "database", notion_id, data_source_ids)

        try:
            pages = await read_notion_with_retries(_load_pages, retry_policy=retry_policy)
        except SYNC_RECOVERABLE_ERRORS as exc:
            return answer(
                f"Impossible de lister Notion pour {cat_file}: {exc}",
                resolved_name=resolution.resolved_name,
            )
        resolution = resolve_entity_page(
            workspace.gdd_root, cat_file, query, notion_pages=list(pages)
        )
    page_id = resolution.notion_page_id
    known: Dict[str, Any] = {"resolved_name": resolution.resolved_name}
    if not page_id:
        return answer(f"Aucune fiche trouvée pour {query!r} dans {cat_file}.", **known)

    known.update(notion_page_id=page_id, gdd_relative_path=resolution.gdd_relative_path)
    try:
        fetched = await fetch_record(
            client,
            page_id,
            query_row=find_notion_query_row(pages, page_id),
            compact_table=is_compact_table_database(notion_id),
            retry_policy=retry_policy,
        )
    except SYNC_RECOVERABLE_ERRORS as exc:
        return answer(f"Échec lecture Notion pour {page_id}: {exc}", **known)

    canonical = str(fetched.record.get("Nom") or resolution.resolved_name)
    known.update(
        resolved_name=canonical, last_edited_time=fetched.page.get("last_edited_time")
    )
    if is_record_empty_for_sync(fetched.record):
        return answer("Fiche Notion vide (corps et colonnes absents).", **known)
    try:
        known["gdd_relative_path"], warnings = await asyncio.to_thread(
            _write_entity, workspace, cat_file, page_id, fetched, request_id=request_id
        )
    except EntityNotWrittenError as exc:
        return answer(f"Échec écriture disque: {exc}", **known)
    log_sync_event(f"Sync entité {cat_file}: {canonical} ({page_id})", request_id=request_id)
    return answer(
        " ".join([f"{canonical} synchronisé depuis Notion.", *warnings]), success=True, **known
    )
