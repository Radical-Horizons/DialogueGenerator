"""Lieu des scènes : gardé par les traces, sinon déduit, jamais écrit sur un lieu existant."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Optional

import pytest

from services.scene_place_inference import (
    PlaceCandidate,
    ScenePlaceGuess,
    apply_decision,
    build_place_prompt,
    decide_scene_place,
    kept_place_from_prompts,
    load_place_candidates,
    scene_opening,
    sheet_with_place,
)
from services.unity_dialogue_search_fields import extract_scene_cast

FORGE = PlaceCandidate("aaaa1111", "Forge Creuse", "Lieu principal", "Une forge sous la glace.")
MARAIS = PlaceCandidate("bbbb2222", "Marais d'Étain", "Région", "Un marais de métal liquide.")
CANDIDATES = [FORGE, MARAIS]

DOCUMENT: list[dict[str, Any]] = [
    {"id": "START", "speaker": "Orvane", "line": "*L'enclume fume encore.* « Entrez. »", "nextNode": "N2"},
    {
        "id": "N2",
        "speaker": "Orvane",
        "line": "« Le métal attend. »",
        "choices": [{"text": "Partir", "targetNode": "N3"}],
    },
    {"id": "N3", "speaker": "Orvane", "line": "« Revenez. »"},
    {"id": "ORPHELIN", "speaker": "Orvane", "line": "jamais lu en tête"},
]


class FakeGuess:
    """Appel LLM factice qui choisit un numéro et retient les prompts reçus."""

    def __init__(self, index: int) -> None:
        """Choisira toujours ``index``."""
        self.index = index
        self.prompts: list[str] = []

    async def __call__(self, prompt: str) -> ScenePlaceGuess:
        """Rend le numéro prévu."""
        self.prompts.append(prompt)
        return ScenePlaceGuess(index=self.index, reason="l'enclume")


def test_load_place_candidates_reads_shards(tmp_path: Path) -> None:
    """Les fiches Lieux sont lues des shards avec type, taille et résumé IA nettoyé."""
    folder = tmp_path / "lieux"
    folder.mkdir()
    (folder / "a.json").write_text(
        json.dumps(
            {
                "Nom": "Forge Creuse",
                "notion_page_id": "aaaa1111",
                "values": {"Type": "Lieu principal", "Taille": "Secteur", "Résumé IA": "Une <b>forge</b>."},
            }
        ),
        encoding="utf-8",
    )
    (folder / "sans-id.json").write_text(json.dumps({"Nom": "Rien"}), encoding="utf-8")
    (folder / "casse.json").write_text("{", encoding="utf-8")
    [candidate] = load_place_candidates(tmp_path)
    assert candidate == PlaceCandidate("aaaa1111", "Forge Creuse", "Lieu principal · Secteur", "Une forge.")


def test_scene_opening_follows_reading_order() -> None:
    """Le début suit START, la suite, puis la première réponse ; pas l'ordre du fichier."""
    opening = scene_opening(DOCUMENT)
    assert opening.splitlines() == [
        "Orvane : *L'enclume fume encore.* « Entrez. »",
        "Orvane : « Le métal attend. »",
        "Orvane : « Revenez. »",
    ]
    assert scene_opening({"nodes": DOCUMENT}) == opening


def test_kept_place_only_when_a_single_known_place_is_cited() -> None:
    """Un seul lieu connu cité par les prompts : gardé ; plusieurs, ou aucun connu : rien."""
    block = "<location>\n<identity>\n<nom>Forge creuse</nom>\n</identity></location>"
    assert kept_place_from_prompts([block, None], CANDIDATES) == FORGE
    assert kept_place_from_prompts(["Lieu : Marais d’Étain\nSous-Lieu : x"], CANDIDATES) == MARAIS
    both = block + "<location><nom>Marais d'Etain</nom></location>"
    assert kept_place_from_prompts([both], CANDIDATES) is None
    assert kept_place_from_prompts(["<location><nom>Ailleurs</nom></location>"], CANDIDATES) is None


@pytest.mark.asyncio
async def test_decide_never_touches_a_scene_with_a_place() -> None:
    """Une fiche qui a un lieu n'appelle rien et ne change rien."""
    guess = FakeGuess(1)
    sheet = {"place": {"name": "Forge Creuse", "entryId": "aaaa1111"}}
    decision = await decide_scene_place("s", DOCUMENT, sheet, [], CANDIDATES, guess)
    assert decision.source == "fiche" and decision.place is None
    assert guess.prompts == []


@pytest.mark.asyncio
async def test_decide_prefers_traces_then_deduces() -> None:
    """Les traces passent avant la déduction ; sans trace, le LLM choisit dans la liste."""
    guess = FakeGuess(1)
    kept = await decide_scene_place(
        "s", DOCUMENT, None, ["<location><nom>Forge Creuse</nom></location>"], CANDIDATES, guess
    )
    assert (kept.source, kept.place) == ("trace", FORGE)
    assert guess.prompts == []

    deduced = await decide_scene_place("s", DOCUMENT, None, [], CANDIDATES, guess)
    assert (deduced.source, deduced.place, deduced.reason) == ("deduit", MARAIS, "l'enclume")
    assert "[1] Marais d'Étain (Région) — Un marais de métal liquide." in guess.prompts[0]
    assert "L'enclume fume encore" in guess.prompts[0]


@pytest.mark.asyncio
async def test_decide_without_guesser_or_out_of_list() -> None:
    """Plan sans appel : « à déduire » ; numéro hors liste : rien n'est retenu."""
    planned = await decide_scene_place("s", DOCUMENT, None, [], CANDIDATES, None)
    assert (planned.source, planned.reason) == (None, "à déduire")
    wrong = await decide_scene_place("s", DOCUMENT, None, [], CANDIDATES, FakeGuess(7))
    assert wrong.place is None and wrong.source is None


def test_sheet_with_place_marks_deduction_and_keeps_existing_fields() -> None:
    """Déduit : marqué ``inferred`` ; fiche absente : lieu seul, distribution déduite ; sinon le reste est gardé."""
    created = sheet_with_place(None, MARAIS, "deduit")
    assert created["place"] == {"entryId": "bbbb2222", "name": "Marais d'Étain", "inferred": True}
    assert created["castDeduced"] is True and created["npcs"] == []
    existing = {"npcs": [{"name": "Orvane", "entryId": None}], "place": None, "brief": "b"}
    kept = sheet_with_place(existing, FORGE, "trace")
    assert kept["place"] == {"entryId": "aaaa1111", "name": "Forge Creuse"}
    assert kept["npcs"] == existing["npcs"] and kept["brief"] == "b" and "castDeduced" not in kept


def test_deduced_cast_sheet_leaves_cast_to_the_dialogue() -> None:
    """Une fiche née du lieu seul ne donne pas de distribution vide à l'accueil."""
    assert extract_scene_cast(sheet_with_place(None, FORGE, "deduit")) is None


@pytest.mark.asyncio
async def test_apply_writes_once_and_never_overwrites(tmp_path: Path) -> None:
    """La fiche est écrite à côté des dialogues, relue avant écriture : un lieu posé entre-temps gagne."""
    base_dir = tmp_path / "Dialogue"
    base_dir.mkdir()
    decision = await decide_scene_place("s", DOCUMENT, None, [], CANDIDATES, FakeGuess(0))
    assert apply_decision(base_dir, decision) is True
    written: dict[str, Optional[Any]] = json.loads(
        (tmp_path / "Scenes" / "s.scene.json").read_text(encoding="utf-8")
    )
    assert written["place"] == {"entryId": "aaaa1111", "name": "Forge Creuse", "inferred": True}
    assert apply_decision(base_dir, decision) is False


def test_prompt_numbers_every_candidate() -> None:
    """Chaque lieu porte son numéro dans l'ordre de la liste."""
    prompt = build_place_prompt("titre", "début", CANDIDATES)
    assert "[0] Forge Creuse" in prompt and "[1] Marais d'Étain" in prompt
