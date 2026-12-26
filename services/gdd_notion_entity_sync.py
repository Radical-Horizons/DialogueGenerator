"""Sync ciblée d'une entité GDD : son nom, sa page Notion, ses fichiers."""
from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence

from services.element_repository import ElementCategory
from services.gdd_category_entity_lookup import _find_shard_dir
from services.gdd_loader import GDDLoader
from services.gdd_name_resolver import GddNameResolver
from services.gdd_notion_atomic_io import read_json_file, write_json_atomic
from services.gdd_notion_manifest import load_manifest, save_manifest
from services.gdd_notion_sync_dates import record_synced
from services.gdd_notion_sync_config_store import GddNotionSyncConfigStore
from services.gdd_notion_sync_errors import SYNC_RECOVERABLE_ERRORS
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mapper import (
    extract_page_title,
    is_record_empty_for_sync,
    merge_records_by_nom,
)
from services.gdd_notion_sync_reader import (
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
from services.gdd_notion_sync_workspace import GddSyncWorkspace, append_entity_history
from services.gdd_shard_filenames import (
    build_gdd_shard_filename,
    notion_page_id_from_shard_stem,
    write_gdd_shard_atomic,
)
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

    def failed(
        message: str,
        *,
        resolved_name: Optional[str] = None,
        notion_page_id: Optional[str] = None,
        gdd_relative_path: Optional[str] = None,
        last_edited_time: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Réponse d'échec, avec ce qui était déjà connu de la fiche."""
        return {
            "success": False,
            "message": message,
            "query_name": query,
            "resolved_name": resolved_name,
            "notion_page_id": notion_page_id,
            "gdd_relative_path": gdd_relative_path,
            "last_edited_time": last_edited_time,
        }

    if not query:
        return failed("Le paramètre name est requis.")
    if not cat_file:
        return failed("Le paramètre category_file est requis.")

    token = config_store.read_token()
    if not token:
        return failed(
            "Token Notion absent : configurez notion_token.secret ou NOTION_API_KEY."
        )

    settings = config_store.load_settings()
    sources = settings.get("sources") or []
    source: Optional[Dict[str, Any]] = None
    for src in sources:
        if not isinstance(src, dict):
            continue
        if str(src.get("category_file", "")).strip() != cat_file:
            continue
        if str(src.get("kind", "")).strip().lower() != "database":
            continue
        source = src
        break
    if source is None:
        return failed(f"Aucune source Notion database pour category_file={cat_file!r}.")

    resolution = resolve_entity_page(
        workspace.gdd_root,
        cat_file,
        query,
    )
    client = client_factory(token)
    retry_policy = SyncBackoffPolicy()
    notion_id = str(source.get("notion_id", "")).strip()
    ds_ids = data_source_ids_from_settings_source(source)
    pages: Sequence[Mapping[str, Any]] = []

    if not resolution.notion_page_id:
        try:

            async def _load_pages() -> Sequence[Mapping[str, Any]]:
                return await fetch_pages(client, "database", notion_id, ds_ids)

            pages = await read_notion_with_retries(
                _load_pages, retry_policy=retry_policy
            )
        except SYNC_RECOVERABLE_ERRORS as exc:
            msg = redact_notion_token_from_text(str(exc))
            return failed(
                f"Impossible de lister Notion pour {cat_file}: {msg}",
                resolved_name=resolution.resolved_name,
            )
        resolution = resolve_entity_page(
            workspace.gdd_root,
            cat_file,
            query,
            notion_pages=list(pages),
        )

    if not resolution.notion_page_id:
        return failed(
            f"Aucune fiche trouvée pour {query!r} dans {cat_file}.",
            resolved_name=resolution.resolved_name,
        )

    page_id = resolution.notion_page_id
    try:
        fetched = await fetch_record(
            client,
            page_id,
            query_row=find_notion_query_row(pages, page_id),
            compact_table=is_compact_table_database(notion_id),
            retry_policy=retry_policy,
        )
    except SYNC_RECOVERABLE_ERRORS as exc:
        msg = redact_notion_token_from_text(str(exc))
        return failed(
            f"Échec lecture Notion pour {page_id}: {msg}",
            resolved_name=resolution.resolved_name,
            notion_page_id=page_id,
            gdd_relative_path=resolution.gdd_relative_path,
        )

    rec_out = fetched.record
    last_edited_time = fetched.page.get("last_edited_time")
    if is_record_empty_for_sync(rec_out):
        return failed(
            "Fiche Notion vide (corps et colonnes absents).",
            resolved_name=str(rec_out.get("Nom") or resolution.resolved_name),
            notion_page_id=page_id,
            gdd_relative_path=resolution.gdd_relative_path,
            last_edited_time=last_edited_time,
        )

    shard_list_key = category_stem_to_list_category_key(Path(cat_file).stem)
    use_shards = shard_list_key is not None
    out_root = workspace.gdd_root
    gdd_rel = resolution.gdd_relative_path
    pid_str = str(page_id or "").strip()
    manifest = await asyncio.to_thread(load_manifest, workspace.manifest_path)
    changed_outside_sync = await asyncio.to_thread(
        workspace.category_changed_outside_sync, cat_file, manifest
    )
    try:
        if use_shards and shard_list_key is not None:
            shard_dir = out_root / shard_list_key
            shard_dir.mkdir(parents=True, exist_ok=True)
            shard_path = write_gdd_shard_atomic(shard_dir, rec_out, pid_str)
            gdd_rel = f"{shard_list_key}/{shard_path.name}"
        else:
            out_path = out_root / cat_file
            existing_raw = read_json_file(out_path, default=[])
            existing = existing_raw if isinstance(existing_raw, list) else []
            merged = merge_records_by_nom(existing, [rec_out])
            write_json_atomic(out_path, merged)
            gdd_rel = cat_file
    except SYNC_RECOVERABLE_ERRORS as exc:
        msg = redact_notion_token_from_text(str(exc))
        return failed(
            f"Échec écriture disque: {msg}",
            resolved_name=str(rec_out.get("Nom") or resolution.resolved_name),
            notion_page_id=page_id,
            gdd_relative_path=gdd_rel,
            last_edited_time=last_edited_time,
        )

    def _finalize() -> Dict[str, Any]:
        """Manifeste + historique + rechargement GDD, déportés (bloquant via ContextBuilder.load_gdd_files)."""
        edited = str(last_edited_time or "")
        if edited:
            manifest.set_edited(page_id, edited)
        if not changed_outside_sync:
            workspace.record_category_digests([cat_file], manifest)
        save_manifest(workspace.manifest_path, manifest)
        record_synced(workspace.gdd_root, cat_file, [page_id])

        append_entity_history(
            cat_file,
            shard_list_key,
            use_shards,
            [(pid_str, rec_out)],
        )
        warnings = workspace.refresh_gdd_context()
        canonical = str(rec_out.get("Nom") or resolution.resolved_name or query)
        if fetched.image_url and pid_str:
            for warning in workspace.copy_record_images([(pid_str, fetched.image_url)]):
                log_sync_event(f"Sync entité {cat_file}: {warning}", request_id=request_id)
        log_sync_event(
            f"Sync entité {cat_file}: {canonical} ({page_id})",
            request_id=request_id,
        )
        return {
            "success": True,
            "message": " ".join([f"{canonical} synchronisé depuis Notion.", *warnings]),
            "query_name": query,
            "resolved_name": canonical,
            "notion_page_id": page_id,
            "gdd_relative_path": gdd_rel,
            "last_edited_time": last_edited_time,
        }

    return await asyncio.to_thread(_finalize)
