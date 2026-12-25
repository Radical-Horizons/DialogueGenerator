"""Repository SQLite des compteurs d'usage perso (suggestions 6.9)."""

from __future__ import annotations

from services.repositories.sqlite.connection import DatabaseConnection


class TemplateSuggestionUsageRepository:
    """Lit ``template_suggestion_usage`` et ``template_suggestion_context_usage``."""

    def __init__(self, database: DatabaseConnection) -> None:
        """Initialise le repository avec une connexion injectée."""
        self._database = database

    def list_context_for_user(
        self, user_id: str, context_key: str
    ) -> dict[tuple[str, str], int]:
        """Mappe ``(source, candidate_id)`` → usage dans ce scénario."""
        rows = self._database.execute_fetchall(
            """
            SELECT source, candidate_id, use_count
            FROM template_suggestion_context_usage
            WHERE user_id = ? AND context_key = ?
            """,
            (user_id, context_key),
        )
        return {(str(row[0]), str(row[1])): int(row[2]) for row in rows}

    def list_for_user(self, user_id: str) -> dict[tuple[str, str], int]:
        """Mappe ``(source, candidate_id)`` → ``use_count`` pour l'acteur."""
        rows = self._database.execute_fetchall(
            """
            SELECT source, candidate_id, use_count
            FROM template_suggestion_usage
            WHERE user_id = ?
            """,
            (user_id,),
        )
        return {(str(row[0]), str(row[1])): int(row[2]) for row in rows}
