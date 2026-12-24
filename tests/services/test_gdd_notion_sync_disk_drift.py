"""Fiches remplacées hors synchro (déploiement, changement de branche) : relues depuis Notion."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Set

import pytest

from services import gdd_notion_sync_service as sync_module
from services.gdd_notion_sync_config_store import GddNotionSyncConfigStore
from services.gdd_notion_sync_service import GddNotionSyncService

PERSONNAGES_DB = "1886e4d2-1b45-81a2-9340-f77f5f2e5885"
ACTES_DB = "1886e4d2-1b45-81a2-9340-f77f5f2e5886"
HEROS = "1886e4d2-1b45-8039-b51b-eb3826fce1b5"
FIGURANT = "1886e4d2-1b45-8039-b51b-eb3826fce1b6"
ACTE = "1886e4d2-1b45-8039-b51b-eb3826fce1b7"
TITLES = {HEROS: "Héros", FIGURANT: "Figurant", ACTE: "Acte I"}


class FakeNotion:
    """Deux bases aux dates d'édition figées ; note les pages dont le corps est lu."""

    def __init__(self) -> None:
        """Toutes les pages lisibles."""
        self.bodies: Dict[str, str] = {pid: "Texte de Notion." for pid in TITLES}
        self.unreadable: Set[str] = set()
        self.unlisted: Set[str] = set()
        self.read: List[str] = []

    async def query_database(self, database_id: str, **_kw: Any) -> List[Dict[str, Any]]:
        """Lignes de la base demandée, ou échec si sa liste est marquée indisponible."""
        if database_id in self.unlisted:
            raise ValueError("liste indisponible")
        pids = (HEROS, FIGURANT) if database_id == PERSONNAGES_DB else (ACTE,)
        return [{"id": pid, "last_edited_time": "2026-12-01T00:00:00.000Z"} for pid in pids]

    async def get_page(self, page_id: str) -> Dict[str, Any]:
        """Page avec son titre."""
        title = {"type": "title", "title": [{"plain_text": TITLES[page_id]}]}
        return {
            "id": page_id,
            "last_edited_time": "2026-12-01T00:00:00.000Z",
            "properties": {"Name": title},
        }

    async def get_page_content(self, page_id: str) -> str:
        """Corps de la page, ou échec si elle est marquée illisible."""
        if page_id in self.unreadable:
            raise OSError("lecture impossible")
        self.read.append(page_id)
        return self.bodies[page_id]


@pytest.fixture
def notion() -> FakeNotion:
    """Client Notion factice."""
    return FakeNotion()


@pytest.fixture
def service(tmp_path: Path, notion: FakeNotion) -> GddNotionSyncService:
    """Synchro d'une base en shards (Personnages) et d'une base en monolithe (Actes)."""
    store = GddNotionSyncConfigStore(tmp_path / "settings.json", tmp_path / "token.secret")
    store.write_token("dummy-token")
    store.save_settings(
        {
            "schema_version": 1,
            "sync_interval_minutes": 60,
            "auto_sync_enabled": False,
            "sources": [
                {
                    "kind": "database",
                    "notion_id": PERSONNAGES_DB,
                    "category_file": "Personnages.json",
                },
                {"kind": "database", "notion_id": ACTES_DB, "category_file": "Actes.json"},
            ],
            "included_categories": [],
        }
    )
    (tmp_path / "gdd").mkdir()
    return GddNotionSyncService(
        config_store=store,
        manifest_path=tmp_path / "manifest.json",
        gdd_categories_path=tmp_path / "gdd",
        status_path=tmp_path / "status.json",
        client_factory=lambda _k: notion,  # type: ignore[arg-type,return-value]
    )


@pytest.fixture
def heros_shard(tmp_path: Path) -> Path:
    """Fichier de la fiche Héros."""
    return tmp_path / "gdd" / "personnages" / f"Heros_{HEROS}.json"


def _roll_back(path: Path) -> None:
    """Remplace le texte d'une fiche par une version plus ancienne, comme ``git reset --hard``."""
    text = path.read_text(encoding="utf-8")
    assert "Texte de Notion." in text
    path.write_text(text.replace("Texte de Notion.", "Texte du dépôt."), encoding="utf-8")


@pytest.mark.asyncio
@pytest.mark.parametrize("force_full", [True, False])
async def test_replaced_shard_is_read_again_from_notion(
    service: GddNotionSyncService, notion: FakeNotion, heros_shard: Path, force_full: bool
) -> None:
    """Fiche ramenée à une ancienne version : sa base est relue, et elle seule."""
    assert (await service.run_sync(force_full=force_full)).success
    _roll_back(heros_shard)
    notion.read.clear()

    result = await service.run_sync()

    assert result.success, result.partial_errors
    assert notion.read == [HEROS, FIGURANT]
    assert "Texte de Notion." in heros_shard.read_text(encoding="utf-8")

    notion.read.clear()
    await service.run_sync()
    assert notion.read == []


@pytest.mark.asyncio
async def test_replaced_monolith_is_read_again_from_notion(
    service: GddNotionSyncService, notion: FakeNotion, tmp_path: Path
) -> None:
    """Même règle pour une base écrite dans un seul fichier."""
    await service.run_sync(force_full=True)
    _roll_back(tmp_path / "gdd" / "Actes.json")
    notion.read.clear()

    await service.run_sync()

    assert notion.read == [ACTE]
    assert "Texte de Notion." in (tmp_path / "gdd" / "Actes.json").read_text(encoding="utf-8")


@pytest.mark.asyncio
async def test_line_endings_and_dates_do_not_trigger_a_new_read(
    service: GddNotionSyncService, notion: FakeNotion, heros_shard: Path
) -> None:
    """Même contenu réécrit en CRLF (extraction git sous Windows) : rien n'est relu."""
    await service.run_sync(force_full=True)
    heros_shard.write_bytes(heros_shard.read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))
    notion.read.clear()

    await service.run_sync()

    assert notion.read == []


@pytest.mark.asyncio
async def test_manifest_without_digest_invalidates_nothing(
    service: GddNotionSyncService, notion: FakeNotion, heros_shard: Path, tmp_path: Path
) -> None:
    """Manifeste écrit avant les empreintes : aucune relecture en masse au premier passage."""
    await service.run_sync(force_full=True)
    manifest_path = tmp_path / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    del manifest["category_digests"]
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    _roll_back(heros_shard)
    notion.read.clear()

    await service.run_sync()

    assert notion.read == []


@pytest.mark.asyncio
async def test_page_unreadable_during_the_new_read_is_retried(
    service: GddNotionSyncService, notion: FakeNotion, heros_shard: Path
) -> None:
    """Échec sur la fiche remplacée : la synchro suivante la redemande, elle seule."""
    await service.run_sync(force_full=True)
    _roll_back(heros_shard)
    notion.unreadable = {HEROS}
    await service.run_sync()
    assert "Texte du dépôt." in heros_shard.read_text(encoding="utf-8")

    notion.unreadable = set()
    notion.read.clear()
    await service.run_sync()

    assert notion.read == [HEROS]
    assert "Texte de Notion." in heros_shard.read_text(encoding="utf-8")


@pytest.mark.asyncio
async def test_entity_sync_keeps_its_category_up_to_date(
    service: GddNotionSyncService, notion: FakeNotion
) -> None:
    """Une fiche synchronisée seule ne fait pas relire toute sa base ensuite."""
    await service.run_sync(force_full=True)
    notion.bodies[HEROS] = "Texte de Notion, corrigé."
    assert (await service.sync_entity_by_name(name="Héros"))["success"]
    notion.read.clear()

    await service.run_sync()

    assert notion.read == []


@pytest.mark.asyncio
async def test_entity_sync_does_not_hide_other_replaced_shards(
    service: GddNotionSyncService, notion: FakeNotion, heros_shard: Path
) -> None:
    """Synchroniser une fiche ne valide pas les voisines remplacées hors synchro."""
    await service.run_sync(force_full=True)
    _roll_back(heros_shard)
    assert (await service.sync_entity_by_name(name="Figurant"))["success"]

    await service.run_sync()

    assert "Texte de Notion." in heros_shard.read_text(encoding="utf-8")


@pytest.mark.asyncio
async def test_forced_promotion_does_not_hide_a_skipped_category(
    service: GddNotionSyncService, notion: FakeNotion, heros_shard: Path
) -> None:
    """Miroir appliqué malgré une base que Notion n'a pas listée : elle reste à relire."""
    await service.run_sync(force_full=True)
    _roll_back(heros_shard)
    notion.unlisted = {PERSONNAGES_DB}
    assert (await service.run_sync(force_full=True)).mirror_promotion_pending
    applied = await service.run_sync(force_full=True, apply_staging_despite_errors=True)
    assert applied.success
    assert "Texte du dépôt." in heros_shard.read_text(encoding="utf-8")

    notion.unlisted = set()
    await service.run_sync()

    assert "Texte de Notion." in heros_shard.read_text(encoding="utf-8")


@pytest.mark.asyncio
async def test_page_not_written_is_not_recorded_as_up_to_date(
    service: GddNotionSyncService,
    notion: FakeNotion,
    heros_shard: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Disque plein : la fiche reste à relire à la synchro suivante."""

    def full_disk(*_args: Any) -> Path:
        raise OSError("No space left on device")

    with monkeypatch.context() as patched:
        patched.setattr(sync_module, "write_gdd_shard_atomic", full_disk)
        assert (await service.run_sync()).partial_errors
    assert not heros_shard.exists()

    await service.run_sync()

    assert heros_shard.is_file()
