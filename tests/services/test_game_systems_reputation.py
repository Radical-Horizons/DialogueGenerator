"""Garde Réputation FR94 (Story 9.6 Task 4)."""

from services.game_systems_reputation import validate_dialogue_flags_do_not_store_rep_palier


def test_dialogue_flags_cannot_store_runtime_rep_palier() -> None:
    """Un RepPalier courant ne doit pas être persisté comme dialogueFlag."""
    errors = validate_dialogue_flags_do_not_store_rep_palier(
        [{"flagId": "RepPalier_PNJ_A_Admiration", "type": "enum", "initialValue": "Faveur"}],
    )

    assert errors == [
        {
            "code": "reputation_palier_runtime_only",
            "path": "dialogueFlags[0]",
            "message": "RepPalier est calculé à la volée depuis la Réputation numérique, ne le stockez pas dans dialogueFlags.",
        }
    ]
