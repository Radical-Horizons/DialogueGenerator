"""Garde Réputation FR94 : le palier se calcule, il ne se stocke pas."""

from __future__ import annotations

from typing import Any


def validate_dialogue_flags_do_not_store_rep_palier(
    dialogue_flags: list[dict[str, Any]],
) -> list[dict[str, str]]:
    """Signale les flags qui tentent de persister un RepPalier runtime."""
    errors: list[dict[str, str]] = []
    for index, flag in enumerate(dialogue_flags):
        flag_id = str(flag.get("flagId", ""))
        if flag_id.startswith("RepPalier"):
            errors.append(
                {
                    "code": "reputation_palier_runtime_only",
                    "path": f"dialogueFlags[{index}]",
                    "message": (
                        "RepPalier est calculé à la volée depuis la Réputation numérique, "
                        "ne le stockez pas dans dialogueFlags."
                    ),
                }
            )
    return errors
