"""Schémas des sauvegardes (story 10.3, R4)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class SceneArchiveItem(BaseModel):
    """Une archive du serveur."""

    id: str
    created_at: datetime
    size_bytes: int
    readable: bool = Field(..., description="Faux : archive abîmée, qui reste sur le serveur.")
    scene_count: int | None = Field(None, description="Absent si l'archive est illisible.")
    unreadable_scene_count: int = Field(
        0, description="Scènes archivées telles quelles alors que leur JSON était illisible."
    )
    has_author_data: bool = Field(
        ..., description="Faux : archive des scènes seules, sans comptes, templates ni images."
    )
    kept_as: Literal["daily", "monthly"] | None = Field(
        None, description="Règle qui la garde ; absent : déposée à la main ou illisible."
    )


class SceneBackupRemoteStatus(BaseModel):
    """Copie dans le dépôt privé ; jamais d'adresse ni d'identifiant."""

    status: Literal["off", "missing", "pending", "sending", "sent", "failed"] = Field(
        ..., description="« off » : copie jamais réglée ; « missing » : de même, en production."
    )
    at: datetime | None = None
    reason: str | None = None


class SceneBackupsResponse(BaseModel):
    """Contenu de la section Sauvegardes, archives de la plus récente à la plus ancienne."""

    archives: list[SceneArchiveItem]
    late: bool = Field(..., description="Vrai s'il faut alerter l'auteur.")
    late_days: int | None = Field(None, description="Âge en jours ; absent sans archive lisible.")
    failure: str | None = Field(None, description="Raison du dernier échec, s'il n'est pas réparé.")
    running: bool
    remote: SceneBackupRemoteStatus


class ArchivedSceneItem(BaseModel):
    """Une scène d'une archive."""

    document_id: str
    title: str
    reply_count: int
    version_count: int
    readable: bool
    updated_at: datetime
    on_server: bool


class ArchivedScenesResponse(BaseModel):
    """Scènes d'une archive, par titre."""

    scenes: list[ArchivedSceneItem]


class SceneRecoveryResponse(BaseModel):
    """Ce que la récupération a fait."""

    outcome: Literal["recreated", "version_added"]
    version_name: str = Field(..., description="« Sauvegarde du 24 décembre 2026 ».")
    owner_kept: bool = Field(
        ...,
        description=(
            "Faux : propriétaire inconnu du serveur (compte disparu, ou scène archivée sans "
            "propriétaire) ; la scène va à celui qui récupère."
        ),
    )
    can_open: bool
