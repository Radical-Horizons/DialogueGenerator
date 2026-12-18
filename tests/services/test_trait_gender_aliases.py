"""Alias de genre des traits du catalogue Unity (story 20.19, R21-b)."""
from __future__ import annotations

import unicodedata
from pathlib import Path

import pytest

from services.trait_catalog_service import TraitCatalogService
from services.trait_gender_aliases import gender_aliases

CATALOG = Path(__file__).resolve().parents[2] / "data" / "UnityData" / "TraitCatalog.csv"

# Les 60 libellés du catalogue et leur alias attendu (None = épicène, aucun alias).
EXPECTED: dict[str, str | None] = {
    "Conciliante": "Conciliant",
    "Autoritaire": None,
    "Confiante": "Confiant",
    "Méfiante": "Méfiant",
    "Courageuse": "Courageux",
    "Lâche": None,
    "Diplomate": None,
    "Provocatrice": "Provocateur",
    "Discrète": "Discret",
    "Indiscrète": "Indiscret",
    "Décent": "Décente",
    "Indécent": "Indécente",
    "Détachée": "Détaché",
    "Sensuelle": "Sensuel",
    "Empathique": None,
    "Insensible": None,
    "Energique": None,
    "Paresseuse": "Paresseux",
    "Fiable": None,
    "Susceptible": None,
    "Généreuse": "Généreux",
    "Égoïste": None,
    "Honnête": None,
    "Malhonnête": None,
    "Humble": None,
    "Orgueilleuse": "Orgueilleux",
    "Idéaliste": None,
    "Cynique": None,
    "Ingénieuse": "Ingénieux",
    "Incompétent": "Incompétente",
    "Loyale": "Loyal",
    "Traîtresse": "Traître",
    "Lucide": None,
    "Naïve": "Naïf",
    "Modeste": None,
    "Prétentieuse": "Prétentieux",
    "Organisée": "Organisé",
    "Désordonnée": "Désordonné",
    "Ouverte": "Ouvert",
    "Obstinée": "Obstiné",
    "Patiente": "Patient",
    "Impatiente": "Impatient",
    "Persévérante": "Persévérant",
    "Défaitiste": None,
    "Posée": "Posé",
    "Instable": None,
    "Prudente": "Prudent",
    "Imprudente": "Imprudent",
    "Respectueuse": "Respectueux",
    "Irrespectueuse": "Irrespectueux",
    "Responsable": None,
    "Irresponsable": None,
    "Rigoureuse": "Rigoureux",
    "Négligente": "Négligent",
    "Sincère": None,
    "Manipulatrice": "Manipulateur",
    "Tempérée": "Tempéré",
    "Colérique": None,
    "Tolérante": "Tolérant",
    "Intolérante": "Intolérant",
}


def _fold(text: str) -> str:
    """Casse et accents ignorés, comme la résolution du front (`normalizeForSearch`)."""
    decomposed = unicodedata.normalize("NFD", text.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def _catalog_labels() -> list[str]:
    service = TraitCatalogService(csv_path=CATALOG)
    labels: list[str] = []
    for trait in service.load_traits():
        labels.extend(label for label in (trait["positive"], trait["negative"]) if label)
    return labels


def test_expected_table_covers_the_whole_catalog() -> None:
    """La table couvre exactement les 60 libellés du CSV : un trait ajouté doit y entrer."""
    labels = _catalog_labels()
    assert len(labels) == 60
    assert sorted(labels) == sorted(EXPECTED)


@pytest.mark.parametrize(("label", "alias"), sorted(EXPECTED.items()))
def test_gender_alias_of_each_catalog_label(label: str, alias: str | None) -> None:
    """Chaque libellé reçoit son autre forme de genre, un épicène aucune."""
    assert gender_aliases(label) == ([alias] if alias else [])


def test_no_alias_collides_with_another_label() -> None:
    """Un alias ne désigne jamais un autre trait du catalogue (casse et accents ignorés)."""
    labels = {_fold(label) for label in EXPECTED}
    aliases = [_fold(alias) for label in EXPECTED for alias in gender_aliases(label)]
    assert not labels.intersection(aliases)
    assert len(aliases) == len(set(aliases))


def test_blank_label_has_no_alias() -> None:
    """Un libellé vide n'a pas d'alias."""
    assert gender_aliases("") == []
    assert gender_aliases("   ") == []
