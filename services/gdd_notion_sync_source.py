"""Synchro d'une source Notion (base ou fiche) vers ses fichiers GDD."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from services.gdd_notion_manifest import filter_stale_page_ids, save_manifest
from services.gdd_notion_sync_dates import record_synced
from services.gdd_notion_sync_errors import (
    SYNC_RECOVERABLE_ERRORS,
    format_partial_error_detail,
    stop_if_token_refused,
)
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mapper import is_record_empty_for_sync
from services.gdd_notion_sync_mirror import READ_FAILED_MARK, WRITE_FAILED_MARK
from services.gdd_notion_sync_progress import GddNotionSyncProgress
from services.gdd_notion_sync_reader import (
    fetch_pages,
    fetch_record,
    is_compact_table_database,
    probe_database_body_sample,
)
from services.gdd_notion_sync_retry import SyncBackoffPolicy, read_notion_with_retries
from services.gdd_notion_sync_run_state import SyncRunState, save_checkpoint_after_source
from services.gdd_notion_sync_scope import EligibleSource, SyncRunScope
from services.gdd_notion_sync_utils import notion_id_short
from services.gdd_notion_sync_workspace import (
    GddSyncWorkspace,
    append_entity_history,
    write_category_records,
)
from services.notion_api_client import NotionAPIClient
from utils.french_text import counted



def base_name(category_file: str) -> str:
    """Nom de la base dit à l'écran : le fichier sans son extension."""
    return category_file.removesuffix(".json")


@dataclass
class _ReadPages:
    """Ce que la lecture d'une source donne à écrire.

    Attributes:
        records: ``(page_id, enregistrement)`` des fiches qui ont du contenu.
        images: ``(page_id, url)`` de celles qui portent une image.
        dates_noted: Le manifeste a reçu la date d'au moins une fiche.
    """

    records: List[Tuple[str, Dict[str, Any]]] = field(default_factory=list)
    images: List[Tuple[str, str]] = field(default_factory=list)
    dates_noted: bool = False


@dataclass(frozen=True)
class SourceSync:
    """Synchronise les sources d'un run, une à la fois.

    Une erreur récupérable s'ajoute à ``scope.partial`` sans interrompre le run : la source est
    abandonnée et la suivante traitée. Seule une source terminée est notée au checkpoint
    (``_complete``) ; abandonnée, la reprise la relit.

    Attributes:
        client: Client Notion du run.
        workspace: Disque de la synchro.
        progress: Progression affichée par l'UI.
        scope: Périmètre du run (accumule les avertissements).
        state: État mutable du run (compteurs, manifeste, checkpoint).
        force_full: True si sync complète (ignore le manifeste pour la péremption).
        retry_policy: Politique de backoff des lectures Notion.
        request_id: ID de requête pour la corrélation des logs de sync.
    """

    client: NotionAPIClient
    workspace: GddSyncWorkspace
    progress: GddNotionSyncProgress
    scope: SyncRunScope
    state: SyncRunState
    force_full: bool
    retry_policy: SyncBackoffPolicy
    request_id: Optional[str]

    async def sync(self, index: int, source: EligibleSource) -> None:
        """Lit une source dans Notion, puis écrit ses fiches à jour.

        Args:
            index: Rang de la source dans le périmètre, à partir de 1.
            source: ``(kind, notion_id, category_file, data_source_ids)``.
        """
        kind, notion_id, cat_file, ds_ids = source
        await self.progress.cooperative_point()
        self.progress.update(
            current_source_index=index,
            current_category_file=cat_file,
            sources_completed=index - 1,
            message=f"Base {index}/{len(self.scope.eligible)} : {base_name(cat_file)}",
        )
        if cat_file in self.state.completed_membership:
            log_sync_event(
                f"Reprise: source déjà traitée — {cat_file}", request_id=self.request_id
            )
            self.progress.update(sources_completed=index)
            return

        async def _load_pages() -> Sequence[Mapping[str, Any]]:
            return await fetch_pages(self.client, kind, notion_id, ds_ids)

        try:
            pages = await read_notion_with_retries(_load_pages, retry_policy=self.retry_policy)
        except SYNC_RECOVERABLE_ERRORS as exc:
            stop_if_token_refused(exc)
            self.scope.partial.append(f"{base_name(cat_file)}{READ_FAILED_MARK}{format_partial_error_detail(exc)}")
            self.progress.update(sources_completed=index)
            return

        await self.progress.cooperative_point()
        stale_pages = await self._stale_pages(cat_file, pages)
        if not stale_pages:
            log_sync_event(
                f"Rien à mettre à jour pour {cat_file} (manifest à jour)",
                request_id=self.request_id,
            )
            self._complete(index, cat_file)
            return

        self.state.pages_total_known += len(stale_pages)
        self.progress.update(
            pages_total_known=self.state.pages_total_known,
            pages_in_current_source=len(stale_pages),
            current_page_in_source=0,
            current_page_id_short="",
            message=f"{base_name(cat_file)} : {counted(len(stale_pages), 'fiche')} à lire",
        )
        compact_table = kind == "database" and is_compact_table_database(notion_id)
        body_cache: Dict[str, str] = {}
        if kind == "database" and not compact_table:
            body_cache = await probe_database_body_sample(
                self.client,
                self.progress,
                list(pages),
                category_file=cat_file,
                request_id=self.request_id,
            )
        read = await self._read_pages(
            cat_file, stale_pages, compact_table=compact_table, body_cache=body_cache
        )
        # Pause ou annulation demandée pendant la lecture de la dernière fiche : rien n'est écrit.
        await self.progress.cooperative_point()
        await asyncio.to_thread(
            self._write, index, cat_file, read, replace=compact_table and self.force_full
        )

    async def _stale_pages(
        self, cat_file: str, pages: Sequence[Mapping[str, Any]]
    ) -> List[Mapping[str, Any]]:
        """Pages à relire : toutes si la base a changé sur le disque, sinon les plus récentes."""
        reread_all = self.force_full
        if not reread_all and await asyncio.to_thread(
            self.workspace.category_changed_outside_sync, cat_file, self.state.manifest
        ):
            log_sync_event(
                f"{cat_file} modifié hors synchro : toutes ses fiches sont relues",
                request_id=self.request_id,
            )
            reread_all = True
        _, stale_pages = filter_stale_page_ids(
            list(pages), self.state.manifest, force_full=reread_all
        )
        return stale_pages

    async def _read_pages(
        self,
        cat_file: str,
        stale_pages: List[Mapping[str, Any]],
        *,
        compact_table: bool,
        body_cache: Mapping[str, str],
    ) -> _ReadPages:
        """Lit les fiches une à une ; une fiche illisible devient un avertissement."""
        read = _ReadPages()
        for page_num, page in enumerate(stale_pages, start=1):
            await self.progress.cooperative_point()
            page_id = str(page.get("id") or "").strip()
            self.progress.update(
                current_page_in_source=page_num,
                current_page_id_short=notion_id_short(page_id),
            )
            try:
                fetched = await fetch_record(
                    self.client,
                    page_id,
                    query_row=page,
                    compact_table=compact_table,
                    retry_policy=self.retry_policy,
                    body_cache=body_cache,
                )
                edited = page.get("last_edited_time") or ""
                if edited:
                    self.state.manifest.set_edited(page_id, edited)
                    read.dates_noted = True
                if is_record_empty_for_sync(fetched.record):
                    self.scope.partial.append(
                        f"{base_name(cat_file)} page {page_id} : ignorée (corps et colonnes vides)"
                    )
                    continue
                read.records.append((page_id, fetched.record))
                if fetched.image_url:
                    read.images.append((page_id, fetched.image_url))
                self.state.updated += 1
            except SYNC_RECOVERABLE_ERRORS as exc:
                stop_if_token_refused(exc)
                self.state.manifest.forget(page_id)
                self.scope.partial.append(
                    f"{base_name(cat_file)} page {page_id} : {format_partial_error_detail(exc)}"
                )
            finally:
                self.state.pages_processed_count += 1
                self.progress.update(pages_processed=self.state.pages_processed_count)
        return read

    def _write(self, index: int, cat_file: str, read: _ReadPages, *, replace: bool) -> None:
        """Écrit les fiches lues, puis ce qui les suit. Bloquant : à jouer dans un thread."""
        manifest = self.state.manifest
        manifest_path = self.workspace.manifest_path
        if not read.records:
            if read.dates_noted and not self.state.defer_manifest_persist:
                save_manifest(manifest_path, manifest)
            self._complete(index, cat_file)
            return

        try:
            write_category_records(self.state.out_root, cat_file, read.records, replace=replace)
            append_entity_history(cat_file, read.records)
        except SYNC_RECOVERABLE_ERRORS as exc:
            for page_id, _record in read.records:
                manifest.forget(page_id)
            self.scope.partial.append(f"{base_name(cat_file)}{WRITE_FAILED_MARK}{format_partial_error_detail(exc)}")
            self.progress.update(sources_completed=index)
            return

        self.scope.partial.extend(self.workspace.copy_record_images(read.images))
        if not self.state.defer_manifest_persist:
            self.workspace.record_category_digests([cat_file], manifest)
            save_manifest(manifest_path, manifest)
            record_synced(
                self.workspace.gdd_root, cat_file, [page_id for page_id, _record in read.records]
            )
        log_sync_event(
            f"Écrit {cat_file}: {len(read.records)} entité(s) traitée(s)",
            request_id=self.request_id,
        )
        self._complete(index, cat_file)

    def _complete(self, index: int, cat_file: str) -> None:
        """Note la source terminée, à l'écran et au checkpoint."""
        self.progress.update(sources_completed=index)
        save_checkpoint_after_source(self.workspace, cat_file, self.state)
