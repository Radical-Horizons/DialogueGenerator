"""Ce que devient une génération quand une source de son prompt manque : refusée ou signalée."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.container import ServiceContainer
from api.main import app
from api.utils.graph_estimation import opening_system_prompt
from core.prompt.prompt_engine import PromptEngine, SystemPromptMissingError
from services.flag_catalog_service import FlagCatalogService
from services.graph_prompt_context import GraphPromptContextFactory
from services.skill_catalog_service import SkillCatalogService
from services.trait_catalog_service import TraitCatalogService

BROKEN = b"\xff\xfe\x00 illisible"


@pytest.fixture
def prompt_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Fichier du prompt système, dans un dossier de configuration propre au test."""
    monkeypatch.setattr("services.configuration_service.CONFIG_DIR", tmp_path)
    path = tmp_path / "system_prompts" / "default.txt"
    path.parent.mkdir()
    return path


def _factory() -> GraphPromptContextFactory:
    engine = PromptEngine(prompt_builder=MagicMock())
    return GraphPromptContextFactory(MagicMock(), engine, MagicMock(), MagicMock())


@pytest.mark.parametrize("content", [None, b"", b" \n", BROKEN], ids=["absent", "vide", "blanc", "illisible"])
def test_a_missing_system_prompt_refuses_until_repaired(prompt_file: Path, content: bytes | None) -> None:
    """Régression : une phrase de repli partait à la place, facturée. Réparé, il sert sans redémarrer."""
    if content is not None:
        prompt_file.write_bytes(content)
    factory = _factory()

    with pytest.raises(SystemPromptMissingError) as refusal:
        factory.default_system_prompt()

    assert (refusal.value.status_code, refusal.value.code) == (503, "SYSTEM_PROMPT_MISSING")
    prompt_file.write_text("Tu écris des dialogues.", encoding="utf-8")
    assert factory.default_system_prompt() == "Tu écris des dialogues."


def test_an_opening_needs_a_system_prompt() -> None:
    """La première réplique prend celui des Réglages, sinon celui du client, sinon est refusée."""
    config = MagicMock()
    config.get_llm_config.return_value = {"system_prompt_template": "Client"}
    assert opening_system_prompt("Auteur", config) == "Auteur"
    assert opening_system_prompt(None, config) == "Client"

    config.get_llm_config.return_value = {}
    with pytest.raises(SystemPromptMissingError):
        opening_system_prompt(None, config)


@pytest.fixture
def container(tmp_path: Path) -> ServiceContainer:
    """Conteneur aux trois catalogues absents."""
    container = ServiceContainer()
    container._skill_catalog_service = SkillCatalogService(tmp_path / "SkillCatalog.csv")
    container._trait_catalog_service = TraitCatalogService(tmp_path / "TraitCatalog.csv")
    container._flag_catalog = FlagCatalogService(tmp_path / "FlagCatalog.csv")
    return container


@pytest.mark.parametrize("content", [None, b"", b"Autre\nvaleur\n", BROKEN], ids=["absent", "vide", "colonnes", "illisible"])
def test_missing_catalogs_are_reported_until_repaired(
    container: ServiceContainer, tmp_path: Path, content: bytes | None
) -> None:
    """Chaque catalogue manquant est nommé ; réparé, il ne l'est plus, sans redémarrer."""
    repaired = {
        "SkillCatalog.csv": "Compétence\nRhétorique\n",
        "TraitCatalog.csv": "Label Positif,Label Négatif\nLoyale,Traître\n",
        "FlagCatalog.csv": "Id,Type,Category,Label,Description,DefaultValue,Tags,IsFavorite\nF,bool,Event,F,,false,,false\n",
    }
    if content is not None:
        for name in repaired:
            (tmp_path / name).write_bytes(content)

    assert container.missing_prompt_sources() == ["skill_catalog", "trait_catalog", "flag_catalog"]

    for name, text in repaired.items():
        (tmp_path / name).write_text(text, encoding="utf-8")
    assert container.missing_prompt_sources() == []


def test_the_health_route_tells_the_interface(
    client: TestClient, container: ServiceContainer, monkeypatch: pytest.MonkeyPatch
) -> None:
    """``/api/v1/healthcheck`` donne la phrase à montrer, sans chemin du serveur."""
    monkeypatch.setattr(app.state, "container", container)

    reasons = client.get("/api/v1/healthcheck").json()["reasons"]

    assert "Catalogue des compétences absent, vide ou illisible" in reasons
    assert not any("csv" in reason for reason in reasons)
