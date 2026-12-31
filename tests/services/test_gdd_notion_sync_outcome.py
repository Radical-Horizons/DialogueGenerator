"""Ce qu'annonce une synchro GDD quand une partie échoue (client Notion factice)."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List

import httpx
import pytest

from services.gdd_notion_sync_config_store import GddNotionSyncConfigStore
from services.gdd_notion_sync_errors import notion_failure_cause
from services.gdd_notion_sync_service import GddNotionSyncService

PERSONNAGES_DB = "1886e4d2-1b45-81a2-9340-f77f5f2e5885"
FICHES = [f"1886e4d2-1b45-8039-b51b-eb3826fce1b{n}" for n in range(1, 6)]


class FakeNotion:
    """Une base de cinq fiches ; ``unreadable`` donne l'erreur que lève le corps d'une fiche."""

    def __init__(self) -> None:
        """Toutes les fiches lisibles, éditées le même jour."""
        self.unreadable: Dict[str, Exception] = {}
        self.edited: Dict[str, str] = {}

    async def query_database(self, _database_id: str, **_kw: Any) -> List[Dict[str, Any]]:
        """Les cinq lignes de la base."""
        return [await self.get_page(pid) for pid in FICHES]

    async def get_page(self, page_id: str) -> Dict[str, Any]:
        """Page dont le titre finit comme l'identifiant."""
        title = {"type": "title", "title": [{"plain_text": f"Fiche {page_id[-1]}"}]}
        return {
            "id": page_id,
            "last_edited_time": self.edited.get(page_id, "2026-12-01T00:00:00.000Z"),
            "properties": {"Name": title},
        }

    async def get_page_content(self, page_id: str) -> str:
        """Corps de la fiche, ou l'erreur prévue pour elle."""
        if page_id in self.unreadable:
            raise self.unreadable[page_id]
        return "Texte."


class Reload:
    """Rechargement du contexte après écriture ; ``fails`` le fait échouer."""

    def __init__(self) -> None:
        """Rechargement qui réussit."""
        self.calls = 0
        self.fails = False

    def __call__(self) -> None:
        """Compte l'appel, puis échoue si demandé."""
        self.calls += 1
        if self.fails:
            raise RuntimeError("fiche illisible")


@pytest.fixture
def notion() -> FakeNotion:
    """Client Notion factice."""
    return FakeNotion()


@pytest.fixture
def reload() -> Reload:
    """Rechargement du contexte observé."""
    return Reload()


@pytest.fixture
def live(tmp_path: Path) -> Path:
    """Fiches servies à l'application."""
    return tmp_path / "gdd" / "personnages"


@pytest.fixture
def service(
    tmp_path: Path, notion: FakeNotion, reload: Reload, live: Path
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
        after_gdd_disk_mutation=reload,
    )


@pytest.mark.asyncio
async def test_mirror_applied_despite_errors_reloads_the_context_once(
    service: GddNotionSyncService, notion: FakeNotion, reload: Reload, live: Path
) -> None:
    """Miroir appliqué après confirmation, contexte non rechargé : appliqué, avec avertissement."""
    notion.unreadable[FICHES[4]] = ValueError("illisible")
    assert (await service.run_sync(force_full=True)).mirror_promotion_pending
    reload.calls, reload.fails = 0, True

    result = await service.run_sync(force_full=True, apply_staging_despite_errors=True)

    assert reload.calls == 1
    assert result.success
    assert result.message.startswith("Synchronisation appliquée au GDD local.")
    assert "Contexte GDD non rechargé" in result.message
    assert "fiche illisible" in result.message
    assert len(list(live.iterdir())) == 4
    status = service.read_status()
    assert status["last_success"] is True
    assert status["partial_errors"] == result.partial_errors != []


@pytest.mark.asyncio
@pytest.mark.parametrize("force_full", [False, True])
async def test_sync_says_the_context_was_not_reloaded(
    service: GddNotionSyncService, reload: Reload, live: Path, force_full: bool
) -> None:
    """Fiches écrites, contexte non rechargé : la synchro est réussie et le dit."""
    reload.fails = True

    result = await service.run_sync(force_full=force_full)

    assert reload.calls == 1
    assert (result.success, result.updated_entities) == (True, 5)
    assert "échouée" not in result.message
    assert "Contexte GDD non rechargé" in result.message
    assert [line for line in result.partial_errors if "fiche illisible" in line]
    assert service.read_status()["last_success"] is True

    reload.fails = False
    assert (await service.run_sync()).partial_errors == []


@pytest.mark.asyncio
@pytest.mark.parametrize("force_full", [False, True])
@pytest.mark.parametrize(
    "error",
    [
        ValueError("illisible"),
        OSError("disque plein"),
        httpx.HTTPStatusError(
            "refus",
            request=httpx.Request("GET", "https://notion.test"),
            response=httpx.Response(403),
        ),
    ],
    ids=["donnees", "disque", "fiche-interdite"],
)
async def test_unreadable_row_is_only_a_warning_wherever_it_is(
    service: GddNotionSyncService,
    notion: FakeNotion,
    live: Path,
    error: Exception,
    force_full: bool,
) -> None:
    """Une fiche illisible parmi les trois premières vaut la même chose que la dernière."""
    outcomes = []
    for unreadable in (FICHES[4], FICHES[1]):
        notion.unreadable = {unreadable: error}
        result = await service.run_sync(force_full=force_full, fresh=force_full)
        outcomes.append(
            (
                result.success,
                result.updated_entities,
                result.mirror_promotion_pending,
                [line.replace(unreadable, "ID") for line in result.partial_errors],
            )
        )
        (live.parent.parent / "manifest.json").unlink(missing_ok=True)

    assert outcomes[1] == outcomes[0]
    assert outcomes[0][1] == 4
    assert outcomes[0][3][0].startswith("Personnages page ID : ")


@pytest.mark.asyncio
async def test_unreadable_row_already_up_to_date_changes_nothing(
    service: GddNotionSyncService, notion: FakeNotion
) -> None:
    """La sonde lit aussi des fiches à jour : leur corps illisible n'est pas un avertissement."""
    await service.run_sync()
    notion.edited[FICHES[4]] = "2026-12-02T00:00:00.000Z"
    notion.unreadable[FICHES[0]] = ValueError("illisible")

    result = await service.run_sync()

    assert (result.success, result.updated_entities, result.partial_errors) == (True, 1, [])


@pytest.mark.asyncio
@pytest.mark.parametrize("unreadable", [FICHES[1], FICHES[4]])
async def test_unexpected_error_still_stops_the_run(
    service: GddNotionSyncService, notion: FakeNotion, unreadable: str
) -> None:
    """Une erreur imprévue arrête le run, dans la sonde comme sur une autre ligne."""
    notion.unreadable[unreadable] = RuntimeError("défaut du programme")

    result = await service.run_sync()

    assert (result.success, result.message) == (
        False,
        "Synchronisation échouée. Réessayer ; si l'erreur revient, prévenir l'administrateur.",
    )


@pytest.mark.asyncio
async def test_single_entity_sync_says_the_context_was_not_reloaded(
    service: GddNotionSyncService, reload: Reload
) -> None:
    """Fiche seule écrite, contexte non rechargé : réussie, avec l'avertissement."""
    reload.fails = True

    result = await service.sync_entity_by_name(name="Fiche 2")

    assert result["success"] is True
    assert result["message"].startswith("Fiche « Fiche 2 » synchronisée depuis Notion.")
    assert "Contexte GDD non rechargé" in result["message"]


@pytest.mark.asyncio
async def test_archive_restore_says_the_context_was_not_reloaded(
    service: GddNotionSyncService, reload: Reload, live: Path
) -> None:
    """Archive restaurée, contexte non rechargé : restaurée, avec l'avertissement."""
    await service.run_sync(force_full=True)
    [archive] = service.list_gdd_archive_entries()
    reload.fails = True

    result = service.restore_gdd_archive(archive["id"], backup_current=False)

    assert result["ok"] is True
    assert "Contexte GDD non rechargé" in result["message"]
    assert [p.name for p in live.iterdir()] == ["ancien.json"]


@pytest.mark.parametrize(
    ("status_code", "cause"),
    [
        (401, "token refusé, le remplacer dans Réglages › Notion et GDD"),
        (403, "Notion refuse la demande (code 403). Prévenir l'administrateur"),
        (503, "Notion ne répond pas. Réessayer"),
    ],
)
def test_a_refusal_is_not_told_as_an_outage(status_code: int, cause: str) -> None:
    """Notion qui refuse a répondu : réessayer n'y changerait rien ; l'adresse reste au journal."""
    request = httpx.Request("GET", "https://api.notion.com/v1/users/me")
    error = httpx.HTTPStatusError("boum", request=request, response=httpx.Response(status_code, request=request))

    assert notion_failure_cause(error) == cause
    assert notion_failure_cause(httpx.ConnectError("boum")) == "Notion ne répond pas. Réessayer"
