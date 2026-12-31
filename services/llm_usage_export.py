"""Export CSV des appels au modèle, lisible dans un tableur français.

Le fichier est le même pour tous les comptes : il ne porte que les titres de la scène et de la
réplique, jamais un identifiant, un extrait de texte, un prompt ni un message d'erreur.
"""
from __future__ import annotations

import csv
import io
from datetime import tzinfo
from typing import Callable, Final, List, Mapping, Optional, Sequence

from services.csv_cells import csv_safe
from services.llm_cost_estimation import USD_TO_EUR_RATE
from services.llm_usage_action import action_label
from services.llm_usage_reply import ReplyTitles
from services.llm_usage_stats import UsageCall, UsageOutcome, account_label

EXPORT_COLUMNS: Final = (
    "Date",
    "Action",
    "Modèle",
    "Compte",
    "Scène",
    "Réplique",
    "Tokens envoyés",
    "Tokens reçus",
    "Tokens",
    "Coût (€)",
    "Durée (s)",
    "Statut",
)

_OUTCOME_LABELS: Final[Mapping[UsageOutcome, str]] = {
    "success": "Réussi",
    "failure": "Échec",
    "interrupted": "Interrompu",
}

_COST_DECIMALS: Final = 10
"""Assez pour un token au tarif le plus bas : la somme de la colonne reste le total de l'écran."""


def decimal_cell(value: float, decimals: int) -> str:
    """Nombre à virgule décimale, sans séparateur de milliers, exposant ni zéro inutile."""
    text = f"{value:.{decimals}f}"
    return (text.rstrip("0").rstrip(".") if "." in text else text).replace(".", ",")


def _text_cell(value: Optional[str]) -> str:
    """Texte sur une seule ligne, sans effet dans un tableur."""
    return csv_safe(" ".join((value or "").split()))


def _row(call: UsageCall, titles: ReplyTitles, zone: tzinfo) -> List[str]:
    """Ligne d'un appel, dans l'ordre de :data:`EXPORT_COLUMNS`."""
    return [
        call.timestamp.astimezone(zone).strftime("%Y-%m-%d %H:%M:%S"),
        _text_cell(action_label(call.action)),
        _text_cell(call.record.model_name),
        _text_cell(account_label(call.account)),
        _text_cell(titles.scene),
        _text_cell(titles.reply),
        str(call.prompt_tokens),
        str(call.completion_tokens),
        str(call.total_tokens),
        decimal_cell(call.cost_usd * USD_TO_EUR_RATE, _COST_DECIMALS),
        decimal_cell(call.duration_ms / 1000, 3),
        _OUTCOME_LABELS[call.outcome],
    ]


def usage_csv(
    calls: Sequence[UsageCall],
    titles_of: Callable[[UsageCall], ReplyTitles],
    zone: tzinfo,
) -> bytes:
    """Fichier CSV des appels, dans l'ordre reçu.

    Args:
        calls: Appels à écrire, un par ligne.
        titles_of: Titres de la scène et de la réplique d'un appel.
        zone: Fuseau de l'auteur, celui des dates.

    Returns:
        UTF-8 avec BOM : sans lui, Excel lit les accents de travers.
    """
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow(EXPORT_COLUMNS)
    writer.writerows(_row(call, titles_of(call), zone) for call in calls)
    return buffer.getvalue().encode("utf-8-sig")
