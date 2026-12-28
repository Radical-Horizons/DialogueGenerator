"""Tests validation liaisons dialogueFlags (Story 9.1)."""
import pytest

from services.dialogue_flag_validation import (
    normalize_dialogue_flag_bindings,
    threshold_warnings_for_bindings,
)


@pytest.fixture
def catalog_player_bool():
    return {
        "PLAYER_KILLED_BOSS": {
            "id": "PLAYER_KILLED_BOSS",
            "type": "bool",
            "semanticType": "bool",
            "scope": "conversationnel",
            "enumValues": [],
        }
    }


@pytest.fixture
def catalog_effort_counter():
    return {
        "CURRENT_EFFORT": {
            "id": "CURRENT_EFFORT",
            "type": "int",
            "semanticType": "compteur",
            "scope": "mécanique",
            "minValue": 0,
            "maxValue": 10,
            "enumValues": [],
        }
    }


@pytest.fixture
def catalog_enum():
    return {
        "MISSION_BRANCH": {
            "id": "MISSION_BRANCH",
            "type": "string",
            "semanticType": "enum",
            "scope": "conversationnel",
            "enumValues": ["path_a", "path_b"],
            "minValue": None,
            "maxValue": None,
        }
    }


def test_normalize_bool_ok(catalog_player_bool):
    raw = [{"flagId": "PLAYER_KILLED_BOSS", "type": "bool", "initialValue": True}]
    out = normalize_dialogue_flag_bindings(raw, catalog_player_bool)
    assert out == [{"flagId": "PLAYER_KILLED_BOSS", "type": "bool", "initialValue": True}]


def test_normalize_counter_clamp_catalog(catalog_effort_counter):
    raw = [{"flagId": "CURRENT_EFFORT", "type": "compteur", "initialValue": 5}]
    out = normalize_dialogue_flag_bindings(raw, catalog_effort_counter)
    assert out[0]["initialValue"] == 5


def test_normalize_counter_out_of_bounds_raises(catalog_effort_counter):
    raw = [{"flagId": "CURRENT_EFFORT", "type": "compteur", "initialValue": 99}]
    with pytest.raises(ValueError, match="hors bornes"):
        normalize_dialogue_flag_bindings(raw, catalog_effort_counter)


def test_normalize_enum_invalid_raises(catalog_enum):
    raw = [{"flagId": "MISSION_BRANCH", "type": "enum", "initialValue": "nope"}]
    with pytest.raises(ValueError, match="« nope » absente du catalogue"):
        normalize_dialogue_flag_bindings(raw, catalog_enum)


def test_threshold_warnings_counters():
    defs = {
        "A": {"id": "A", "semanticType": "bool", "scope": "conversationnel"},
        "B": {"id": "B", "semanticType": "bool", "scope": "conversationnel"},
        "C": {"id": "C", "semanticType": "bool", "scope": "conversationnel"},
        "D": {"id": "D", "semanticType": "bool", "scope": "conversationnel"},
        "X": {"id": "X", "semanticType": "compteur", "scope": "mécanique"},
        "Y": {"id": "Y", "semanticType": "compteur", "scope": "mécanique"},
        "Z": {"id": "Z", "semanticType": "compteur", "scope": "mécanique"},
        "W": {"id": "W", "semanticType": "compteur", "scope": "mécanique"},
    }
    bindings = [
        {"flagId": "X", "type": "compteur", "initialValue": 0},
        {"flagId": "Y", "type": "compteur", "initialValue": 0},
        {"flagId": "Z", "type": "compteur", "initialValue": 0},
        {"flagId": "W", "type": "compteur", "initialValue": 0},
    ]
    warnings = threshold_warnings_for_bindings(bindings, defs)
    assert any("Compteurs liés : 4" in w for w in warnings)


def test_normalize_duplicate_flag_raises(catalog_player_bool):
    raw = [
        {"flagId": "PLAYER_KILLED_BOSS", "type": "bool", "initialValue": True},
        {"flagId": "PLAYER_KILLED_BOSS", "type": "bool", "initialValue": False},
    ]
    with pytest.raises(ValueError, match="en double"):
        normalize_dialogue_flag_bindings(raw, catalog_player_bool)


NUMBER_EXPECTED = "Compteur « INT » : donner un nombre comme valeur initiale."

CATALOG = {
    "BOOL": {"id": "BOOL", "type": "bool", "semanticType": "bool"},
    "INT": {"id": "INT", "type": "int", "semanticType": "compteur", "minValue": 0, "maxValue": 10},
    "FLOAT": {"id": "FLOAT", "type": "Float", "semanticType": "compteur", "minValue": 0, "maxValue": 1.5},
    "ENUM": {"id": "ENUM", "type": "string", "semanticType": "enum", "enumValues": ["1", "2"]},
    "TEXT": {"id": "TEXT", "type": "string", "semanticType": "unsupported"},
}


@pytest.mark.parametrize(
    ("binding", "normalized"),
    [
        ({"flagId": " INT ", "initialValue": "7"}, {"flagId": "INT", "type": "compteur", "initialValue": 7}),
        ({"flagId": "FLOAT", "type": "Compteur", "initialValue": 1}, {"flagId": "FLOAT", "type": "compteur", "initialValue": 1.0}),
        ({"flagId": "ENUM", "type": "", "initialValue": 2}, {"flagId": "ENUM", "type": "enum", "initialValue": "2"}),
    ],
    ids=["entier-en-texte", "decimal", "enum"],
)
def test_initial_value_takes_the_type_of_the_catalog(binding, normalized):
    """La valeur enregistrée prend le type du catalogue ; ce que le document déclare est facultatif."""
    out = normalize_dialogue_flag_bindings([binding], CATALOG)

    assert out == [normalized]
    assert type(out[0]["initialValue"]) is type(normalized["initialValue"])


@pytest.mark.parametrize(
    ("raw", "message"),
    [
        ({"flagId": "BOOL"}, "Flags du dialogue illisibles : les choisir à nouveau dans « Flags du dialogue »."),
        (["BOOL"], "Un flag de la scène n'est pas choisi : le choisir ou le retirer."),
        ([{"flagId": " "}], "Un flag de la scène n'est pas choisi : le choisir ou le retirer."),
        ([{"flagId": "AUTRE"}], "Flag « AUTRE » absent du catalogue : le remplacer dans « Flags du dialogue »."),
        (
            [{"flagId": "TEXT", "initialValue": "x"}],
            "Flag « TEXT » inutilisable dans une scène : le remplacer dans « Flags du dialogue ».",
        ),
        (
            [{"flagId": "BOOL", "type": "enum", "initialValue": True}],
            "Flag « BOOL » : son type a changé au catalogue. Le retirer de « Flags du dialogue », puis l'y remettre.",
        ),
        ([{"flagId": "BOOL", "initialValue": 1}], "Flag « BOOL » : choisir une valeur initiale, vrai ou faux."),
        ([{"flagId": "INT", "initialValue": True}], NUMBER_EXPECTED),
        ([{"flagId": "INT"}], NUMBER_EXPECTED),
        ([{"flagId": "INT", "initialValue": "dix"}], NUMBER_EXPECTED),
        ([{"flagId": "INT", "initialValue": [1]}], NUMBER_EXPECTED),
        ([{"flagId": "INT", "initialValue": 11}], "Compteur « INT » : valeur initiale hors bornes (0 à 10)."),
        ([{"flagId": "FLOAT", "initialValue": -0.1}], "Compteur « FLOAT » : valeur initiale hors bornes (0 à 1.5)."),
        ([{"flagId": "ENUM"}], "Flag « ENUM » : valeur initiale «  » absente du catalogue. Choisir parmi : 1, 2."),
    ],
)
def test_refused_binding_says_why(raw, message):
    """Chaque refus nomme le flag et ce qui ne va pas : c'est le texte que l'API rend."""
    with pytest.raises(ValueError) as refused:
        normalize_dialogue_flag_bindings(raw, CATALOG)

    assert str(refused.value) == message
