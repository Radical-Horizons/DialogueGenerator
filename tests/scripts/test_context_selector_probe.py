"""Script des essais réels du sélecteur : à blanc par défaut."""
from __future__ import annotations

from typing import Any
from unittest.mock import MagicMock

import pytest

from scripts.llm_probes import context_selector_probe as probe
from services.element_repository import ElementRepository
from services.gdd_loader import GDDData


def test_default_mode_never_creates_a_client(monkeypatch: pytest.MonkeyPatch, capsys: Any) -> None:
    """Sans ``--run`` : ni client ni essai, et une fiche imposée introuvable se voit."""
    create = MagicMock(side_effect=AssertionError("client LLM créé à blanc"))
    monkeypatch.setattr(probe, "create_selection_client", create)
    monkeypatch.setattr(probe, "load_gdd", lambda: (ElementRepository(GDDData()), None))

    assert probe.main([]) == 1

    assert "INTROUVABLE" in capsys.readouterr().out
    create.assert_not_called()
    assert len(probe.TRIALS) == 3
