"""Clés de propriété des jobs et des templates."""

from services.job_ownership import job_owner_key, template_owner_key


def test_writer_uses_username() -> None:
    """Un writer est identifié par son username."""
    assert job_owner_key({"username": "alice", "id": "1", "role": "writer"}) == "alice"


def test_template_owner_key_uses_user_id_for_writers() -> None:
    """Les templates persistés sont keyed par users.id, pas le username."""
    assert (
        template_owner_key({"username": "alice", "id": "uuid-1", "role": "writer"})
        == "uuid-1"
    )
