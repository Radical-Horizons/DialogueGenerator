"""Données d'auteur sur le vrai disque et la vraie base, pour les tests de sauvegarde."""

from __future__ import annotations


import bcrypt

from services.author_data_backup import AuthorData
from services.repositories.sqlite.connection import DatabaseConnection

PASSWORD = "ancien-mot-de-passe"
#: Ce qu'aucune copie sortie du serveur ne doit contenir, en octets.
EMAIL = "lea@studio.example"
USERNAME = "lea-des-forges"

FILES = {
    "config/llm_config.local.json": b'{"default_model": "gpt-6-luna"}',
    "data/gdd_notion_sync/settings.local.json": b'{"auto_sync_enabled": true}',
    "data/context-rules/rules.json": b'{"rules": []}',
    "data/templates/custom/0b7d.json": b'{"name": "Marchand"}',
    "data/templates/custom/.convergence-presets": b"",
    "data/templates/versions/0b7d/20261224T030000.json": b"{}",
    "data/author_profiles/9c1e.json": b'{"name": "Sobre"}',
    "data/gdd_images/3e13e12e934c4a7888507439b7d1dc60/cover.webp": b"RIFF\x00\xffWEBP",
    "data/gdd_images/3e13e12e934c4a7888507439b7d1dc60/meta.json": b'{"version": "a1"}',
}


def write_author_files(data: AuthorData, files: dict[str, bytes] | None = None) -> None:
    """Pose les fichiers d'auteur, et ce qu'aucune archive ne doit prendre."""
    aside = {
        "data/gdd_notion_sync/notion_token.secret": b"secret_notion",
        "data/templates/custom/.gitkeep": b"",
        "data/author_profiles/9c1e.json.ab12.tmp": b"{",
        ".env": b"JWT_SECRET_KEY=secret",
    }
    for relative, content in {**(FILES if files is None else files), **aside}.items():
        path = data.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)


def fill_database(database: DatabaseConnection) -> str:
    """Compte de Léa complet, une conversation payée, une collection, un journal ; rend l'empreinte."""
    hashed = bcrypt.hashpw(PASSWORD.encode(), bcrypt.gensalt(4)).decode()
    now = "2026-12-20T10:00:00Z"
    with database.transaction() as connection:
        connection.execute(
            "UPDATE users SET username = ?, email = ?, hashed_password = ? WHERE id = 'lea-1'",
            (USERNAME, EMAIL, hashed),
        )
        connection.execute(
            """
            INSERT INTO ai_conversations(id, owner_id, subject_kind, subject_key, subject_json,
                title, model_name, seed_json, created_at, updated_at)
            VALUES ('conv-1', 'lea-1', 'scene', 'forgeron', '{}', 'La forge', 'm', '{}', ?, ?)
            """,
            (now, now),
        )
        connection.execute(
            """
            INSERT INTO ai_conversation_messages(id, conversation_id, position, role, content, created_at)
            VALUES ('msg-1', 'conv-1', 0, 'assistant', 'Réponse payée', ?)
            """,
            (now,),
        )
        connection.execute(
            """
            INSERT INTO collections(id, name, owner_id, created_at, updated_at)
            VALUES ('col-1', 'Acte 1', 'lea-1', ?, ?)
            """,
            (now, now),
        )
        connection.execute(
            """
            INSERT INTO audit_logs(id, created_at, actor_user_id, actor_username, action,
                target_type, target_id)
            VALUES ('audit-1', ?, 'lea-1', ?, 'user.created', 'user', 'lea-1')
            """,
            (now, USERNAME),
        )
    return hashed
