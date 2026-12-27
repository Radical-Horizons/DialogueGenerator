"""Découpe d'une section en passages, et envoi des seuls passages choisis."""
from __future__ import annotations

from typing import Any, Dict

import pytest

from models.context_selection import SectionFilters
from services.gdd_passages import GAP, PASSAGE_CHARS, keep_passages, keep_record_passages, split_passages

LINES = [f"Ligne {rank} : " + f"mot{rank} " * 30 for rank in range(8)]


def test_passages_group_neighbouring_lines_and_keep_every_word() -> None:
    """Lignes voisines réunies jusqu'à la taille visée ; ni ligne vide ni trait ; une longue ligne reste entière."""
    long_line = "Très longue " * 100
    passages = split_passages("\n\n".join([*LINES, "═════", "---", long_line]))

    assert all(len(passage) <= PASSAGE_CHARS for passage in passages[:-1])
    assert passages[-1] == long_line.strip()
    assert "\n".join(passages).split("\n") == [line.strip() for line in [*LINES, long_line]]
    assert split_passages("\n---\n") == []


def test_a_heading_stays_with_what_it_announces() -> None:
    """Un intertitre ne finit pas un passage : il ouvre le suivant."""
    assert split_passages("\n".join(["mot " * 100, "#### Le puits", "eau " * 100])) == [
        ("mot " * 100).strip(), "#### Le puits\n" + ("eau " * 100).strip(),
    ]


def test_kept_passages_come_back_in_order_with_their_gaps() -> None:
    """Ordre de la fiche, coupure marquée entre deux passages éloignés, aucune entre deux voisins."""
    text = "\n\n".join(LINES)
    kept = keep_passages(text, [LINES[5], f"{LINES[0]}\n{LINES[1]}"])

    assert kept == "\n".join([LINES[0].strip(), LINES[1].strip(), GAP, LINES[5].strip()])
    assert keep_passages(kept, [LINES[5], f"{LINES[0]}\n{LINES[1]}"]) == kept


@pytest.mark.parametrize(
    ("now", "expected"),
    [
        ("Il garde le vieux phare du nord.", "Il garde le vieux phare du nord."),
        ("**Il garde le vieux phare du sud.**", "**Il garde le vieux phare du sud.**"),
        ("Elle vend des lampes au marché.", ""),
        ("", ""),
    ],
    ids=["pareille", "corrigee", "remplacee", "vide"],
)
def test_a_line_is_sent_as_the_gdd_has_it_today(now: str, expected: str) -> None:
    """Corrigée depuis : sa version du jour. Remplacée ou retirée : plus rien."""
    assert keep_passages(f"Avant.\n{now}", ["Il garde le vieux phare du nord."]) == expected


def test_only_chosen_sections_are_cut_and_the_record_is_untouched() -> None:
    """Sections sans passage intactes ; section dont tout a disparu retirée ; fiche d'origine non modifiée."""
    record: Dict[str, Any] = {"Nom": "X", "sections": {"a": "Un phare.\nUn puits.", "b": "Un quai.", "c": "Une cave."}}
    filters = SectionFilters(
        include=["Nom", "sections.a", "sections.b", "sections.c"],
        passages={"sections.a": ["Un puits."], "sections.b": ["Rien de tel ici."]},
    )

    assert keep_record_passages(record, filters)["sections"] == {"a": "Un puits.", "c": "Une cave."}
    assert record["sections"]["a"] == "Un phare.\nUn puits." and "b" in record["sections"]
    assert keep_record_passages(record, SectionFilters(include=["sections.a"])) is record


def test_cited_pages_are_found_by_name() -> None:
    """Le passage gardé nomme une page que la fiche ne désigne que par son id."""
    page = "10000000-0000-4000-8000-000000000001"
    record = {"sections": {"a": f"Il revient de <mention-page url=\"https://www.notion.so/{page.replace('-', '')}\"/> à pied."}}
    filters = SectionFilters(include=["sections.a"], passages={"sections.a": ["Il revient de Port-Gris à pied."]})

    assert "Port-Gris" in keep_record_passages(record, filters, {page: "Port-Gris"})["sections"]["a"]
