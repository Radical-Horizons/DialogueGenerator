"""Périmètre d'un run de synchro GDD Notion : quelles sources, sous quel filtre."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Mapping, Optional, Set, Tuple

from services.gdd_notion_full_sync_checkpoint import compute_sources_fingerprint
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_status import GddNotionSyncResult
from services.gdd_notion_sync_utils import category_file_matches_included

#: ``(kind, notion_id, category_file, data_source_ids)`` d'une source à traiter.
EligibleSource = Tuple[Any, str, str, Optional[List[str]]]


@dataclass
class SyncRunScope:
    """Périmètre résolu d'un run de synchronisation.

    Figé une fois pour toutes en début de run : quelles sources Notion sont éligibles,
    sous quel filtre, et avec quelle empreinte. ``partial`` est la seule zone mutable —
    les avertissements s'y accumulent au fil des sources.
    """

    settings: Dict[str, Any]
    sources: List[Any]
    included_list: List[str]
    persisted_included_list: List[str]
    eligible: List[EligibleSource]
    eligible_cf: List[str]
    scope_set: Optional[Set[str]]
    fingerprint: str
    partial: List[str] = field(default_factory=list)


def non_blank_names(raw: Iterable[Any]) -> List[str]:
    """Garde les chaînes non vides, sans leurs espaces de bord."""
    return [str(x).strip() for x in raw if isinstance(x, str) and str(x).strip()]


def persisted_included_categories(settings: Mapping[str, Any]) -> List[str]:
    """Filtre ``included_categories`` enregistré dans les réglages."""
    return non_blank_names(settings.get("included_categories") or [])


def data_source_ids_from_settings_source(
    src: Mapping[str, Any],
) -> Optional[List[str]]:
    """Liste optionnelle d’UUID data source Notion (forcer la vue interrogée)."""
    raw = src.get("notion_data_source_ids")
    if not isinstance(raw, list) or not raw:
        return None
    out: List[str] = []
    for x in raw:
        if isinstance(x, str) and x.strip():
            out.append(x.strip())
    return out or None


def collect_eligible_sources(
    sources: List[Any],
    included_list: List[str],
    partial_out: List[str],
    request_id: Optional[str],
    *,
    scope_category_files: Optional[Set[str]] = None,
) -> List[EligibleSource]:
    """Liste les sources à traiter (kind, notion_id, category_file, data_source_ids).

    Si ``included_categories`` est vide : toutes les bases et toutes les fiches
    (``page``). Sinon : **uniquement** les bases qui matchent le filtre — les
    fiches sont ignorées sur ce run (sync ciblée rapide, sans parcourir toutes
    les pages du hub).

    Si ``scope_category_files`` est fourni (noms exacts ``category_file``) :
    uniquement ces bases pour **ce run** ; les fiches ``page`` sont ignorées.
    """
    eligible: List[EligibleSource] = []
    restrict_to_databases_only = bool(included_list) or bool(scope_category_files)
    for src in sources:
        if not isinstance(src, dict):
            continue
        kind = src.get("kind")
        nid = str(src.get("notion_id", "")).strip()
        cat_file = str(src.get("category_file", "")).strip()
        ds_ids = data_source_ids_from_settings_source(src)
        if not nid or not cat_file:
            partial_out.append("Source ignorée (notion_id ou category_file vide)")
            continue
        kind_str = str(kind or "").strip().lower()
        if kind_str == "page":
            if restrict_to_databases_only:
                reason = (
                    "sync ciblée (category_file=…)"
                    if scope_category_files
                    else "périmètre restreint aux bases listées"
                )
                log_sync_event(
                    f"{cat_file} ignoré ({reason})",
                    request_id=request_id,
                )
                continue
            eligible.append((kind, nid, cat_file, None))
            continue
        if scope_category_files is not None:
            if cat_file not in scope_category_files:
                continue
        elif not category_file_matches_included(cat_file, included_list):
            log_sync_event(
                f"{cat_file} exclu du périmètre (included_categories)",
                request_id=request_id,
            )
            continue
        eligible.append((kind, nid, cat_file, ds_ids))
    return eligible


def resolve_run_scope(
    settings: Dict[str, Any],
    *,
    request_id: Optional[str],
    run_scope_category_files: Optional[Tuple[str, ...]],
    run_included_categories: Optional[List[str]],
) -> Tuple[Optional[SyncRunScope], Optional[GddNotionSyncResult]]:
    """Résout le périmètre du run : sources configurées, filtre appliqué, éligibles.

    Args:
        settings: Réglages persistés de la synchro.
        request_id: ID de requête pour la corrélation des logs de sync.
        run_scope_category_files: Restriction éphémère à des ``category_file`` de bases.
        run_included_categories: Filtre éphémère de l'UI ; ``None`` retombe sur le
            filtre persisté dans ``settings.json``.

    Returns:
        ``(scope, None)`` si le run peut démarrer, ``(None, résultat d'abandon)``
        sinon — périmètre vide, ``category_file`` inconnu ou filtre sans correspondance.
    """
    sources = settings.get("sources") or []
    if not sources:
        return None, GddNotionSyncResult(
            success=False,
            message="Aucune source Notion configurée (sources[] vide).",
        )

    persisted_included_list = persisted_included_categories(settings)
    included_list = (
        non_blank_names(run_included_categories)
        if run_included_categories is not None
        else list(persisted_included_list)
    )
    database_category_files: List[str] = []
    for src in sources:
        if not isinstance(src, dict):
            continue
        cat_file = str(src.get("category_file", "")).strip()
        nid = str(src.get("notion_id", "")).strip()
        kind_str = str(src.get("kind", "")).strip().lower()
        if nid and cat_file and kind_str == "database":
            database_category_files.append(cat_file)
    scope_set: Optional[Set[str]] = None
    if run_scope_category_files:
        scope_set = {
            str(x).strip()
            for x in run_scope_category_files
            if isinstance(x, str) and str(x).strip()
        }
        if not scope_set:
            scope_set = None
        else:
            known_db = set(database_category_files)
            unknown = sorted(scope_set - known_db)
            if unknown:
                return None, GddNotionSyncResult(
                    success=False,
                    message=(
                        "category_file inconnu ou absent des sources database : "
                        + ", ".join(unknown)
                    ),
                )
    if (
        scope_set is None
        and included_list
        and database_category_files
    ):
        if not any(
            category_file_matches_included(cf, included_list)
            for cf in database_category_files
        ):
            return None, GddNotionSyncResult(
                success=False,
                message=(
                    "included_categories ne correspond à aucune base (database) "
                    "parmi les sources configurées."
                ),
            )

    fingerprint = compute_sources_fingerprint(sources, included_list)
    partial: List[str] = []
    eligible = collect_eligible_sources(
        sources,
        included_list,
        partial,
        request_id,
        scope_category_files=scope_set,
    )
    eligible_cf = [e[2] for e in eligible]
    if not eligible:
        return None, GddNotionSyncResult(
            success=False,
            message=(
                "Aucune source Notion éligible pour ce run "
                "(category_file / included_categories / sources)."
            ),
        )
    if scope_set:
        log_sync_event(
            f"Périmètre run restreint aux bases : {', '.join(sorted(scope_set))}",
            request_id=request_id,
        )

    return (
        SyncRunScope(
            settings=settings,
            sources=sources,
            included_list=included_list,
            persisted_included_list=persisted_included_list,
            eligible=eligible,
            eligible_cf=eligible_cf,
            scope_set=scope_set,
            fingerprint=fingerprint,
            partial=partial,
        ),
        None,
    )
