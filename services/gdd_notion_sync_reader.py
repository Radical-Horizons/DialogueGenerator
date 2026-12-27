"""Lecture des bases et des fiches Notion, jusqu'à l'enregistrement GDD prêt à écrire."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Mapping, Optional, Sequence

from services.gdd_image_service import first_notion_image_url
from services.gdd_notion_sync_errors import SYNC_RECOVERABLE_ERRORS, stop_if_token_refused
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mapper import (
    database_id_is_compact_table_export,
    notion_page_to_compact_row_record,
    notion_page_to_gdd_record_merge_body_and_properties,
    notion_query_row_has_properties,
)
from services.gdd_notion_sync_progress import GddNotionSyncProgress
from services.gdd_notion_sync_retry import SyncBackoffPolicy, read_notion_with_retries
from services.gdd_notion_sync_utils import normalize_notion_id
from services.notion_api_client import NotionAPIClient

# Lignes (ordre retour API ``query_database``) pour détecter une base sans corps de page.
NOTION_DATABASE_BODY_PROBE_ROW_COUNT = 3


@dataclass(frozen=True)
class FetchedRecord:
    """Fiche lue dans Notion.

    Attributes:
        record: Enregistrement GDD, ``notion_page_id`` compris.
        page: Page, ou ligne de base, dont viennent ses colonnes.
        image_url: Première image de la page (jamais lue pour une ligne compacte).
    """

    record: Dict[str, Any]
    page: Mapping[str, Any]
    image_url: Optional[str]


def is_compact_table_database(notion_id: str) -> bool:
    """True si les lignes de cette base s'exportent sans lire le corps de leurs pages."""
    try:
        return database_id_is_compact_table_export(normalize_notion_id(notion_id))
    except ValueError:
        return False


def find_notion_query_row(
    pages: Sequence[Mapping[str, Any]], page_id: str
) -> Optional[Mapping[str, Any]]:
    """Retrouve une ligne ``query_database`` par identifiant Notion."""
    pid_raw = str(page_id or "").strip()
    if not pid_raw:
        return None
    try:
        pid_norm = normalize_notion_id(pid_raw)
    except ValueError:
        pid_norm = pid_raw
    for row in pages:
        rid = row.get("id")
        if not rid:
            continue
        try:
            if normalize_notion_id(str(rid).strip()) == pid_norm:
                return row
        except ValueError:
            if str(rid).strip() == pid_norm:
                return row
    return None


async def fetch_pages(
    client: NotionAPIClient,
    kind: str,
    notion_id: str,
    data_source_ids: Optional[List[str]] = None,
) -> Sequence[Mapping[str, Any]]:
    """Lignes d'une base, ou la page seule d'une source ``page``."""
    if kind == "page":
        page = await client.get_page(notion_id)
        return [page]
    return await client.query_database(
        notion_id, data_source_ids=data_source_ids
    )


async def probe_database_body_sample(
    client: NotionAPIClient,
    progress: GddNotionSyncProgress,
    pages: List[Mapping[str, Any]],
    *,
    category_file: str,
    request_id: Optional[str],
) -> Dict[str, str]:
    """Lit d'avance le corps des premières lignes d'une base, et dit au journal s'ils sont vides.

    Un échantillon vide n'empêche rien : les lignes absentes du cache peuvent avoir un corps, et
    sont lues comme les autres.

    Une ligne illisible met fin à l'échantillon sans nouvel essai : si elle est à mettre à
    jour, sa lecture ordinaire la reprend, avec ses reprises et son avertissement.

    Returns:
        Corps déjà lus (``page_id`` -> texte).
    """
    cache: Dict[str, str] = {}
    n = NOTION_DATABASE_BODY_PROBE_ROW_COUNT
    if len(pages) < n:
        return cache
    for p in pages[:n]:
        await progress.cooperative_point()
        page_id = str(p.get("id") or "").strip()
        if not page_id:
            return cache
        try:
            body = await client.get_page_content(page_id)
        except SYNC_RECOVERABLE_ERRORS as exc:
            stop_if_token_refused(exc)
            return cache
        cache[page_id] = body
    if not any(body.strip() for body in cache.values()):
        log_sync_event(
            (
                f"{category_file} : les {n} premières lignes n'ont pas de corps de page "
                f"(normal pour certaines bases) — lecture du corps conservée pour les lignes "
                f"hors échantillon ; titre et colonnes inchangés."
            ),
            request_id=request_id,
        )
    return cache


async def fetch_record(
    client: NotionAPIClient,
    page_id: str,
    *,
    query_row: Optional[Mapping[str, Any]],
    compact_table: bool,
    retry_policy: SyncBackoffPolicy,
    body_cache: Optional[Mapping[str, str]] = None,
) -> FetchedRecord:
    """Lit une fiche Notion et la convertit en enregistrement GDD.

    Args:
        client: Client Notion.
        page_id: Identifiant de la page.
        query_row: Ligne de ``query_database`` pour cette page, si la base a été listée ;
            une base compacte s'en contente quand elle porte ses colonnes.
        compact_table: True si la base s'exporte sans corps de page.
        retry_policy: Politique de backoff des lectures Notion.
        body_cache: Corps déjà lus par la sonde (``page_id`` -> texte).

    Returns:
        La fiche lue, éventuellement vide (à l'appelant d'en décider).
    """
    pid_key = str(page_id or "").strip()

    async def _read_meta() -> Dict[str, Any]:
        return await client.get_page(page_id)

    async def _read_body() -> str:
        return await client.get_page_content(pid_key)

    page: Mapping[str, Any]
    image_url: Optional[str] = None
    if (
        compact_table
        and query_row is not None
        and notion_query_row_has_properties(query_row)
    ):
        page = query_row
    else:
        page = await read_notion_with_retries(_read_meta, retry_policy=retry_policy)
    if compact_table:
        record = notion_page_to_compact_row_record(page)
    else:
        if body_cache is not None and pid_key in body_cache:
            body = body_cache[pid_key]
        else:
            body = await read_notion_with_retries(_read_body, retry_policy=retry_policy)
        record = notion_page_to_gdd_record_merge_body_and_properties(page, body)
        image_url = first_notion_image_url(record, page)
    if pid_key:
        try:
            record["notion_page_id"] = normalize_notion_id(pid_key)
        except ValueError:
            record["notion_page_id"] = pid_key
    return FetchedRecord(record=record, page=page, image_url=image_url)
