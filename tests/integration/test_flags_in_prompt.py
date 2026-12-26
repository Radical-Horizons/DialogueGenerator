"""Tests d'intégration pour l'injection des flags in-game dans le prompt."""
from services.prompt_builder import PromptBuilder
from core.prompt.prompt_engine import PromptInput
import xml.etree.ElementTree as ET


def test_injection_flags_in_prompt_xml():
    """Test que les flags sont injectés dans le XML du prompt."""
    from core.context.context_builder import ContextBuilder
    
    prompt_builder = PromptBuilder(context_builder=ContextBuilder())
    
    # Créer un contexte XML de test
    context_root = ET.Element("context")
    context_root.text = "Test context"
    
    # Créer un PromptInput avec flags
    flags = [
        {"id": "PLAYER_KILLED_BOSS", "value": True, "category": "Event"},
        {"id": "CURRENT_EFFORT", "value": 5, "category": "Stat"}
    ]
    
    PromptInput(
        user_instructions="Test instructions",
        npc_speaker_id="TEST_NPC",
        in_game_flags=flags
    )
    
    # Construire l'élément flags
    flags_elem = prompt_builder._build_in_game_flags_element(flags)
    
    assert flags_elem is not None
    assert flags_elem.tag == "in_game_flags"
    assert flags_elem.text is not None
    assert "[FLAGS IN-GAME]" in flags_elem.text
    assert "PLAYER_KILLED_BOSS=true" in flags_elem.text
    assert "CURRENT_EFFORT=5" in flags_elem.text


def test_injection_flags_empty_list():
    """Test que pas d'injection si liste de flags vide."""
    
    prompt_builder = PromptBuilder()
    
    # Liste vide
    flags = []
    
    flags_elem = prompt_builder._build_in_game_flags_element(flags)
    
    assert flags_elem is None


def test_injection_flags_format():
    """Test que le format d'injection est correct [FLAGS IN-GAME] key=value."""
    
    prompt_builder = PromptBuilder()
    
    flags = [
        {"id": "FLAG_BOOL", "value": True},
        {"id": "FLAG_INT", "value": 10},
        {"id": "FLAG_FLOAT", "value": 2.5},
        {"id": "FLAG_STRING", "value": "test"}
    ]
    
    flags_elem = prompt_builder._build_in_game_flags_element(flags)
    
    assert flags_elem is not None
    flags_text = flags_elem.text
    
    # Vérifier le format
    assert flags_text.startswith("[FLAGS IN-GAME]")
    assert "FLAG_BOOL=true" in flags_text
    assert "FLAG_INT=10" in flags_text
    assert "FLAG_FLOAT=2.5" in flags_text
    assert "FLAG_STRING=test" in flags_text


def test_flags_in_context_section():
    """Test que les flags sont injectés dans la section <context>."""
    from core.context.context_builder import ContextBuilder
    import xml.etree.ElementTree as ET
    
    prompt_builder = PromptBuilder(context_builder=ContextBuilder())
    
    # Créer un contexte structuré simulé
    context_root = ET.Element("context")
    context_root.text = "Test context"
    
    # Créer un PromptInput avec flags
    flags = [
        {"id": "PLAYER_KILLED_BOSS", "value": True, "category": "Event"}
    ]
    
    prompt_input = PromptInput(
        user_instructions="Test",
        npc_speaker_id="TEST_NPC",
        structured_context={"sections": []},  # Simuler un contexte structuré
        in_game_flags=flags
    )
    
    # Mock serialize_to_xml pour retourner notre contexte
    def mock_serialize_to_xml(context):
        return context_root
    
    prompt_builder._context_builder._context_serializer.serialize_to_xml = mock_serialize_to_xml
    
    # Construire la section context
    context_elem = prompt_builder._build_context_section(prompt_input)
    
    assert context_elem is not None
    assert context_elem.tag == "context"
    
    # Vérifier que les flags sont en première position
    children = list(context_elem)
    assert len(children) > 0
    first_child = children[0]
    assert first_child.tag == "in_game_flags"
    assert "[FLAGS IN-GAME]" in first_child.text


def test_flags_not_in_prompt_if_none():
    """Test que pas d'injection si in_game_flags est None."""
    
    prompt_builder = PromptBuilder()
    
    # Pas de flags
    flags = None
    
    flags_elem = prompt_builder._build_in_game_flags_element(flags)
    
    assert flags_elem is None


def test_flags_bool_value_formatting():
    """Test que les valeurs bool sont formatées correctement."""
    
    prompt_builder = PromptBuilder()
    
    flags = [
        {"id": "FLAG_TRUE", "value": True},
        {"id": "FLAG_FALSE", "value": False}
    ]
    
    flags_elem = prompt_builder._build_in_game_flags_element(flags)
    
    assert flags_elem is not None
    flags_text = flags_elem.text
    
    assert "FLAG_TRUE=true" in flags_text
    assert "FLAG_FALSE=false" in flags_text