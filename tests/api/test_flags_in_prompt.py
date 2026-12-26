"""Flags in-game choisis pour une première réplique : ils arrivent dans le prompt envoyé au modèle."""
from typing import Any, Callable

from core.prompt.prompt_engine import BuiltPrompt

REACTION = "Le PNJ doit réagir/mentionner explicitement au moins 1 flag in-game"


def _scene(**fields: Any) -> dict[str, Any]:
    return {
        "user_instructions": "Une rencontre courte.",
        "context_selections": {"characters_full": ["Test Character"]},
        "max_context_tokens": 100_000,
        **fields,
    }


def test_flags_reach_the_prompt(opening_prompt: Callable[..., BuiltPrompt]) -> None:
    """Chaque flag avec sa valeur, et la consigne d'y réagir."""
    raw_prompt = opening_prompt(
        **_scene(
            in_game_flags=[
                {"id": "PLAYER_KILLED_BOSS", "value": True, "category": "Event"},
                {"id": "ALLIED_WITH_CULTE", "value": False},
                {"id": "CURRENT_EFFORT", "value": 2, "category": "Stat"},
            ]
        )
    ).raw_prompt

    assert "[FLAGS IN-GAME]" in raw_prompt
    assert "PLAYER_KILLED_BOSS=true" in raw_prompt
    assert "ALLIED_WITH_CULTE=false" in raw_prompt
    assert "CURRENT_EFFORT=2" in raw_prompt
    assert REACTION in raw_prompt


def test_a_scene_without_flags_says_nothing_about_them(opening_prompt: Callable[..., BuiltPrompt]) -> None:
    """Ni la ligne des flags, ni la consigne d'y réagir."""
    raw_prompt = opening_prompt(**_scene()).raw_prompt

    assert "[FLAGS IN-GAME]" not in raw_prompt
    assert REACTION not in raw_prompt
