"""Synchro d'une source Notion (base ou fiche) vers ses fichiers GDD."""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from services.gdd_notion_atomic_io import read_json_file, write_json_atomic
from services.gdd_notion_manifest import filter_stale_page_ids, save_manifest
from services.gdd_notion_sync_dates import record_synced
from services.gdd_notion_sync_errors import (
    SYNC_RECOVERABLE_ERRORS,
    format_partial_error_detail,
    stop_if_token_refused,
)
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mapper import is_record_empty_for_sync, merge_records_by_nom
from services.gdd_notion_sync_progress import GddNotionSyncProgress
from services.gdd_notion_sync_reader import (
    NOTION_DATABASE_BODY_PROBE_ROW_COUNT,
    fetch_pages,
    fetch_record,
    is_compact_table_database,
    probe_database_body_sample,
)
from services.gdd_notion_sync_retry import SyncBackoffPolicy, read_notion_with_retries
from services.gdd_notion_sync_run_state import SyncRunState, save_checkpoint_after_source
from services.gdd_notion_sync_scope import EligibleSource, SyncRunScope
from services.gdd_notion_sync_utils import (
    category_stem_to_list_category_key,
    notion_id_short,
)
from services.gdd_notion_sync_workspace import GddSyncWorkspace, append_entity_history
from services.gdd_shard_filenames import write_gdd_shard_atomic
from services.notion_api_client import NotionAPIClient

logger = logging.getLogger(__name__)


async def sync_one_source(
    client: NotionAPIClient,
    workspace: GddSyncWorkspace,
    progress: GddNotionSyncProgress,
    *,
    index: int,
    source: EligibleSource,
    scope: SyncRunScope,
    state: SyncRunState,
    force_full: bool,
    retry_policy: SyncBackoffPolicy,
    request_id: Optional[str],
) -> None:
    """Synchronise une source Notion (base ou fiche) vers le disque.

    Les erreurs récupérables sont accumulées dans ``scope.partial`` et n'interrompent
    pas le run : la source est abandonnée et la suivante est traitée. Toute sortie
    anticipée passe par le même point de sauvegarde de checkpoint que le cas nominal
    quand la source est réellement terminée.

    Args:
        client: Client Notion du run.
        workspace: Disque de la synchro.
        progress: Progression affichée par l'UI.
        index: Rang 1-indexé de la source dans le périmètre (pour la progression).
        source: Tuple ``(kind, notion_id, category_file, data_source_ids)``.
        scope: Périmètre du run (accumule les avertissements).
        state: État mutable du run (compteurs, manifeste, checkpoint).
        force_full: True si sync complète (ignore le manifeste pour la péremption).
        retry_policy: Politique de backoff des lectures Notion.
        request_id: ID de requête pour la corrélation des logs de sync.
    """
    kind, nid, cat_file, ds_ids = source
    total = len(scope.eligible)

    await progress.cooperative_point()
    progress.update(
        current_source_index=index,
        current_category_file=cat_file,
        sources_completed=index - 1,
        message=f"Source {index}/{total} — {cat_file}",
    )
    if cat_file in state.completed_membership:
        log_sync_event(
            f"Reprise: source déjà traitée — {cat_file}",
            request_id=request_id,
        )
        progress.update(sources_completed=index)
        return
    try:

        async def _load_pages() -> Sequence[Mapping[str, Any]]:
            return await fetch_pages(client, kind, nid, ds_ids)

        pages = await read_notion_with_retries(
            _load_pages, retry_policy=retry_policy
        )
    except SYNC_RECOVERABLE_ERRORS as exc:
        stop_if_token_refused(exc)
        scope.partial.append(f"{cat_file}: fetch — {format_partial_error_detail(exc)}")
        progress.update(sources_completed=index)
        return

    await progress.cooperative_point()
    reread_all = force_full
    if not force_full and await asyncio.to_thread(
        workspace.category_changed_outside_sync, cat_file, state.manifest
    ):
        log_sync_event(
            f"{cat_file} modifié hors synchro : toutes ses fiches sont relues",
            request_id=request_id,
        )
        reread_all = True
    _, stale_pages = filter_stale_page_ids(
        list(pages), state.manifest, force_full=reread_all
    )
    if not stale_pages:
        log_sync_event(
            f"Rien à mettre à jour pour {cat_file} (manifest à jour)",
            request_id=request_id,
        )
        progress.update(sources_completed=index)
        save_checkpoint_after_source(workspace, cat_file, state)
        return

    state.pages_total_known += len(stale_pages)
    progress.update(
        pages_total_known=state.pages_total_known,
        pages_in_current_source=len(stale_pages),
        current_page_in_source=0,
        current_page_id_short="",
        message=f"Pages — {cat_file} ({len(stale_pages)} à traiter)",
    )

    shard_list_key = category_stem_to_list_category_key(Path(cat_file).stem)
    use_shards = shard_list_key is not None
    compact_table = kind == "database" and is_compact_table_database(nid)
    out_path: Optional[Path] = None
    existing: List[Dict[str, Any]] = []
    if not use_shards:
        out_path = state.out_root / cat_file
        if not (compact_table and force_full):
            existing_raw = read_json_file(out_path, default=[])
            existing = (
                existing_raw if isinstance(existing_raw, list) else []
            )

    body_cache: Dict[str, str] = {}
    probe_sample_all_empty = False
    if (
        not compact_table
        and str(kind or "").strip().lower() == "database"
        and stale_pages
    ):
        body_cache, probe_sample_all_empty = await probe_database_body_sample(
            client,
            progress,
            list(pages),
            category_file=cat_file,
            request_id=request_id,
        )
        if probe_sample_all_empty:
            logger.debug(
                "%s : échantillon Notion (%s premières lignes) sans corps ; "
                "les autres lignes sont quand même lues si absentes du cache.",
                cat_file,
                NOTION_DATABASE_BODY_PROBE_ROW_COUNT,
            )

    written_page_records: List[Tuple[str, Dict[str, Any]]] = []
    record_images: List[Tuple[str, str]] = []
    manifest_touched = False
    for page_num, p in enumerate(stale_pages, start=1):
        await progress.cooperative_point()
        pid = str(p.get("id") or "").strip()
        progress.update(
            current_page_in_source=page_num,
            current_page_id_short=notion_id_short(pid),
        )
        try:
            fetched = await fetch_record(
                client,
                pid,
                query_row=p,
                compact_table=compact_table,
                retry_policy=retry_policy,
                body_cache=body_cache,
            )
            rec_out = fetched.record
            edited = p.get("last_edited_time") or ""
            if is_record_empty_for_sync(rec_out):
                if edited:
                    state.manifest.set_edited(pid, edited)
                    manifest_touched = True
                scope.partial.append(
                    f"{cat_file} page {pid}: ignorée (corps et colonnes vides)"
                )
            else:
                written_page_records.append((pid, rec_out))
                if fetched.image_url and pid:
                    record_images.append((pid, fetched.image_url))
                if edited:
                    state.manifest.set_edited(pid, edited)
                    manifest_touched = True
                state.updated += 1
        except SYNC_RECOVERABLE_ERRORS as exc:
            stop_if_token_refused(exc)
            state.manifest.forget(pid)
            scope.partial.append(
                f"{cat_file} page {pid}: {format_partial_error_detail(exc)}"
            )
        finally:
            state.pages_processed_count += 1
            progress.update(pages_processed=state.pages_processed_count)

    # Pause ou annulation demandée pendant la lecture de la dernière fiche : rien n'est écrit.
    await progress.cooperative_point()

    def _run() -> None:
        """Écriture disque + historique entité, déportées (I/O bloquant, aucun ``await``)."""
        if not written_page_records:
            if manifest_touched and not state.defer_manifest_persist:
                save_manifest(workspace.manifest_path, state.manifest)
            progress.update(sources_completed=index)
            save_checkpoint_after_source(workspace, cat_file, state)
            return

        try:
            if use_shards and shard_list_key is not None:
                shard_dir = state.out_root / shard_list_key
                shard_dir.mkdir(parents=True, exist_ok=True)
                for pid_str, rec_out in written_page_records:
                    write_gdd_shard_atomic(shard_dir, rec_out, pid_str)
            else:
                if out_path is None:
                    scope.partial.append(f"{cat_file}: écriture — chemin monolithe indéfini")
                    progress.update(sources_completed=index)
                    return
                new_recs_only = [r for _pid, r in written_page_records]
                if compact_table and force_full:
                    write_json_atomic(out_path, new_recs_only)
                else:
                    merged = merge_records_by_nom(existing, new_recs_only)
                    write_json_atomic(out_path, merged)
            append_entity_history(
                cat_file, shard_list_key, use_shards, written_page_records
            )
        except SYNC_RECOVERABLE_ERRORS as exc:
            for pid_str, _rec in written_page_records:
                state.manifest.forget(pid_str)
            scope.partial.append(f"{cat_file}: écriture — {format_partial_error_detail(exc)}")
            progress.update(sources_completed=index)
            return

        scope.partial.extend(workspace.copy_record_images(record_images))

        if not state.defer_manifest_persist:
            workspace.record_category_digests([cat_file], state.manifest)
            save_manifest(workspace.manifest_path, state.manifest)
            record_synced(workspace.gdd_root, cat_file, [pid for pid, _rec in written_page_records])
        log_sync_event(
            f"Écrit {cat_file}: {len(written_page_records)} entité(s) traitée(s)",
            request_id=request_id,
        )
        progress.update(sources_completed=index)
        save_checkpoint_after_source(workspace, cat_file, state)

    await asyncio.to_thread(_run)
