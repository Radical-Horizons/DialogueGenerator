"""Un invité n'atteint que les routes des deux listes blanches, en lecture comme en écriture.

Régression (décembre 2026) : la garde se posait route par route. Un visiteur anonyme du site
public pouvait écraser le GDD (synchro Notion, restauration d'archive) et la configuration LLM,
et lancer une expansion d'arbre de plusieurs centaines de milliers d'appels. Les lectures, elles,
restaient ouvertes sauf une liste de refus : fiches du GDD, templates, versions et journaux de toutes
les scènes se lisaient sans compte.

Le jeton est un vrai jeton invité : une surcharge de ``get_current_user`` ne passerait pas par
la garde d'application et ne prouverait rien.
"""
from __future__ import annotations

import re

import pytest
from fastapi.testclient import TestClient

from api.authz import GUEST_ALLOWED_READS, GUEST_ALLOWED_WRITES, SAFE_METHODS
from api.config.security_config import get_security_config
from api.main import app
from api.utils.route_table import api_routes

#: Seules routes publiques : session et santé.
ROUTES_SANS_JETON: frozenset[str] = frozenset(
    {
        "/api/v1/auth/guest",
        "/api/v1/auth/login",
        "/api/v1/auth/logout",
        "/api/v1/healthcheck",
        "/health",
    }
)

UUID_QUELCONQUE = "11111111-2222-3333-4444-555555555555"


def _routes(*, ecriture: bool) -> list[tuple[str, str]]:
    """Couples (méthode, chemin déclaré) de toutes les routes de l'application."""
    couples = {
        (method, route.path)
        for route in api_routes(app)
        for method in route.methods
        if (method not in SAFE_METHODS) is ecriture
    }
    return sorted(couples, key=lambda couple: (couple[1], couple[0]))


def _url(path: str) -> str:
    """Remplace chaque paramètre du chemin par une valeur sans effet."""
    return re.sub(r"\{[^}]+\}", UUID_QUELCONQUE, path)


@pytest.fixture
def invite(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """Client portant un vrai jeton invité, authentification stricte."""
    monkeypatch.setattr(get_security_config(), "disable_auth", False)
    token = app.state.container.get_auth_service().create_guest_access_token()
    client.headers["Authorization"] = f"Bearer {token}"
    return client


def _reponses_autres_que_403(invite: TestClient, couples: list[tuple[str, str]]) -> list[str]:
    """Routes qui n'ont pas répondu 403 ; une seule boucle, l'application n'est montée qu'une fois."""
    ouvertes = []
    for method, path in couples:
        response = invite.request(method, _url(path), json=None if method == "GET" else {})
        if response.status_code != 403:
            ouvertes.append(f"{method} {path} -> {response.status_code}")
    return ouvertes


@pytest.mark.p0
def test_toute_ecriture_est_refusee_a_un_invite(invite: TestClient) -> None:
    """403 avant même la validation du corps : une route ajoutée est fermée d'office."""
    fermees = [couple for couple in _routes(ecriture=True) if couple not in GUEST_ALLOWED_WRITES]
    assert len(fermees) > 80
    assert _reponses_autres_que_403(invite, fermees) == []


@pytest.mark.p0
def test_toute_lecture_hors_liste_est_refusee_a_un_invite(invite: TestClient) -> None:
    """Une lecture ajoutée est fermée d'office, comme une écriture."""
    fermees = [couple for couple in _routes(ecriture=False) if couple[1] not in GUEST_ALLOWED_READS]
    assert len(fermees) > 70
    assert _reponses_autres_que_403(invite, fermees) == []


def test_les_listes_ne_s_allongent_pas_sans_le_dire() -> None:
    """L'invité lit l'accueil et une scène ouverte ; une ligne de plus publie ce qu'elle nomme."""
    assert {path for _method, path in GUEST_ALLOWED_WRITES} == {
        "/api/v1/auth/login",
        "/api/v1/auth/guest",
        "/api/v1/auth/refresh",
        "/api/v1/auth/logout",
        "/api/v1/logs/frontend",
    }
    assert GUEST_ALLOWED_READS == {
        "/health",
        "/api/v1/healthcheck",
        "/api/v1/auth/me",
        "/api/v1/unity-dialogues",
        "/api/v1/unity-dialogues/search",
        "/api/v1/documents/{document_id}",
        "/api/v1/documents/{document_id}/layout",
        "/api/v1/gdd-images",
        "/api/v1/gdd-images/{entry_id}/{variant}",
        "/api/v1/gdd-fiches/trait-axes/{entry_id}",
    }


def test_chaque_entree_des_listes_designe_une_route_reelle() -> None:
    """Une route renommée ne laisse pas derrière elle une permission sans objet."""
    assert GUEST_ALLOWED_WRITES <= set(_routes(ecriture=True))
    assert GUEST_ALLOWED_READS <= {path for _method, path in _routes(ecriture=False)}


def test_un_invite_atteint_les_routes_ouvertes(invite: TestClient) -> None:
    """La garde d'application n'arrête pas ce que la liste ouvre."""
    for path in sorted(GUEST_ALLOWED_READS):
        response = invite.get(_url(path))
        assert response.status_code not in (401, 403), f"GET {path} : {response.status_code}"
    response = invite.post("/api/v1/logs/frontend", json={"level": "ERROR", "message": "sonde"})
    assert response.status_code == 200


@pytest.mark.p0
@pytest.mark.parametrize("ecriture", [True, False], ids=["ecritures", "lectures"])
def test_sans_jeton_aucune_route_ne_repond(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, ecriture: bool
) -> None:
    """La garde laisse passer une requête sans jeton : chaque route doit donc répondre 401.

    Sinon il suffirait de retirer l'en-tête pour contourner le refus fait à l'invité.
    """
    monkeypatch.setattr(get_security_config(), "disable_auth", False)
    couples = [couple for couple in _routes(ecriture=ecriture) if couple[1] not in ROUTES_SANS_JETON]
    ouvertes = []
    for method, path in couples:
        response = client.request(method, _url(path), json={} if ecriture else None)
        if response.status_code not in (401, 403):
            ouvertes.append(f"{method} {path} -> {response.status_code}")
    assert not ouvertes, "\n".join(ouvertes)


def test_un_compte_n_est_pas_concerne(
    seeded_auth_client: TestClient,
) -> None:
    """Un compte réel atteint les routes d'écriture."""
    token = app.state.container.get_auth_service().create_access_token(
        {"sub": "admin", "role": "admin"}
    )
    response = seeded_auth_client.post(
        "/api/v1/collections",
        json={"name": "sonde"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code not in (401, 403)


def test_une_route_inconnue_de_la_table_est_refusee(invite: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Chemin déclaré introuvable : la garde refuse, elle ne laisse jamais passer par défaut."""
    monkeypatch.setattr("api.authz.declared_paths", lambda _app, _endpoint: frozenset())
    assert invite.get("/api/v1/unity-dialogues").status_code == 403
