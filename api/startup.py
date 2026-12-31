"""Démarrage et arrêt de l'API, étape par étape.

Trois étapes sont indispensables : configuration de sécurité, base et compte administrateur.
Leur échec arrête le démarrage. Une étape facultative qui échoue part au journal en erreur et
rend ``/health`` ``degraded`` : l'API sert ce qui marche, et le dit.
"""
from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from typing import Any, AsyncIterator, Callable, Iterator, Optional

from fastapi import FastAPI

from api.config.security_config import get_security_config
from api.container import ServiceContainer
from api.services.generation_job_manager import GenerationJobManager, get_job_manager
from api.services.in_memory_batch_job_manager import InMemoryBatchJobManager
from api.utils.log_cleanup import cleanup_on_startup
from api.utils.startup_timing import StartupPhaseTimer, is_startup_timing_enabled
from constants import is_production_environment
from core.context.context_builder import ContextBuilder
from services.context_field_validator import ContextFieldValidator
from services.repositories.sqlite.bootstrap import initialize_database
from services.repositories.sqlite.state import mark_database_error, reset_database_status
from services.scene_backup_scheduler import run_scene_backups
from services.selected_context_service import index_gdd
from services.template_convergence_service import TemplateConvergenceService

logger = logging.getLogger(__name__)

GDD_SYNC_STARTUP_DELAY_SECONDS = 20
GDD_SYNC_RETRY_SECONDS = 3600


def _env_flag(name: str) -> bool:
    """Lit une variable d'environnement oui/non."""
    return os.getenv(name, "").strip().lower() in ("true", "1", "yes", "full")


class ApiLifecycle:
    """Ce qu'un démarrage ouvre, et que son arrêt referme."""

    def __init__(self, app: FastAPI, timer: StartupPhaseTimer) -> None:
        """Prépare un démarrage.

        Args:
            app: Application servie ; ``app.state`` reçoit le container, les étapes en échec et
                les gestionnaires de générations.
            timer: Chronomètre des étapes.
        """
        self._app = app
        self._timer = timer
        self._failures: list[str] = []
        self._container: Optional[ServiceContainer] = None
        self._job_managers: list[GenerationJobManager | InMemoryBatchJobManager] = []
        self._background_tasks: list[asyncio.Task[None]] = []
        app.state.startup_failures = self._failures
        app.state.job_managers = self._job_managers

    async def start(self) -> None:
        """Joue les étapes dans l'ordre ; seule une étape indispensable peut lever."""
        try:
            get_security_config().validate_config()
            self._timer.mark("configuration de sécurité")
            container = self._open_container()
        except Exception:
            logger.critical("L'API ne peut pas démarrer.", exc_info=True)
            raise
        self._container = container
        self._app.state.container = container
        self._timer.mark("base et compte administrateur")

        with self._optional_step("nettoyage des journaux"):
            if not _env_flag("SKIP_STARTUP_LOG_CLEANUP"):
                cleanup_on_startup()
        with self._optional_step("lecture du GDD"):
            # Hors de la boucle : la lecture des fiches est bloquante.
            context_builder = await asyncio.to_thread(container.get_context_builder)
            _report_unknown_context_fields(container, context_builder)
        with self._optional_step("presets et fiches importés en templates"):
            _converge_templates(container)
        with self._optional_step("scènes d'un dossier déplacé"):
            _follow_moved_scenes(container)
        await self._start_job_cleanup(container)
        self._background_tasks = [
            asyncio.create_task(_sync_gdd_periodically(container)),
            asyncio.create_task(run_scene_backups(container.get_scene_backup_service)),
            asyncio.create_task(self._build_search_index(container)),
            asyncio.create_task(self._index_gdd(container)),
        ]

    async def stop(self) -> None:
        """Arrête les tâches de fond puis ferme la base, même après un démarrage incomplet."""
        for task in self._background_tasks:
            task.cancel()
        for manager in self._job_managers:
            await manager.stop_cleanup_task()
        # ``return_exceptions`` : l'échec d'une tâche de fond ne prive pas la base de sa fermeture.
        await asyncio.gather(*self._background_tasks, return_exceptions=True)
        if self._container is not None:
            self._container.close()
        reset_database_status()

    @contextmanager
    def _optional_step(self, name: str) -> Iterator[None]:
        """Entoure une étape dont l'échec se voit sans empêcher de servir."""
        try:
            yield
        except Exception:
            logger.exception("Démarrage incomplet, étape en échec : %s", name)
            self._failures.append(name)
        self._timer.mark(name)

    def _open_container(self) -> ServiceContainer:
        """Ouvre la base et crée le compte administrateur au premier démarrage.

        Une base inutilisable n'arrête pas l'API : ``/health`` répond 503 et les routes métier
        refusent (``DatabaseReadinessMiddleware``).

        Returns:
            Container partagé par toutes les requêtes.
        """
        database_connection = initialize_database()
        container = ServiceContainer(
            database_connection=database_connection,
            database_initialization_failed=database_connection is None,
        )
        if database_connection is None:
            return container
        try:
            container.get_auth_service().seed_admin_if_needed(os.environ.get("ADMIN_PASSWORD"))
        except Exception:
            reason = "Échec critique du seed du compte administrateur."
            mark_database_error(database_connection.database_path, reason)
            logger.critical(reason, exc_info=True)
            container.close()
            raise
        return container

    async def _start_job_cleanup(self, container: ServiceContainer) -> None:
        """Lance la purge des générations finies : jamais relues, elles restaient en mémoire."""
        factories: tuple[Callable[[], GenerationJobManager | InMemoryBatchJobManager], ...] = (
            get_job_manager,
            container.get_batch_validation_job_manager,
            container.get_batch_node_generation_job_manager,
            container.get_scene_lot_job_manager,
            container.get_template_ab_test_job_manager,
        )
        for factory in factories:
            with self._optional_step(f"suivi des générations ({factory.__name__})"):
                manager = factory()
                await manager.start_cleanup_task()
                self._job_managers.append(manager)

    async def _build_search_index(self, container: ServiceContainer) -> None:
        """Construit l'index de recherche des scènes jamais construit ou inachevé."""
        with self._optional_step("index de recherche des scènes"):
            unity_path = container.get_config_service().get_unity_dialogues_path()
            if unity_path:
                await asyncio.to_thread(
                    container.get_dialogue_index_service().rebuild_if_needed, Path(unity_path)
                )

    async def _index_gdd(self, container: ServiceContainer) -> None:
        """Indexe les fiches pour la recherche, avant que l'auteur ouvre le Contexte.

        Une demande arrivée entre-temps attend cette construction ; après un échec, la suivante
        reprend tout.
        """
        with self._optional_step("index de recherche des fiches"):
            if not _env_flag("SKIP_STARTUP_GDD_INDEX"):
                await asyncio.to_thread(
                    lambda: index_gdd(container.get_context_builder(), container.get_gdd_system_pages())
                )


def _report_unknown_context_fields(
    container: ServiceContainer, context_builder: ContextBuilder
) -> None:
    """Signale les champs de ``context_config`` absents du GDD ; ils sont ignorés à la lecture."""
    context_config: dict[str, Any] = container.get_config_service().get_context_config()
    skipped = not is_production_environment() and _env_flag("SKIP_STARTUP_CONTEXT_VALIDATION")
    if skipped or not context_config:
        return
    validator = ContextFieldValidator(context_builder)
    results = validator.validate_all_configs(context_config)
    unknown = sum(len(result.invalid_fields) for result in results.values())
    if not unknown:
        return
    logger.warning(
        "%d champ(s) de context_config absent(s) du GDD, ignoré(s) à la lecture. "
        "Rapport complet : STARTUP_REPORT=full",
        unknown,
    )
    if _env_flag("STARTUP_REPORT"):
        logger.warning("Champs de contexte :\n%s", validator.get_validation_report(context_config))


def _follow_moved_scenes(container: ServiceContainer) -> None:
    """Remet à jour l'index quand le dossier des scènes a changé de place."""
    unity_path = container.get_config_service().get_unity_dialogues_path()
    if not unity_path:
        return
    moved = container.get_dialogues_index_repository().follow_moved_folder(Path(unity_path))
    if moved:
        logger.info("%d scène(s) rattachée(s) au dossier actuel : %s", len(moved), ", ".join(moved))


def _converge_templates(container: ServiceContainer) -> None:
    """Range presets et fiches du catalogue parmi les templates (idempotent)."""
    result = TemplateConvergenceService(
        template_service=container.get_template_service(),
        preset_service=container.get_preset_service(),
    ).converge()
    if result.created:
        logger.info(
            "Convergence : %d preset(s) et %d fiche(s) importés en templates.",
            result.from_presets,
            result.from_catalog,
        )


async def _sync_gdd_periodically(container: ServiceContainer) -> None:
    """Synchronise le GDD depuis Notion quand l'automatisme est activé (FR18, pas de cron)."""
    await asyncio.sleep(GDD_SYNC_STARTUP_DELAY_SECONDS)
    while True:
        delay_seconds = GDD_SYNC_RETRY_SECONDS
        try:
            service = container.get_gdd_notion_sync_service()
            delay_seconds = service.poll_interval_seconds()
            if service.is_auto_sync_enabled():
                await service.run_sync(
                    force_full=False, mirror_rebuild=False, request_id="gdd-notion-scheduler"
                )
        except Exception:
            logger.exception("Synchro périodique du GDD en échec")
        await asyncio.sleep(delay_seconds)


@asynccontextmanager
async def lifespan(app: FastAPI, *, import_started_at: Optional[float] = None) -> AsyncIterator[None]:
    """Cycle de vie de l'application, pour ``FastAPI(lifespan=…)``.

    Args:
        app: Application servie.
        import_started_at: Début du chargement de ``api.main``, pour ``API_STARTUP_TIMING``.

    Yields:
        Une fois l'API prête à servir.
    """
    logger.info("Démarrage de l'API DialogueGenerator...")
    timer = StartupPhaseTimer(
        enabled=is_startup_timing_enabled(), module_import_started_at=import_started_at
    )
    timer.log_time_since_module_start("chargement de api.main")
    lifecycle = ApiLifecycle(app, timer)
    try:
        await lifecycle.start()
        timer.log_report()
        yield
    finally:
        logger.info("Arrêt de l'API DialogueGenerator...")
        await lifecycle.stop()
