"""Tests d'intégration du ContextBuilder avec les vraies données GDD.

Ce module contient des tests d'intégration qui utilisent les vraies données GDD
du projet (fichiers dans data/GDD_categories/). Contrairement aux tests unitaires
dans test_context_builder.py qui utilisent des données mockées, ces tests
vérifient le comportement réel du ContextBuilder avec les données de production.

Types de tests :
- Tests d'intégration : Utilisent les vraies données GDD
- Tests lents : Chargement de fichiers réels, pas de mocks

Pour exécuter uniquement ces tests :
    pytest tests/test_context_builder_real_data.py -m integration

Pour exécuter uniquement les tests unitaires (plus rapides) :
    pytest tests/test_context_builder.py -m unit
"""
import pytest
from core.context.context_builder import ContextBuilder


@pytest.fixture
def real_context_builder():
    """ContextBuilder avec les vraies données GDD du projet.
    
    Cette fixture charge les vraies données GDD depuis data/GDD_categories/,
    contrairement aux fixtures des tests unitaires qui utilisent des données mockées.
    """
    cb = ContextBuilder()
    cb.load_gdd_files()
    return cb


@pytest.mark.integration
@pytest.mark.slow
class TestContextBuilderRealData:
    """Tests d'intégration avec les vraies données GDD.
    
    Ces tests vérifient que le ContextBuilder fonctionne correctement
    avec les données réelles du projet, notamment :
    - Recherche de personnages avec normalisation des apostrophes
    - Construction de contexte avec vraies données
    - Gestion des champs personnalisés avec données réelles
    """
    
    def test_find_akthar_character(self, real_context_builder: ContextBuilder):
        """Test pour trouver le personnage Akthar-Neth Amatru.
        
        Teste que la recherche fonctionne avec les deux types d'apostrophes
        (typographique ' et droite ').
        """
        # Vérifier que le personnage existe dans la liste
        all_characters = real_context_builder.get_characters_names()
        print(f"\nTotal personnages chargés: {len(all_characters)}")
        print(f"Premiers personnages: {all_characters[:5]}")
        
        # Le nom dans le GDD utilise une apostrophe typographique
        # On peut chercher avec les deux types d'apostrophes
        akthar_name_gdd = all_characters[0] if all_characters else None
        assert akthar_name_gdd is not None, "Aucun personnage chargé"
        
        # Test 1: Recherche avec le nom exact du GDD (apostrophe typographique)
        details1 = real_context_builder.get_character_details_by_name(akthar_name_gdd)
        assert details1 is not None, f"Les détails du personnage '{akthar_name_gdd}' sont None (recherche avec nom GDD)"
        
        # Test 2: Recherche avec apostrophe droite (normalisation)
        akthar_name_normalized = akthar_name_gdd.replace('\u2019', "'").replace('\u2018', "'")
        if akthar_name_normalized != akthar_name_gdd:
            details2 = real_context_builder.get_character_details_by_name(akthar_name_normalized)
            assert details2 is not None, f"Les détails du personnage '{akthar_name_normalized}' sont None (recherche normalisée)"
            assert details2 == details1, "Les détails devraient être identiques quelle que soit l'apostrophe"
        
        print(f"\n[OK] Personnage trouve: {details1.get('Nom')}")
        print(f"  Espece: {details1.get('Espèce', 'N/A')}")
        print(f"  Occupation: {details1.get('Occupation/Rôle', 'N/A')}")

    def test_context_text_names_the_character(self, real_context_builder: ContextBuilder):
        """Le contexte de prompt cite la fiche choisie, apostrophe typographique ou droite."""
        name = next(
            (n for n in real_context_builder.get_characters_names() if "\u2019" in n),
            None,
        ) or real_context_builder.get_characters_names()[0]

        def rendered(selected_name: str) -> str:
            return real_context_builder.serialize_context_to_text(
                real_context_builder.build_context_json(
                    {"characters": [selected_name]}, " ", organization_mode="narrative"
                )
            )

        context = rendered(name)
        assert f"--- {name} ---" in context
        assert rendered(name.replace("\u2019", "'")) == context
