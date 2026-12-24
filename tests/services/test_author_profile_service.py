"""Stockage des profils d'auteur : ni écriture ratée ni écritures croisées ne perdent un texte."""
from __future__ import annotations

import os
import threading
from pathlib import Path

import pytest

from api.schemas.author_profile import AuthorProfile
from services.author_profile_service import AuthorProfileService


@pytest.fixture
def service(tmp_path: Path) -> AuthorProfileService:
    """Service réel sur dossier temporaire."""
    return AuthorProfileService(profiles_dir=tmp_path / "author_profiles")


def test_failed_write_keeps_the_previous_profile(
    service: AuthorProfileService, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Une mise à jour qui échoue à l'écriture laisse le profil d'avant, entier."""
    profile = service.create_profile({"name": "Voix sombre", "content": "Phrases courtes."})

    def _disk_full(_source: Path, _target: Path) -> None:
        raise OSError("disque plein")

    monkeypatch.setattr(os, "replace", _disk_full)

    with pytest.raises(OSError, match="disque plein"):
        service.update_profile(profile.id, {"content": "Texte perdu."})

    assert service.get_profile(profile.id).content == "Phrases courtes."


def test_two_updates_at_once_keep_both_fields(
    service: AuthorProfileService, monkeypatch: pytest.MonkeyPatch
) -> None:
    """L'éditeur envoie le nom et le texte séparément ; les routes tournent en parallèle."""
    profile = service.create_profile({"name": "Voix sombre", "content": "Phrases courtes."})
    first_is_saving = threading.Event()
    real_save = service._save

    def _slow_first_save(updated: AuthorProfile) -> None:
        if not first_is_saving.is_set():
            first_is_saving.set()
            second.start()
            # Sans verrou, la seconde écriture lit l'ancien profil pendant cette attente.
            second.join(timeout=0.3)
        real_save(updated)

    second = threading.Thread(
        target=service.update_profile, args=(profile.id, {"content": "Nouveau texte."})
    )
    monkeypatch.setattr(service, "_save", _slow_first_save)

    service.update_profile(profile.id, {"name": "Voix claire"})
    second.join()

    stored = service.get_profile(profile.id)
    assert (stored.name, stored.content) == ("Voix claire", "Nouveau texte.")
