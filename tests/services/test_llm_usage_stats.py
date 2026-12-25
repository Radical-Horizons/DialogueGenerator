"""Durées, issues et groupes des appels au modèle (story 13.1, matrice)."""
from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any, List, Optional, Tuple
from zoneinfo import ZoneInfo

import pytest

from models.llm_usage import (
    AI_CONVERSATION_ENDPOINT,
    OPENING_ENDPOINT,
    REWRITE_SPAN_ENDPOINT,
    SELECT_CONTEXT_ENDPOINT,
    LLMUsageRecord,
)
from services.llm_usage_action import action_for_new_call, action_label, action_of, usage_action
from services.llm_usage_stats import (
    UNKNOWN_ACCOUNT_KEY,
    account_label,
    accounts_present,
    calls_in_period,
    duration_figures,
    filter_calls,
    group_calls,
    groups_by_action,
    groups_by_model,
    median,
    models_present,
    p95,
    period_figures,
    previous_period,
    sort_calls,
    usage_days,
)
from services.repositories.llm_usage_repository import LLMUsageCostLine

NOON = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)


def _record(duration_ms: int = 1000, *, minutes: float = 0, **extra: Any) -> LLMUsageCostLine:
    """Appel réussi ; ``minutes`` après midi."""
    values: dict[str, Any] = {
        "request_id": f"r-{minutes}-{duration_ms}",
        "timestamp": NOON + timedelta(minutes=minutes),
        "model_name": "modele-a",
        "prompt_tokens": 90,
        "completion_tokens": 10,
        "total_tokens": 100,
        "estimated_cost": 0.01,
        "duration_ms": duration_ms,
        "success": True,
        "endpoint": "unknown",
        "action": "continuation",
        "billable_user_id": "auteur-a",
    }
    return LLMUsageCostLine.from_record(LLMUsageRecord(**{**values, **extra}))


@pytest.mark.parametrize(
    ("values", "expected"), [([], None), ([5], 5), ([9, 1, 4], 4), ([1, 2, 4, 9], 3), ([1, 2], 1.5)]
)
def test_mediane_exacte(values: List[int], expected: Optional[float]) -> None:
    """Valeur du milieu, ou moyenne des deux du milieu."""
    assert median(values) == expected


@pytest.mark.parametrize(
    ("count", "expected"),
    [(19, None), (20, 19), (21, 20), (39, 38), (40, 38), (100, 95), (200, 190)],
)
def test_p95_est_une_duree_observee(count: int, expected: Optional[int]) -> None:
    """Rang exact, rien sous vingt appels réussis."""
    assert p95(list(range(count, 0, -1))) == expected


def test_durees_par_action_et_par_modele() -> None:
    """Deux modèles, trois actions : chaque groupe a ses chiffres, le plus nombreux d'abord."""
    records = [
        *[_record(i * 100, minutes=i) for i in range(1, 21)],
        *[_record(d, minutes=30 + d, action="variant", model_name="modele-b") for d in (300, 100, 200)],
        *[_record(d, minutes=60 + d, action=None) for d in (1, 2, 3, 4)],
        _record(9_999, minutes=90, action="lot", model_name="modele-b", success=False),
    ]
    calls = group_calls(records)

    overall = duration_figures(calls)
    assert (overall.calls_count, overall.success_count) == (28, 27)
    by_action = [
        (g.label, g.figures.calls_count, g.figures.median_ms, g.figures.p95_ms) for g in groups_by_action(calls)
    ]
    assert by_action == [
        ("Suite", 20, 1050, 1900),
        ("Variante", 3, 200, None),
        ("Lot", 1, None, None),
        ("Autre", 4, 2.5, None),
    ]
    by_model = [(g.label, g.figures.calls_count, g.figures.median_ms) for g in groups_by_model(calls)]
    assert by_model == [("modele-a", 24, 850), ("modele-b", 4, 200)]


def test_types_et_recherche_en_un_seul_appel() -> None:
    """Une suite, une variante, un lot de deux, une recherche de trois tours."""
    turns = [
        _record(
            1000 * (i + 1), minutes=10 + i, request_id="recherche", action=None, endpoint=SELECT_CONTEXT_ENDPOINT
        )
        for i in range(3)
    ]
    calls = group_calls(
        [
            _record(minutes=1),
            _record(minutes=2, action="variant"),
            _record(minutes=3, action="lot", request_id="lot"),
            _record(minutes=4, action="lot", request_id="lot"),
            *turns,
        ]
    )
    counts = {g.label: g.figures.calls_count for g in groups_by_action(calls)}
    assert counts == {"Suite": 1, "Variante": 1, "Lot": 2, "Recherche de fiches": 1}

    search = next(c for c in calls if c.action == "context_search")
    assert search.duration_ms == 6000
    assert search.cost_usd == pytest.approx(0.03)
    assert search.total_tokens == 300
    assert search.timestamp == turns[0].timestamp


def test_recherche_porte_l_issue_de_son_dernier_tour() -> None:
    """Un tour en échec après deux réussis : la recherche a échoué."""
    calls = group_calls(
        [
            _record(minutes=i, request_id="s", endpoint=SELECT_CONTEXT_ENDPOINT, success=i < 2)
            for i in range(3)
        ]
    )
    assert [c.outcome for c in calls] == ["failure"]


def test_echec_et_arret_comptes_a_part_hors_des_durees() -> None:
    """Ni l'échec ni l'arrêt n'entrent dans les durées ; leur coût reste."""
    calls = group_calls(
        [
            _record(1000, minutes=1),
            _record(90_000, minutes=2, success=False),
            _record(80_000, minutes=3, success=False, interrupted=True),
        ]
    )
    assert sorted(c.outcome for c in calls) == ["failure", "interrupted", "success"]
    assert duration_figures(calls).median_ms == 1000
    assert sum(c.cost_usd for c in calls) == pytest.approx(0.03)


def test_filtres_par_modele_et_par_compte() -> None:
    """Le compte non enregistré se filtre aussi ; un compte inconnu ne rend rien."""
    calls = group_calls(
        [
            _record(minutes=1),
            _record(minutes=2, billable_user_id="auteur-b", model_name="modele-b"),
            _record(minutes=3, billable_user_id=None),
            _record(minutes=4, billable_user_id="default_user"),
        ]
    )
    assert accounts_present(calls) == ["auteur-a", "auteur-b", None]
    assert account_label(None) == "Autre"
    assert models_present(calls) == ["modele-a", "modele-b"]
    assert len(filter_calls(calls)) == 4
    assert len(filter_calls(calls, account="auteur-b", model_name="modele-b")) == 1
    assert filter_calls(calls, account="auteur-b", model_name="modele-a") == []
    assert len(filter_calls(calls, account=UNKNOWN_ACCOUNT_KEY)) == 2
    assert filter_calls(calls, account="personne") == []


def test_tris_et_horodatages_anciens_sans_fuseau() -> None:
    """Quatre tris ; à durée égale, le plus récent d'abord."""
    calls = group_calls(
        [
            _record(300, minutes=1, timestamp=datetime(2026, 12, 10, 12, 1)),
            _record(100, minutes=2),
            _record(300, minutes=3),
        ]
    )

    def minutes(sort: Any) -> List[int]:
        return [c.timestamp.minute for c in sort_calls(calls, sort)]

    assert minutes("date_desc") == [3, 2, 1]
    assert minutes("date_asc") == [1, 2, 3]
    assert minutes("duration_desc") == [3, 1, 2]
    assert minutes("duration_asc") == [2, 3, 1]


def test_periode_bornes_incluses_sur_le_depart_de_l_appel() -> None:
    """Une recherche partie avant minuit appartient au jour de son départ."""
    midnight = datetime(2026, 12, 11, tzinfo=UTC)
    calls = group_calls(
        [
            _record(
                request_id="s", timestamp=midnight + timedelta(seconds=s), endpoint=SELECT_CONTEXT_ENDPOINT
            )
            for s in (-5, 5)
        ]
    )
    assert len(calls_in_period(calls, date(2026, 12, 10), date(2026, 12, 10))) == 1
    assert calls_in_period(calls, date(2026, 12, 11), date(2026, 12, 11)) == []


def test_type_pose_par_la_route_sinon_deduit_de_l_endpoint() -> None:
    """La route l'emporte ; un ancien appel tire son type de son endpoint quand il le dit."""
    assert action_for_new_call("unknown") is None
    with usage_action("lot"):
        assert action_for_new_call("unknown") == "lot"
        with usage_action("variant"):
            assert action_for_new_call(OPENING_ENDPOINT) == "variant"
        assert action_for_new_call(OPENING_ENDPOINT) == "lot"
    assert action_for_new_call(OPENING_ENDPOINT) == "opening"

    labels = {
        endpoint: action_label(action_of(_record(action=None, endpoint=endpoint)))
        for endpoint in (OPENING_ENDPOINT, REWRITE_SPAN_ENDPOINT, AI_CONVERSATION_ENDPOINT, "unknown")
    }
    assert labels == {
        OPENING_ENDPOINT: "Première réplique",
        REWRITE_SPAN_ENDPOINT: "Réécriture",
        AI_CONVERSATION_ENDPOINT: "Discussion",
        "unknown": "Autre",
    }
    assert action_of(_record(action="type_disparu")) is None


@pytest.mark.parametrize(
    ("start", "end", "expected"),
    [
        (date(2026, 11, 25), date(2026, 12, 24), (date(2026, 10, 26), date(2026, 11, 24))),
        (date(2026, 12, 10), date(2026, 12, 10), (date(2026, 12, 9), date(2026, 12, 9))),
        (date(1, 1, 2), date(1, 1, 2), (date.min, date.min)),
        (date(1, 1, 2), date(1, 1, 3), None),
        (date.min, date.max, None),
        (date(2026, 12, 2), date(2026, 12, 1), None),
    ],
)
def test_periode_d_avant(start: date, end: date, expected: Optional[Tuple[date, date]]) -> None:
    """Même nombre de jours, juste avant."""
    assert previous_period(start, end) == expected


@pytest.mark.p1
def test_jours_au_fuseau_de_l_auteur() -> None:
    """23 h 30 UTC est déjà le lendemain à Paris ; seuls les jours avec un appel sont rendus."""
    calls = group_calls(
        [
            _record(1000, minutes=0),
            _record(3000, minutes=11.5 * 60, model_name="modele-b", estimated_cost=0.03),
            _record(9000, minutes=48 * 60, success=False),
            _record(9000, minutes=48 * 60 + 1, success=False, interrupted=True),
        ]
    )
    days = usage_days(calls, ZoneInfo("Europe/Paris"))
    assert [(d.day.day, d.figures.durations.median_ms, d.cost_by_model) for d in days] == [
        (10, 1000, {"modele-a": 0.01}),
        (11, 3000, {"modele-b": 0.03}),
        (12, None, {"modele-a": 0.02}),
    ]
    assert [d.day.day for d in usage_days(calls, UTC)] == [10, 12]
    last = days[-1].figures
    assert (last.durations.calls_count, last.error_count, last.interrupted_count) == (2, 1, 1)
    assert calls_in_period(calls, date(2026, 12, 11), date(2026, 12, 11), ZoneInfo("Europe/Paris")) == [
        c for c in calls if c.duration_ms == 3000
    ]


def test_chiffres_sans_appel() -> None:
    """Aucun appel : des zéros, aucune durée."""
    figures = period_figures([])
    assert (figures.durations.median_ms, figures.error_count, figures.total_tokens, figures.cost_usd) == (None, 0, 0, 0)
