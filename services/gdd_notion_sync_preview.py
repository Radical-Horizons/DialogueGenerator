"""Diagnostic d'une base Notion : sa première ligne, passée par la conversion de la synchro."""
from __future__ import annotations

from typing import Any, Dict, List, Mapping, Optional

from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mapper import (
    notion_page_to_compact_row_record,
    notion_page_to_gdd_record_merge_body_and_properties,
)
from services.gdd_notion_sync_reader import is_compact_table_database
from services.gdd_notion_sync_utils import redact_notion_token_from_text
from services.notion_api_client import NotionAPIClient


async def preview_first_row(
    client: NotionAPIClient,
    nid: str,
    cat: str,
    ds_ids: Optional[List[str]],
    *,
    request_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Lit la première ligne d'une base et montre ses colonnes et l'enregistrement obtenu.

    Contrairement à la synchro, relit toujours la page elle-même (``get_page``), même pour
    une base compacte : l'écran compare ses colonnes à celles de la ligne listée.

    Args:
        client: Client Notion.
        nid: Identifiant de la base.
        cat: ``category_file`` de la source, repris dans la réponse.
        ds_ids: Data sources à interroger (``None`` : celles de la base).
        request_id: Identifiant de requête pour logs.

    Returns:
        Dict sérialisable (ok, métadonnées base, enregistrement mappé ou message d’erreur).
    """
    db_meta = await client._retrieve_database_for_data_sources(nid)
    data_sources_count = 0
    data_source_entries: List[Dict[str, str]] = []
    if isinstance(db_meta, dict):
        raw_ds = db_meta.get("data_sources")
        if isinstance(raw_ds, list):
            data_sources_count = len(raw_ds)
            for item in raw_ds:
                if isinstance(item, Mapping):
                    iid = str(item.get("id") or "").strip()
                    name = str(item.get("name") or "").strip()
                    if iid:
                        data_source_entries.append({"id": iid, "name": name})
    try:
        pages = await client.query_database(nid, data_source_ids=ds_ids)
    except Exception as exc:
        detail = redact_notion_token_from_text(str(exc))
        log_sync_event(
            f"preview-database-row échec query {cat}: {detail[:500]}",
            request_id=request_id,
        )
        return {
            "ok": False,
            "message": f"Échec requête Notion (liste des lignes) — {detail}",
            "category_file": cat,
            "notion_database_id": nid,
            "data_sources_count": data_sources_count,
            "data_source_entries": data_source_entries,
        }
    if not pages:
        return {
            "ok": True,
            "message": "Base accessible mais 0 ligne retournée par Notion.",
            "category_file": cat,
            "notion_database_id": nid,
            "data_sources_count": data_sources_count,
            "data_source_entries": data_source_entries,
            "query_total_rows": 0,
            "first_page_id": "",
            "property_keys_from_query_row": [],
            "property_keys_from_get_page": [],
            "mapped_record": None,
            "compact_table": False,
        }
    p0 = pages[0]
    pid = p0.get("id") if isinstance(p0, dict) else None
    if not pid:
        return {
            "ok": False,
            "message": "Première entrée sans id de page",
            "category_file": cat,
            "notion_database_id": nid,
        }
    compact_table = is_compact_table_database(nid)
    pq = p0.get("properties") if isinstance(p0, dict) else {}
    q_keys = sorted(pq.keys()) if isinstance(pq, dict) else []
    full_page = await client.get_page(str(pid))
    pf = full_page.get("properties") if isinstance(full_page, dict) else {}
    gp_keys = sorted(pf.keys()) if isinstance(pf, dict) else []
    if compact_table:
        rec = notion_page_to_compact_row_record(full_page)
    else:
        body = await client.get_page_content(str(pid))
        rec = notion_page_to_gdd_record_merge_body_and_properties(full_page, body)
    return {
        "ok": True,
        "message": "OK — première ligne mappée comme en sync.",
        "category_file": cat,
        "notion_database_id": nid,
        "data_sources_count": data_sources_count,
        "data_source_entries": data_source_entries,
        "query_total_rows": len(pages),
        "first_page_id": str(pid),
        "property_keys_from_query_row": q_keys,
        "property_keys_from_get_page": gp_keys,
        "mapped_record": rec,
        "compact_table": compact_table,
    }
