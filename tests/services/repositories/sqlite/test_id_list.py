"""Requêtes sur une liste d'identifiants plus longue que la limite de paramètres SQLite."""

from __future__ import annotations

from services.repositories.sqlite.ai_conversations_repository import AIConversationsRepository
from services.repositories.sqlite.connection import DatabaseConnection

#: SQLite refuse au-delà de 32 766 paramètres.
MANY = [f"id-{index}" for index in range(33_000)]


def test_counts_by_id_accept_a_library_of_any_size(
    isolated_app_database: DatabaseConnection,
) -> None:
    """Compter les messages d'une très grande liste ne dépend d'aucune limite."""
    counts = AIConversationsRepository(isolated_app_database).message_counts(MANY)
    assert counts == dict.fromkeys(MANY, 0)


def test_counts_of_nothing(isolated_app_database: DatabaseConnection) -> None:
    """Une liste vide est une question valide."""
    assert AIConversationsRepository(isolated_app_database).message_counts([]) == {}
