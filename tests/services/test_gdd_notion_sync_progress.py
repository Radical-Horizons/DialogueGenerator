"""Pause, reprise et annulation d'une synchro GDD en cours (client Notion factice)."""
from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, Callable, Dict, List, Set

import pytest

from services import gdd_notion_sync_workspace
from services.gdd_notion_full_sync_checkpoint import checkpoint_json_path
from services.gdd_notion_sync_config_store import GddNotionSyncConfigStore
from services.gdd_notion_sync_service import GddNotionSyncService
from services.gdd_notion_sync_status import GddNotionSyncResult

PERSONNAGES_DB = "1886e4d2-1b45-81a2-9340-f77f5f2e5885"
HEROS = "1886e4d2-1b45-8039-b51b-eb3826fce1b5"
FIGURANT = "1886e4d2-1b45-8039-b51b-eb3826fce1b6"
TEMOIN = "1886e4d2-1b45-8039-b51b-eb3826fce1b7"


class FakeNotion:
    """Une base de trois fiches ; ``during`` se joue pendant la lecture d'une fiche."""

    def __init__(self) -> None:
        """Aucune action pendant la lecture."""
        self.during: Dict[str, Callable[[], Any]] = {}
        self.unreadable: Set[str] = set()
        self.on_query: Callable[[int], None] = lambda _rank: None
        self.queries = 0
        self.pages_read: List[str] = []

    async def query_database(self, _database_id: str, **_kw: Any) -> List[Dict[str, Any]]:
        """Les trois lignes de la base ; ``on_query`` reçoit le rang de l'appel."""
        self.queries += 1
        self.on_query(self.queries)
        return [
            {"id": pid, "last_edited_time": "2026-12-01T00:00:00.000Z"}
            for pid in (HEROS, FIGURANT, TEMOIN)
        ]

    async def get_page(self, page_id: str) -> Dict[str, Any]:
        """Page avec son titre."""
        self.pages_read.append(page_id)
        self.during.pop(page_id, lambda: None)()
        title = {"type": "title", "title": [{"plain_text": page_id[-4:]}]}
        return {
            "id": page_id,
            "last_edited_time": "2026-12-01T00:00:00.000Z",
            "properties": {"Name": title},
        }

    async def get_page_content(self, page_id: str) -> str:
        """Corps commun à toutes les fiches, sauf à celles marquées illisibles."""
        if page_id in self.unreadable:
            raise ValueError("illisible")
        return "Texte."


@pytest.fixture
def notion() -> FakeNotion:
    """Client Notion factice."""
    return FakeNotion()


@pytest.fixture
def reloads() -> List[int]:
    """Nombre de fiches en place à chaque rechargement du contexte."""
    return []


@pytest.fixture
def live(tmp_path: Path) -> Path:
    """Fiches servies à l'application."""
    return tmp_path / "gdd" / "personnages"


async def _run_until_paused(
    service: GddNotionSyncService, *, force_full: bool = False
) -> "asyncio.Task[GddNotionSyncResult]":
    """Lance une synchro et rend la main une fois la pause demandée."""
    run = asyncio.create_task(service.run_sync(force_full=force_full))
    while not service.progress.read()["paused"]:
        await asyncio.sleep(0)
    return run


@pytest.fixture
def service(
    tmp_path: Path, notion: FakeNotion, live: Path, reloads: List[int]
) -> GddNotionSyncService:
    """Synchro de la base Personnages, dont une fiche est déjà sur le disque."""
    store = GddNotionSyncConfigStore(tmp_path / "settings.json", tmp_path / "token.secret")
    store.write_token("dummy-token")
    store.save_settings(
        {
            "sources": [
                {
                    "kind": "database",
                    "notion_id": PERSONNAGES_DB,
                    "category_file": "Personnages.json",
                }
            ]
        }
    )
    live.mkdir(parents=True)
    (live / "ancien.json").write_text('{"Nom": "Ancien"}', encoding="utf-8")
    return GddNotionSyncService(
        config_store=store,
        manifest_path=tmp_path / "manifest.json",
        gdd_categories_path=tmp_path / "gdd",
        status_path=tmp_path / "status.json",
        client_factory=lambda _k: notion,  # type: ignore[arg-type,return-value]
        image_copier=lambda _page_id, _url: {"status": "ok"},
        after_gdd_disk_mutation=lambda: reloads.append(len(list(live.iterdir()))),
    )


@pytest.mark.asyncio
async def test_cancelled_full_sync_leaves_the_live_files_and_no_staging(
    service: GddNotionSyncService, notion: FakeNotion, live: Path, tmp_path: Path
) -> None:
    """Annulation entre deux fiches : disque intact, ni staging ni point de reprise."""
    accepted: List[bool] = []
    notion.during[HEROS] = lambda: accepted.append(service.progress.request_cancel())

    result = await service.run_sync(force_full=True)

    assert accepted == [True]
    assert (result.success, result.message) == (False, "Synchronisation annulée.")
    assert notion.pages_read == [HEROS]
    assert [p.name for p in live.iterdir()] == ["ancien.json"]
    assert list((tmp_path / "gdd" / ".staging").iterdir()) == []
    assert not checkpoint_json_path(tmp_path).exists()
    assert service.progress.read()["active"] is False
    assert service.read_status()["message"] == "Synchronisation annulée."


@pytest.mark.asyncio
async def test_run_after_a_cancelled_one_goes_to_the_end(
    service: GddNotionSyncService, notion: FakeNotion
) -> None:
    """L'annulation ne vaut que pour le run où elle est demandée."""
    notion.during[HEROS] = lambda: service.progress.request_cancel()
    await service.run_sync(force_full=True)

    assert (await service.run_sync(force_full=True)).updated_entities == 3


@pytest.mark.asyncio
async def test_paused_sync_waits_then_resumes(
    service: GddNotionSyncService, notion: FakeNotion
) -> None:
    """Pause entre deux fiches : rien n'est lu tant que la reprise n'est pas demandée."""
    notion.during[HEROS] = lambda: service.progress.request_pause()
    run = await _run_until_paused(service)
    for _ in range(20):
        await asyncio.sleep(0)

    assert notion.pages_read == [HEROS]
    assert service.progress.read()["phase"] == "paused"

    assert service.progress.request_unpause() is True
    progress = service.progress.read()
    assert (progress["phase"], progress["paused"]) == ("running", False)
    result = await run
    assert (result.success, result.updated_entities) == (True, 3)


@pytest.mark.asyncio
@pytest.mark.parametrize("force_full", [False, True])
@pytest.mark.parametrize(
    ("paused_on", "read"),
    [(HEROS, [HEROS]), (TEMOIN, [HEROS, FIGURANT, TEMOIN])],
    ids=["premiere", "derniere"],
)
async def test_cancel_during_a_pause_stops_there(
    service: GddNotionSyncService,
    notion: FakeNotion,
    live: Path,
    paused_on: str,
    read: List[str],
    force_full: bool,
) -> None:
    """Annuler pendant une pause : aucune fiche de plus n'est lue, et rien n'est écrit."""
    notion.during[paused_on] = lambda: service.progress.request_pause()
    run = await _run_until_paused(service, force_full=force_full)

    assert service.progress.request_cancel() is True

    result = await asyncio.wait_for(run, timeout=10)
    assert (result.success, result.message) == (False, "Synchronisation annulée.")
    assert notion.pages_read == read
    assert [p.name for p in live.iterdir()] == ["ancien.json"]
    assert (await service.run_sync()).updated_entities == 3


@pytest.mark.asyncio
@pytest.mark.parametrize("force_full", [False, True])
async def test_cancel_during_the_last_page_is_honoured(
    service: GddNotionSyncService, notion: FakeNotion, live: Path, force_full: bool
) -> None:
    """Annuler pendant la lecture de la dernière fiche, sans pause : rien n'est écrit."""
    notion.during[TEMOIN] = lambda: service.progress.request_cancel()

    result = await service.run_sync(force_full=force_full)

    assert result.message == "Synchronisation annulée."
    assert [p.name for p in live.iterdir()] == ["ancien.json"]


@pytest.mark.asyncio
async def test_cancel_before_the_promotion_leaves_the_live_files(
    service: GddNotionSyncService,
    live: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Annuler pendant l'écriture de la dernière source : le miroir n'est pas appliqué."""
    write = gdd_notion_sync_workspace.write_gdd_shard_atomic

    def cancel_then_write(*args: Any) -> Path:
        service.progress.request_cancel()
        return write(*args)

    monkeypatch.setattr(gdd_notion_sync_workspace, "write_gdd_shard_atomic", cancel_then_write)

    result = await service.run_sync(force_full=True)

    assert result.message == "Synchronisation annulée."
    assert [p.name for p in live.iterdir()] == ["ancien.json"]


@pytest.mark.asyncio
async def test_cancelled_incremental_sync_keeps_a_pending_full_sync(
    service: GddNotionSyncService, notion: FakeNotion, live: Path
) -> None:
    """Une synchro complète attend une décision : annuler une incrémentale n'y touche pas."""
    notion.unreadable = {TEMOIN}
    assert (await service.run_sync(force_full=True)).mirror_promotion_pending
    pending = service.describe_full_sync_checkpoint()
    notion.during[HEROS] = lambda: service.progress.request_cancel()

    assert (await service.run_sync()).message == "Synchronisation annulée."

    assert service.describe_full_sync_checkpoint() == pending
    assert (pending["resumable"], pending["mirror_promotion_pending"]) == (True, True)
    applied = await service.run_sync(force_full=True, apply_staging_despite_errors=True)
    assert applied.success
    assert len(list(live.iterdir())) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("stopped_by", ["annulation", "erreur imprévue"])
@pytest.mark.parametrize(("force_full", "expected"), [(False, [4]), (True, [])])
async def test_stopped_sync_reloads_only_what_it_wrote(
    service: GddNotionSyncService,
    notion: FakeNotion,
    tmp_path: Path,
    reloads: List[int],
    stopped_by: str,
    force_full: bool,
    expected: List[int],
) -> None:
    """Arrêt à la seconde base : l'application voit la première si elle est déjà écrite."""
    store = GddNotionSyncConfigStore(tmp_path / "settings.json", tmp_path / "token.secret")
    settings = store.load_settings()
    [source] = settings["sources"]
    settings["sources"] = [source, {**source, "category_file": "Lieux.json"}]
    store.save_settings(settings)

    def stop_on_second_base(rank: int) -> None:
        if rank == 2 and stopped_by == "annulation":
            service.progress.request_cancel()
        elif rank == 2:
            raise RuntimeError("défaut du programme")

    notion.on_query = stop_on_second_base

    assert (await service.run_sync(force_full=force_full)).success is False

    assert reloads == expected


def test_controls_do_nothing_without_a_run(service: GddNotionSyncService) -> None:
    """Hors synchro, chaque demande est refusée et l'état reste inactif."""
    assert not service.progress.request_pause()
    assert not service.progress.request_unpause()
    assert not service.progress.request_cancel()
    progress = service.progress.read()
    assert (progress["active"], progress["phase"]) == (False, "idle")
