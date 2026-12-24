"""Tests pour le service DialogueGenerationService."""
import pytest
from unittest.mock import MagicMock
from services.dialogue_generation_service import DialogueGenerationService
from core.context.context_builder import ContextBuilder
from core.prompt.prompt_engine import PromptEngine


@pytest.fixture
def mock_context_builder():
    """Mock du ContextBuilder."""
    return MagicMock(spec=ContextBuilder)


@pytest.fixture
def mock_prompt_engine():
    """Mock du PromptEngine."""
    return MagicMock(spec=PromptEngine)


@pytest.mark.unit
class TestDialogueGenerationService:
    """Tests pour DialogueGenerationService."""

    @pytest.mark.p1
    def test_init(self, mock_context_builder, mock_prompt_engine):
        """Test d'initialisation du service."""
        service = DialogueGenerationService(
            context_builder=mock_context_builder,
            prompt_engine=mock_prompt_engine
        )
        
        assert service.context_builder == mock_context_builder
        assert service.prompt_engine == mock_prompt_engine
