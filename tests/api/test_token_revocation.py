"""Révocation des jetons d'un compte par sa version (``users.token_version``).

Régression (décembre 2026) : un refresh token volé fabriquait des access tokens pendant sept
jours, même après que l'auteur avait changé son mot de passe.
"""
from __future__ import annotations

from collections.abc import Mapping

import pytest
from fastapi.testclient import TestClient

from api.main import app
from services.repositories.sqlite.user_repository import UserRecord, UserRepository

AUTH = "/api/v1/auth"
USERNAME = "autrice"
PASSWORD = "autrice-pass-1"
NEW_PASSWORD = "autrice-pass-2"


def _bearer(token: str) -> dict[str, str]:
    """En-tête d'un access token."""
    return {"Authorization": f"Bearer {token}"}


def _login(username: str = USERNAME, password: str = PASSWORD) -> tuple[str, str]:
    """Connecte un appareil neuf et retourne ``(access, refresh)``."""
    response = TestClient(app).post(
        f"{AUTH}/login", json={"username": username, "password": password}
    )
    assert response.status_code == 200
    return response.json()["access_token"], response.cookies["refresh_token"]


def _me_status(access: str) -> int:
    """Statut de ``/me`` pour cet access token."""
    return TestClient(app).get(f"{AUTH}/me", headers=_bearer(access)).status_code


def _refresh_status(refresh: str) -> int:
    """Statut de ``/refresh`` pour ce refresh token, présenté en cookie."""
    device = TestClient(app, cookies={"refresh_token": refresh})
    return device.post(f"{AUTH}/refresh", json={}).status_code


@pytest.fixture
def author(seeded_auth_client: TestClient) -> UserRecord:
    """Compte writer sur la base du test, authentification stricte."""
    return app.state.container.get_auth_service().create_user(
        USERNAME, "autrice@example.com", PASSWORD
    )


def _change_password(access: str) -> TestClient:
    """Change le mot de passe de l'auteur ; le client rendu porte le cookie de la réponse."""
    device = TestClient(app)
    response = device.post(
        f"{AUTH}/me/password",
        headers=_bearer(access),
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
    )
    assert response.status_code == 200
    device.headers.update(_bearer(response.json()["access_token"]))
    return device


@pytest.mark.p0
def test_changing_password_revokes_every_older_token(author: UserRecord) -> None:
    """Jetons d'un autre appareil et jetons d'avant le changement : tous refusés."""
    access, refresh = _login()
    other_access, other_refresh = _login()
    assert _refresh_status(other_refresh) == 200

    _change_password(access)

    assert [_refresh_status(token) for token in (refresh, other_refresh)] == [401, 401]
    assert [_me_status(token) for token in (access, other_access)] == [401, 401]


@pytest.mark.p0
def test_author_who_changes_password_stays_signed_in(author: UserRecord) -> None:
    """La réponse porte un access token et un cookie refresh valables."""
    access, _refresh = _login()

    device = _change_password(access)

    me = device.get(f"{AUTH}/me")
    assert me.status_code == 200
    assert me.json()["username"] == USERNAME
    refreshed = device.post(f"{AUTH}/refresh", json={})
    assert refreshed.status_code == 200
    assert _me_status(refreshed.json()["access_token"]) == 200


def test_token_without_version_is_version_zero(author: UserRecord) -> None:
    """Un jeton émis avant la mise à jour reste valable, jusqu'à la première révocation."""
    service = app.state.container.get_auth_service()
    legacy_access = service.create_access_token({"sub": USERNAME})
    legacy_refresh = service.create_refresh_token({"sub": USERNAME})
    assert _me_status(legacy_access) == 200
    assert _refresh_status(legacy_refresh) == 200

    _change_password(legacy_access)

    assert _me_status(legacy_access) == 401
    assert _refresh_status(legacy_refresh) == 401


def test_reactivated_account_does_not_revive_older_tokens(author: UserRecord) -> None:
    """Désactiver révoque : réactiver le compte ne rend pas ses anciens jetons."""
    access, refresh = _login()
    admin_access, _admin_refresh = _login("admin", "admin123")
    admin = TestClient(app, headers=_bearer(admin_access))

    for is_active in (False, True):
        response = admin.patch(f"/api/v1/users/{author['id']}", json={"is_active": is_active})
        assert response.status_code == 200
        assert "token_version" not in response.json()

    assert _me_status(access) == 401
    assert _refresh_status(refresh) == 401
    assert _me_status(_login()[0]) == 200


def test_role_change_keeps_the_session(author: UserRecord) -> None:
    """Le rôle est relu en base à chaque requête : le changer ne déconnecte personne."""
    access, refresh = _login()

    app.state.container.get_user_repository().update_role_and_status(
        author["id"], role="admin", is_active=None
    )

    assert _me_status(access) == 200
    assert _refresh_status(refresh) == 200


def test_logout_everywhere_revokes_all_devices(author: UserRecord) -> None:
    """Tous les appareils du compte sont déconnectés, celui qui le demande compris."""
    access, refresh = _login()
    other_access, other_refresh = _login()

    response = TestClient(app).post(f"{AUTH}/logout-everywhere", headers=_bearer(access))

    assert response.status_code == 204
    assert "Max-Age=0" in response.headers["set-cookie"]
    assert [_me_status(token) for token in (access, other_access)] == [401, 401]
    assert [_refresh_status(token) for token in (refresh, other_refresh)] == [401, 401]


@pytest.mark.parametrize(
    "stream_url",
    [
        "/api/v1/unity-dialogues/graph/generate-node/jobs/inconnu/stream",
        "/api/v1/unity-dialogues/graph/generate-node/jobs/inconnu/stream",
    ],
)
def test_revoked_token_does_not_open_a_generation_stream(
    author: UserRecord, stream_url: str
) -> None:
    """Les flux SSE résolvent leur Bearer sans ``get_current_user`` : même refus."""
    access, _refresh = _login()
    assert TestClient(app).get(stream_url, headers=_bearer(access)).status_code == 200

    app.state.container.get_auth_service().logout_everywhere(author["id"], actor=dict(author))

    assert TestClient(app).get(stream_url, headers=_bearer(access)).status_code == 401


def test_plain_logout_keeps_the_other_devices(author: UserRecord) -> None:
    """« Déconnexion » ne concerne que l'appareil qui la demande."""
    access, _refresh = _login()
    other_access, other_refresh = _login()

    assert TestClient(app).post(f"{AUTH}/logout", headers=_bearer(access)).status_code == 204

    assert _me_status(other_access) == 200
    assert _refresh_status(other_refresh) == 200


def test_guest_session_has_no_version(author: UserRecord) -> None:
    """L'invité n'a pas de compte : son jeton ne porte pas de version et n'est pas révocable."""
    service = app.state.container.get_auth_service()
    guest_token = service.create_guest_access_token()
    payload = service.verify_token(guest_token)
    assert payload is not None and "token_version" not in payload

    response = TestClient(app).post(f"{AUTH}/logout-everywhere", headers=_bearer(guest_token))

    assert response.status_code == 403
    assert _me_status(guest_token) == 200


def test_version_check_reads_the_account_once(
    author: UserRecord, monkeypatch: pytest.MonkeyPatch
) -> None:
    """La version vient de la ligne déjà lue pour résoudre le compte."""
    access, _refresh = _login()
    reads: list[Mapping[str, object] | None] = []
    find_by_username = UserRepository.find_by_username

    def counted(self: UserRepository, username: str) -> UserRecord | None:
        """Compte les lectures du compte."""
        record = find_by_username(self, username)
        reads.append(record)
        return record

    def forbidden(self: UserRepository, user_id: str) -> UserRecord | None:
        """Une seconde lecture par identifiant serait superflue."""
        raise AssertionError(f"lecture superflue: {user_id}")

    monkeypatch.setattr(UserRepository, "find_by_username", counted)
    monkeypatch.setattr(UserRepository, "find_by_id", forbidden)

    assert _me_status(access) == 200
    assert len(reads) == 1
