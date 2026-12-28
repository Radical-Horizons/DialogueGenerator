"""Tests formatage erreurs schéma Unity (messages utilisateur)."""
from __future__ import annotations

import pytest

from services.unity_schema_error_formatter import format_test_pattern_error, schema_error_sentence


class TestUnitySchemaErrorFormatter:
    """Messages actionnables pour champs test."""

    def test_format_test_pattern_error_detects_space_in_skill(self) -> None:
        """Régression : pas de regex brute ; l'espace est expliqué."""
        msg = format_test_pattern_error("Raison+Déplacement silencieux:9")
        assert "Attribut+Compétence:DD" in msg
        assert "Sociabilité+Rhétorique:8" in msg
        assert "Déplacement silencieux" in msg
        assert "espace" in msg
        assert "^" not in msg

    def test_format_test_pattern_error_missing_plus(self) -> None:
        """Valeur sans séparateur +."""
        msg = format_test_pattern_error("RaisonRhétorique:8")
        assert "manque le « + »" in msg


@pytest.mark.parametrize(
    ("validator", "limit", "instance", "segments", "sentence"),
    [
        ("maximum", 100, 500, ["nodes", "0", "choices", "0", "influenceDelta"], "Valeur trop grande : 500, 100 au plus."),
        ("minimum", 0, -3, ["nodes", "0", "choices", "0", "effortCost"], "Valeur trop petite : -3, 0 au moins."),
        ("type", "string", 4, ["nodes", "0", "speaker"],
         "Une valeur de cette réplique n'est pas acceptée par Unity (personnage qui parle)."),
        ("type", "string", 4, ["nodes", "0", "champInconnu"],
         "Une valeur de cette réplique n'est pas acceptée par Unity."),
        ("anyOf", [], {}, ["nodes", "0", "visibilityConditions"],
         "La condition d'entrée de cette réplique est incomplète : la refaire dans Mécaniques."),
    ],
)
def test_sentence_of_each_rule(
    validator: str, limit: object, instance: object, segments: list[str], sentence: str
) -> None:
    """Un champ inconnu ne montre jamais sa clé JSON."""
    assert schema_error_sentence(validator, limit, instance, segments) == sentence
