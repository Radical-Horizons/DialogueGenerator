"""État en mémoire des générations de réplique en cours (suite ou ouverture d'une scène).

Les jobs vivent dans la mémoire du processus : avec plusieurs workers, le POST de création et le
GET SSE peuvent atterrir sur des processus différents, et le job y est introuvable. En production,
un seul worker pour l'API.
"""
import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, AsyncIterator, Dict, List, Literal, Optional, Tuple

logger = logging.getLogger(__name__)

TERMINAL_STATUSES = ("completed", "error", "cancelled")
TERMINAL_EVENT_TYPES = ("complete", "error", "cancelled")
CLEANUP_INTERVAL_SECONDS = 300


class GenerationJobManager:
    """Jobs de génération en mémoire : journal rejouable, annulation, durée de vie bornée."""

    def __init__(self, ttl_seconds: int = 3600):
        """
        Args:
            ttl_seconds: Durée de vie d'un job en secondes (1 h par défaut).
        """
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._tasks: Dict[str, asyncio.Task] = {}
        self._ttl_seconds = ttl_seconds
        self._cleanup_task: Optional[asyncio.Task] = None

    def create_job(self, owner_username: str) -> str:
        """Crée un job, que l'appelant lance aussitôt.

        Args:
            owner_username: Clé stable du créateur (``job_owner_key``).

        Returns:
            Identifiant du job.
        """
        job_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc)
        self._jobs[job_id] = {
            "job_id": job_id,
            "status": "running",
            "owner_username": owner_username,
            "events": [],
            "events_signal": None,
            "created_at": now,
            "expires_at": now + timedelta(seconds=self._ttl_seconds),
        }
        logger.info("Job %s créé", job_id, extra={"job_id": job_id})
        return job_id

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        """Job encore en mémoire, ou ``None``."""
        job = self._jobs.get(job_id)
        if job and self._is_expired(job):
            self._remove_job(job_id)
            return None
        return job

    def update_status(self, job_id: str, status: Literal["completed", "error"]) -> None:
        """Clôt un job qui s'est terminé de lui-même, son événement final déjà au journal."""
        job = self._jobs.get(job_id)
        if not job:
            logger.warning("Statut d'un job inconnu ignoré : %s", job_id)
            return
        job["status"] = status
        self._wake_followers(job)
        logger.info("Job %s : %s", job_id, status, extra={"job_id": job_id, "status": status})

    def append_event(self, job_id: str, payload: Dict[str, Any]) -> None:
        """Ajoute un événement SSE au journal du job et réveille les flux qui le suivent.

        Le journal est ce qui découple la génération de la connexion : un client qui
        recharge la page rejoue le journal puis suit la suite, sans relancer l'appel LLM.

        Args:
            job_id: Identifiant du job.
            payload: Événement sérialisable JSON (``{"type": ..., ...}``).
        """
        job = self._jobs.get(job_id)
        if not job:
            logger.warning("Événement d'un job inconnu ignoré : %s", job_id)
            return
        events = job["events"]
        if events and events[-1]["type"] in TERMINAL_EVENT_TYPES:
            logger.debug(
                "Événement ignoré, journal clos", extra={"job_id": job_id, "type": payload.get("type")}
            )
            return
        events.append(payload)
        self._wake_followers(job)

    @staticmethod
    def _wake_followers(job: Dict[str, Any]) -> None:
        """Réveille les flux en attente d'un nouvel événement ou d'un changement de statut."""
        signal = job["events_signal"]
        job["events_signal"] = None
        if signal is not None:
            signal.set()

    async def follow_events(
        self,
        job_id: str,
        start_index: int = 0,
        idle_timeout: Optional[float] = None,
    ) -> AsyncIterator[Optional[Tuple[int, Dict[str, Any]]]]:
        """Rejoue le journal d'un job à partir de ``start_index`` puis suit les nouveaux événements.

        S'arrête quand le job est terminal et que tout le journal a été livré. Se
        désabonner (client parti) n'a aucun effet sur la génération elle-même.

        Args:
            job_id: Identifiant du job.
            start_index: Premier index à livrer (``Last-Event-ID`` + 1 à la reconnexion).
            idle_timeout: Si fourni, ``None`` est produit après ce délai sans événement,
                pour que le flux émette un battement de cœur.

        Yields:
            Couples ``(index, événement)``, ou ``None`` après ``idle_timeout`` d'inactivité.
        """
        index = max(0, start_index)
        while True:
            job = self._jobs.get(job_id)
            if job is None:
                return
            events: List[Dict[str, Any]] = job["events"]
            while index < len(events):
                yield index, events[index]
                index += 1
            if job["status"] in TERMINAL_STATUSES:
                return
            signal = job["events_signal"]
            if signal is None:
                signal = job["events_signal"] = asyncio.Event()
            try:
                await asyncio.wait_for(signal.wait(), timeout=idle_timeout)
            except asyncio.TimeoutError:
                yield None

    def cancel_job(self, job_id: str, cancelled_payload: Dict[str, Any]) -> bool:
        """Interrompt un job à la demande de l'auteur.

        Args:
            job_id: Identifiant du job.
            cancelled_payload: Dernier événement du journal : brouillon et coût engagé au
                moment de l'interruption.

        Returns:
            Faux si le job est inconnu ou déjà terminé.
        """
        job = self._jobs.get(job_id)
        if not job:
            logger.warning("Annulation d'un job inconnu ignorée : %s", job_id)
            return False
        if job["status"] in TERMINAL_STATUSES:
            logger.info("Job %s déjà terminé, rien à annuler", job_id)
            return False

        job["status"] = "cancelled"
        self.append_event(job_id, cancelled_payload)
        task = self._tasks.get(job_id)
        if task and not task.done():
            task.cancel()

        now = datetime.now(timezone.utc)
        duration_seconds = (now - job["created_at"]).total_seconds()
        logger.info(
            f"Génération annulée par utilisateur - job_id: {job_id}, durée: {duration_seconds:.2f}s, "
            f"timestamp: {now.isoformat()}",
            extra={
                "job_id": job_id,
                "duration_seconds": duration_seconds,
                "timestamp": now.isoformat(),
                "status": "cancelled",
            },
        )
        return True

    def is_cancelled(self, job_id: str) -> bool:
        """Vrai si l'auteur a interrompu ce job."""
        job = self._jobs.get(job_id)
        return bool(job and job["status"] == "cancelled")

    def register_task(self, job_id: str, task: asyncio.Task) -> None:
        """Garde la tâche de génération, pour pouvoir l'annuler."""
        self._tasks[job_id] = task

    def unregister_task(self, job_id: str) -> None:
        """Oublie la tâche de génération, une fois finie."""
        self._tasks.pop(job_id, None)

    def live_task_count(self) -> int:
        """Nombre de générations qui tournent : un job jamais suivi reste en file sans rien coûter."""
        return sum(not task.done() for task in self._tasks.values())

    def get_task(self, job_id: str) -> Optional[asyncio.Task]:
        """Tâche de génération du job, si elle tourne encore."""
        return self._tasks.get(job_id)

    @staticmethod
    def _is_expired(job: Dict[str, Any]) -> bool:
        return datetime.now(timezone.utc) > job["expires_at"]

    def _remove_job(self, job_id: str) -> None:
        self._jobs.pop(job_id, None)
        self._tasks.pop(job_id, None)

    async def start_cleanup_task(self) -> None:
        """Démarre le nettoyage périodique des jobs expirés."""
        if self._cleanup_task is not None:
            logger.warning("Nettoyage des jobs déjà démarré")
            return
        self._cleanup_task = asyncio.create_task(self._cleanup_loop())

    async def stop_cleanup_task(self) -> None:
        """Arrête le nettoyage périodique."""
        if self._cleanup_task is not None:
            self._cleanup_task.cancel()
            try:
                await self._cleanup_task
            except asyncio.CancelledError:
                pass
            self._cleanup_task = None

    async def _cleanup_loop(self) -> None:
        while True:
            await asyncio.sleep(CLEANUP_INTERVAL_SECONDS)
            self._cleanup_expired_jobs()

    def _cleanup_expired_jobs(self) -> None:
        expired = [job_id for job_id, job in self._jobs.items() if self._is_expired(job)]
        for job_id in expired:
            self._remove_job(job_id)
        if expired:
            logger.info("%d job(s) expiré(s) retiré(s)", len(expired))


_job_manager: Optional[GenerationJobManager] = None


def get_job_manager() -> GenerationJobManager:
    """Gestionnaire unique des générations de réplique du processus."""
    global _job_manager
    if _job_manager is None:
        _job_manager = GenerationJobManager()
    return _job_manager
