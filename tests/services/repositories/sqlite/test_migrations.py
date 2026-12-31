"""Tests comportementaux du runner de migrations SQLite."""

import os
import shutil
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient

import pytest

from api.main import app
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.migrations import runner as migrations_runner
from services.repositories.sqlite.team_settings_repository import TeamSettingsRepository

EXPECTED_MIGRATION_VERSIONS = [
    ("001",),
    ("002",),
    ("003",),
    ("004",),
    ("005",),
    ("006",),
    ("007",),
    ("008",),
    ("009",),
    ("010",),
    ("011",),
    ("012",),
    ("013",),
    ("014",),
    ("015",),
    ("016",),
    ("017",),
    ("018",),
    ("019",),
    ("020",),
]


def test_expected_versions_match_migration_files_on_disk() -> None:
    """Given les .sql du dépôt, when on les liste, then la constante les couvre toutes.

    Garde anti-dérive : ``EXPECTED_MIGRATION_VERSIONS`` est maintenue à la main.
    La migration 011 a été livrée sans y être ajoutée, ce qui n'a échoué que dans
    le test de lifespan — loin de la cause. Ici l'échec nomme le fichier oublié.
    """
    directory = Path(migrations_runner.__file__).parent
    on_disk = sorted(
        migrations_runner.MigrationRunner._version_from_path(path)
        for path in directory.glob("*.sql")
        if migrations_runner._MIGRATION_PATTERN.match(path.name)
    )
    assert on_disk == [version for (version,) in EXPECTED_MIGRATION_VERSIONS]


def test_lifespan_creates_and_reuses_application_database(tmp_path: Path) -> None:
    """Le lifespan crée le schéma initial puis le réutilise au second démarrage."""
    database_path = tmp_path / "app.db"
    environment = {
        "APP_DATABASE": str(database_path),
        "SKIP_STARTUP_CONTEXT_VALIDATION": "true",
        "SKIP_STARTUP_LOG_CLEANUP": "true",
    }

    original_environment = os.environ.copy()
    os.environ.update(environment)
    try:
        with TestClient(app):
            assert database_path.exists()
            with sqlite3.connect(database_path) as connection:
                tables = {
                    row[0]
                    for row in connection.execute(
                        "SELECT name FROM sqlite_master WHERE type = 'table'"
                    )
                }
                migration_versions = connection.execute(
                    "SELECT version FROM schema_migrations ORDER BY version"
                ).fetchall()
                dialogue_foreign_keys = {
                    (row[3], row[2], row[4], row[6])
                    for row in connection.execute(
                        "PRAGMA foreign_key_list(dialogues_index)"
                    )
                }

            assert {
                "schema_migrations",
                "users",
                "user_settings",
                "dialogues_index",
                "dialogue_shares",
                "audit_logs",
                "collections",
                "collection_dialogues",
                "dialogues_search_meta",
                "dialogues_search_fts",
                "ai_conversations",
                "ai_conversation_messages",
            } <= tables
            assert migration_versions == EXPECTED_MIGRATION_VERSIONS
            assert dialogue_foreign_keys == {
                ("owner_id", "users", "id", "SET NULL"),
                ("last_modified_by", "users", "id", "SET NULL"),
            }

        with TestClient(app):
            with sqlite3.connect(database_path) as connection:
                for version, in EXPECTED_MIGRATION_VERSIONS:
                    assert connection.execute(
                        "SELECT COUNT(*) FROM schema_migrations WHERE version = ?",
                        (version,),
                    ).fetchone() == (1,)
    finally:
        os.environ.clear()
        os.environ.update(original_environment)


def _database_before(tmp_path: Path, version: int) -> DatabaseConnection:
    """Base arrêtée juste avant une migration."""
    previous = tmp_path / f"before_{version:03d}"
    previous.mkdir()
    for path in Path(migrations_runner.__file__).parent.glob("*.sql"):
        if int(migrations_runner.MigrationRunner._version_from_path(path)) < version:
            shutil.copy(path, previous)
    database = DatabaseConnection(tmp_path / "app.db")
    migrations_runner.MigrationRunner(database, previous).run_pending()
    return database


def test_token_version_is_zero_for_existing_accounts(tmp_path: Path) -> None:
    """Un compte créé avant la migration 014 garde ses jetons : sa version vaut 0."""
    database = _database_before(tmp_path, 14)
    try:
        database.execute(
            "INSERT INTO users(id, username, role, is_active, created_at, updated_at) "
            "VALUES ('u1', 'ancien', 'writer', 1, 'x', 'x')"
        )
        applied = migrations_runner.MigrationRunner(database).run_pending()

        assert applied[0] == "014"
        assert database.execute_scalar("SELECT token_version FROM users WHERE id = 'u1'") == 0
    finally:
        database.close()


def test_audit_log_already_written_becomes_append_only(tmp_path: Path) -> None:
    """Le journal d'avant la migration 016 reste, et ne se réécrit plus, même à la main."""
    database = _database_before(tmp_path, 16)
    try:
        database.execute(
            "INSERT INTO audit_logs(id, created_at, actor_username, action, target_type, target_id) "
            "VALUES ('a1', 'x', 'lea', 'user.created', 'user', 'u1')"
        )
        migrations_runner.MigrationRunner(database).run_pending()

        for statement in ("DELETE FROM audit_logs", "UPDATE audit_logs SET actor_username = 'nul'"):
            with pytest.raises(sqlite3.IntegrityError, match="audit_logs"):
                database.execute(statement)
        assert database.execute_fetchall("SELECT id, actor_username FROM audit_logs") == [
            ("a1", "lea")
        ]
    finally:
        database.close()


def test_tables_nobody_reads_are_dropped_with_their_rows(tmp_path: Path) -> None:
    """La migration 017 passe sur une base où ces tables ont servi, compte rattaché compris."""
    database = _database_before(tmp_path, 17)
    try:
        database.execute(
            "INSERT INTO users(id, username, role, is_active, created_at, updated_at) "
            "VALUES ('u1', 'admin', 'admin', 1, 'x', 'x')"
        )
        database.execute("INSERT INTO app_settings VALUES ('notion_sync_enabled', 'true', 'u1', 'x')")
        database.execute("INSERT INTO template_suggestion_usage VALUES ('u1', 'custom', 't1', 3)")
        migrations_runner.MigrationRunner(database).run_pending()

        tables = {
            row[0] for row in database.execute_fetchall("SELECT name FROM sqlite_master")
        }
        assert not tables & {
            "app_settings", "template_suggestion_usage", "template_suggestion_context_usage",
        }
        assert database.execute_scalar("SELECT COUNT(*) FROM users") == 1
    finally:
        database.close()


def test_scenes_already_there_start_closed_to_guests(tmp_path: Path) -> None:
    """La migration 018 ferme aux invités toute scène existante, sans toucher au reste."""
    database = _database_before(tmp_path, 18)
    try:
        database.execute(
            "INSERT INTO dialogues_index VALUES ('ancienne', NULL, '/d/ancienne.json', NULL, 'c', 'm')"
        )
        migrations_runner.MigrationRunner(database).run_pending()

        assert database.execute_fetchall(
            "SELECT document_id, created_at, updated_at, guest_visible FROM dialogues_index"
        ) == [("ancienne", "c", "m", 0)]
    finally:
        database.close()


def test_team_quota_in_dollars_becomes_euros(tmp_path: Path) -> None:
    """La migration 020 convertit le quota réglé en dollars, 0 (aucun plafond) compris."""
    for amount, expected in (("50.0", 46.7), ("0", 0.0)):
        folder = tmp_path / amount
        folder.mkdir()
        database = _database_before(folder, 20)
        try:
            database.execute("INSERT INTO team_settings VALUES ('monthly_llm_quota_usd', ?, 'x')", (amount,))
            migrations_runner.MigrationRunner(database).run_pending()

            assert TeamSettingsRepository(database).get_monthly_quota() == expected
            assert database.execute_scalar("SELECT COUNT(*) FROM team_settings") == 1
        finally:
            database.close()


def test_two_servers_creating_the_same_database_both_start(tmp_path: Path) -> None:
    """Un serveur qui a lu la liste des migrations avant qu'un autre les applique ne les rejoue pas.

    Quatre serveurs e2e lancés ensemble sur une base neuve répondaient 503 jusqu'à leur arrêt.
    """
    path = tmp_path / "app.db"

    class OvertakenRunner(migrations_runner.MigrationRunner):
        overtaken = False

        def _apply_migration(self, migration_path: Path, version: str) -> bool:
            if not self.overtaken:
                self.overtaken = True
                other = DatabaseConnection(path)
                migrations_runner.MigrationRunner(other).run_pending()
                other.close()
            return super()._apply_migration(migration_path, version)

    database = DatabaseConnection(path)
    try:
        assert OvertakenRunner(database).run_pending() == []
        assert (
            database.execute_fetchall("SELECT version FROM schema_migrations ORDER BY version")
            == EXPECTED_MIGRATION_VERSIONS
        )
    finally:
        database.close()
