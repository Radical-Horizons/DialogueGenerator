"""Tests pour prompt_engine.py"""
import pytest

from core.prompt.prompt_engine import PromptEngine, PromptInput


# TestPromptEngineBuildPrompt - tests pour build_prompt(PromptInput) nouvelle API unifiée

class TestPromptEngineBuildPrompt:
    """Tests pour build_prompt(PromptInput) - nouvelle API unifiée."""
    
    @pytest.fixture
    def prompt_engine(self):
        """Fixture pour créer une instance de PromptEngine."""
        return PromptEngine(system_prompt_template="Test system prompt")
    
    def test_build_prompt_produces_valid_output(self, prompt_engine):
        """Test que build_prompt() produit une sortie valide (format XML)."""
        prompt_input = PromptInput(
            user_instructions="Test instructions",
            npc_speaker_id="NPC1",
            scene_location={"lieu": "Test location"}
        )
        built = prompt_engine.build_prompt(prompt_input)
        
        assert isinstance(built.raw_prompt, str)
        assert isinstance(built.token_count, int)
        assert built.token_count > 0
        # Vérifier que c'est du XML
        assert built.raw_prompt.startswith('<?xml version="1.0" encoding="UTF-8"?>')
        # Vérifier la présence des éléments XML
        assert "<prompt>" in built.raw_prompt
        assert "NPC1" in built.raw_prompt
        assert "Test instructions" in built.raw_prompt
        # Le lieu est maintenant dans un élément <location> en XML
        assert "Test location" in built.raw_prompt


class TestPromptEngineCompatibility:
    """Tests de compatibilité pour s'assurer qu'il n'y a pas de régression."""
    
    @pytest.fixture
    def prompt_engine(self):
        """Fixture pour créer une instance de PromptEngine."""
        return PromptEngine(system_prompt_template="Test system prompt")
    
    def test_build_prompt_with_all_optional_parameters(self, prompt_engine):
        """Test que build_prompt(PromptInput) accepte tous les paramètres optionnels."""
        prompt_input = PromptInput(
            user_instructions="Instructions",
            npc_speaker_id="NPC1",
            player_character_id="PLAYER",
            skills_list=None,
            traits_list=None,
            context_summary=None,
            scene_location=None,
            max_choices=None,
            narrative_tags=None,
            author_profile=None,
            vocabulary_config=None,
            include_narrative_guides=False
        )
        built = prompt_engine.build_prompt(prompt_input)
        
        assert isinstance(built.raw_prompt, str)
        assert isinstance(built.token_count, int)
        assert "NPC1" in built.raw_prompt
        assert "Instructions" in built.raw_prompt

