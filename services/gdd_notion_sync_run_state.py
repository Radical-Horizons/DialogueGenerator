"""État d'un run de synchro GDD Notion : ouverture ou reprise, puis point de sauvegarde."""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional, Set, Tuple

from services.gdd_notion_full_sync_checkpoint import (
    FullSyncCheckpointState,
    abandon_checkpoint_on_disk,
    checkpoint_paths,
    load_checkpoint_state,
    load_run_manifest,
    prune_staging_runs_keep_only,
    save_checkpoint,
    staging_run_path,
    validate_checkpoint_for_resume,
)
from services.gdd_notion_manifest import GddNotionManifest, load_manifest
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mirror import (
    archive_gdd_snapshot_if_delta,
    collect_sync_targets,
    create_staging_run_dir,
    prune_archives,
)
from services.gdd_notion_sync_progress import GddNotionSyncProgress
from services.gdd_notion_sync_scope import SyncRunScope
from services.gdd_notion_sync_status import GddNotionSyncResult
from services.gdd_notion_sync_workspace import GddSyncWorkspace


@dataclass
class SyncRunState:
    """État mutable partagé entre les phases d'un run de synchronisation.

    Porte ce que la boucle par source fait progresser : compteurs, manifeste, checkpoint.
    """

    manifest: GddNotionManifest
    out_root: Path
    mirror_ok: bool = False
    defer_manifest_persist: bool = False
    cp_state: Optional[FullSyncCheckpointState] = None
    staging_run: Optional[Path] = None
    archive_rel: Optional[str] = None
    sync_targets: Set[Path] = field(default_factory=set)
    completed_membership: Set[str] = field(default_factory=set)
    updated: int = 0
    pages_total_known: int = 0
    pages_processed_count: int = 0


def prepare_sync_run(
    workspace: GddSyncWorkspace,
    progress: GddNotionSyncProgress,
    scope: SyncRunScope,
    *,
    force_full: bool,
    resume: bool,
    fresh: bool,
    request_id: Optional[str],
) -> Tuple[Optional[SyncRunState], Optional[GddNotionSyncResult]]:
    """Prépare l'état du run : manifeste, archive, staging et checkpoint.

    Une sync complète écrit dans un dossier ``.staging/<run>`` promu à la fin ; une
    sync incrémentale écrit directement dans le live. En reprise, l'état est relu
    depuis le checkpoint au lieu d'être recréé.

    Args:
        workspace: Disque de la synchro.
        progress: Progression affichée par l'UI.
        scope: Périmètre résolu du run.
        force_full: True pour une sync complète (miroir + archive + staging).
        resume: True pour reprendre un checkpoint existant.
        fresh: True pour abandonner tout checkpoint et repartir de zéro.
        request_id: ID de requête pour la corrélation des logs de sync.

    Returns:
        ``(state, None)`` si le run peut démarrer, ``(None, résultat d'abandon)``
        si une reprise demandée est impossible (checkpoint ou staging manquant).
    """
    mirror_ok = bool(force_full) and len(scope.eligible) > 0
    want_resume = bool(resume) and mirror_ok
    want_fresh = bool(fresh) and mirror_ok
    if want_fresh:
        want_resume = False

    if not mirror_ok:
        return (
            SyncRunState(
                manifest=load_manifest(workspace.manifest_path),
                out_root=workspace.gdd_root,
                mirror_ok=False,
                defer_manifest_persist=False,
            ),
            None,
        )

    if want_fresh or not want_resume:
        abandon_checkpoint_on_disk(
            workspace.gdd_root, workspace.checkpoint_dir
        )

    if want_resume:
        ok_resume, vmsg = validate_checkpoint_for_resume(
            workspace.gdd_root,
            workspace.checkpoint_dir,
            eligible_category_files=scope.eligible_cf,
            sources_fingerprint=scope.fingerprint,
        )
        if not ok_resume:
            return None, GddNotionSyncResult(
                success=False,
                message=f"Reprise impossible. {vmsg}",
                partial_errors=scope.partial,
            )
        st_chk = load_checkpoint_state(workspace.checkpoint_dir)
        if st_chk is None:
            return None, GddNotionSyncResult(
                success=False,
                message="Reprise impossible. Aucune synchronisation interrompue.",
                partial_errors=scope.partial,
            )
        _, manifest_sidecar = checkpoint_paths(workspace.checkpoint_dir)
        manifest = load_run_manifest(manifest_sidecar)
        staging_run = staging_run_path(
            workspace.gdd_root, st_chk.staging_run_name
        )
        if not staging_run.is_dir():
            return None, GddNotionSyncResult(
                success=False,
                message="Reprise impossible. Copie en attente introuvable.",
                partial_errors=scope.partial,
            )
        prune_staging_runs_keep_only(
            workspace.gdd_root, st_chk.staging_run_name
        )
        log_sync_event(
            (
                "Reprise sync complète "
                f"({len(st_chk.completed_category_files)}/{len(scope.eligible_cf)} sources)"
            ),
            request_id=request_id,
        )
        return (
            SyncRunState(
                manifest=manifest,
                out_root=staging_run,
                mirror_ok=True,
                defer_manifest_persist=True,
                cp_state=st_chk,
                staging_run=staging_run,
                archive_rel=st_chk.archive_rel,
                sync_targets=collect_sync_targets(
                    workspace.gdd_root, scope.eligible_cf
                ),
                completed_membership=set(st_chk.completed_category_files),
                updated=st_chk.updated_entities,
            ),
            None,
        )

    manifest = load_manifest(workspace.manifest_path)
    progress.update(
        phase="archiving",
        message="Sauvegarde du GDD actuel…",
    )
    arch_decision = archive_gdd_snapshot_if_delta(workspace.gdd_root)
    archive_rel = arch_decision.archive_rel
    retention = int(scope.settings.get("archive_retention_count") or 10)
    if arch_decision.created_new:
        prune_archives(workspace.gdd_root, max(1, retention))
    staging_run = create_staging_run_dir(workspace.gdd_root)
    cp_state = FullSyncCheckpointState(
        staging_run_name=staging_run.name,
        archive_rel=archive_rel,
        eligible_category_files=list(scope.eligible_cf),
        completed_category_files=[],
        sources_fingerprint=scope.fingerprint,
        updated_entities=0,
        mirror_promotion_pending=False,
    )
    save_checkpoint(workspace.checkpoint_dir, cp_state, manifest)
    return (
        SyncRunState(
            manifest=manifest,
            out_root=staging_run,
            mirror_ok=True,
            defer_manifest_persist=True,
            cp_state=cp_state,
            staging_run=staging_run,
            archive_rel=archive_rel,
            sync_targets=collect_sync_targets(
                workspace.gdd_root, scope.eligible_cf
            ),
        ),
        None,
    )


def save_checkpoint_after_source(
    workspace: GddSyncWorkspace, cat_done: str, state: SyncRunState
) -> None:
    """Persiste le checkpoint après qu'une source a été entièrement traitée.

    C'est ce point de sauvegarde qui rend ``POST .../sync?full=true&resume=true``
    capable de repartir de la source suivante plutôt que du début.
    """
    if not state.mirror_ok or state.cp_state is None:
        return
    if cat_done and cat_done not in state.cp_state.completed_category_files:
        state.cp_state.completed_category_files.append(cat_done)
    state.cp_state.updated_entities = state.updated
    save_checkpoint(workspace.checkpoint_dir, state.cp_state, state.manifest)
