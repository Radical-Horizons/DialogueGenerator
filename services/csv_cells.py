"""Cellules CSV sans effet dans un tableur."""
from __future__ import annotations


def csv_safe(value: object) -> str:
    """Neutralise les cellules CSV pouvant déclencher des formules tableur."""
    text = "" if value is None else str(value)
    if text[:1] in {"=", "+", "-", "@"}:
        return f"'{text}"
    return text
