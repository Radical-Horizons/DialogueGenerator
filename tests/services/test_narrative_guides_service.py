"""Tests pour le service des guides narratifs."""
import pytest
from services.narrative_guides_service import NarrativeGuidesService
from services.notion_cache import NotionCache


@pytest.fixture
def mock_cache(tmp_path):
    """Crée un cache Notion mock."""
    cache = NotionCache(cache_dir=tmp_path / "notion_cache")
    return cache


@pytest.fixture
def sample_guides_data():
    """Données de guides de test."""
    return {
        "dialogue_guide": {
            "content": """# Guide des dialogues

## Habillage
Les dialogues doivent être naturels et immersifs.

<callout>Ton: Utiliser un registre adapté au personnage</callout>

## Technique des dialogues
- Varier la longueur des répliques
- Éviter les monologues trop longs
"""
        },
        "narrative_guide": {
            "content": """# Guide de narration

## Narration linéaire
La narration doit faire avancer l'histoire.

<callout>Interdit: Éviter les dialogues filler</callout>

## Structure
Organiser les dialogues par scènes.
"""
        }
    }


@pytest.fixture
def guides_service(mock_cache, sample_guides_data):
    """Crée un service de guides avec des données de test."""
    # Sauvegarder les données dans le cache
    mock_cache.set("dialogue_guide", sample_guides_data["dialogue_guide"])
    mock_cache.set("narrative_guide", sample_guides_data["narrative_guide"])
    
    service = NarrativeGuidesService(cache=mock_cache)
    return service


class TestNarrativeGuidesService:
    """Tests pour NarrativeGuidesService."""
    
    def test_load_guides_success(self, guides_service):
        """Test du chargement des guides depuis le cache."""
        guides = guides_service.load_guides()
        
        assert "dialogue_guide" in guides
        assert "narrative_guide" in guides
        assert len(guides["dialogue_guide"]) > 0
        assert len(guides["narrative_guide"]) > 0
    
    def test_load_guides_empty_cache(self, mock_cache):
        """Test du chargement avec un cache vide."""
        service = NarrativeGuidesService(cache=mock_cache)
        guides = service.load_guides()
        
        assert guides["dialogue_guide"] == ""
        assert guides["narrative_guide"] == ""


#: Forme des pages Notion : titres « # », puis des callouts dont la première ligne en gras est le titre.
DIALOGUE_PAGE = """# Habillage
<callout icon="/i.svg" color="orange_bg">
\t<span color="orange">**Niveau de langue**</span>
\t- **Accord** : pas de primauté du masculin (cf. <mention-page url="https://x.test/1">Vision</mention-page>)
\t- La <mention-page url="https://x.test/2">Vieille Ville</mention-page> est contemporaine
</callout>
<callout>
\t<span color="orange">**Complexité de langage**</span>
\t- Phrases de longueur variable
</callout>
<callout>
\t<span color="orange">**Structure type**</span>
\t- 2 à 10 options (cf. <mention-page url="https://x.test/3"/>)
\t\t- Pas de choix neutre
</callout>
# Technique des dialogues
<callout>
\t<span color="blue">**Effets des mots ou des lignes**</span>
\t- Bip doux synchronisé
</callout>
# Interactivité des dialogues
<callout>
\t<span color="purple">**Choix dans les dialogues**</span>
\t- Choix exclusifs
</callout>
<page url="https://x.test/4">Draft</page>"""

NARRATION_PAGE = """# Narration environnementale
<callout>
\t**Les animations**
\t- Transition (\\<100ms) entre deux états
</callout>
# Narration systémique
<callout icon="🎮">
\t**Le gameplay**
\t- Choix lourds : réponse en <100ms ou en > 2 s
</callout>
<callout>
\t**Les caméras**
\t- Vue distante
</callout>
<callout>
\t**Les compétences des personnages**
\t- Évolution
</callout>
---
# La Prémisse (John Truby)
<callout>
\t**Principe directeur**
\t- Secret d'intrigue
</callout>"""


def _service(mock_cache: NotionCache, dialogue: str = DIALOGUE_PAGE, narration: str = NARRATION_PAGE) -> NarrativeGuidesService:
    mock_cache.set("dialogue_guide", {"content": dialogue})
    mock_cache.set("narrative_guide", {"content": narration})
    return NarrativeGuidesService(cache=mock_cache)


def test_only_the_parts_useful_to_writing_are_sent(mock_cache: NotionCache) -> None:
    """Ni effets de texte, ni animation, ni caméra, ni La Prémisse, qui dit les secrets de l'intrigue."""
    guides = _service(mock_cache).load_for_prompt()

    assert guides["dialogue_guide"] == (
        "## Niveau de langue\n- **Accord** : pas de primauté du masculin\n- La Vieille Ville est contemporaine\n\n"
        "## Complexité de langage\n- Phrases de longueur variable\n\n"
        "## Structure type\n- 2 à 10 options\n\t- Pas de choix neutre\n\n"
        "## Choix dans les dialogues\n- Choix exclusifs"
    )
    assert guides["narrative_guide"].startswith("# Narration systémique")
    assert "Évolution" in guides["narrative_guide"]
    for left_out in ("Transition", "Vue distante", "Prémisse", "Secret d'intrigue"):
        assert left_out not in guides["narrative_guide"]


def test_a_lone_chevron_erases_nothing(mock_cache: NotionCache) -> None:
    """« <100ms » passait pour une balise : tout partait jusqu'au « > » suivant (3 811 caractères du vrai guide)."""
    assert "réponse en <100ms ou en > 2 s" in _service(mock_cache).load_for_prompt()["narrative_guide"]


def test_a_title_gone_from_notion_is_reported_and_not_replaced(mock_cache: NotionCache) -> None:
    """Un titre renommé se voit dans Réglages ; le reste de la page ne part pas à sa place."""
    service = _service(
        mock_cache,
        dialogue=DIALOGUE_PAGE.replace("Structure type", "Déroulé"),
        narration=NARRATION_PAGE.replace("# Narration systémique", "# Systèmes"),
    )
    dialogue, narration = service.coverage()

    assert (dialogue.missing, "Niveau de langue" in dialogue.sent) == (["Structure type"], True)
    assert (narration.synchronized, narration.sent, narration.missing) == (True, [], ["Narration systémique"])
    assert service.load_for_prompt()["narrative_guide"] == ""


def test_titles_are_found_whatever_their_case_and_heading_form(mock_cache: NotionCache) -> None:
    """Une partie passée de l'encadré au titre « ## » reste envoyée."""
    page = "## NIVEAU DE LANGUE :\nSoutenu\n### Détail\nFin\n## Autre\nNon"

    assert _service(mock_cache, dialogue=page).load_for_prompt()["dialogue_guide"] == (
        "# NIVEAU DE LANGUE\nSoutenu\n\n# Détail\nFin"
    )


def test_a_guide_never_synchronised_says_so(mock_cache: NotionCache) -> None:
    """Sans page lue, aucun titre n'est « manquant » : il n'y a rien à renommer."""
    assert [(g.synchronized, g.sent, g.missing) for g in NarrativeGuidesService(cache=mock_cache).coverage()] == [
        (False, [], []),
        (False, [], []),
    ]
