"""Test d'intégration pour vérifier l'absence de doublons dans les prompts générés."""
import pytest
from typing import Dict
from collections import Counter

from core.context.context_builder import ContextBuilder


def _rendered(builder: ContextBuilder, character_name: str) -> str:
    """Texte du contexte d'un personnage, tel qu'il part dans le prompt."""
    return builder.serialize_context_to_text(
        builder.build_context_json({"characters": [character_name]}, " ", organization_mode="narrative")
    )


class TestPromptDeduplication:
    """Tests d'intégration pour vérifier que les prompts ne contiennent pas de doublons."""
    
    @pytest.fixture
    def analyze_duplicates(self):
        """Fixture pour analyser les doublons dans un texte."""
        def _analyze(text: str, min_length: int = 50) -> Dict[str, int]:
            """Analyse les fragments dupliqués dans un texte.
            
            Args:
                text: Texte à analyser
                min_length: Longueur minimale des fragments à considérer
                
            Returns:
                Dict mapping fragment -> nombre d'occurrences
            """
            # Extraire des fragments de texte significatifs
            fragments = []
            words = text.split()
            
            # Créer des fragments de différentes tailles
            for window_size in [10, 15, 20]:
                for i in range(len(words) - window_size + 1):
                    fragment = ' '.join(words[i:i + window_size])
                    if len(fragment) >= min_length:
                        # Normaliser pour comparaison
                        normalized = fragment.lower().strip()
                        fragments.append(normalized)
            
            # Compter les occurrences
            counts = Counter(fragments)
            
            # Ne garder que les doublons (count >= 2)
            duplicates = {frag: count for frag, count in counts.items() if count >= 2}
            
            return duplicates
        
        return _analyze
    
    def test_no_long_passage_repeated_for_a_character(
        self,
        context_builder_with_real_data,
    ) -> None:
        """Aucun passage de 50 mots ne revient deux fois dans le contexte d'un personnage."""
        # Sélectionner dynamiquement le premier personnage disponible
        characters = context_builder_with_real_data.get_characters_names()
        if not characters:
            pytest.skip("Aucun personnage disponible dans les données GDD")
        
        character_name = characters[0]
        
        raw_prompt = _rendered(context_builder_with_real_data, character_name)
        
        # Vérifier qu'il n'y a pas de duplication massive de contenu
        # (test simplifié: pas de section de plus de 200 chars répétée)
        words = raw_prompt.split()
        for window_size in [50, 75, 100]:
            for i in range(len(words) - window_size):
                fragment = ' '.join(words[i:i + window_size])
                rest_of_text = ' '.join(words[i + window_size:])
                # Vérifier que ce fragment n'apparaît pas ailleurs
                if fragment in rest_of_text:
                    pytest.fail(
                        f"Fragment de {window_size} mots répété dans le prompt pour '{character_name}': "
                        f"{fragment[:100]}..."
                    )
    
    def test_no_content_duplication_in_prompt(
        self,
        context_builder_with_real_data,
        analyze_duplicates
    ) -> None:
        """Test qu'il n'y a pas de duplication significative de contenu.
        
        Test générique qui utilise le premier personnage disponible.
        """
        # Sélectionner dynamiquement le premier personnage disponible
        characters = context_builder_with_real_data.get_characters_names()
        if not characters:
            pytest.skip("Aucun personnage disponible dans les données GDD")
        
        character_name = characters[0]
        
        raw_prompt = _rendered(context_builder_with_real_data, character_name)
        
        # Analyser les doublons
        duplicates = analyze_duplicates(raw_prompt, min_length=100)
        
        # Il ne devrait pas y avoir de fragments longs dupliqués
        # (tolérance: max 2 petits fragments, probablement des formules répétées)
        assert len(duplicates) <= 2, (
            f"Trouvé {len(duplicates)} fragments dupliqués dans le prompt pour '{character_name}'. "
            f"Exemples: {list(duplicates.keys())[:3]}"
        )
        
        # Si des doublons existent, ils ne doivent pas être trop fréquents
        for fragment, count in duplicates.items():
            assert count <= 2, (
                f"Fragment répété {count} fois (max 2 attendu) pour '{character_name}': "
                f"{fragment[:100]}..."
            )
