"""Outils GDD offerts au modèle : résultats, bornes, exclusion, homonymes."""
from __future__ import annotations

import json
from typing import Any, Dict, List, Tuple

import pytest

from services.element_repository import ElementRepository
from services.gdd_system_pages import GddSystemPagesReader
from services.gdd_tools_provider import MAX_RESULT_CHARS, GDDToolsProvider, ToolResult
from tests.fixtures.mini_gdd import (
    AMBRE, BRUME, CORAIL_ESPECE, CORAIL_PERSO, GUILDE, PORT, REPUTATION, flag_id,
)

EXPECTED_TOOLS = {
    "get_node", "get_fields", "list_ids", "schema_overview", "search_bm25", "search_regex",
    "search_by_key_value", "get_snippet", "get_related", "count", "group_by", "build_table", "diff",
}

CALLS: List[Tuple[str, Dict[str, Any]]] = [
    ("schema_overview", {}),
    ("search_bm25", {"query": "sel dette corail", "top_k": 20}),
    ("get_node", {"id": AMBRE}),
    ("get_fields", {"id": AMBRE, "fields": ["sections.secrets", "sections.biographie"]}),
    ("get_snippet", {"id": AMBRE, "field": "secrets", "max_chars": 3000}),
    ("get_related", {"id": AMBRE}),
    ("list_ids", {"type": "Flags", "limit": 60}),
    ("search_by_key_value", {"key": "Type de valeur", "value": "enum"}),
    ("search_regex", {"pattern": "flag_\\d+", "top_k": 20}),
    ("count", {"filter": {"type": "flags"}}),
    ("group_by", {"field": "Portée", "filter": {"type": "flags"}}),
    ("build_table", {"ids": [AMBRE, BRUME], "columns": ["Occupation", "secrets"]}),
    ("diff", {"id_a": AMBRE, "id_b": BRUME, "fields": ["Occupation", "biographie"]}),
]


@pytest.fixture
def provider(mini_repository: ElementRepository, mini_system_pages: GddSystemPagesReader) -> GDDToolsProvider:
    """Outils sur tout le mini-GDD."""
    return GDDToolsProvider(mini_repository, mini_system_pages)


def run(tools: GDDToolsProvider, name: str, **arguments: Any) -> ToolResult:
    """Appelle un outil comme le modèle, en JSON."""
    return tools.execute(name, json.dumps(arguments))


def names(items: List[Dict[str, Any]]) -> List[str]:
    """Noms des fiches d'une liste de résultats."""
    return [item["name"] for item in items]


def test_definitions_are_strict_and_complete() -> None:
    """Treize outils, schéma strict : tout champ requis, aucun champ libre."""
    definitions = GDDToolsProvider.definitions()

    assert {d["name"] for d in definitions} == EXPECTED_TOOLS and len(definitions) == 13
    for definition in definitions:
        parameters = definition["parameters"]
        assert definition["strict"] is True
        assert parameters["additionalProperties"] is False
        assert set(parameters["required"]) == set(parameters["properties"])


@pytest.mark.parametrize(("name", "arguments"), CALLS, ids=[name for name, _ in CALLS])
def test_every_tool_is_repeatable_and_bounded(provider: GDDToolsProvider, name: str, arguments: Dict[str, Any]) -> None:
    """Même appel, même résultat dans le même ordre, jamais plus gros que la borne."""
    first = run(provider, name, **arguments)

    assert first.ok, first.payload
    text = json.dumps(first.payload, ensure_ascii=False, separators=(",", ":"))
    assert len(text) <= MAX_RESULT_CHARS
    assert json.dumps(run(provider, name, **arguments).payload) == json.dumps(first.payload)


def test_schema_overview_counts_come_from_the_data(provider: GDDToolsProvider) -> None:
    """Catégories narratives et pages système, comptées sur les fiches."""
    payload = run(provider, "schema_overview").payload

    narrative = {row["type"]: row["count"] for row in payload["narrative_categories"]}
    system = {row["type"]: row["count"] for row in payload["system_pages"]}
    assert (narrative["characters"], narrative["locations"], narrative["quests"]) == (3, 1, 0)
    assert system == {"flags": 90, "game_design": 1, "core_system": 0, "game_systems": 1}
    flags = next(row for row in payload["system_pages"] if row["type"] == "flags")
    assert flags["scope"] == {"Lieu": 30, "Personnage": 30, "Quête": 30}


def test_schema_overview_drops_details_in_order_and_says_so(
    provider: GDDToolsProvider, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Trop gros : exemples, puis sections, puis facettes ; types et comptes restent."""
    def overview(limit: int) -> Dict[str, Any]:
        monkeypatch.setattr("services.gdd_tools_provider.MAX_RESULT_CHARS", limit)
        return run(provider, "schema_overview").payload

    def size(payload: Dict[str, Any]) -> int:
        return len(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))

    def counts(payload: Dict[str, Any]) -> Dict[str, int]:
        return {row["type"]: row["count"] for rows in (payload["narrative_categories"], payload["system_pages"]) for row in rows}

    full = overview(MAX_RESULT_CHARS)
    no_examples = overview(size(full) - 1)
    no_sections = overview(size(no_examples) - 1)
    bare = overview(size(no_sections) - 1)

    assert "omitted" not in full and overview(size(full)) == full
    assert no_examples["omitted"] == ["examples"]
    assert no_sections["omitted"] == ["examples", "sections"]
    assert bare["omitted"] == ["examples", "sections", "scope", "value_type"]
    assert counts(full) == counts(no_examples) == counts(no_sections) == counts(bare)


def test_flags_filters_give_real_total_and_bounded_list(provider: GDDToolsProvider) -> None:
    """Filtre portée + type de valeur : total réel, liste bornée, omis comptés."""
    payload = run(provider, "list_ids", type="Flags", scope="lieu", value_type="enum", limit=5).payload

    assert payload["total"] == 20  # rangs multiples de 3, moins les multiples de 9
    assert len(payload["items"]) == 5 and payload["omitted"] == 15
    assert run(provider, "count", filter={"scope": "Lieu", "value_type": "enum"}).payload == {"count": 20}


@pytest.mark.parametrize(
    ("arguments", "expected"),
    [
        ({"type": "Flags", "scope": "Nulle part"}, "Lieu"),
        ({"type": "Flags", "value_type": "texte"}, "bool"),
        ({"type": "Machins"}, "characters"),
        ({"type": "flags", "where_field_exists": "Champ rêvé"}, "values.Portée"),
        ({"type": "characters", "scope": "Lieu"}, "flags"),
    ],
)
def test_unknown_filter_lists_possible_values(
    provider: GDDToolsProvider, arguments: Dict[str, Any], expected: str
) -> None:
    """Un filtre inconnu rend les valeurs possibles, pas une liste vide."""
    result = run(provider, "list_ids", **arguments)

    assert result.ok is False
    assert expected in result.payload["possible_values"]


def test_homonyms_need_an_id(provider: GDDToolsProvider) -> None:
    """Même nom dans deux catégories ou deux flags : candidats rendus, l'id tranche."""
    across = run(provider, "get_node", id="Corail")
    double = run(provider, "get_node", id="Flag_double")

    assert not across.ok and not double.ok
    assert {c["id"] for c in across.payload["candidates"]} == {CORAIL_PERSO, CORAIL_ESPECE}
    assert {c["id"] for c in double.payload["candidates"]} == {flag_id(1), flag_id(2)}
    assert run(provider, "get_node", id=CORAIL_ESPECE).payload["type"] == "species"
    assert run(provider, "get_node", id=CORAIL_ESPECE.replace("-", "")).payload["type"] == "species"


def test_unknown_name_suggests_close_entries(
    mini_repository: ElementRepository, mini_system_pages: GddSystemPagesReader
) -> None:
    """Un nom approché rend les fiches proches, jamais une fiche exclue."""
    near = run(GDDToolsProvider(mini_repository, mini_system_pages), "get_node", id="Ambre des Quais")
    assert near.ok is False and near.payload["candidates"][0]["id"] == AMBRE

    hidden = run(
        GDDToolsProvider(mini_repository, mini_system_pages, exclude=["Ambre du Quai"]), "get_node", id="Ambre des Quais"
    )
    assert AMBRE not in json.dumps(hidden.payload)


def test_selection_key_uses_the_id_only_for_same_type_homonyms(provider: GDDToolsProvider) -> None:
    """Deux flags homonymes ne s'écrasent pas dans la sélection."""
    assert provider.selection_key(provider.resolve(flag_id(1))) == flag_id(1)
    assert provider.selection_key(provider.resolve(CORAIL_PERSO)) == "Corail"


def test_exclusion_hides_the_entry_from_every_tool(
    mini_repository: ElementRepository, mini_system_pages: GddSystemPagesReader
) -> None:
    """Fiche exclue (casse et accents libres) : ni résultat, ni relation, ni compte."""
    tools = GDDToolsProvider(mini_repository, mini_system_pages, exclude=["BRUME", "Personne"], expansion_radius=2)

    assert tools.unknown_exclusions == ["Personne"]
    for name, arguments in CALLS:
        text = json.dumps(run(tools, name, **arguments).payload, ensure_ascii=False)
        assert f'"id": "{BRUME}"' not in text, name
        assert "Usurière" not in text, name
    assert "Brume" not in names(run(tools, "search_bm25", query="Brume").payload["results"])
    assert run(tools, "get_node", id=BRUME).ok is False
    assert run(tools, "count", filter={"type": "characters"}).payload == {"count": 2}
    assert run(tools, "get_node", id=AMBRE).payload["values"]["values.Relations"] == ""


def test_related_never_goes_deeper_than_the_radius(
    mini_repository: ElementRepository, mini_system_pages: GddSystemPagesReader
) -> None:
    """Ambre → Brume → Guilde : la Guilde n'apparaît qu'à deux sauts autorisés."""
    def related(radius: int, depth: int) -> ToolResult:
        tools = GDDToolsProvider(mini_repository, mini_system_pages, expansion_radius=radius)
        return run(tools, "get_related", id=AMBRE, depth=depth)

    one = related(1, 2)
    assert set(one.entry_ids) == {PORT, BRUME, CORAIL_ESPECE}
    assert one.payload["depth"] == 1 and "note" in one.payload
    assert one.payload["outside_catalog"] == 1
    assert GUILDE in related(2, 2).entry_ids
    assert related(0, 1).ok is False


def test_related_filters_relation_keys(provider: GDDToolsProvider) -> None:
    """Une clé de relation limite la recherche ; une clé inconnue rend celles de la fiche."""
    assert run(provider, "get_related", id=AMBRE, relation_keys=["Espèce"]).entry_ids == (CORAIL_ESPECE,)
    unknown = run(provider, "get_related", id=AMBRE, relation_keys=["Cousins"])
    assert "values.Relations" in unknown.payload["possible_values"]


@pytest.mark.parametrize(
    ("name", "arguments"),
    [
        ("efface_tout", "{}"),
        ("get_node", '{"identifiant": "x"}'),
        ("get_node", "pas du json"),
        ("get_node", '{"id": "Fiche rêvée"}'),
        ("search_regex", '{"pattern": "("}'),
        ("search_bm25", '{"query": "de la"}'),
        ("get_snippet", json.dumps({"id": AMBRE, "field": "sections.inventee"})),
    ],
)
def test_invalid_calls_return_an_error(provider: GDDToolsProvider, name: str, arguments: str) -> None:
    """Outil, argument, fiche ou motif fautif : une erreur lisible, jamais une exception."""
    result = provider.execute(name, arguments)

    assert result.ok is False and result.payload["error"]


def test_slow_regex_is_cut(provider: GDDToolsProvider, monkeypatch: pytest.MonkeyPatch) -> None:
    """Un motif explosif s'arrête au délai et rend une erreur."""
    monkeypatch.setattr("services.gdd_tools_provider.REGEX_TIMEOUT_SECONDS", 0.05)

    result = run(provider, "search_regex", pattern=r"(\w+\W*)+\d", field="secrets")

    assert result.ok is False and "trop lente" in result.payload["error"]


def test_snippet_is_centred_and_counts_what_it_omits(provider: GDDToolsProvider) -> None:
    """Extrait borné, champ trouvé par son titre, caractères omis annoncés."""
    payload = run(provider, "get_snippet", id=AMBRE, field="Secrets", max_chars=120, around="JETÉE").payload

    assert payload["field"] == "sections.secrets"
    assert "jetée" in payload["text"] and len(payload["text"]) == 120
    assert payload["omitted_chars"] == payload["total_chars"] - 120


def test_relations_read_as_names(provider: GDDToolsProvider) -> None:
    """Un champ relation se lit et se cherche par le nom de la fiche liée."""
    fields = run(provider, "get_fields", id="La Passeuse", fields=["Lieux de vie", "rêvé"]).payload
    assert fields["fields"]["values.Lieux de vie"] == "Port-Gris, (1 page(s) hors catalogue)"
    assert fields["unknown_fields"] == ["rêvé"]
    found = run(provider, "search_by_key_value", key="Relations", value="brume").payload
    assert names(found["items"]) == ["Ambre du Quai"]


def test_system_pages_are_searchable(provider: GDDToolsProvider) -> None:
    """Une règle de jeu se trouve comme une fiche."""
    assert run(provider, "search_bm25", query="réputation").entry_ids[0] == REPUTATION


def test_diff_and_table(provider: GDDToolsProvider) -> None:
    """Comparaison champ par champ et tableau aux cellules vides explicites."""
    diff = run(provider, "diff", id_a=AMBRE, id_b=BRUME, fields=["Occupation", "secrets", "rien"]).payload
    assert diff["fields"][0] == {"field": "values.Occupation", "a": "Passeuse de contrebande", "b": "Usurière"}
    assert diff["fields"][1]["b"] is None and diff["fields"][2]["unknown"] is True
    table = run(provider, "build_table", ids=[AMBRE, PORT, "inconnue"], columns=["Occupation"]).payload
    assert [row["cells"] for row in table["rows"]] == [["Passeuse de contrebande"], [None]]
    assert len(table["problems"]) == 1


def test_index_is_rebuilt_when_a_source_changes(
    mini_repository: ElementRepository, mini_gdd_root: Any, mini_system_pages: GddSystemPagesReader
) -> None:
    """Une page système réécrite est vue à la sélection suivante."""
    assert run(GDDToolsProvider(mini_repository, mini_system_pages), "count", filter={"type": "flags"}).payload["count"] == 90
    (mini_gdd_root / "Flags.json").write_text('[{"Nom": "Flag_neuf"}]', encoding="utf-8")

    tools = GDDToolsProvider(mini_repository, mini_system_pages)

    assert names(run(tools, "list_ids", type="flags").payload["items"]) == ["Flag_neuf"]
