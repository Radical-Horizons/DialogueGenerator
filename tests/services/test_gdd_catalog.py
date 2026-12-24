"""Fiches du GDD offertes à la recherche : noms, homonymes, exclusion, classement."""
from __future__ import annotations

from typing import Any

import pytest

from services.element_repository import ElementRepository
from services.gdd_catalog import GddCatalog, UnknownFicheError
from services.gdd_system_pages import GddSystemPagesReader
from tests.fixtures.mini_gdd import AMBRE, BRUME, CORAIL_ESPECE, CORAIL_PERSO, PORT, REPUTATION, flag_id


@pytest.fixture
def catalog(mini_repository: ElementRepository, mini_system_pages: GddSystemPagesReader) -> GddCatalog:
    """Tout le mini-GDD."""
    return GddCatalog(mini_repository, mini_system_pages)


def test_homonyms_need_an_id(catalog: GddCatalog) -> None:
    """Même nom dans deux catégories ou deux flags : refusé ; l'id tranche, avec ou sans tirets."""
    for name in ("Corail", "Flag_double", "Fiche rêvée"):
        with pytest.raises(UnknownFicheError):
            catalog.resolve(name)

    assert catalog.resolve(CORAIL_ESPECE).type == "species"
    assert catalog.resolve(CORAIL_ESPECE.replace("-", "")).type == "species"
    assert catalog.resolve("la passeuse").id == AMBRE


def test_selection_key_uses_the_id_only_for_same_type_homonyms(catalog: GddCatalog) -> None:
    """Deux flags homonymes ne s'écrasent pas dans la sélection."""
    assert catalog.selection_key(catalog.resolve(flag_id(1))) == flag_id(1)
    assert catalog.selection_key(catalog.resolve(CORAIL_PERSO)) == "Corail"


def test_excluded_entry_is_nowhere(
    mini_repository: ElementRepository, mini_system_pages: GddSystemPagesReader
) -> None:
    """Fiche exclue (casse et accents libres) : ni trouvée, ni classée ; un nom inconnu est rendu."""
    catalog = GddCatalog(mini_repository, mini_system_pages, exclude=["BRUME", "Personne"])

    assert catalog.unknown_exclusions == ["Personne"]
    assert BRUME not in catalog.entries and AMBRE in catalog.entries
    assert catalog.is_excluded("characters", "Brume") and catalog.find("characters", "Brume") == []
    with pytest.raises(UnknownFicheError):
        catalog.resolve(BRUME)
    assert BRUME not in catalog.search("Brume usurière", set(catalog.entries))


def test_search_ranks_system_pages_and_respects_the_allowed_ids(catalog: GddCatalog) -> None:
    """Une règle de jeu se trouve comme une fiche ; seules les fiches permises sortent."""
    assert catalog.search("réputation", set(catalog.entries))[0] == REPUTATION
    assert catalog.search("réputation port", {PORT}) == [PORT]


def test_index_is_rebuilt_when_a_source_changes(
    mini_repository: ElementRepository, mini_gdd_root: Any, mini_system_pages: GddSystemPagesReader
) -> None:
    """Une page système réécrite est vue à la sélection suivante."""
    def flags() -> list[str]:
        """Noms des flags du catalogue."""
        catalog = GddCatalog(mini_repository, mini_system_pages)
        return [entry.name for entry in catalog.entries.values() if entry.type == "flags"]

    assert len(flags()) == 90
    (mini_gdd_root / "Flags.json").write_text('[{"Nom": "Flag_neuf"}]', encoding="utf-8")

    assert flags() == ["Flag_neuf"]
