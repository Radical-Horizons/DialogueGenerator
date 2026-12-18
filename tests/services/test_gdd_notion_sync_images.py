"""Copie des images Notion à la synchro (story 20.20 lot B), copieur et téléchargeur factices.

Aucune requête réseau : le copieur est injecté, et le téléchargeur rend un PNG généré par Pillow.
"""
from __future__ import annotations

import io
from pathlib import Path
from typing import Any, Callable, Dict, List, Tuple

import pytest
from PIL import Image

from services.gdd_image_service import IMAGE_COPY_WARNING_PREFIX, GddImageService
from services.gdd_notion_sync_config_store import GddNotionSyncConfigStore
from services.gdd_notion_sync_mirror import partial_errors_block_mirror_promote
from services.gdd_notion_sync_service import GddNotionSyncService

PAGE_WITH_IMAGE = "1886e4d2-1b45-8039-b51b-eb3826fce1b5"
PAGE_WITHOUT_IMAGE = "1886e4d2-1b45-8039-b51b-eb3826fce1b6"
DATABASE_ID = "1886e4d2-1b45-81a2-9340-f77f5f2e5885"


def _png() -> bytes:
    """Petit PNG uni."""
    buffer = io.BytesIO()
    Image.new("RGB", (80, 80), (120, 60, 30)).save(buffer, format="PNG")
    return buffer.getvalue()


class _FakeClient:
    """Client Notion : une base de deux pages, dont une porte une image dans son corps."""

    def __init__(self, image_url: str) -> None:
        """Client dont la page illustrée cite ``image_url``."""
        self.image_url = image_url

    async def verify_credentials(self) -> dict[str, str]:
        """Jeton accepté."""
        return {"id": "bot", "type": "bot"}

    async def query_database(self, database_id: str, **_kw: Any) -> list[dict[str, Any]]:
        """Deux pages éditées."""
        return [
            {"id": pid, "last_edited_time": "2026-12-01T00:00:00.000Z"}
            for pid in (PAGE_WITH_IMAGE, PAGE_WITHOUT_IMAGE)
        ]

    async def get_page(self, page_id: str) -> dict[str, Any]:
        """Page avec un titre."""
        name = "Héros" if page_id == PAGE_WITH_IMAGE else "Figurant"
        return {
            "id": page_id,
            "last_edited_time": "2026-12-01T00:00:00.000Z",
            "properties": {"Name": {"type": "title", "title": [{"plain_text": name}]}},
        }

    async def get_page_content(self, page_id: str) -> str:
        """Corps : image markdown pour la première page seulement."""
        if page_id == PAGE_WITH_IMAGE:
            return f"Intro.\n\n![portrait]({self.image_url})\n\n## Histoire\nTexte."
        return "Sans image."


def _service(
    tmp_path: Path, client: _FakeClient, copier: Callable[[str, str], Dict[str, Any]]
) -> GddNotionSyncService:
    """Service de synchro sur une base Personnages, copieur injecté."""
    store = GddNotionSyncConfigStore(tmp_path / "settings.json", tmp_path / "token.secret")
    store.write_token("dummy-token")
    store.save_settings(
        {
            "schema_version": 1,
            "sync_interval_minutes": 60,
            "auto_sync_enabled": False,
            "sources": [
                {"kind": "database", "notion_id": DATABASE_ID, "category_file": "Personnages.json"}
            ],
            "included_categories": [],
        }
    )
    gdd_dir = tmp_path / "gdd"
    gdd_dir.mkdir(exist_ok=True)
    return GddNotionSyncService(
        config_store=store,
        manifest_path=tmp_path / "manifest.json",
        gdd_categories_path=gdd_dir,
        status_path=tmp_path / "status.json",
        client_factory=lambda _k: client,  # type: ignore[arg-type,return-value]
        image_copier=copier,
    )


@pytest.mark.asyncio
async def test_sync_par_source_copie_l_image_des_fiches_illustrees(tmp_path: Path) -> None:
    """Seule la fiche dont la page porte une image est copiée, après l'écriture du shard."""
    calls: List[Tuple[str, str]] = []

    def copier(page_id: str, url: str) -> Dict[str, Any]:
        calls.append((page_id, url))
        return {"status": "copied"}

    url = "https://prod-files-secure.s3.example/a/b/portrait.png?X-Amz-Signature=1"
    svc = _service(tmp_path, _FakeClient(url), copier)
    res = await svc.run_sync(force_full=True, request_id="unit-images")
    assert res.success, res.partial_errors
    assert calls == [(PAGE_WITH_IMAGE, url)]
    assert not [e for e in res.partial_errors if e.startswith(IMAGE_COPY_WARNING_PREFIX)]


@pytest.mark.asyncio
async def test_sync_meme_cle_source_et_depot_manuel(tmp_path: Path) -> None:
    """Deuxième synchro, URL re-signée : aucun téléchargement ; dépôt manuel jamais écrasé."""
    images = GddImageService(tmp_path / "gdd_images")
    downloads: List[str] = []

    def fetch(url: str) -> bytes:
        downloads.append(url)
        return _png()

    def copier(page_id: str, url: str) -> Dict[str, Any]:
        return images.copy_from_notion(page_id, url, fetch)

    client = _FakeClient("https://s3.example/a/portrait.png?sig=1")
    svc = _service(tmp_path, client, copier)
    assert (await svc.run_sync(force_full=True)).success
    assert len(downloads) == 1
    assert images.meta(PAGE_WITH_IMAGE)["source"] == "notion"  # type: ignore[index]

    client.image_url = "https://s3.example/a/portrait.png?sig=2"
    assert (await svc.run_sync(force_full=True)).success
    assert len(downloads) == 1

    manual = images.save(PAGE_WITH_IMAGE, _png())
    client.image_url = "https://s3.example/a/autre.png?sig=3"
    assert (await svc.run_sync(force_full=True)).success
    assert len(downloads) == 1
    assert images.meta(PAGE_WITH_IMAGE)["version"] == manual["version"]  # type: ignore[index]
    assert images.meta(PAGE_WITH_IMAGE)["source"] == "manual"  # type: ignore[index]


@pytest.mark.asyncio
async def test_echec_de_copie_ne_casse_pas_la_sync(tmp_path: Path) -> None:
    """Copie en échec : fiche écrite, sync réussie, avertissement noté et non bloquant."""

    def copier(_page_id: str, _url: str) -> Dict[str, Any]:
        return {"status": "error", "error": "ConnectError: page introuvable"}

    svc = _service(tmp_path, _FakeClient("https://s3.example/x.png"), copier)
    res = await svc.run_sync(force_full=True)
    assert res.success
    assert res.updated_entities == 2
    warnings = [e for e in res.partial_errors if e.startswith(IMAGE_COPY_WARNING_PREFIX)]
    assert len(warnings) == 1 and "page introuvable" in warnings[0]
    # Le message contient « page » : il ne doit pas pour autant bloquer la promotion miroir.
    assert partial_errors_block_mirror_promote(warnings) is False
    assert list((tmp_path / "gdd" / "personnages").glob("*.json"))


@pytest.mark.asyncio
async def test_sync_entite_copie_l_image(tmp_path: Path) -> None:
    """``sync-entity`` copie aussi l'image de la fiche, après son écriture."""
    calls: List[Tuple[str, str]] = []

    def copier(page_id: str, url: str) -> Dict[str, Any]:
        calls.append((page_id, url))
        return {"status": "error", "error": "refusé"}

    shard_dir = tmp_path / "gdd" / "personnages"
    shard_dir.mkdir(parents=True)
    (shard_dir / f"{PAGE_WITH_IMAGE}.json").write_text(
        f'{{"Nom": "Héros", "notion_page_id": "{PAGE_WITH_IMAGE}"}}', encoding="utf-8"
    )
    url = "https://s3.example/heros.png?sig=1"
    svc = _service(tmp_path, _FakeClient(url), copier)
    result = await svc.sync_entity_by_name(name="Heros", category_file="Personnages.json")
    assert result["success"] is True
    assert calls == [(PAGE_WITH_IMAGE, url)]
