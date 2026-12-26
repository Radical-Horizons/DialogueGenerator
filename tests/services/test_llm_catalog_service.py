"""Catalogue et tarifs : les deux fichiers changent, ou aucun."""
from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from services import configuration_service, layered_config
from services.configuration_service import ConfigurationService
from services.llm_catalog_service import LLMCatalogService, ModelPrice
from services.llm_pricing_service import LLMPricingService

SHIPPED = "vendor/livre"
LOCAL = "vendor/ajoute"


def _entry(name: str, display_name: str = "Nom") -> dict[str, Any]:
    return {"api_identifier": name, "display_name": display_name, "client_type": "openrouter"}


class Catalog:
    """Les deux vrais services sur un dossier temporaire."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.config = ConfigurationService()
        self.pricing = LLMPricingService(folder / "llm_pricing.json")
        self.service = LLMCatalogService(self.config, self.pricing)

    def state(self) -> tuple[Any, Any]:
        """Ce que verrait un serveur redémarré."""
        restarted = Catalog(self.folder)
        return (
            restarted.config.get_available_llm_models(),
            {name: restarted.pricing.get_model_pricing(name) for name in (SHIPPED, LOCAL)},
        )

    def in_service(self) -> tuple[Any, Any]:
        """Ce que voit le serveur en marche."""
        return (
            self.config.get_available_llm_models(),
            {name: self.pricing.get_model_pricing(name) for name in (SHIPPED, LOCAL)},
        )


@pytest.fixture
def catalog(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Catalog:
    """Un modèle livré avec son tarif, un modèle ajouté sur place avec le sien."""
    (tmp_path / "llm_config.json").write_text(
        json.dumps({"default_model": SHIPPED, "available_models": [_entry(SHIPPED)]}), encoding="utf-8"
    )
    (tmp_path / "llm_pricing.json").write_text(
        json.dumps(
            {
                "models": {
                    SHIPPED: {"input_price_per_1M": 1.0, "output_price_per_1M": 2.0, "fast_rate": 2.0}
                }
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(configuration_service, "LLM_CONFIG_FILE_PATH", tmp_path / "llm_config.json")
    catalog = Catalog(tmp_path)
    catalog.service.save_model(_entry(LOCAL), ModelPrice(3.0, 4.0, "Local"))
    return catalog


@pytest.mark.parametrize("broken", ["llm_config.local.json", "llm_pricing.local.json"])
@pytest.mark.parametrize("operation", ["create", "replace", "replace_shipped", "remove"])
def test_failed_write_leaves_both_files_and_the_running_server_as_before(
    catalog: Catalog, monkeypatch: pytest.MonkeyPatch, broken: str, operation: str
) -> None:
    """Quel que soit celui des deux fichiers qui refuse l'écriture."""
    before = catalog.state()
    assert catalog.in_service() == before

    def _refusing(operation: Callable[..., None]) -> Callable[..., None]:
        def _run(path: Path, *args: str) -> None:
            if path.name == broken:
                raise OSError("disque plein")
            operation(path, *args)

        return _run

    for name in ("write_text_atomic", "unlink_with_retry"):
        monkeypatch.setattr(layered_config, name, _refusing(getattr(layered_config, name)))
    price = ModelPrice(9.0, 9.0, "Nouveau")
    with pytest.raises(OSError, match="disque plein"):
        if operation == "remove":
            catalog.service.remove_model(LOCAL)
        else:
            name = {"create": "vendor/neuf", "replace": LOCAL, "replace_shipped": SHIPPED}[operation]
            catalog.service.save_model(_entry(name, "Autre nom"), price)

    assert catalog.in_service() == before
    assert catalog.state() == before
    assert catalog.pricing.get_model_pricing("vendor/neuf") is None


def test_shipped_model_removed_on_site_stays_removed(catalog: Catalog) -> None:
    """Le retrait vaut aussi pour un modèle livré : la base le contient toujours."""
    assert catalog.service.remove_model(SHIPPED)

    models, prices = catalog.state()
    assert [model["api_identifier"] for model in models] == [LOCAL]
    assert prices[SHIPPED] is None
    assert not catalog.service.remove_model(SHIPPED)


def test_new_price_keeps_the_rates_and_reaches_the_other_readers(catalog: Catalog) -> None:
    """Le budget et le suivi d'usage ont leur propre instance : ils comptaient l'ancien prix."""
    budget = LLMPricingService(catalog.folder / "llm_pricing.json")
    assert budget.calculate_cost(SHIPPED, 1_000_000, 0) == 1.0

    catalog.service.save_model(_entry(SHIPPED), ModelPrice(5.0, 6.0, "Cher"))

    assert budget.calculate_cost(SHIPPED, 1_000_000, 0) == 5.0
    assert budget.calculate_cost(SHIPPED, 1_000_000, 0, service_tier="fast") == 10.0


def test_local_choice_of_a_retired_model_falls_back_to_the_shipped_one(catalog: Catalog) -> None:
    """Le modèle par défaut réglé sur place n'existe plus dans la version suivante."""
    config = catalog.config.get_llm_config()
    config.update(default_model="retiré", fallback_chain=["retiré", LOCAL])
    assert catalog.config.save_llm_config(config)

    restarted = ConfigurationService()

    assert restarted.get_llm_setting("default_model") == SHIPPED
    assert restarted.get_llm_fallback_chain() == [LOCAL]
