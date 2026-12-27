"""Jobs de lot par emplacement d'une scène (story 20.12 lot A).

Même magasin persisté que les lots FR87/FR88 (``InMemoryBatchJobManager``) : un job actif
au redémarrage devient ``interrupted``. Un résultat par emplacement (clé ``parent|réponse|issue``)
est écrit dans ``items`` dès qu'il arrive ; la reprise ne garde que les ``ok``. Abandonner est
terminal : un lot abandonné ne se reprend plus et ne bloque plus son dialogue.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from api.services.in_memory_batch_job_manager import ACTIVE_STATUSES, InMemoryBatchJobManager

# Résultats gardés une semaine : ils attendent la réouverture de la scène (le front les pose).
SCENE_LOT_TTL_SECONDS = 7 * 24 * 3600

# Un lot qui n'est ni terminé ni abandonné reste celui de son dialogue (reprendre ou abandonner).
BLOCKING_STATUSES = ("queued", "running", "interrupted", "cancelled", "error")


class SceneLotJobManager(InMemoryBatchJobManager):
    """Lots par emplacement, persistés quand ``storage_path`` est fourni."""

    def __init__(self, ttl_seconds: int = SCENE_LOT_TTL_SECONDS, **kwargs: Any) -> None:
        """Initialise le magasin (TTL d'une semaine par défaut)."""
        super().__init__(ttl_seconds=ttl_seconds, **kwargs)

    def create_job(
        self,
        *,
        dialogue_id: str,
        owner_username: str,
        slots: List[Dict[str, Any]],
        model_id: Optional[str],
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        estimated_cost_eur: float = 0.0,
    ) -> str:
        """Crée un lot ``queued`` sur ces emplacements et retourne son identifiant.

        Les totaux estimés au lancement sont gardés : le tiroir affiche la dépense « SUR »
        l'estimation, après rechargement comme pendant le lot.
        """
        job_id = self._new_job_id()
        keys = [str(slot["key"]) for slot in slots]
        self._register(
            job_id,
            {
                "dialogue_id": dialogue_id,
                "owner_username": owner_username,
                "slots": list(slots),
                "item_ids": keys,
                "total": len(keys),
                "detail": "",
                "model_id": model_id,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "estimated_cost_eur": estimated_cost_eur,
            },
        )
        return job_id

    def find_for_dialogue(
        self, dialogue_id: str, owner_username: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """Lot du dialogue : le bloquant s'il existe, sinon le plus récent (hors abandonnés).

        Args:
            dialogue_id: Dialogue de la scène.
            owner_username: Ne regarde que les lots de ce propriétaire (``None`` : tous).
        """
        candidates: List[Dict[str, Any]] = []
        for job_id in list(self._jobs):
            job = self.get_job(job_id)
            if job is None or job.get("dialogue_id") != dialogue_id:
                continue
            if job.get("status") == "abandoned":
                continue
            if owner_username is not None and job.get("owner_username") != owner_username:
                continue
            candidates.append(job)
        if not candidates:
            return None
        blocking = [job for job in candidates if job.get("status") in BLOCKING_STATUSES]
        pool = blocking or candidates
        return max(pool, key=lambda job: str(job.get("created_at") or ""))

    def is_writing(self, dialogue_id: str) -> bool:
        """Vrai si un lot écrit en ce moment dans ce dialogue, quel que soit son auteur."""
        jobs = [self.get_job(job_id) for job_id in list(self._jobs)]
        return any(
            job.get("status") in ACTIVE_STATUSES or self.has_live_task(str(job["job_id"]))
            for job in jobs
            if job is not None and job.get("dialogue_id") == dialogue_id
        )

    def set_progress(self, job_id: str, current: int, detail: str = "") -> None:
        """Met à jour la progression ; passe le job en ``running``."""
        with self._lock:
            job = self._jobs.get(job_id)
            if job:
                job["current"] = current
                job["detail"] = detail
                # Interrompu ou abandonné pendant l'appel en cours : le statut reste celui demandé.
                if job.get("status") in ("queued", "running"):
                    self._mark_running(job)

    def record_item(self, job_id: str, item_id: str, item: Dict[str, Any]) -> None:
        """Résultat d'un emplacement, persisté aussitôt ; repousse l'échéance du job."""
        with self._lock:
            job = self._jobs.get(job_id)
            if job:
                job["expires_at"] = self._expires_at()
        super().record_item(job_id, item_id, item)

    def prepare_resume(self, job_id: str, item_ids: list[str]) -> None:
        """Reprise : ne garde que les résultats ``ok`` ; la progression repart d'eux.

        Un échec effacé a été facturé : sa dépense reste au lot (``retried_cost_usd``,
        ``retried_tokens``), sinon le tiroir annoncerait moins que le suivi d'usage.
        """
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return
            items = {key: item for key, item in (job.get("items") or {}).items() if isinstance(item, dict)}
            kept = {key: item for key, item in items.items() if item.get("status") == "ok"}
            erased = [item for key, item in items.items() if key not in kept]
            job["retried_cost_usd"] = job.get("retried_cost_usd", 0.0) + sum(i.get("cost_usd", 0.0) for i in erased)
            job["retried_tokens"] = job.get("retried_tokens", 0) + sum(i.get("spent_tokens", 0) for i in erased)
            job["items"] = kept
            super().prepare_resume(job_id, list(job.get("item_ids") or item_ids))
            job["current"] = len(kept)

    def mark_applied(self, job_id: str, keys: List[str]) -> int:
        """Note les résultats que le front a traités (posés, déjà là, ou cible partie).

        Un résultat noté n'est plus jamais reposé, même après un rechargement : une réplique
        rejetée ou annulée par l'auteur ne revient pas.

        Args:
            job_id: Lot.
            keys: Clés d'emplacement traitées.

        Returns:
            Nombre de résultats nouvellement notés.
        """
        marked = 0
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return 0
            items = job.get("items") or {}
            for key in keys:
                item = items.get(key)
                if isinstance(item, dict) and not item.get("applied"):
                    item["applied"] = True
                    marked += 1
            if marked:
                self._persist()
        return marked

    def abandon(self, job_id: str) -> bool:
        """Statut terminal : le job s'arrête après l'emplacement en cours et ne se reprend plus."""
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return False
            job["cancelled"] = True
            job["status"] = "abandoned"
            job["abandoned_at"] = datetime.now().astimezone().isoformat()
            job["stopped_at"] = job.get("stopped_at") or job["abandoned_at"]
            self._persist()
        return True

    def complete(
        self,
        job_id: str,
        *,
        status: Any,
        report: Optional[dict[str, Any]] = None,
        error: Optional[str] = None,
    ) -> None:
        """Finalise un job ; un lot abandonné garde son statut."""
        with self._lock:
            job = self._jobs.get(job_id)
            if job and job.get("status") == "abandoned":
                return
            super().complete(job_id, status=status, report=report, error=error)
