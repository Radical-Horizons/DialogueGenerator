"""Évolution de l'usage : jours locaux, période d'avant et export (story 13.2, matrice)."""
from __future__ import annotations

import csv
import io
from datetime import UTC, date, datetime, timedelta
from typing import Any, Dict, List
from zoneinfo import ZoneInfo

import pytest

from models.llm_usage import SELECT_CONTEXT_ENDPOINT
from services.llm_cost_estimation import USD_TO_EUR_RATE
from tests.api.llm_usage_support import NOON, USAGE, Usage, node, option, usage_user

PARIS = "Europe/Paris"


def _csv_rows(content: bytes) -> List[Dict[str, str]]:
    """Lignes de l'export, lues comme un tableur français."""
    return list(csv.DictReader(io.StringIO(content.decode("utf-8-sig")), delimiter=";"))


def _number(cell: str) -> float:
    """Nombre à virgule décimale."""
    return float(cell.replace(",", "."))


def _paris(*parts: int, fold: int = 0) -> datetime:
    """Instant à l'horloge de Paris."""
    return datetime(*parts, tzinfo=ZoneInfo(PARIS), fold=fold).astimezone(UTC)  # type: ignore[arg-type]


@pytest.mark.p0
def test_soixante_jours_deux_modeles(usage: Usage) -> None:
    """Chaque jour et chaque écart, comptés à la main."""
    start = date(2026, 11, 1)
    for index in range(-60, 60):
        moment = datetime.combine(start + timedelta(days=index), datetime.min.time(), UTC) + timedelta(hours=12)
        scale = 1 if index < 0 else 2
        usage.call(1000 * scale, timestamp=moment, estimated_cost=0.01 * scale)
        usage.call(3000 * scale, timestamp=moment, estimated_cost=0.03 * scale, model_name="modele-b")
        if index % 10 == 0:
            usage.call(90_000, timestamp=moment, success=False, estimated_cost=0.0)

    period = {"start_date": "2026-11-01", "end_date": "2026-12-30"}
    stats = usage.statistics(**period)
    assert [d["date"] for d in stats["days"]] == [(start + timedelta(days=i)).isoformat() for i in range(60)]
    for index, day in enumerate(stats["days"]):
        failures = 1 if index % 10 == 0 else 0
        assert (day["calls_count"], day["success_count"], day["error_count"]) == (2 + failures, 2, failures)
        assert day["median_duration_ms"] == 4000
        assert day["total_cost"] == pytest.approx(0.08)
        assert [(c["model"], pytest.approx(c["cost"])) for c in day["cost_by_model"]] == [
            ("modele-a", 0.02),
            ("modele-b", 0.06),
        ]
    previous = stats["previous"]
    assert (previous["start_date"], previous["end_date"]) == ("2026-09-02", "2026-10-31")
    assert (previous["calls_count"], previous["error_count"], previous["interrupted_count"]) == (126, 6, 0)
    assert (previous["median_duration_ms"], previous["p95_duration_ms"]) == (2000, 3000)
    assert (stats["median_duration_ms"], stats["p95_duration_ms"]) == (4000, 6000)
    assert (stats["total_cost"], previous["total_cost"]) == (pytest.approx(4.8), pytest.approx(2.4))

    only_b = usage.statistics(**period, model="modele-b")
    assert (only_b["calls_count"], only_b["previous"]["calls_count"]) == (60, 60)
    assert {c["model"] for d in only_b["days"] for c in d["cost_by_model"]} == {"modele-b"}


@pytest.mark.p0
@pytest.mark.parametrize(
    ("moment", "day"),
    [
        (_paris(2026, 7, 14, 23, 30), "2026-07-14"),
        (_paris(2026, 7, 15, 0, 30), "2026-07-15"),
        (_paris(2026, 12, 9, 23, 30), "2026-12-09"),
        (_paris(2026, 12, 10, 0, 30), "2026-12-10"),
    ],
)
def test_minuit_a_l_horloge_de_l_auteur(usage: Usage, moment: datetime, day: str) -> None:
    """Compté ce jour-là dans les chiffres, la série, l'historique et l'export, et dans aucun autre."""
    usage.call(timestamp=moment)
    params = {"timezone": PARIS, "start_date": day, "end_date": day}
    stats = usage.statistics(**params)
    assert (stats["calls_count"], [d["date"] for d in stats["days"]]) == (1, [day])
    assert usage.history(**params)["total"] == 1
    assert [r["Date"] for r in _csv_rows(usage.export(**params))] == [
        moment.astimezone(ZoneInfo(PARIS)).strftime("%Y-%m-%d %H:%M:%S")
    ]
    for shift in (-1, 1):
        other = (date.fromisoformat(day) + timedelta(days=shift)).isoformat()
        assert usage.statistics(timezone=PARIS, start_date=other, end_date=other)["calls_count"] == 0


@pytest.mark.p1
@pytest.mark.parametrize("route", ["statistics", "history", "export"])
@pytest.mark.parametrize("timezone", ["Europe/Atlantide", "", "Europe", "../UTC"])
def test_fuseau_inconnu(usage: Usage, route: str, timezone: str) -> None:
    """Refusé avant toute lecture."""
    response = usage.client.get(f"{USAGE}/{route}", params={"timezone": timezone})
    assert response.status_code == 422, response.text


@pytest.mark.p1
@pytest.mark.parametrize(("change", "hours"), [(date(2026, 3, 29), 23), (date(2026, 10, 25), 25)])
def test_changement_d_heure(usage: Usage, change: date, hours: int) -> None:
    """Un appel par heure : jours de 23 et de 25 heures, aucun appel perdu ni compté deux fois."""
    start = datetime.combine(change - timedelta(days=2), datetime.min.time(), ZoneInfo(PARIS)).astimezone(UTC)
    for hour in range(24 * 4 + hours):
        usage.call(timestamp=start + timedelta(hours=hour))

    def counts(first: int, last: int) -> Dict[str, Any]:
        """Chiffres entre deux jours comptés depuis le changement d'heure."""
        bounds = {"start_date": change + timedelta(days=first), "end_date": change + timedelta(days=last)}
        return usage.statistics(timezone=PARIS, **{k: v.isoformat() for k, v in bounds.items()})

    whole = counts(-2, 2)
    assert [d["calls_count"] for d in whole["days"]] == [24, 24, hours, 24, 24]
    assert whole["calls_count"] == 24 * 4 + hours
    after = counts(1, 2)
    assert (after["previous"]["start_date"], after["previous"]["end_date"]) == (
        (change - timedelta(days=1)).isoformat(),
        change.isoformat(),
    )
    assert (after["calls_count"], after["previous"]["calls_count"]) == (48, 24 + hours)


@pytest.mark.p0
@pytest.mark.parametrize("filters", [{}, {"model": "modele-a"}, {"account": "auteur-b"}])
def test_memes_totaux_partout(usage: Usage, filters: Dict[str, str]) -> None:
    """Jours, chiffres, historique et export portent sur les mêmes appels."""
    start = _paris(2026, 12, 1, 0, 5)
    for index in range(130):
        usage.call(
            timestamp=start + timedelta(hours=index * 3.5),
            model_name="modele-a" if index % 3 else "modele-b",
            billable_user_id="auteur-a" if index % 2 else "auteur-b",
            estimated_cost=0.0001234 * (index + 1),
            success=index % 7 != 0,
            interrupted=index % 14 == 0,
        )
    for turn in range(3):
        usage.call(
            timestamp=_paris(2026, 12, 5, 23, 59) + timedelta(minutes=turn),
            request_id="recherche",
            endpoint=SELECT_CONTEXT_ENDPOINT,
            action="context_search",
            billable_user_id="auteur-b",
        )

    params = {"timezone": PARIS, **filters}
    stats = usage.statistics(**params)
    first = usage.history(**params, page_size=50)
    records = [
        record
        for page in range(1, first["total_pages"] + 1)
        for record in usage.history(**params, page_size=50, page=page)["records"]
    ]
    rows = _csv_rows(usage.export(**params))

    count = stats["calls_count"]
    assert count > 0
    assert [sum(d["calls_count"] for d in stats["days"]), len(records), first["total"], len(rows)] == [count] * 4
    cost = pytest.approx(stats["total_cost"], abs=1e-9)
    assert sum(d["total_cost"] for d in stats["days"]) == cost
    assert sum(c["cost"] for d in stats["days"] for c in d["cost_by_model"]) == cost
    assert sum(r["estimated_cost"] for r in records) == cost
    assert sum(_number(r["Coût (€)"]) for r in rows) == pytest.approx(stats["total_cost"] * USD_TO_EUR_RATE, abs=1e-9)
    for field, outcome, label in (
        ("success_count", "success", "Réussi"),
        ("error_count", "failure", "Échec"),
        ("interrupted_count", "interrupted", "Interrompu"),
    ):
        assert (
            stats[field]
            == sum(d[field] for d in stats["days"])
            == sum(r["outcome"] == outcome for r in records)
            == sum(r["Statut"] == label for r in rows)
        )


@pytest.mark.p1
def test_recherche_a_cheval_sur_le_debut(usage: Usage) -> None:
    """Une recherche à plusieurs tours compte une fois, le jour de son départ, dans une seule période."""
    for turn in range(3):
        usage.call(
            1000,
            timestamp=_paris(2026, 12, 9, 23, 59) + timedelta(minutes=turn),
            request_id="recherche",
            endpoint=SELECT_CONTEXT_ENDPOINT,
            action="context_search",
        )
    stats = usage.statistics(timezone=PARIS, start_date="2026-12-10", end_date="2026-12-10")
    assert (stats["calls_count"], stats["days"]) == (0, [])
    assert (stats["previous"]["calls_count"], stats["previous"]["median_duration_ms"]) == (1, 3000)


@pytest.mark.p1
def test_rien_avant_et_mesure_absente(usage: Usage) -> None:
    """Sans appel avant : zéro appel, daté ; sous 20 réussis avant : pas de 95e centile."""
    for index in range(20):
        usage.call(100 * (index + 1), minutes=index)
    empty = usage.statistics()["previous"]
    assert empty == {
        "start_date": "2026-11-11",
        "end_date": "2026-11-30",
        "calls_count": 0,
        "success_count": 0,
        "error_count": 0,
        "interrupted_count": 0,
        "median_duration_ms": None,
        "p95_duration_ms": None,
        "total_cost": 0.0,
    }
    usage.call(500, timestamp=NOON - timedelta(days=20), success=False)
    usage.call(700, timestamp=NOON - timedelta(days=20))
    stats = usage.statistics()
    assert stats["p95_duration_ms"] == 1900
    assert (stats["previous"]["median_duration_ms"], stats["previous"]["p95_duration_ms"]) == (700, None)


@pytest.mark.p1
@pytest.mark.parametrize(
    ("start", "end"),
    [("0002-12-01", "2026-12-20"), ("0001-01-01", "9999-12-31"), ("2026-12-20", "2026-12-01"), (None, "0001-01-05")],
)
def test_annee_a_demi_tapee(usage: Usage, start: str | None, end: str) -> None:
    """Aucune des trois lectures n'échoue, et une période sans calendrier avant n'a pas d'écart."""
    usage.call()
    for route in ("statistics", "history", "export"):
        for zone in ("UTC", PARIS, "America/Los_Angeles", "Pacific/Auckland"):
            params = {"start_date": start, "end_date": end, "timezone": zone}
            response = usage.client.get(
                f"{USAGE}/{route}", params={k: v for k, v in params.items() if v is not None}
            )
            assert response.status_code == 200, response.text
            if route == "statistics":
                assert response.json()["previous"] is None


@pytest.mark.p1
def test_periode_par_defaut_au_jour_de_l_auteur(usage: Usage, monkeypatch: pytest.MonkeyPatch) -> None:
    """« Aujourd'hui » se lit à l'horloge de l'auteur."""

    class Clock(datetime):
        """Horloge arrêtée à 23 h 30 UTC : déjà demain à Paris."""

        @classmethod
        def now(cls, tz: Any = None) -> datetime:
            """Instant fixe."""
            return datetime(2026, 12, 10, 23, 30, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr("api.routers.llm_usage.datetime", Clock)
    stats = usage.client.get(f"{USAGE}/statistics", params={"timezone": PARIS}).json()
    assert (stats["start_date"], stats["end_date"]) == ("2026-11-12", "2026-12-11")


@pytest.mark.p0
def test_export_de_toutes_les_pages(usage: Usage) -> None:
    """Trois pages d'historique : 120 lignes, de la plus récente à la plus ancienne, même coût."""
    for index in range(120):
        usage.call(minutes=index, estimated_cost=0.000001 * (index + 1))
    assert usage.history()["total_pages"] == 3
    response = usage.client.get(
        f"{USAGE}/export", params={"start_date": "2026-12-01", "end_date": "2026-12-20", "timezone": PARIS}
    )
    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    assert 'filename="usage-ia_2026-12-01_2026-12-20.csv"' in response.headers["content-disposition"]
    rows = _csv_rows(response.content)
    assert len(rows) == 120
    assert (rows[0]["Date"], rows[-1]["Date"]) == ("2026-12-10 14:59:00", "2026-12-10 13:00:00")
    assert sum(_number(r["Coût (€)"]) for r in rows) == pytest.approx(usage.statistics()["total_cost"] * USD_TO_EUR_RATE, abs=1e-8)


@pytest.mark.p0
def test_export_identique_pour_tous(usage: Usage) -> None:
    """Un seul des deux comptes peut ouvrir la scène : même fichier, titres seuls."""
    usage.scene("id-du-lac", "Le lac", node("n-prix", title="Le prix"), node("n-muet", line="Texte de la réplique"))
    usage.scene("id-sans-titre", "", node("START", line="Première réplique secrète"))
    links: List[Dict[str, Any]] = [
        {"dialogue_id": "id-du-lac", "node_id": "n-prix"},
        {"dialogue_id": "id-du-lac.json", "node_id": "n-muet"},
        {"dialogue_id": "id-du-lac", "node_id": "n-supprimee"},
        {"dialogue_id": "id-du-lac"},
        {"dialogue_id": "id-sans-titre", "node_id": "START"},
        {"dialogue_id": "id-supprimee", "node_id": "n-prix"},
        {"success": False, "error_message": "clé refusée", "prompt": "prompt secret", "output_text": "sortie secrète"},
    ]
    for minute, link in enumerate(links):
        usage.call(minutes=minute, **link)
    variant = usage.call(minutes=10, action="variant", dialogue_id="id-du-lac", node_id="n-neuve")
    usage.journal("id-du-lac", "n-prix", option(variant, "Une autre option"))

    mine = usage.export()
    usage.reader = usage_user("auteur-b")
    assert usage.export() == mine

    rows = list(reversed(_csv_rows(mine)))
    assert [(r["Scène"], r["Réplique"]) for r in rows] == [
        ("Le lac", "Le prix"),
        ("Le lac", ""),
        ("Le lac", ""),
        ("Le lac", ""),
        ("", ""),
        ("", ""),
        ("", ""),
        ("Le lac", "Le prix"),
    ]
    text = mine.decode("utf-8-sig")
    for secret in ("id-", "n-", "START", "secr", "Texte de", "Une autre", "refusée"):
        assert secret not in text, secret
