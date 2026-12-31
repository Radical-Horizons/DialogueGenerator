"""Tests pour le service ContextOrganizer."""
import pytest
from services import context_organizer
from services.context_organizer import ContextOrganizer
from tests.fixtures.racing_cache import RacingCache


class TestContextOrganizer:
    """Tests pour ContextOrganizer."""
    
    def test_extract_field_value(self):
        """Test d'extraction de valeur de champ."""
        organizer = ContextOrganizer()
        data = {
            "Nom": "Test",
            "Nested": {
                "Value": "NestedValue"
            }
        }
        
        assert organizer._extract_field_value(data, "Nom") == "Test"
        assert organizer._extract_field_value(data, "Nested.Value") == "NestedValue"
        assert organizer._extract_field_value(data, "NonExistent") is None
    
    def test_categorize_field(self):
        """Test de catégorisation des champs."""
        organizer = ContextOrganizer()
        
        assert organizer._categorize_field("Nom", "character") == "identity"
        assert organizer._categorize_field("Caractérisation.Désir", "character") == "characterization"
        # "Dialogue Type.Registre" devrait être catégorisé comme "voice" car "dialogue" a la priorité
        assert organizer._categorize_field("Dialogue Type.Registre", "character") == "voice"
        assert organizer._categorize_field("Dialogue Type", "character") == "voice"
        assert organizer._categorize_field("Background.Histoire", "character") == "background"
        assert organizer._categorize_field("Pouvoirs", "character") == "mechanics"

def test_sections_carry_their_notion_title() -> None:
    """Le modèle lisait « Re Sume De La Fiche » ; deux sections de même titre restent toutes les deux."""
    data = {
        "Nom": "Ambre",
        "notion_page_id": "titres",
        "sections": {"re_sume": "Une veilleuse.", "guides": "Premier.", "guides_2": "Second, plus long.", "a_b": "Nu."},
        "section_titles": {"re_sume": "**Résumé** de la fiche", "guides": "Guides", "guides_2": "Guides", "a_b": "═══"},
    }

    item = ContextOrganizer().organize_context_json(
        data, "character", ["sections.re_sume", "sections._general.guides", "sections.guides_2", "sections.a_b"]
    )

    assert item is not None
    assert item.sections[0].raw_content == {
        "Résumé de la fiche": "Une veilleuse.",
        "Guides": "Premier.",
        "Guides (2)": "Second, plus long.",
        "A B": "Nu.",
    }


@pytest.mark.parametrize("mode", ["default", "narrative", "minimal"])
def test_json_follows_the_fiche_after_a_gdd_reload(mode: str) -> None:
    """Même fiche, mêmes champs, texte modifié dans le GDD : le rendu gardé en mémoire ne ressert pas."""

    def rendered(biography: str) -> str:
        item = ContextOrganizer().organize_context_json(
            {"Nom": "Ambre", "notion_page_id": "reload", "sections": {"biographie": biography}},
            "character",
            ["Nom", "sections.biographie"],
            mode,
        )
        assert item is not None
        return item.model_dump_json()

    assert "la Côte" in rendered("Elle vient de la Côte.")
    after = rendered("Elle vient des Monts.")
    assert "des Monts" in after and "la Côte" not in after


def test_json_follows_a_renamed_relation() -> None:
    """Une page citée renommée change le texte sans changer la fiche qui la cite."""
    page = "10000000-0000-4000-8000-00000000000a"
    data = {"Nom": "Ambre", "notion_page_id": "relation", "values": {"Relations": page}}

    def rendered(name: str) -> str:
        organizer = ContextOrganizer(relation_index={page: name})
        item = organizer.organize_context_json(data, "character", ["Nom", "values.Relations"])
        assert item is not None
        return item.model_dump_json()

    assert "Brume" in rendered("Brume")
    assert "Brune" in rendered("Brune")


def test_cached_item_survives_an_eviction_by_another_generation(monkeypatch: pytest.MonkeyPatch) -> None:
    """Une autre construction chasse la fiche pendant qu'on la relit : la génération ne tombe pas."""
    cache = RacingCache()
    monkeypatch.setattr(context_organizer, "_ORGANIZE_JSON_CACHE", cache)
    monkeypatch.setattr(context_organizer, "_ORGANIZE_JSON_CACHE_MAX", 1)

    def rendered(name: str) -> str:
        item = ContextOrganizer().organize_context_json({"Nom": name}, "character", ["Nom"])
        assert item is not None
        return item.model_dump_json()

    first = rendered("Ambre")
    cache.rival = lambda: rendered("Brume")

    assert rendered("Ambre") == first
    assert cache.rival_thread is not None
    cache.rival_thread.join(timeout=5.0)
    assert len(cache) == 1
