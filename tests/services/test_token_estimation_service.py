"""Tests pour TokenEstimationService (estimation tokens prompt + completion)."""
import pytest
from services.token_estimation_service import (
    INTENT_NOTE_COMPLETION_TOKENS,
    REASONING_TOKENS_BY_EFFORT,
    TokenEstimationService,
    expected_completion_tokens,
)


@pytest.fixture
def service():
    """Instance du service sans mock (utilise tiktoken ou fallback)."""
    return TokenEstimationService()


def test_estimate_tokens_returns_tuple(service):
    """estimate_tokens retourne (prompt_tokens, completion_tokens)."""
    result = service.estimate_tokens("Hello world", "gpt-4o")
    assert isinstance(result, tuple)
    assert len(result) == 2
    prompt_tokens, completion_tokens = result
    assert isinstance(prompt_tokens, int)
    assert isinstance(completion_tokens, int)
    assert prompt_tokens >= 0
    assert completion_tokens >= 0


def test_estimate_tokens_prompt_length_affects_prompt_tokens(service):
    """Un prompt plus long donne plus de prompt_tokens."""
    short_result = service.estimate_tokens("Hi", "gpt-4o")
    long_text = "x" * 400  # ~100 tokens avec approx 4 chars/token
    long_result = service.estimate_tokens(long_text, "gpt-4o")
    assert long_result[0] >= short_result[0]
    assert long_result[0] >= 1


def test_estimate_tokens_completion_estimated_positive(service):
    """completion_tokens estimé est positif (estimation par nœud)."""
    result = service.estimate_tokens("Instructions", "gpt-4o")
    assert result[1] >= 1


def test_estimate_tokens_empty_prompt(service):
    """Prompt vide : prompt_tokens 0 ou 1, completion toujours estimé."""
    result = service.estimate_tokens("", "gpt-4o")
    assert result[0] in (0, 1)
    assert result[1] >= 1


def test_estimate_tokens_model_id_accepted(service):
    """model_id est accepté (utilisé pour encodage ou ignoré selon impl)."""
    result = service.estimate_tokens("Test", "gpt-4o")
    assert result[0] >= 0
    result2 = service.estimate_tokens("Test", "mistral-small")
    assert result2[0] >= 0


def test_expected_completion_adds_reasoning_and_intent_note():
    """Sortie facturée = texte écrit + note d'intention + raisonnement."""
    assert expected_completion_tokens(350, "gpt-6.1-terra", reasoning_effort="none") == 350
    assert expected_completion_tokens(350, "gpt-6.1-terra", reasoning_effort="high") == (
        350 + REASONING_TOKENS_BY_EFFORT["high"]
    )
    assert expected_completion_tokens(350, "gpt-6.1-terra", reasoning_effort="none", intent_notes=True) == (
        350 + INTENT_NOTE_COMPLETION_TOKENS
    )


def test_expected_completion_without_effort_is_the_api_default():
    """Effort omis : l'API raisonne en « medium », elle ne s'en passe pas."""
    assert expected_completion_tokens(350, "gpt-6-luna") == 350 + REASONING_TOKENS_BY_EFFORT["medium"]


def test_expected_completion_uses_the_effort_really_sent():
    """Sol refuse « none » et l'ancien « minimal » n'existe plus : les deux partent en « low »."""
    low = 350 + REASONING_TOKENS_BY_EFFORT["low"]
    assert expected_completion_tokens(350, "gpt-6.2-sol", reasoning_effort="none") == low
    assert expected_completion_tokens(350, "gpt-6.1-terra", reasoning_effort="minimal") == low


def test_expected_completion_of_a_model_without_reasoning():
    """Mistral, OpenRouter et le modèle factice ignorent l'effort."""
    for model in ("mistral-small-latest", "aion-labs/aion-2.0", "dummy"):
        assert expected_completion_tokens(350, model, reasoning_effort="max") == 350


def test_max_length_caps_the_whole_answer():
    """La longueur maximale est un plafond, raisonnement compris, jamais la longueur attendue."""
    assert expected_completion_tokens(350, "gpt-6.1-terra", reasoning_effort="max", max_completion_tokens=500) == 500
    assert expected_completion_tokens(350, "gpt-6.1-terra", max_completion_tokens=64_000) == (
        expected_completion_tokens(350, "gpt-6.1-terra")
    )
