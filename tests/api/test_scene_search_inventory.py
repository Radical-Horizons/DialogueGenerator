"""Inventaire : toute route qui reçoit les fiches d'une scène suit aussi sa recherche et les choix de l'auteur.

Une route nouvelle qui porte ``context_selections`` fait échouer le garde tant qu'elle n'est pas
rangée ici : soit elle construit un prompt (et doit montrer les mêmes fiches), soit la raison pour
laquelle la recherche ne la concerne pas est écrite.
"""
from __future__ import annotations

import json
import re
import typing
from pathlib import Path
from typing import Any, Callable, Dict, Iterator, List, Set, Tuple

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

import api.routers.context_select as context_select
from api.dependencies import get_config_service
from api.main import app
from api.routers.auth import get_current_user
from api.routers.graph_cost import _prompt_cache
from api.utils.route_table import api_routes
from constants import ModelNames
from core.prompt.prompt_engine import BuiltPrompt, PromptEngine, PromptInput
from services.gdd_passage_selector import GddPassageSelector
from services.token_estimation_service import expected_completion_tokens
from tests.fixtures.mini_gdd import AMBRE, GUILDE, REPUTATION
from tests.fixtures.scene_search import ARCHIVES, COTE, build_scene_gdd, chosen, scene_search, scene_selections

GRAPH = "/api/v1/unity-dialogues/graph"
DIALOGUES = "/api/v1/dialogues"

NPC, PC = "Ambre du Quai", "Uresaïr"
NODES: List[Dict[str, Any]] = [
    {"id": "START", "speaker": NPC, "line": "Qui va là, sur mon quai ?", "choices": [
        {"text": "Un ami."}, {"text": "Personne."},
    ]},
]
COMMON = {
    "context_selections": scene_selections(scene_search()), "npc_speaker_id": NPC, "player_character_id": PC,
    "llm_model_identifier": "gpt-6-luna",
}
NODE = {
    **COMMON, "parent_node_id": "START", "parent_node_content": NODES[0], "user_instructions": "Poursuis.",
    "target_choice_index": 0, "dialogue_nodes": NODES,
}
LOT = {
    "llm_model_identifier": "gpt-6-luna", "dialogue_nodes": NODES, "scope": "scene", "parent_node_id": "START",
    "parents": [{key: NODE[key] for key in (
        "context_selections", "npc_speaker_id", "player_character_id", "parent_node_id", "parent_node_content",
        "user_instructions",
    )}],
}
REWRITE = {
    **COMMON, "dialogue_id": "inventaire", "node_id": "START", "field": "line", "text": NODES[0]["line"],
    "start": 0, "end": 6, "dialogue_nodes": NODES,
}
REVIEW = {**COMMON, "dialogue_id": "inventaire", "dialogue_nodes": NODES}
OPENING = {**COMMON, "user_instructions": "Ouvre la scène.", "max_context_tokens": 50000}
TREE = {
    "context_selections": COMMON["context_selections"], "npc_speaker_id": NPC, "player_character_id": PC,
    "user_instructions": "Ouvre la scène.", "max_depth": 1, "max_choices": 2, "persist": False,
}

PROMPT_ROUTES: Dict[str, Dict[str, Any]] = {
    f"{GRAPH}/generate-node": NODE,
    f"{GRAPH}/estimate-cost": NODE,
    f"{GRAPH}/prompt-preview": NODE,
    f"{GRAPH}/rewrite-span/estimate": REWRITE,
    f"{GRAPH}/rewrite-span": REWRITE,
    f"{GRAPH}/scene-review/estimate": REVIEW,
    f"{GRAPH}/scene-review": REVIEW,
    f"{GRAPH}/scene-lots/preview": LOT,
    f"{GRAPH}/expand-tree": TREE,
    f"{GRAPH}/opening/jobs": OPENING,
    f"{DIALOGUES}/preview-prompt": OPENING,
    f"{DIALOGUES}/estimate-tokens": OPENING,
}
"""Routes qui construisent un prompt sur-le-champ (l'ouverture : pour son budget, puis pour l'envoi)."""

JOB_ROUTES = {
    f"{GRAPH}/generate-node/jobs": "même exécution que generate-node, en tâche",
    f"{GRAPH}/scene-lots": "même exécution que generate-node par emplacement, en tâche",
    f"{GRAPH}/batch-generate-from-nodes/jobs": "même exécution que generate-node par parent, en tâche",
}
"""Routes à tâche : le corps est gardé tel quel, le prompt vient des mêmes constructions."""

OTHER_ROUTES = {
    f"{GRAPH}/validate-lore-explicit": "structure lue sans prompt : tests/services/test_scene_search_context.py",
    f"{GRAPH}/detect-context-dropping": "noms lus sans contexte : tests/services/test_scene_search_context.py",
    "/api/v1/context/estimate-tokens": "compteur du panneau de contexte historique, hors scène",
    "/api/v1/context/optimize": "OPTIMISER, inactif sous une recherche ; fiches gardées comptées : tests/services/test_context_token_budget.py",
    "/api/v1/context/suggestions": "le front exclut les fiches choisies par leur nom",
    "/api/v1/context/gdd-content-fingerprint": "reçoit la sélection notée sur la réplique (`searched_fiches`), pas la recherche : tests/api/test_gdd_fingerprint_generation_parity.py",
}


def _models(annotation: Any, seen: Set[type]) -> None:
    """Modèles Pydantic atteints depuis une annotation."""
    if isinstance(annotation, type) and issubclass(annotation, BaseModel):
        if annotation in seen:
            return
        seen.add(annotation)
        for field in annotation.model_fields.values():
            _models(field.annotation, seen)
    for argument in typing.get_args(annotation):
        _models(argument, seen)


def _routes_with_selections() -> Set[str]:
    """Chemins dont le corps porte des fiches de scène."""
    paths = set()
    for route in api_routes(app):
        if route.body_field is None:
            continue
        seen: Set[type] = set()
        _models(route.body_field.field_info.annotation, seen)
        if any(
            "context_selections" in model.model_fields
            or any("ContextSelection" in str(field.annotation) for field in model.model_fields.values())
            for model in seen
        ):
            paths.add(route.path)
    return paths


def test_every_route_that_carries_scene_fiches_is_listed() -> None:
    """Garde : une route nouvelle se range ci-dessus, une route retirée en sort."""
    assert _routes_with_selections() == {*PROMPT_ROUTES, *JOB_ROUTES, *OTHER_ROUTES}


@pytest.fixture
def prompts(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[List[Tuple[PromptInput, BuiltPrompt]]]:
    """Container branché sur le mini-GDD ; relève chaque prompt construit. Aucune recherche permise."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    monkeypatch.setenv("DUMMY_LLM_DELAY_SECONDS", "0")
    app.state.container._context_builder = build_scene_gdd(tmp_path / "gdd")
    _prompt_cache.clear()
    built: List[Tuple[PromptInput, BuiltPrompt]] = []
    real: Callable[..., BuiltPrompt] = PromptEngine.build_prompt

    def spy(self: PromptEngine, prompt_input: PromptInput) -> BuiltPrompt:
        built.append((prompt_input, real(self, prompt_input)))
        return built[-1][1]

    async def refused(*_: Any, **__: Any) -> None:
        raise AssertionError("aucune route ne relance la recherche")

    monkeypatch.setattr(PromptEngine, "build_prompt", spy)
    monkeypatch.setattr(GddPassageSelector, "select", refused)
    # Sans dépendre de DISABLE_AUTH, qu'un autre test de la suite peut avoir changé.
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "1", "username": "admin", "role": "admin", "is_active": True,
    }
    yield built
    app.dependency_overrides.pop(get_config_service, None)
    app.dependency_overrides.pop(get_current_user, None)


def _context(prompt: str) -> str:
    """Bloc contexte d'un prompt, tel que le modèle le reçoit."""
    found = re.search(r"<context>.*</context>", prompt, re.S)
    assert found, prompt[:400]
    return found.group(0)


def _fiches(prompt_input: PromptInput) -> Dict[str, List[str]]:
    """Fiches du contexte structuré, par catégorie."""
    return {
        category.type: [item.name for item in category.items]
        for section in prompt_input.structured_context.sections
        for category in section.categories or []
    }


EXPECTED = {
    "characters": [NPC, PC],
    "species": ["Corail"],
    "communities": ["Guilde des Prêteurs"],
    "locations": ["Port-Gris", "Côte des Brisants"],
    "flags": ["Flag_003"],
    "game_systems": ["Réputation"],
}


@pytest.mark.parametrize("path", PROMPT_ROUTES)
def test_route_sends_the_fiches_of_the_search(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]], path: str
) -> None:
    """Mêmes fiches, mêmes sections, sans figurant ni nouvelle recherche, dans chaque prompt."""
    response = client.post(path, json=PROMPT_ROUTES[path])

    assert response.is_success, response.text[:600]
    assert prompts, "la route n'a construit aucun prompt"
    for prompt_input, built in prompts:
        assert _fiches(prompt_input) == EXPECTED
        context = _context(built.raw_prompt)
        assert "quais du Port-Gris" in context and "sel noir" not in context
        assert "Tenir les dettes" in context and "La réputation change" in context


def _with_search(body: Dict[str, Any], search: Any) -> Dict[str, Any]:
    """Même corps, avec ces fiches à la place de la recherche ; ``None`` = ni recherche ni gardée."""
    selections = scene_selections(search)
    if "parents" in body:
        return {**body, "parents": [{**parent, "context_selections": selections} for parent in body["parents"]]}
    return {**body, "context_selections": selections}


KEPT_ALONE = {
    "selected_elements": {
        "communities": {"Guilde des Prêteurs": chosen(GUILDE, include=["Nom", "sections.but"])},
        "game_systems": {"Réputation": chosen(REPUTATION, "full", reason="system_rule")},
    },
    "searched": False,
}


@pytest.mark.parametrize("path", PROMPT_ROUTES)
def test_route_sends_the_fiches_kept_after_the_search_is_erased(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]], path: str
) -> None:
    """Fiche et règle gardées sans recherche : ajoutées au contexte ordinaire."""
    assert client.post(path, json=_with_search(PROMPT_ROUTES[path], KEPT_ALONE)).is_success

    assert prompts, "la route n'a construit aucun prompt"
    for prompt_input, built in prompts:
        sent = _fiches(prompt_input)
        assert sent["communities"] == ["Guilde des Prêteurs"] and sent["game_systems"] == ["Réputation"]
        assert sent["characters"] == [NPC, PC]
        context = _context(built.raw_prompt)
        assert "Tenir les dettes" in context and "La réputation change" in context
        assert "Type" not in context.split("Tenir les dettes")[0].split("Guilde des Prêteurs")[-1], "sections gardées"


@pytest.mark.parametrize("path", PROMPT_ROUTES)
def test_route_sends_whole_fiches_and_leaves_out_the_dropped_one(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]], path: str
) -> None:
    """COMPLET sur le PNJ, une fiche choisie et la région ; l'espèce écartée n'est plus envoyée."""
    search = scene_search()
    del search["selected_elements"]["species"]
    search["full_ids"] = [AMBRE, GUILDE.replace("-", ""), COTE]
    assert client.post(path, json=_with_search(PROMPT_ROUTES[path], search)).is_success

    assert prompts, "la route n'a construit aucun prompt"
    for prompt_input, built in prompts:
        assert _fiches(prompt_input) == {key: names for key, names in EXPECTED.items() if key != "species"}
        context = _context(built.raw_prompt)
        assert "sel noir" in context and "Trois naufrages" in context
        assert "corail vivant" not in context


def test_kept_fiches_leave_the_rest_of_the_context_unchanged(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]]
) -> None:
    """Mêmes autres fiches qu'une scène sans recherche."""
    sent = []
    for search in (None, KEPT_ALONE):
        prompts.clear()
        assert client.post(f"{GRAPH}/generate-node", json=_with_search(NODE, search)).status_code == 200
        sent.append(_fiches(prompts[-1][0]))
    before, after = sent

    assert before["characters"] == [NPC, PC]
    assert {key: names for key, names in after.items() if key not in ("communities", "game_systems")} == before


def test_every_construction_renders_the_same_context(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]]
) -> None:
    """Graphe, ouverture, son estimation et expansion : le même bloc contexte, au caractère près."""
    for path in (f"{GRAPH}/generate-node", f"{GRAPH}/expand-tree", f"{DIALOGUES}/estimate-tokens"):
        assert client.post(path, json=PROMPT_ROUTES[path]).status_code == 200

    assert len({_context(built.raw_prompt) for _, built in prompts}) == 1


def test_every_node_of_a_tree_gets_the_fiches_without_search(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]]
) -> None:
    """Sans recherche, les suites d'un arbre reçoivent les fiches et le budget de l'ouverture."""
    body = {**_with_search(PROMPT_ROUTES[f"{GRAPH}/expand-tree"], None), "max_context_tokens": 20000}
    assert client.post(f"{GRAPH}/expand-tree", json=body).status_code == 200

    assert len(prompts) > 1, "l'arbre n'a construit que son ouverture"
    for prompt_input, _ in prompts:
        assert _fiches(prompt_input) == {"characters": [NPC, PC], "locations": ["Port-Gris", "Côte des Brisants"]}
        assert prompt_input.max_context_tokens == 20000


def test_full_prompt_preview_is_the_next_generation(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]]
) -> None:
    """« Voir le prompt complet » montre mot pour mot le contexte de la génération suivante."""
    preview = client.post(f"{GRAPH}/prompt-preview", json=NODE).json()
    client.post(f"{GRAPH}/generate-node", json=NODE)

    assert _context(preview["raw_prompt"]) == _context(prompts[-1][1].raw_prompt)


def test_preview_names_the_chosen_fiches_and_the_cuts(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]]
) -> None:
    """Fiches choisies marquées, nommées et comptées ; fiches coupées par le budget nommées."""
    body = client.post(f"{GRAPH}/prompt-preview", json=NODE).json()
    linked = next(section for section in body["sections"] if section["key"] == "linked")
    rows = {row["name"]: row for row in linked["items"]}

    assert [row["name"] for row in linked["items"] if row.get("chosen")] == [
        "Guilde des Prêteurs", "Corail", "Flag_003", "Réputation",
    ]
    assert rows["Guilde des Prêteurs"]["fiche_id"] == GUILDE and rows[NPC]["fiche_id"] == AMBRE
    assert rows["Côte des Brisants"]["fiche_id"] == COTE
    assert rows["Flag_003"]["category"] == "flags" and rows["Flag_003"]["tokens"] > 0
    assert rows[NPC]["mode"] == "excerpt", "une fiche imposée part en extrait complété"
    assert body["abridged_fiches"] == [] and body["removed_fiches"] == []

    big = json.loads(json.dumps(NODE))
    big["context_selections"]["gdd_search"]["selected_elements"]["communities"].update(
        {name: chosen(page_id, "full") for name, page_id in ARCHIVES.items()}
    )
    tight = client.post(f"{GRAPH}/prompt-preview", json={**big, "max_context_tokens": 10000}).json()

    assert tight["abridged_fiches"] == list(ARCHIVES)
    linked = next(section for section in tight["sections"] if section["key"] == "linked")
    assert linked["tokens"] <= 10000
    assert {NPC, PC, "Port-Gris"} <= {row["name"] for row in linked["items"] if row["tokens"] > 0}


def test_preview_names_the_cuts_without_search(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]]
) -> None:
    """Sans recherche aussi, l'aperçu dit ce que le budget coupe ; rien de coupé, listes vides."""
    selections = {**scene_selections(None), "communities_full": list(ARCHIVES)}
    body = {**NODE, "context_selections": selections}
    wide = client.post(f"{GRAPH}/prompt-preview", json=body).json()
    tight = client.post(f"{GRAPH}/prompt-preview", json={**body, "max_context_tokens": 10000}).json()

    assert wide["abridged_fiches"] == [] and wide["removed_fiches"] == []
    assert set(tight["abridged_fiches"]) == set(ARCHIVES)


FREE_REPLY = expected_completion_tokens(350, ModelNames.STANDARD)
"""Réponse attendue d'une réplique : son texte et le raisonnement du modèle par défaut."""


@pytest.mark.parametrize(("asked", "counted"), [(None, FREE_REPLY), (128_000, FREE_REPLY), (200, 200)])
def test_the_longest_reply_only_caps_the_estimate(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]], asked: Any, counted: int
) -> None:
    """La longueur maximale des Réglages borne la réponse estimée, elle ne la remplace pas."""
    asked_field = {} if asked is None else {"max_completion_tokens": asked}
    one = client.post(f"{GRAPH}/estimate-cost", json={**NODE, **asked_field})
    lot = client.post(f"{GRAPH}/scene-lots/preview", json={**LOT, **asked_field})
    assert one.status_code == lot.status_code == 200, one.text + lot.text

    assert one.json()["completion_tokens"] == counted
    assert lot.json()["completion_tokens"] == counted * len(lot.json()["slots"])


def test_preview_shows_the_mode_the_author_set(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]]
) -> None:
    """PNJ, région et fiche choisie en COMPLET ; le reste garde son extrait."""
    search = {**scene_search(), "full_ids": [AMBRE, GUILDE, COTE]}
    body = client.post(f"{GRAPH}/prompt-preview", json=_with_search(NODE, search)).json()
    linked = next(section for section in body["sections"] if section["key"] == "linked")

    assert {row["name"] for row in linked["items"] if row["mode"] == "full"} == {
        NPC, "Guilde des Prêteurs", "Côte des Brisants", "Port-Gris", "Flag_003", "Réputation",
    }


def test_preview_without_search_marks_no_fiche(
    client: TestClient, prompts: List[Tuple[PromptInput, BuiltPrompt]]
) -> None:
    """Une scène sans recherche n'a ni fiche choisie, ni identifiant de fiche."""
    body = client.post(f"{GRAPH}/prompt-preview", json={**NODE, "context_selections": scene_selections()}).json()

    assert all(not {"chosen", "fiche_id"} & set(row) for section in body["sections"] for row in section["items"])


def test_search_router_is_the_only_one_that_searches() -> None:
    """La recherche facturée n'a qu'une porte."""
    users = {
        path.name for path in Path(context_select.__file__).parent.glob("*.py")
        if "GddPassageSelector" in path.read_text(encoding="utf-8")
    }
    assert users == {"context_select.py"}
