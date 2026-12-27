"""Tests unitaires pour PresetService."""
import json
import pytest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import uuid4
from core.context.context_builder import ContextBuilder
from services.gdd_loader import GDDData
from services.gdd_name_resolver import GddNameResolver
from services.preset_service import PresetService
from models.preset import Preset, PresetMetadata, PresetConfiguration


@pytest.fixture
def mock_config_service() -> Mock:
    """Fixture pour ConfigurationService mocké."""
    service = Mock()
    # Mock GDD data structure
    service.get_all_characters.return_value = [
        {"Nom": "Akthar", "id": "char-001"},
        {"Nom": "Neth", "id": "char-002"}
    ]
    service.get_all_locations.return_value = [
        {"Nom": "Avili de l'Éternel Retour", "id": "loc-001"},
        {"Nom": "Temple", "id": "loc-002"}
    ]
    return service


@pytest.fixture
def mock_context_builder() -> Mock:
    """Fixture pour ContextBuilder mocké avec resolver GDD réel."""
    gdd_data = GDDData(
        characters=[
            {"Nom": "Akthar", "id": "char-001"},
            {"Nom": "Neth", "id": "char-002"},
        ],
        locations=[
            {"Nom": "Avili de l'Éternel Retour", "id": "loc-001"},
            {"Nom": "Temple", "id": "loc-002"},
        ],
    )
    builder = Mock()
    builder.name_resolver.return_value = GddNameResolver(gdd_data)
    builder.gdd_data = {
        "Personnages": gdd_data.characters,
        "Lieux": gdd_data.locations,
    }
    builder.get_characters_names.return_value = ["Akthar", "Neth"]
    builder.get_locations_names.return_value = ["Avili de l'Éternel Retour", "Temple"]
    return builder


@pytest.fixture
def preset_service(tmp_path: Path, mock_config_service: Mock, mock_context_builder: Mock) -> PresetService:
    """Fixture pour PresetService avec dossier temporaire."""
    service = PresetService(
        config_service=mock_config_service,
        context_builder=mock_context_builder,
        presets_dir=tmp_path / "presets"
    )
    return service


@pytest.fixture
def sample_preset_data() -> dict:
    """Fixture pour données preset valides."""
    return {
        "name": "Test Preset",
        "icon": "🎭",
        "configuration": {
            "characters": ["Akthar", "Neth"],
            "locations": ["Avili de l'Éternel Retour", "Temple"],
            "region": "Avili de l'Éternel Retour",
            "subLocation": "Temple",
            "sceneType": "Première rencontre",
            "instructions": "Test scene instructions",
            "fieldConfigs": {}
        }
    }


def _preset(data: dict, **changes: object) -> Preset:
    """Preset d'essai ; ``changes`` remplace des champs de sa configuration."""
    now = datetime.now(timezone.utc)
    return Preset(
        id=str(uuid4()),
        name=data["name"],
        icon=data["icon"],
        metadata=PresetMetadata(created=now, modified=now),
        configuration=PresetConfiguration(**{**data["configuration"], **changes}),
    )


def _write(service: PresetService, preset: Preset) -> None:
    """Pose le fichier d'un preset, comme ceux que le dépôt versionne."""
    service.presets_dir.mkdir(parents=True, exist_ok=True)
    (service.presets_dir / f"{preset.id}.json").write_text(
        json.dumps(preset.model_dump(mode="json"), ensure_ascii=False), encoding="utf-8"
    )


class TestPresetServiceList:
    """Tests pour liste des presets."""
    
    def test_list_presets_empty(self, preset_service: PresetService):
        """Given: aucun dossier de presets
        When: list_presets est appelé
        Then: liste vide retournée
        """
        presets = preset_service.list_presets()
        assert presets == []
    
    def test_list_presets_success(self, preset_service: PresetService, sample_preset_data: dict):
        """Given: plusieurs presets sauvegardés
        When: list_presets est appelé
        Then: tous les presets retournés
        """
        for name in ("Preset 1", "Preset 2"):
            _write(preset_service, _preset({**sample_preset_data, "name": name}))
        
        presets = preset_service.list_presets()
        
        assert len(presets) == 2
        preset_names = [p.name for p in presets]
        assert "Preset 1" in preset_names
        assert "Preset 2" in preset_names
    
    def test_list_presets_order_does_not_depend_on_disk(
        self, preset_service: PresetService, sample_preset_data: dict
    ) -> None:
        """Given: un disque qui rend les fichiers dans un ordre quelconque (ext4)
        When: list_presets est appelé
        Then: même ordre partout — l'import en templates garde le premier de deux homonymes
        """
        for name in ("Preset 1", "Preset 2", "Preset 3"):
            _write(preset_service, _preset({**sample_preset_data, "name": name}))
        files = sorted(preset_service.presets_dir.glob("*.json"))

        with patch.object(Path, "glob", return_value=iter(reversed(files))):
            presets = preset_service.list_presets()

        assert [f"{preset.id}.json" for preset in presets] == [file.name for file in files]

    def test_list_presets_skips_corrupted_files(self, preset_service: PresetService, sample_preset_data: dict):
        """Given: un fichier JSON corrompu dans dossier presets
        When: list_presets est appelé
        Then: fichier corrompu ignoré, log erreur, pas de crash
        """
        _write(preset_service, _preset(sample_preset_data))
        
        corrupted_file = preset_service.presets_dir / "corrupted.json"
        with open(corrupted_file, "w", encoding="utf-8") as f:
            f.write("{ invalid json")
        
        with patch("services.preset_service.logger") as mock_logger:
            presets = preset_service.list_presets()
            
            # Seul le preset valide retourné
            assert len(presets) == 1
            assert presets[0].name == "Test Preset"
            
            # Log erreur appelé
            mock_logger.error.assert_called_once()


class TestPresetValidation:
    """Tests pour validation références GDD."""
    
    def test_validate_preset_all_valid(self, preset_service: PresetService, sample_preset_data: dict):
        """Given: preset avec références GDD valides
        When: validate_preset_references est appelé
        Then: validation réussie (valid=True, warnings=[], obsoleteRefs=[])
        """
        result = preset_service.validate_preset_references(_preset(sample_preset_data))
        
        assert result.valid is True
        assert result.warnings == []
        assert result.obsoleteRefs == []
    
    def test_validate_preset_obsolete_character(self, preset_service: PresetService, sample_preset_data: dict):
        """Given: preset avec personnage supprimé du GDD
        When: validate_preset_references est appelé
        Then: validation échoue avec warning spécifique
        """
        invalid_preset = _preset(sample_preset_data, characters=["Akthar", "Inconnu-999"])
        
        result = preset_service.validate_preset_references(invalid_preset)
        
        assert result.valid is False
        assert len(result.warnings) == 1
        assert "Inconnu-999" in result.warnings[0]
        assert "Inconnu-999" in result.obsoleteRefs
    
    def test_validate_preset_obsolete_location(self, preset_service: PresetService, sample_preset_data: dict):
        """Given: preset avec lieu supprimé du GDD
        When: validate_preset_references est appelé
        Then: validation échoue avec warning spécifique
        """
        invalid_preset = _preset(sample_preset_data, locations=["Lieu-Inconnu-999"])
        
        result = preset_service.validate_preset_references(invalid_preset)
        
        assert result.valid is False
        assert "Lieu-Inconnu-999" in result.warnings[0]
        assert "Lieu-Inconnu-999" in result.obsoleteRefs
    
    def test_validate_preset_multiple_obsolete_refs(self, preset_service: PresetService, sample_preset_data: dict):
        """Given: preset avec plusieurs références obsolètes
        When: validate_preset_references est appelé
        Then: tous les obsolètes détectés
        """
        invalid_preset = _preset(
            sample_preset_data,
            characters=["Inconnu-999", "Inconnu-888"],
            locations=["Lieu-Inconnu-999"],
        )
        
        result = preset_service.validate_preset_references(invalid_preset)
        
        assert result.valid is False
        assert len(result.warnings) == 3
        assert len(result.obsoleteRefs) == 3
        assert "Inconnu-999" in result.obsoleteRefs
        assert "Inconnu-888" in result.obsoleteRefs
        assert "Lieu-Inconnu-999" in result.obsoleteRefs

    def test_validate_reads_every_field_that_names_a_fiche(
        self, preset_service: PresetService, sample_preset_data: dict
    ) -> None:
        """Chaque champ du preset qui nomme une fiche est vérifié ; personnages d'abord, puis lieux, triés."""
        preset = _preset(
            sample_preset_data,
            characters=["Perso B"],
            locations=["Lieu F"],
            region="Lieu E",
            subLocation="Lieu D",
            selectedRegion="Lieu C",
            selectedSubLocations=["", "Lieu B"],
            contextSelections={
                "characters_full": ["Perso C", "Akthar"],
                "characters_excerpt": ["Perso A", "Perso B"],
                "locations_full": ["Lieu A", None],
                "locations_excerpt": ["temple"],
                "items_full": ["Objet hors contrôle"],
                "scene_location": {"lieu": "Lieu hors contrôle"},
            },
        )

        result = preset_service.validate_preset_references(preset)

        characters = ["Perso A", "Perso B", "Perso C"]
        locations = ["Lieu A", "Lieu B", "Lieu C", "Lieu D", "Lieu E", "Lieu F"]
        assert result.valid is False
        assert result.obsoleteRefs == characters + locations
        assert result.resolvedRefs == {"temple": "Temple"}
        assert result.warnings == [
            *(f"Character '{name}' not found in GDD" for name in characters),
            *(f"Location '{name}' not found in GDD" for name in locations),
            "Location 'temple' resolved to 'Temple'",
        ]


class TestPresetReferenceResolution:
    """Résolution alias / fuzzy lors de la validation preset."""

    @pytest.fixture
    def uresair_context_builder(self) -> Mock:
        """ContextBuilder avec fiche Uresaïr et alias Seigneuresse."""
        gdd_data = GDDData(
            characters=[
                {
                    "Nom": "Uresaïr",
                    "values": {"Alias": "Seigneuresse, La Rebelle Immortelle"},
                }
            ],
            locations=[{"Nom": "Temple"}],
        )
        builder = Mock()
        builder.name_resolver.return_value = GddNameResolver(gdd_data)
        builder.get_characters_names.return_value = ["Uresaïr"]
        builder.get_locations_names.return_value = ["Temple"]
        return builder

    def test_validate_resolves_historical_character_name(
        self,
        tmp_path: Path,
        mock_config_service: Mock,
        uresair_context_builder: Mock,
        sample_preset_data: dict,
    ):
        """Seigneuresse Uresaïr est résolu en Uresaïr (valid=True), puis réécrit dans le preset."""
        service = PresetService(
            mock_config_service,
            uresair_context_builder,
            tmp_path / "presets",
        )
        preset = _preset(
            sample_preset_data,
            characters=["Seigneuresse Uresaïr", "Uresaïr"],
            locations=["Temple"],
            region="Temple",
            contextSelections={"characters_full": ["Seigneuresse Uresaïr"]},
        )

        result = service.validate_preset_references(preset)
        remapped = service.apply_resolved_refs_to_preset(preset, result.resolvedRefs)

        assert result.valid is True
        assert result.obsoleteRefs == []
        assert result.resolvedRefs == {"Seigneuresse Uresaïr": "Uresaïr"}
        assert remapped.configuration.characters == ["Uresaïr"]
        assert remapped.configuration.contextSelections == {"characters_full": ["Uresaïr"]}


class TestValidationKeepsLoadedGdd:
    """Valider des références lit le GDD en mémoire, sans le recharger."""

    @pytest.fixture
    def real_context_builder(self) -> ContextBuilder:
        """ContextBuilder réel, chargeur factice qui compte ses lectures."""
        loader = Mock()
        loader.load_all.side_effect = lambda: GDDData(
            characters=[{"Nom": "Akthar"}, {"Nom": "Neth"}],
            locations=[{"Nom": "Avili de l'Éternel Retour"}, {"Nom": "Temple"}],
        )
        return ContextBuilder(gdd_loader=loader)

    def test_validation_does_not_reload_loaded_gdd(
        self,
        tmp_path: Path,
        mock_config_service: Mock,
        sample_preset_data: dict,
        real_context_builder: ContextBuilder,
    ):
        """GDD chargé : la validation ne le relit pas."""
        real_context_builder.load_gdd_files()
        revision = real_context_builder.gdd_revision
        service = PresetService(
            mock_config_service, real_context_builder, tmp_path / "presets"
        )

        assert service.validate_preset_references(_preset(sample_preset_data)).valid is True

        assert real_context_builder._gdd_loader.load_all.call_count == 1
        assert real_context_builder.gdd_revision == revision

    def test_validation_loads_gdd_once_when_nothing_is_loaded(
        self,
        tmp_path: Path,
        mock_config_service: Mock,
        sample_preset_data: dict,
        real_context_builder: ContextBuilder,
    ):
        """GDD jamais chargé : la première validation le charge, la suivante le garde."""
        service = PresetService(
            mock_config_service, real_context_builder, tmp_path / "presets"
        )

        preset = _preset(sample_preset_data)
        assert service.validate_preset_references(preset).valid is True
        assert service.validate_preset_references(preset).valid is True

        assert real_context_builder._gdd_loader.load_all.call_count == 1
