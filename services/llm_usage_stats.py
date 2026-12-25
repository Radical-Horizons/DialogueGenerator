"""Durées, issues et groupes des appels au modèle : fonctions pures du suivi d'usage.

Les chiffres et l'historique de l'écran partent des mêmes :class:`UsageCall`, donc du même
regroupement et des mêmes filtres : ils ne peuvent pas se contredire.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, tzinfo
from typing import Callable, Dict, Final, List, Literal, Optional, Sequence, Tuple

from models.llm_usage import SELECT_CONTEXT_ENDPOINT
from services.llm_usage_action import UNKNOWN_LABEL, action_label, action_of
from services.repositories.llm_usage_repository import LLMUsageCostLine

UsageOutcome = Literal["success", "failure", "interrupted"]
UsageSort = Literal["date_desc", "date_asc", "duration_desc", "duration_asc"]

P95_MIN_SUCCESSES: Final = 20
"""Sous ce nombre d'appels réussis, un p95 ne serait que le plus long d'entre eux."""

UNKNOWN_ACCOUNT_KEY: Final = "__unknown__"
"""Valeur de filtre des appels sans compte enregistré."""

_ACCOUNT_NOT_RECORDED: Final = "default_user"


@dataclass(frozen=True)
class UsageCall:
    """Un appel tel que l'auteur le compte : une recherche de fiches en est un seul, tous tours compris."""

    record: LLMUsageCostLine
    """Record inscrit, le dernier d'une recherche : il en porte l'issue."""
    timestamp: datetime
    action: Optional[str]
    account: Optional[str]
    outcome: UsageOutcome
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    cost_usd: float
    duration_ms: int


@dataclass(frozen=True)
class DurationFigures:
    """Durées des appels réussis d'un ensemble ; ``None`` quand il y en a trop peu."""

    calls_count: int
    success_count: int
    median_ms: Optional[float]
    p95_ms: Optional[int]


@dataclass(frozen=True)
class PeriodFigures:
    """Chiffres d'un ensemble d'appels : la période, celle d'avant ou un seul jour."""

    durations: DurationFigures
    error_count: int
    """Hors arrêts de l'auteur."""
    interrupted_count: int
    total_tokens: int
    cost_usd: float


@dataclass(frozen=True)
class UsageDay:
    """Appels partis un même jour de l'auteur."""

    day: date
    figures: PeriodFigures
    cost_by_model: Dict[str, float]


@dataclass(frozen=True)
class DurationGroup:
    """Durées d'un type d'action ou d'un modèle."""

    key: Optional[str]
    label: str
    figures: DurationFigures


def aware(moment: datetime) -> datetime:
    """Rend comparables les horodatages anciens (naïfs) et récents (UTC)."""
    return moment if moment.tzinfo is not None else moment.replace(tzinfo=UTC)


def _account_of(record: LLMUsageCostLine) -> Optional[str]:
    """Compte de l'appel, ``None`` s'il n'a pas été enregistré."""
    account = record.billable_user_id
    return account if account and account != _ACCOUNT_NOT_RECORDED else None


def _outcome_of(record: LLMUsageCostLine) -> UsageOutcome:
    """Issue d'un appel."""
    if record.success:
        return "success"
    return "interrupted" if record.interrupted else "failure"


def _call_of(records: Sequence[LLMUsageCostLine]) -> UsageCall:
    """Réunit les records d'un même appel, du plus ancien au plus récent."""
    last = records[-1]
    return UsageCall(
        record=last,
        timestamp=aware(records[0].timestamp),
        action=action_of(last),
        account=_account_of(last),
        outcome=_outcome_of(last),
        prompt_tokens=sum(r.prompt_tokens for r in records),
        completion_tokens=sum(r.completion_tokens for r in records),
        total_tokens=sum(r.total_tokens for r in records),
        cost_usd=sum(r.estimated_cost for r in records),
        duration_ms=sum(r.duration_ms for r in records),
    )


def group_calls(records: Sequence[LLMUsageCostLine]) -> List[UsageCall]:
    """Convertit des records en appels ; les tours d'une même recherche de fiches n'en font qu'un.

    Args:
        records: Records dans un ordre quelconque.

    Returns:
        Les appels, du plus récent au plus ancien.
    """
    ordered = sorted(records, key=lambda r: aware(r.timestamp))
    searches: Dict[str, List[LLMUsageCostLine]] = defaultdict(list)
    calls: List[UsageCall] = []
    for record in ordered:
        if record.endpoint == SELECT_CONTEXT_ENDPOINT:
            searches[record.request_id].append(record)
        else:
            calls.append(_call_of([record]))
    calls.extend(_call_of(turns) for turns in searches.values())
    return sort_calls(calls, "date_desc")


def local_day(call: UsageCall, zone: tzinfo) -> date:
    """Jour de départ d'un appel, de minuit à minuit dans le fuseau de l'auteur."""
    return call.timestamp.astimezone(zone).date()


def calls_in_period(
    calls: Sequence[UsageCall], start_date: date, end_date: date, zone: tzinfo = UTC
) -> List[UsageCall]:
    """Appels partis entre deux jours de l'auteur, bornes incluses."""
    return [c for c in calls if start_date <= local_day(c, zone) <= end_date]


def previous_period(start_date: date, end_date: date) -> Optional[Tuple[date, date]]:
    """Même nombre de jours, juste avant ; ``None`` si la période est vide ou remonte trop loin."""
    if start_date > end_date:
        return None
    try:
        return start_date - (end_date - start_date) - timedelta(days=1), start_date - timedelta(days=1)
    except OverflowError:
        # Année à demi tapée (« 0002 ») : il n'y a pas de calendrier avant.
        return None


def filter_calls(
    calls: Sequence[UsageCall],
    model_name: Optional[str] = None,
    account: Optional[str] = None,
) -> List[UsageCall]:
    """Appels d'un modèle et d'un compte (:data:`UNKNOWN_ACCOUNT_KEY` : compte non enregistré)."""
    wanted_account = None if account == UNKNOWN_ACCOUNT_KEY else account
    return [
        c
        for c in calls
        if (not model_name or c.record.model_name == model_name)
        and (not account or c.account == wanted_account)
    ]


def sort_calls(calls: Sequence[UsageCall], sort: UsageSort) -> List[UsageCall]:
    """Trie des appels ; à durée égale, le plus récent d'abord."""
    if sort == "date_asc":
        return sorted(calls, key=lambda c: c.timestamp)
    by_date = sorted(calls, key=lambda c: c.timestamp, reverse=True)
    if sort == "date_desc":
        return by_date
    # `sorted` est stable, `reverse=True` compris.
    return sorted(by_date, key=lambda c: c.duration_ms, reverse=sort == "duration_desc")


def median(values: Sequence[int]) -> Optional[float]:
    """Médiane exacte, moyenne des deux valeurs du milieu si leur nombre est pair."""
    if not values:
        return None
    ordered = sorted(values)
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return float(ordered[middle])
    return (ordered[middle - 1] + ordered[middle]) / 2


def p95(values: Sequence[int]) -> Optional[int]:
    """Plus petite valeur que 95 % des valeurs ne dépassent pas (la 19e sur 20)."""
    if len(values) < P95_MIN_SUCCESSES:
        return None
    # Arrondi supérieur en entiers : `ceil(0.95 * n)` dépend de l'erreur d'arrondi du flottant.
    rank = (95 * len(values) + 99) // 100
    return sorted(values)[rank - 1]


def duration_figures(calls: Sequence[UsageCall]) -> DurationFigures:
    """Compte des appels, et durées de ceux qui ont réussi."""
    durations = [c.duration_ms for c in calls if c.outcome == "success"]
    return DurationFigures(
        calls_count=len(calls),
        success_count=len(durations),
        median_ms=median(durations),
        p95_ms=p95(durations),
    )


def period_figures(calls: Sequence[UsageCall]) -> PeriodFigures:
    """Chiffres d'un ensemble d'appels ; une interruption n'est jamais un échec."""
    return PeriodFigures(
        durations=duration_figures(calls),
        error_count=sum(1 for c in calls if c.outcome == "failure"),
        interrupted_count=sum(1 for c in calls if c.outcome == "interrupted"),
        total_tokens=sum(c.total_tokens for c in calls),
        cost_usd=sum(c.cost_usd for c in calls),
    )


def usage_days(calls: Sequence[UsageCall], zone: tzinfo) -> List[UsageDay]:
    """Chiffres de chaque jour qui a un appel, du plus ancien au plus récent."""
    by_day: Dict[date, List[UsageCall]] = defaultdict(list)
    for call in calls:
        by_day[local_day(call, zone)].append(call)
    days: List[UsageDay] = []
    for day, members in sorted(by_day.items()):
        costs: Dict[str, float] = defaultdict(float)
        for call in members:
            costs[call.record.model_name] += call.cost_usd
        days.append(UsageDay(day, period_figures(members), dict(sorted(costs.items()))))
    return days


def _groups(
    calls: Sequence[UsageCall],
    key_of: Callable[[UsageCall], Optional[str]],
    label_of: Callable[[Optional[str]], str],
) -> List[DurationGroup]:
    """Durées par clé, le groupe le plus nombreux d'abord, « Autre » en dernier."""
    by_key: Dict[Optional[str], List[UsageCall]] = defaultdict(list)
    for call in calls:
        by_key[key_of(call)].append(call)
    groups = [DurationGroup(key, label_of(key), duration_figures(members)) for key, members in by_key.items()]
    return sorted(groups, key=lambda g: (g.key is None, -g.figures.calls_count, g.label))


def groups_by_action(calls: Sequence[UsageCall]) -> List[DurationGroup]:
    """Durées par type d'action."""
    return _groups(calls, lambda c: c.action, action_label)


def groups_by_model(calls: Sequence[UsageCall]) -> List[DurationGroup]:
    """Durées par modèle."""
    return _groups(calls, lambda c: c.record.model_name, lambda name: name or UNKNOWN_LABEL)


def models_present(calls: Sequence[UsageCall]) -> List[str]:
    """Modèles appelés, par ordre alphabétique."""
    return sorted({c.record.model_name for c in calls})


def accounts_present(calls: Sequence[UsageCall]) -> List[Optional[str]]:
    """Comptes qui ont appelé un modèle, par ordre alphabétique ; ``None`` en dernier."""
    accounts = {c.account for c in calls}
    named: List[Optional[str]] = sorted((a for a in accounts if a is not None), key=str.casefold)
    return named + ([None] if None in accounts else [])


def account_label(account: Optional[str]) -> str:
    """Nom affiché d'un compte."""
    return account or UNKNOWN_LABEL
