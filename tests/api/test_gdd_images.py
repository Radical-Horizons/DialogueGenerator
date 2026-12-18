"""Route des images des fiches du GDD (story 20.20 lot B).

Images générées par Pillow ; le service pointe sur un dossier temporaire.
"""
from __future__ import annotations

import io
from pathlib import Path
from typing import Any, Iterator

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from api.main import app
from api.routers.auth import get_current_user
from api.routers.gdd_images import IMMUTABLE_CACHE_CONTROL, get_gdd_image_service
from services.gdd_image_service import MAX_UPLOAD_BYTES, GddImageService

ENTRY = "1c36e4d2-1b45-80f2-8124-e9ddf8d9359e"
ENTRY_KEY = "1c36e4d21b4580f28124e9ddf8d9359e"


def _png(color: tuple[int, int, int] = (180, 90, 40)) -> bytes:
    """PNG uni de 300 × 400."""
    buffer = io.BytesIO()
    Image.new("RGB", (300, 400), color).save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.fixture
def images(tmp_path: Path) -> Iterator[GddImageService]:
    """Service des images sur un dossier temporaire."""
    service = GddImageService(tmp_path / "gdd_images")
    app.dependency_overrides[get_gdd_image_service] = lambda: service
    yield service
    app.dependency_overrides.pop(get_gdd_image_service, None)


def _as(role: str) -> dict[str, Any]:
    """Session d'un rôle donné."""
    return {"sub": f"{role}-sonde", "sid": "sonde", "role": role, "username": role}


@pytest.fixture
def writer() -> Iterator[None]:
    """Session d'un compte auteur."""
    app.dependency_overrides[get_current_user] = lambda: _as("writer")
    yield
    app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def guest() -> Iterator[None]:
    """Session invitée."""
    app.dependency_overrides[get_current_user] = lambda: _as("guest")
    yield
    app.dependency_overrides.pop(get_current_user, None)


def _upload(client: TestClient, data: bytes, entry: str = ENTRY, name: str = "portrait.png") -> Any:
    """``PUT`` multipart d'un fichier."""
    return client.put(f"/api/v1/gdd-images/{entry}", files={"file": (name, data, "image/png")})


def test_depot_puis_index_et_lecture(client: TestClient, images: GddImageService, writer: None) -> None:
    """Un dépôt rend version et source ; l'index et les trois variantes suivent."""
    response = _upload(client, _png())
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["entry_id"] == ENTRY_KEY and body["source"] == "manual" and len(body["version"]) == 12

    index = client.get("/api/v1/gdd-images").json()
    assert index == {"images": {ENTRY_KEY: {"version": body["version"], "source": "manual"}}}

    for variant in ("portrait", "cover", "filigrane"):
        image = client.get(f"/api/v1/gdd-images/{ENTRY}/{variant}?v={body['version']}")
        assert image.status_code == 200
        assert image.headers["content-type"] == "image/webp"
        assert image.headers["cache-control"] == IMMUTABLE_CACHE_CONTROL
        assert Image.open(io.BytesIO(image.content)).format == "WEBP"


def test_lecture_autre_version_sans_cache(client: TestClient, images: GddImageService, writer: None) -> None:
    """``?v=`` absent ou périmé : octets actuels servis en ``no-store``, jamais immuables."""
    version = _upload(client, _png()).json()["version"]
    stale = client.get(f"/api/v1/gdd-images/{ENTRY}/portrait?v=000000000000")
    assert stale.status_code == 200
    # En développement, le middleware anti-cache complète ``no-store`` : ce qui compte, ni immuable ni long.
    assert stale.headers["cache-control"].startswith("no-store") and "immutable" not in stale.headers["cache-control"]
    bare = client.get(f"/api/v1/gdd-images/{ENTRY}/portrait")
    assert bare.headers["cache-control"].startswith("no-store") and "immutable" not in bare.headers["cache-control"]
    current = client.get(f"/api/v1/gdd-images/{ENTRY}/portrait?v={version}")
    assert current.headers["cache-control"] == IMMUTABLE_CACHE_CONTROL


def test_lecture_sans_image_404(client: TestClient, images: GddImageService) -> None:
    """Pas d'image : 404 ; variante inconnue : 422."""
    assert client.get(f"/api/v1/gdd-images/{ENTRY}/portrait").status_code == 404
    assert client.get(f"/api/v1/gdd-images/{ENTRY}/fond").status_code == 422


@pytest.mark.parametrize("bad", ["..%2F..%2Fetc", "nimporte", "1c36e4d2", "z" * 32])
def test_id_invalide_422(client: TestClient, images: GddImageService, writer: None, bad: str) -> None:
    """Un id hors UUID / 32 hex est refusé avant tout accès disque."""
    assert client.get(f"/api/v1/gdd-images/{bad}/portrait").status_code in (404, 422)
    # 405 : avec `frontend/dist` sur le poste, l'app monte le front statique sur `/`, qui reçoit le
    # chemin normalisé (`..`) et refuse le PUT — refus lui aussi, sans accès au disque des images.
    assert _upload(client, _png(), entry=bad).status_code in (404, 405, 422)
    assert client.get(f"/api/v1/gdd-images/{'z' * 32}/portrait").status_code == 422


def test_depot_illisible_422(client: TestClient, images: GddImageService, writer: None) -> None:
    """Fichier illisible : 422 avec un message, rien d'écrit."""
    response = _upload(client, b"pas une image", name="x.png")
    assert response.status_code == 422
    assert "illisible" in response.text
    assert images.index() == {}


def test_depot_trop_gros_413(client: TestClient, images: GddImageService, writer: None) -> None:
    """Au-delà de 10 Mo (plafond nginx) : 413 lisible."""
    response = _upload(client, b"0" * (MAX_UPLOAD_BYTES + 1))
    assert response.status_code == 413
    assert images.index() == {}


def test_suppression(client: TestClient, images: GddImageService, writer: None) -> None:
    """``DELETE`` retire l'image (204), puis 404."""
    assert _upload(client, _png()).status_code == 200
    assert client.delete(f"/api/v1/gdd-images/{ENTRY}").status_code == 204
    assert images.index() == {}
    assert client.delete(f"/api/v1/gdd-images/{ENTRY}").status_code == 404


@pytest.mark.p0
def test_invite_lit_mais_ne_depose_ni_ne_retire(
    client: TestClient, images: GddImageService, guest: None
) -> None:
    """Invité : 403 sur un dépôt au corps valide et sur le retrait ; la lecture reste ouverte."""
    images.save(ENTRY, _png())
    assert _upload(client, _png((1, 2, 3))).status_code == 403
    assert client.delete(f"/api/v1/gdd-images/{ENTRY}").status_code == 403
    assert client.get("/api/v1/gdd-images").status_code == 200
    assert client.get(f"/api/v1/gdd-images/{ENTRY}/portrait").status_code == 200
    assert images.meta(ENTRY)["source"] == "manual"  # type: ignore[index]
