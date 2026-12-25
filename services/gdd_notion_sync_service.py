"""Orchestration synchronisation GDD depuis Notion (FR18)."""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from services.gdd_notion_entity_sync import sync_entity
from services.gdd_notion_full_sync_checkpoint import (
    abandon_checkpoint_on_disk,
    compute_sources_fingerprint,
    describe_checkpoint,
)
from services.gdd_notion_manifest import GddNotionManifest, save_manifest
from services.gdd_notion_sync_config_store import GddNotionSyncConfigStore
from services.gdd_notion_sync_errors import (
    SYNC_RECOVERABLE_ERRORS,
    GddNotionSyncUserCancelled,
    NotionTokenRefusedError,
)
from services.gdd_notion_sync_log import log_sync_event
from services.gdd_notion_sync_mirror import (
    list_gdd_archives,
    resolve_archive_dir,
    restore_gdd_from_archive,
)
from services.gdd_notion_sync_preview import preview_first_row
from services.gdd_notion_sync_progress import GddNotionSyncProgress
from services.gdd_notion_sync_promotion import (
    apply_pending_staging,
    promote_and_finalize,
)
from services.gdd_notion_sync_retry import (
    SyncBackoffPolicy,
    is_transient_notion_http_error,
    run_with_retries,
)
from services.gdd_notion_sync_run_state import prepare_sync_run
from services.gdd_notion_sync_scope import (
    collect_eligible_sources,
    data_source_ids_from_settings_source,
    persisted_included_categories,
    resolve_run_scope,
)
from services.gdd_notion_sync_source import sync_one_source
from services.gdd_notion_sync_status import (
    GddNotionSyncResult,
    read_status_file,
    write_finished_status,
    write_started_status,
)
from services.gdd_notion_sync_utils import redact_notion_token_from_text
from services.gdd_notion_sync_workspace import (
    GddSyncWorkspace,
    ImageCopier,
    default_image_copier,
)
from services.notion_api_client import NotionAPIClient

logger = logging.getLogger(__name__)


class GddNotionSyncService:
    """Synchro du GDD depuis Notion : un run à la fois, complet, incrémental ou d'une fiche.

    Attributes:
        progress: Progression du run en cours, et sa pause ou son annulation.
    """

    def __init__(
        self,
        config_store: GddNotionSyncConfigStore,
        manifest_path: Path,
        gdd_categories_path: Path,
        status_path: Path,
        client_factory: Optional[Callable[[str], NotionAPIClient]] = None,
        *,
        after_gdd_disk_mutation: Optional[Callable[[], None]] = None,
        image_copier: Optional[ImageCopier] = None,
    ) -> None:
        """Service de synchro.

        Args:
            config_store: Réglages de la synchro.
            manifest_path: Manifeste des dates d'édition Notion.
            gdd_categories_path: Dossier ``GDD_categories``.
            status_path: ``status.json`` (son dossier porte aussi le checkpoint).
            client_factory: Fabrique du client Notion (tests).
            after_gdd_disk_mutation: Rappel après écriture disque.
            image_copier: Copie de l'image d'une fiche ``(page_id, url) -> résultat`` (story
                20.20 lot B) ; défaut : ``GddImageService`` sur ``data/gdd_images/``. Les tests
                l'injectent pour ne jamais aller sur le réseau.
        """
        self._store = config_store
        self._status_path = status_path
        self._client_factory = client_factory or (lambda key: NotionAPIClient(api_key=key))
        self._workspace = GddSyncWorkspace(
            gdd_root=gdd_categories_path,
            manifest_path=manifest_path,
            checkpoint_dir=status_path.parent,
            image_copier=image_copier or default_image_copier,
            after_gdd_disk_mutation=after_gdd_disk_mutation,
        )
        self._run_lock = asyncio.Lock()
        self.progress = GddNotionSyncProgress()

    def is_auto_sync_enabled(self) -> bool:
        """True si la sync périodique est activée dans settings.json."""
        return bool(self._store.load_settings().get("auto_sync_enabled"))

    def poll_interval_seconds(self) -> int:
        """Intervalle entre deux réveils du planificateur (minimum 60 s)."""
        minutes = int(self._store.load_settings().get("sync_interval_minutes") or 60)
        return max(60, minutes * 60)

    def get_public_config_dict(self) -> Dict[str, Any]:
        """Vue configuration pour l'API (aucun secret)."""
        return self._store.public_settings_view()

    def update_config(
        self,
        *,
        sync_interval_minutes: Optional[int] = None,
        auto_sync_enabled: Optional[bool] = None,
        sources: Optional[List[Dict[str, Any]]] = None,
        included_categories: Optional[List[str]] = None,
        mirror_rebuild_on_full_sync: Optional[bool] = None,
        archive_retention_count: Optional[int] = None,
        notion_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fusionne les champs fournis et persiste (valide sources si fournies)."""
        current = self._store.load_settings()
        if sync_interval_minutes is not None:
            current["sync_interval_minutes"] = int(sync_interval_minutes)
        if auto_sync_enabled is not None:
            current["auto_sync_enabled"] = bool(auto_sync_enabled)
        if sources is not None:
            self._store.validate_sources(sources)
            current["sources"] = list(sources)
        if included_categories is not None:
            current["included_categories"] = list(included_categories)
        if mirror_rebuild_on_full_sync is not None:
            current["mirror_rebuild_on_full_sync"] = bool(mirror_rebuild_on_full_sync)
        if archive_retention_count is not None:
            current["archive_retention_count"] = max(1, int(archive_retention_count))
        if notion_token is not None and notion_token.strip():
            self._store.write_token(notion_token.strip())
        self._store.save_settings(current)
        return self._store.public_settings_view()

    def read_status(self) -> Dict[str, Any]:
        """Lit le dernier statut persisté (aucun secret)."""
        return read_status_file(self._status_path)

    def abandon_full_sync_checkpoint(self) -> Dict[str, Any]:
        """Supprime checkpoint + staging référencé (sans lancer de sync)."""
        abandon_checkpoint_on_disk(
            self._workspace.gdd_root, self._workspace.checkpoint_dir
        )
        return {"ok": True, "message": "Checkpoint et staging associé supprimés."}

    def describe_full_sync_checkpoint(self) -> Dict[str, Any]:
        """Vue UI : reprise possible ou raison du refus."""
        settings = self._store.load_settings()
        sources = settings.get("sources") or []
        included_list = persisted_included_categories(settings)
        eligible = collect_eligible_sources(sources, included_list, [], request_id=None)
        return describe_checkpoint(
            self._workspace.gdd_root,
            self._workspace.checkpoint_dir,
            eligible_category_files=[e[2] for e in eligible],
            sources_fingerprint=compute_sources_fingerprint(sources, included_list),
        )

    def list_gdd_archive_entries(self, *, limit: int = 20) -> List[Dict[str, Any]]:
        """Liste les derniers snapshots locaux (``.archive/``), du plus récent au plus ancien.

        Args:
            limit: Nombre maximum d'entrées.

        Returns:
            Liste de dicts ``id``, ``created_at`` (ISO UTC), ``size_bytes``, ``fiche_count``.
        """
        infos = list_gdd_archives(self._workspace.gdd_root, limit=limit)
        return [
            {
                "id": i.id,
                "created_at": i.created_at_iso,
                "size_bytes": i.size_bytes,
                "fiche_count": i.fiche_count,
            }
            for i in infos
        ]

    def restore_gdd_archive(
        self,
        archive_id: str,
        *,
        backup_current: bool = True,
        request_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Restaure le périmètre GDD depuis un snapshot ``.archive/<id>``.

        Réinitialise le manifeste Notion (sync incrémentale repart de zéro côté entrées).

        Args:
            archive_id: Nom du dossier snapshot.
            backup_current: Archiver l'état courant avant d'écraser.
            request_id: Identifiant de requête pour les logs.

        Returns:
            Dict avec clés ``ok``, ``message``, ``new_backup_id`` (dossier créé si backup).

        Raises:
            ValueError: Identifiant invalide ou archive introuvable.
            OSError: Échec copie / promotion disque.
        """
        adir = resolve_archive_dir(self._workspace.gdd_root, archive_id)
        settings = self._store.load_settings()
        retention = max(1, int(settings.get("archive_retention_count") or 10))
        new_rel = restore_gdd_from_archive(
            self._workspace.gdd_root,
            adir,
            backup_current=backup_current,
            retention_count=retention if backup_current else None,
        )
        save_manifest(self._workspace.manifest_path, GddNotionManifest())
        warnings = self._workspace.refresh_gdd_context()
        log_sync_event(
            f"GDD restauré depuis archive {archive_id}",
            request_id=request_id,
        )
        new_backup_name: Optional[str] = None
        if new_rel:
            new_backup_name = Path(new_rel).name
        return {
            "ok": True,
            "message": " ".join(
                [
                    "Restauration effectuée. Manifeste Notion réinitialisé ; "
                    "prochaine sync incrémentale rechargera selon Notion.",
                    *warnings,
                ]
            ),
            "new_backup_id": new_backup_name,
        }

    async def preview_database_first_row(
        self,
        *,
        category_file: str,
        request_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Récupère la première ligne d’une base Notion (même pipeline que la sync) pour diagnostic UI.

        Args:
            category_file: ``category_file`` de la source ``kind=database`` dans settings.
            request_id: Identifiant de requête pour logs.

        Returns:
            Dict sérialisable (ok, métadonnées base, enregistrement mappé ou message d’erreur).
        """
        cat = str(category_file or "").strip()
        if not cat:
            return {"ok": False, "message": "category_file requis"}
        settings = self._store.load_settings()
        sources = settings.get("sources") or []
        src: Optional[Dict[str, Any]] = None
        for s in sources:
            if not isinstance(s, dict):
                continue
            if str(s.get("kind", "")).lower() != "database":
                continue
            if str(s.get("category_file", "")).strip() == cat:
                src = s
                break
        if src is None:
            return {
                "ok": False,
                "message": f"Aucune source database avec category_file={cat!r}",
            }
        nid = str(src.get("notion_id", "")).strip()
        if not nid:
            return {"ok": False, "message": "notion_id manquant pour cette source"}
        token = self._store.read_token()
        if not token:
            return {
                "ok": False,
                "message": "Token Notion absent : configurez le token avant le test.",
            }
        return await preview_first_row(
            self._client_factory(token),
            nid,
            cat,
            data_source_ids_from_settings_source(src),
            request_id=request_id,
        )

    async def test_connection(self, request_id: Optional[str] = None) -> Dict[str, Any]:
        """Vérifie le token via l'API Notion (users/me).

        Returns:
            dict avec ok, message, et métadonnées non sensibles si ok.
        """
        token = self._store.read_token()
        if not token:
            return {
                "ok": False,
                "message": "Token Notion absent : configurez notion_token.secret ou NOTION_API_KEY.",
            }
        try:
            client = self._client_factory(token)
            me = await client.verify_credentials()
            log_sync_event("Test connexion Notion réussi", request_id=request_id)
            return {
                "ok": True,
                "message": "Connexion Notion OK",
                "bot_id": me.get("id"),
                "bot_type": me.get("type"),
            }
        except SYNC_RECOVERABLE_ERRORS as exc:
            msg = redact_notion_token_from_text(str(exc))
            logger.warning("Test connexion Notion échoué: %s", msg)
            return {"ok": False, "message": f"Échec connexion Notion — {msg}"}

    async def sync_entity_by_name(
        self,
        *,
        name: str,
        category_file: str = "Personnages.json",
        request_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Synchronise une seule entité GDD depuis Notion (résolution fuzzy du nom)."""
        async with self._run_lock:
            return await sync_entity(
                name,
                category_file,
                config_store=self._store,
                client_factory=self._client_factory,
                workspace=self._workspace,
                request_id=request_id,
            )

    async def run_sync(
        self,
        *,
        force_full: bool = False,
        mirror_rebuild: bool = False,
        request_id: Optional[str] = None,
        resume: bool = False,
        fresh: bool = False,
        run_scope_category_files: Optional[Tuple[str, ...]] = None,
        apply_staging_despite_errors: bool = False,
        run_included_categories: Optional[List[str]] = None,
    ) -> GddNotionSyncResult:
        """Exécute une synchronisation (manuelle ou planifiée).

        Args:
            run_included_categories: Filtre éphémère pour ce run uniquement.
                ``None`` = utiliser ``included_categories`` persisté dans settings.
                ``[]`` = toutes les bases (pas de filtre).
        """
        async with self._run_lock:
            return await self._run_sync_locked(
                force_full=force_full,
                mirror_rebuild=mirror_rebuild,
                request_id=request_id,
                resume=resume,
                fresh=fresh,
                run_scope_category_files=run_scope_category_files,
                apply_staging_despite_errors=apply_staging_despite_errors,
                run_included_categories=run_included_categories,
            )

    async def _run_sync_locked(
        self,
        *,
        force_full: bool,
        mirror_rebuild: bool,
        request_id: Optional[str],
        resume: bool,
        fresh: bool,
        run_scope_category_files: Optional[Tuple[str, ...]] = None,
        apply_staging_despite_errors: bool = False,
        run_included_categories: Optional[List[str]] = None,
    ) -> GddNotionSyncResult:
        started = datetime.now(timezone.utc).isoformat()
        write_started_status(self._status_path, started)
        token = self._store.read_token()
        if not token:
            res = GddNotionSyncResult(
                success=False,
                message="Sync Notion échouée — token non configuré",
            )
            write_finished_status(self._status_path, started, res)
            self.progress.clear()
            return res

        self.progress.reset_requests()

        policy = SyncBackoffPolicy()

        async def _do() -> GddNotionSyncResult:
            return await self._sync_body(
                token,
                force_full=force_full,
                mirror_rebuild=mirror_rebuild,
                request_id=request_id,
                retry_policy=policy,
                resume=resume,
                fresh=fresh,
                run_scope_category_files=run_scope_category_files,
                apply_staging_despite_errors=apply_staging_despite_errors,
                run_included_categories=run_included_categories,
            )

        result = GddNotionSyncResult(success=False, message="")
        try:
            result = await run_with_retries(
                _do,
                policy=policy,
                max_attempts=5,
                is_transient=is_transient_notion_http_error,
            )
        except GddNotionSyncUserCancelled:
            if force_full:
                abandon_checkpoint_on_disk(
                    self._workspace.gdd_root, self._workspace.checkpoint_dir
                )
            result = GddNotionSyncResult(
                success=False,
                message="Synchronisation annulée.",
            )
        except (NotionTokenRefusedError, *SYNC_RECOVERABLE_ERRORS) as exc:
            msg = redact_notion_token_from_text(str(exc))
            result = GddNotionSyncResult(
                success=False,
                message=f"Sync Notion échouée — {msg}",
            )
        except Exception as exc:
            logger.exception("Sync GDD Notion: erreur inattendue après retries")
            msg = redact_notion_token_from_text(str(exc))
            result = GddNotionSyncResult(
                success=False,
                message=f"Sync Notion échouée — {msg}",
            )
        finally:
            self.progress.clear()
        write_finished_status(self._status_path, started, result)
        return result

    async def _sync_body(
        self,
        token: str,
        *,
        force_full: bool,
        mirror_rebuild: bool,
        request_id: Optional[str],
        retry_policy: SyncBackoffPolicy,
        resume: bool = False,
        fresh: bool = False,
        run_scope_category_files: Optional[Tuple[str, ...]] = None,
        apply_staging_despite_errors: bool = False,
        run_included_categories: Optional[List[str]] = None,
    ) -> GddNotionSyncResult:
        """Enchaîne les phases d'un run : périmètre, préparation, sources, promotion."""
        scope, abort = resolve_run_scope(
            self._store.load_settings(),
            request_id=request_id,
            run_scope_category_files=run_scope_category_files,
            run_included_categories=run_included_categories,
        )
        if abort is not None:
            return abort
        assert scope is not None

        if apply_staging_despite_errors:
            return await asyncio.to_thread(
                apply_pending_staging,
                self._workspace,
                self.progress,
                scope,
                force_full=force_full,
                run_scope_category_files=run_scope_category_files,
                resume=resume,
                fresh=fresh,
                request_id=request_id,
            )

        if mirror_rebuild:
            logger.debug(
                "Paramètre mirror_rebuild déprécié : ignoré (sync complète = miroir automatique)."
            )

        # Le client est créé avant la préparation du staging : une factory qui échoue
        # ne doit pas laisser derrière elle une archive et un dossier de staging.
        client = self._client_factory(token)

        state, abort = prepare_sync_run(
            self._workspace,
            self.progress,
            scope,
            force_full=force_full,
            resume=resume,
            fresh=fresh,
            request_id=request_id,
        )
        if abort is not None:
            return abort
        assert state is not None

        self.progress.update(
            active=True,
            started_at=datetime.now(timezone.utc).isoformat(),
            force_full=force_full,
            mirror_rebuild=state.mirror_ok,
            phase="running",
            sources_total=len(scope.eligible),
            sources_completed=0,
            current_source_index=0,
            current_category_file="",
            pages_total_known=0,
            pages_processed=0,
            pages_in_current_source=0,
            current_page_in_source=0,
            current_page_id_short="",
            message="Synchronisation en cours…",
            paused=False,
        )

        try:
            for i, source in enumerate(scope.eligible, start=1):
                await sync_one_source(
                    client,
                    self._workspace,
                    self.progress,
                    index=i,
                    source=source,
                    scope=scope,
                    state=state,
                    force_full=force_full,
                    retry_policy=retry_policy,
                    request_id=request_id,
                )
        except Exception:
            if not state.mirror_ok and state.updated:
                # Les bases déjà terminées sont écrites dans le GDD servi : il faut les voir.
                await asyncio.to_thread(self._workspace.refresh_gdd_context)
            raise

        if state.mirror_ok:
            # Dernier moment où l'annulation laisse le GDD servi intact : la promotion va au bout.
            await self.progress.cooperative_point()

        self.progress.update(
            phase="finalizing",
            message="Finalisation (cache GDD, manifeste)…",
            sources_completed=len(scope.eligible),
        )

        return await asyncio.to_thread(
            promote_and_finalize,
            self._workspace,
            self.progress,
            scope,
            state,
            force_full=force_full,
            request_id=request_id,
        )

    def build_notebooklm_export_zip(
        self,
        *,
        max_files: int = 64,
        export_scope: str = "disk",
        relation_index: "Optional[Dict[str, str]]" = None,
    ) -> bytes:
        """Assemble un ZIP Markdown (NotebookLM) depuis le GDD local et la config sync.

        Args:
            max_files: Nombre maximal de fichiers dans l’archive (1–128), README inclus.
            export_scope: ``disk`` = tout JSON local des sources ; ``sync`` = filtre
                ``included_categories`` persisté.

        Returns:
            Contenu binaire du fichier ZIP.

        Raises:
            ValueError: Si ``max_files`` est hors bornes ou ``export_scope`` invalide.
        """
        from services.gdd_notebooklm_export import ExportScope, build_gdd_notebooklm_zip_bytes

        if max_files < 1 or max_files > 128:
            raise ValueError("max_files doit être entre 1 et 128")
        scope: ExportScope = "sync" if export_scope == "sync" else "disk"
        settings = self._store.load_settings()
        project_root = self._workspace.gdd_root.resolve().parent.parent
        return build_gdd_notebooklm_zip_bytes(
            gdd_root=self._workspace.gdd_root,
            project_root=project_root,
            settings=settings,
            max_files=max_files,
            export_scope=scope,
            relation_index=relation_index,
        )
