"""Promotion d'une sync complète : du staging vers les fiches servies à l'application."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Optional, Tuple

from services.gdd_notion_full_sync_checkpoint import (
    checkpoint_paths,
    clear_checkpoint_files,
    load_checkpoint_state,
    load_run_manifest,
    prune_staging_runs_keep_only,
    save_checkpoint,
    staging_run_path,
    validate_checkpoint_for_resume,
)
from services.gdd_notion_manifest import save_manifest
from services.gdd_notion_sync_dates import record_synced
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mirror import (
    collect_sync_targets,
    partial_errors_block_mirror_promote,
    promote_staging_to_live,
    remove_excluded_database_sources_from_live,
    resolve_gdd_live_path_for_category_file,
)
from services.gdd_notion_sync_progress import GddNotionSyncProgress
from services.gdd_notion_sync_run_state import SyncRunState
from services.gdd_notion_sync_scope import SyncRunScope
from services.gdd_notion_sync_status import GddNotionSyncResult
from services.gdd_notion_sync_workspace import GddSyncWorkspace


def promote_and_finalize(
    workspace: GddSyncWorkspace,
    progress: GddNotionSyncProgress,
    scope: SyncRunScope,
    state: SyncRunState,
    *,
    force_full: bool,
    request_id: Optional[str],
) -> GddNotionSyncResult:
    """Promeut le staging vers le live si le run le permet, puis compose le résultat.

    Des erreurs partielles bloquantes suspendent la promotion : le staging et le
    checkpoint sont conservés pour que l'utilisateur puisse reprendre ou forcer
    l'application.

    Args:
        workspace: Disque de la synchro.
        progress: Progression affichée par l'UI.
        scope: Périmètre du run (avertissements accumulés).
        state: État final du run.
        force_full: True si sync complète (horodate ``last_full_sync_at``).
        request_id: ID de requête pour la corrélation des logs de sync.

    Returns:
        Le résultat agrégé du run.
    """
    if state.mirror_ok and state.staging_run is not None:
        if partial_errors_block_mirror_promote(scope.partial):
            if state.cp_state is not None:
                state.cp_state.mirror_promotion_pending = True
                save_checkpoint(
                    workspace.checkpoint_dir, state.cp_state, state.manifest
                )
            log_sync_event(
                "Miroir non promu (erreurs partielles bloquantes) — staging et "
                "checkpoint conservés. Relancez avec apply_staging_despite_errors=true "
                "pour appliquer le staging (reliquats ignorés), ou resume=true pour "
                "retenter les sources Notion en échec.",
                request_id=request_id,
            )
            msg = (
                f"Miroir non appliqué automatiquement : {len(scope.partial)} erreur(s) "
                f"partielle(s). Le disque live GDD n'a pas été modifié. "
                f"Snapshot : {state.archive_rel or '?'}. "
                "Vous pouvez appliquer le miroir malgré tout (bases absentes du staging "
                "restent inchangées), ou reprendre pour retenter Notion."
            )
            scope.partial.extend(workspace.refresh_gdd_context())
            return GddNotionSyncResult(
                success=False,
                message=msg,
                updated_entities=state.updated,
                partial_errors=scope.partial,
                last_archive_relative=state.archive_rel,
                mirror_rebuild_used=True,
                mirror_promotion_pending=True,
            )
        progress.update(
            phase="promoting",
            message="Promotion du miroir vers GDD_categories…",
        )
        promote_staging_to_live(
            workspace.gdd_root,
            state.staging_run,
            state.sync_targets,
            allow_missing_staged=False,
        )
        if force_full:
            state.manifest.last_full_sync_at = datetime.now(timezone.utc).isoformat()
        workspace.record_category_digests(scope.eligible_cf, state.manifest)
        save_manifest(workspace.manifest_path, state.manifest)
        for category_file in scope.eligible_cf:
            record_synced(workspace.gdd_root, category_file)
        prune_included: List[str] = (
            [] if scope.scope_set else list(scope.persisted_included_list)
        )
        removed_live = remove_excluded_database_sources_from_live(
            workspace.gdd_root,
            scope.sources,
            prune_included,
        )
        for rel in removed_live:
            log_sync_event(
                f"Périmètre restreint (sauvegardé) : supprimé du disque local — {rel}",
                request_id=request_id,
            )
        clear_checkpoint_files(workspace.checkpoint_dir)
        state.staging_run = None
    else:
        if force_full:
            state.manifest.last_full_sync_at = datetime.now(timezone.utc).isoformat()
            save_manifest(workspace.manifest_path, state.manifest)

    success = state.updated > 0 or not scope.partial
    msg = (
        f"{state.updated} entité(s) mise(s) à jour"
        if state.updated
        else "Aucune mise à jour"
    )
    if scope.partial:
        msg += f" — {len(scope.partial)} avertissement(s)"
    if state.mirror_ok and success:
        msg += f" — miroir appliqué (archive : {state.archive_rel})"
    for warning in workspace.refresh_gdd_context():
        scope.partial.append(warning)
        msg += f" — {warning}"
    return GddNotionSyncResult(
        success=success,
        message=msg,
        updated_entities=state.updated,
        partial_errors=scope.partial,
        last_archive_relative=state.archive_rel if state.mirror_ok else None,
        mirror_rebuild_used=state.mirror_ok,
        mirror_promotion_pending=False,
    )


def apply_pending_staging(
    workspace: GddSyncWorkspace,
    progress: GddNotionSyncProgress,
    scope: SyncRunScope,
    *,
    force_full: bool,
    run_scope_category_files: Optional[Tuple[str, ...]],
    resume: bool,
    fresh: bool,
    request_id: Optional[str],
) -> GddNotionSyncResult:
    """Applique le staging conservé après erreurs partielles (confirmation utilisateur).

    Args:
        workspace: Disque de la synchro.
        progress: Progression affichée par l'UI.
        scope: Périmètre résolu, qui doit être celui du run arrêté.
        force_full: Doit être True : seule une sync complète laisse un staging.
        run_scope_category_files: Doit être vide (périmètre restreint refusé).
        resume: Doit être False.
        fresh: Doit être False.
        request_id: ID de requête pour la corrélation des logs de sync.

    Returns:
        Le résultat de la promotion, ou la raison du refus.
    """
    if not force_full:
        return GddNotionSyncResult(
            success=False,
            message="apply_staging_despite_errors=true nécessite full=true (sync complète).",
        )
    if run_scope_category_files:
        return GddNotionSyncResult(
            success=False,
            message=(
                "apply_staging_despite_errors est incompatible avec le paramètre "
                "category_file (périmètre restreint)."
            ),
        )
    if resume or fresh:
        return GddNotionSyncResult(
            success=False,
            message=(
                "apply_staging_despite_errors est incompatible avec resume et fresh."
            ),
        )
    ok_resume, vmsg = validate_checkpoint_for_resume(
        workspace.gdd_root,
        workspace.checkpoint_dir,
        eligible_category_files=scope.eligible_cf,
        sources_fingerprint=scope.fingerprint,
    )
    if not ok_resume:
        return GddNotionSyncResult(
            success=False,
            message=f"Application du miroir impossible — {vmsg}",
        )
    st_chk = load_checkpoint_state(workspace.checkpoint_dir)
    if st_chk is None or not st_chk.mirror_promotion_pending:
        return GddNotionSyncResult(
            success=False,
            message=(
                "Aucune promotion miroir en attente. Si une sync complète s'est arrêtée "
                "sur des erreurs, son checkpoint doit encore être valide ; sinon relancez "
                "une sync complète ou utilisez « Reprendre » pour une sync inachevée."
            ),
        )
    staging_apply = staging_run_path(
        workspace.gdd_root, st_chk.staging_run_name
    )
    if not staging_apply.is_dir():
        return GddNotionSyncResult(
            success=False,
            message="Application du miroir impossible — dossier staging introuvable.",
        )
    _, manifest_sidecar = checkpoint_paths(workspace.checkpoint_dir)
    manifest_run = load_run_manifest(manifest_sidecar)
    sync_targets_apply = collect_sync_targets(
        workspace.gdd_root, scope.eligible_cf
    )
    progress.update(
        active=True,
        started_at=datetime.now(timezone.utc).isoformat(),
        force_full=True,
        mirror_rebuild=True,
        phase="promoting",
        sources_total=len(scope.eligible_cf),
        sources_completed=len(scope.eligible_cf),
        current_source_index=len(scope.eligible_cf),
        current_category_file="",
        pages_total_known=0,
        pages_processed=0,
        pages_in_current_source=0,
        current_page_in_source=0,
        current_page_id_short="",
        message="Promotion du staging (confirmation erreurs partielles)…",
        paused=False,
    )
    promoted_cf = [
        cf
        for cf in scope.eligible_cf
        if resolve_gdd_live_path_for_category_file(staging_apply, cf).exists()
    ]
    promote_staging_to_live(
        workspace.gdd_root,
        staging_apply,
        sync_targets_apply,
        allow_missing_staged=True,
    )
    manifest_run.last_full_sync_at = datetime.now(timezone.utc).isoformat()
    workspace.record_category_digests(promoted_cf, manifest_run)
    save_manifest(workspace.manifest_path, manifest_run)
    for category_file in promoted_cf:
        record_synced(workspace.gdd_root, category_file)
    prune_included: List[str] = list(scope.persisted_included_list)
    removed_live = remove_excluded_database_sources_from_live(
        workspace.gdd_root,
        scope.sources,
        prune_included,
    )
    for rel in removed_live:
        log_sync_event(
            f"Périmètre restreint (sauvegardé) : supprimé du disque local — {rel}",
            request_id=request_id,
        )
    clear_checkpoint_files(workspace.checkpoint_dir)
    prune_staging_runs_keep_only(workspace.gdd_root, None)
    log_sync_event(
        "Miroir appliqué après confirmation utilisateur (reliquats ignorés).",
        request_id=request_id,
    )
    warnings = workspace.refresh_gdd_context()
    progress.clear()
    return GddNotionSyncResult(
        success=True,
        message=" ".join(
            [
                "Miroir appliqué avec reliquats : les bases sans artefact dans le staging "
                "n'ont pas été modifiées sur disque. Vérifiez les erreurs du dernier run "
                "dans le statut ou les logs.",
                *warnings,
            ]
        ),
        updated_entities=int(st_chk.updated_entities),
        partial_errors=warnings,
        last_archive_relative=st_chk.archive_rel or None,
        mirror_rebuild_used=True,
        mirror_promotion_pending=False,
    )
