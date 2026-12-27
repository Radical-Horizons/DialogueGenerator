"""Tests pour le service ContextFieldDetector."""
from unittest.mock import MagicMock
from services.context_field_detector import ContextFieldDetector


class TestContextFieldDetector:
    """Tests pour ContextFieldDetector."""
    
    def test_detect_available_fields_simple(self):
        """Test de détection de champs simples."""
        detector = ContextFieldDetector()
        
        sample_data = [
            {"Nom": "Test", "Type": "Character", "Age": 25},
            {"Nom": "Test2", "Type": "Character", "Age": 30},
        ]
        
        fields = detector.detect_available_fields("character", sample_data)
        
        assert "Nom" in fields
        assert "Type" in fields
        assert "Age" in fields
        assert fields["Nom"].type == "string"
        assert fields["Nom"].frequency == 1.0
    
    def test_shard_sections_not_all_metadata(self) -> None:
        """Fiches Notion (Nom + sections) : le contexte vit sous sections, pas tout en métadonnées."""
        sample = [{"Nom": "Lieu Test", "sections": {"preamble": "long text"}, "notion_page_id": "abc"}]

        fields = ContextFieldDetector().detect_available_fields("location", sample)

        assert fields["sections.preamble"].is_metadata is False
        assert fields["sections._general.preamble"].is_metadata is False
        assert fields["Nom"].is_metadata is True

    def test_sections_are_offered_under_their_notion_title(self) -> None:
        """Chaque section écrite d'une fiche devient un champ, au titre lu dans Notion."""
        sample = [
            {
                "Nom": "Fiche A",
                "sections": {"objectifs": "Tuer le dragon", "re_compense": "Or", "notes": "  "},
                "section_titles": {"objectifs": "Objectifs", "re_compense": "Récompense", "notes": "Notes"},
                "values": {"Difficulté": "Hard"},
                "notion_page_id": "row-1",
            },
            {"Nom": "Fiche B", "sections": {"objectifs": "Fuir", "point_de_bascule": "Le pont"}},
            {"Nom": "Fiche C", "sections": {}},
            {"Nom": "Fiche D"},
        ]

        fields = ContextFieldDetector().detect_available_fields("quest", sample)

        offered = {
            path: (info.label, info.type, info.depth, info.frequency, info.is_unique)
            for path, info in fields.items()
            if path.startswith("sections._general")
        }
        assert offered == {
            "sections._general.objectifs": ("Sections > Objectifs", "string", 3, 0.5, False),
            "sections._general.re_compense": ("Sections > Récompense", "string", 3, 0.25, True),
            "sections._general.point_de_bascule": ("Sections > Point De Bascule", "string", 3, 0.25, True),
        }
        assert fields["values.Difficulté"].path == "values.Difficulté"

    def test_detect_available_fields_nested(self):
        """Test de détection de champs imbriqués."""
        detector = ContextFieldDetector()
        
        sample_data = [
            {
                "Nom": "Test",
                "Background": {
                    "Histoire": "Test history",
                    "Relations": ["Friend1", "Friend2"]
                }
            }
        ]
        
        fields = detector.detect_available_fields("character", sample_data)
        
        assert "Nom" in fields
        assert "Background" in fields
        assert "Background.Histoire" in fields
        assert "Background.Relations" in fields
        assert fields["Background"].type == "dict"
        assert fields["Background.Histoire"].type == "string"
    
    def test_classify_field_importance(self):
        """Test de classification de l'importance des champs."""
        detector = ContextFieldDetector()
        
        assert detector.classify_field_importance(0.9) == "essential"
        assert detector.classify_field_importance(0.5) == "common"
        assert detector.classify_field_importance(0.1) == "rare"
    
    def test_categorize_field(self):
        """Test de catégorisation des champs."""
        detector = ContextFieldDetector()
        
        assert detector._categorize_field("Nom", "character") == "identity"
        assert detector._categorize_field("Caractérisation.Désir", "character") == "characterization"
        # "Dialogue Type.Registre" devrait être catégorisé comme "voice" car "dialogue" a la priorité
        assert detector._categorize_field("Dialogue Type.Registre", "character") == "voice"
        assert detector._categorize_field("Dialogue Type", "character") == "voice"
        assert detector._categorize_field("Background.Histoire", "character") == "background"
        assert detector._categorize_field("Pouvoirs", "character") == "mechanics"

    def test_get_sample_data_public_api_delegates(self):
        """Test que get_sample_data délègue à l'implémentation interne."""
        detector = ContextFieldDetector()
        detector._get_sample_data = MagicMock(return_value=[{"Nom": "Test"}])  # type: ignore[method-assign]

        result = detector.get_sample_data("character")

        detector._get_sample_data.assert_called_once_with("character")
        assert result == [{"Nom": "Test"}]

    def test_identify_essential_fields_public_api_delegates(self):
        """Test que identify_essential_fields délègue à l'implémentation interne."""
        detector = ContextFieldDetector()
        detector._identify_essential_fields = MagicMock(return_value={"Nom"})  # type: ignore[method-assign]

        result = detector.identify_essential_fields("character", {"character": {}})

        detector._identify_essential_fields.assert_called_once_with("character", {"character": {}})
        assert result == {"Nom"}
