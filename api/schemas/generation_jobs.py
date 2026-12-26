"""Schémas des jobs de génération diffusée."""

from typing import Literal

from pydantic import BaseModel, Field


class GenerationJobResponse(BaseModel):
    """Réponse après création d'un job de génération."""

    job_id: str = Field(description="UUID du job créé")
    stream_url: str = Field(description="URL de l'EventSource SSE pour ce job")
    status: Literal["queued", "running"] = "queued"
