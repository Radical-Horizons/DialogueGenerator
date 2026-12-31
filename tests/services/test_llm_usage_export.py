"""Export CSV de l'usage, lisible dans un tableur français (story 13.2)."""
from __future__ import annotations

import csv
import io
from datetime import UTC, datetime
from typing import Any, List
from zoneinfo import ZoneInfo

import pytest

from models.llm_usage import LLMUsageRecord
from services.csv_cells import csv_safe
from services.llm_usage_export import EXPORT_COLUMNS, decimal_cell, usage_csv
from services.llm_usage_reply import ReplyTitles
from services.llm_usage_stats import UsageCall, group_calls
from services.repositories.llm_usage_repository import LLMUsageCostLine

PARIS = ZoneInfo("Europe/Paris")


def _call(**extra: Any) -> UsageCall:
    """Appel réussi, à 14:18:05 à Paris."""
    values: dict[str, Any] = {
        "request_id": "r1",
        "timestamp": datetime(2026, 12, 11, 13, 18, 5, 250_000, tzinfo=UTC),
        "model_name": "gpt-6.2-sol",
        "prompt_tokens": 12_345,
        "completion_tokens": 678,
        "total_tokens": 13_023,
        "estimated_cost": 0.045678,
        "duration_ms": 17_900,
        "success": True,
        "endpoint": "unknown",
        "action": "continuation",
        "billable_user_id": "auteur-a",
    }
    return group_calls([LLMUsageCostLine.from_record(LLMUsageRecord(**{**values, **extra}))])[0]


def _rows(content: bytes) -> List[List[str]]:
    """Cellules du fichier."""
    return list(csv.reader(io.StringIO(content.decode("utf-8-sig"), newline=""), delimiter=";"))


@pytest.mark.p1
def test_une_ligne_au_format_francais() -> None:
    """BOM, point-virgule, virgule décimale, heure de l'auteur."""
    content = usage_csv([_call()], lambda _: ReplyTitles("Le lac", "Le prix"), PARIS)
    assert content.startswith(b"\xef\xbb\xbfDate;Action;")
    assert _rows(content) == [
        list(EXPORT_COLUMNS),
        [
            "2026-12-11 14:18:05", "Suite", "gpt-6.2-sol", "auteur-a", "Le lac", "Le prix",
            "12345", "678", "13023", "0,042663252", "17,9", "Réussi",
        ],
    ]
    assert EXPORT_COLUMNS == (
        "Date", "Action", "Modèle", "Compte", "Scène", "Réplique",
        "Tokens envoyés", "Tokens reçus", "Tokens", "Coût (€)", "Durée (s)", "Statut",
    )


@pytest.mark.p1
@pytest.mark.parametrize("title", ["=1+1", "+33", "-Non", "@tous", "  =1+1"])
def test_formule_neutralisee(title: str) -> None:
    """Un titre ne devient jamais une formule."""
    row = _rows(usage_csv([_call()], lambda _: ReplyTitles(title, title), PARIS))[1]
    assert row[4:6] == [f"'{title.strip()}"] * 2
    assert csv_safe(None) == ""


def test_titre_a_point_virgule_guillemet_et_retour() -> None:
    """Une ligne par appel, quoi que porte le titre."""
    rows = _rows(usage_csv([_call()], lambda _: ReplyTitles('Le "lac" ; la nuit\r\nsuite', None), PARIS))
    assert len(rows) == 2
    assert rows[1][4:6] == ['Le "lac" ; la nuit suite', ""]


@pytest.mark.parametrize(
    ("extra", "status"),
    [({"success": False}, "Échec"), ({"success": False, "interrupted": True}, "Interrompu")],
)
def test_statut_sans_message(extra: dict[str, Any], status: str) -> None:
    """L'issue se dit, jamais le message d'erreur."""
    content = usage_csv([_call(error_message="clé refusée", **extra)], lambda _: ReplyTitles(), PARIS)
    assert _rows(content)[1][-1] == status
    assert "refusée" not in content.decode("utf-8")


@pytest.mark.parametrize(
    ("value", "decimals", "expected"),
    [(0, 10, "0"), (0.0000004, 10, "0,0000004"), (1234.5, 3, "1234,5"), (100, 3, "100"), (120, 0, "120")],
)
def test_nombre_decimal(value: float, decimals: int, expected: str) -> None:
    """Ni exposant, ni séparateur de milliers, ni zéro inutile."""
    assert decimal_cell(value, decimals) == expected


def test_sans_appel() -> None:
    """Les en-têtes seuls."""
    assert _rows(usage_csv([], lambda _: ReplyTitles(), PARIS)) == [list(EXPORT_COLUMNS)]
