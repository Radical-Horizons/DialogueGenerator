"""Repository SQLite des réglages communs à toute l'équipe."""

from __future__ import annotations

from datetime import datetime, timezone
import json

from services.repositories.sqlite.connection import DatabaseConnection

_MONTHLY_QUOTA_KEY = "monthly_llm_quota_eur"


class TeamSettingsRepository:
    """Lit et écrit les réglages communs, un par ligne de ``team_settings``."""

    def __init__(self, database: DatabaseConnection) -> None:
        """Initialise le repository avec la connexion injectée."""
        self._database = database

    def get_monthly_quota(self) -> float | None:
        """Quota mensuel (euros) des comptes sans quota propre, ``None`` s'il n'a jamais été réglé."""
        stored = self._database.execute_scalar(
            "SELECT value FROM team_settings WHERE key = ?", (_MONTHLY_QUOTA_KEY,)
        )
        return None if stored is None else float(json.loads(stored))

    def set_monthly_quota(self, quota: float) -> None:
        """Enregistre le quota mensuel (euros) des comptes sans quota propre ; 0 : aucun plafond."""
        self._database.execute(
            """
            INSERT INTO team_settings (key, value, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            """,
            (_MONTHLY_QUOTA_KEY, json.dumps(quota), datetime.now(timezone.utc).isoformat()),
        )
