"""Sonde du sélecteur de contexte : à blanc par défaut, ordre entrelacé, plafond dur, sortie anonyme."""
from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List, Tuple
from unittest.mock import MagicMock

import pytest

from core.llm.tool_calling import ToolTurn
from scripts.llm_probes import context_selector_probe as probe
from tests.fixtures.mini_gdd import AMBRE, PORT, flag_id
from tests.fixtures.scripted_selection import ScriptedClient, build_selection_gdd, element, submit


class MeteredClient(ScriptedClient):
    """Modèle joué dont chaque tour passe par l'appel que la sonde intercepte."""

    sent: List[Dict[str, Any]] = []
    failure: Any = None
    completion_tokens = 1000

    async def _make_api_call_with_protection(self, params: Dict[str, Any]) -> Any:
        """Réponse de l'API, servie au palier demandé."""
        type(self).sent.append(params)
        if self.failure is not None:
            raise self.failure
        return SimpleNamespace(service_tier=params["service_tier"] or "default")

    async def run_tool_turn(self, **request: Any) -> ToolTurn:
        """Un tour joué, après l'appel intercepté."""
        await self._make_api_call_with_protection(
            {"effort": request["reasoning_effort"], "service_tier": request["service_tier"]}
        )
        return await super().run_tool_turn(**request)


@pytest.fixture
def runs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    """Sonde branchée sur le mini-GDD et un modèle joué ; rend le chemin du rapport."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    context = build_selection_gdd(tmp_path / "gdd")
    monkeypatch.setattr(probe, "load_context", lambda: context)
    monkeypatch.setattr("dotenv.load_dotenv", lambda *_, **__: False)
    monkeypatch.setattr("api.llm_usage_factory.create_llm_usage_service", MagicMock())
    monkeypatch.setattr(
        probe, "create_selection_client", lambda *_: MeteredClient([submit(element(PORT), element(AMBRE))])
    )
    monkeypatch.setattr(probe.OpenAIUsageTracker, "extract_usage_metrics", lambda _: {
        "prompt_tokens": 10000, "completion_tokens": MeteredClient.completion_tokens, "total_tokens": 11000,
        "cached_tokens": 0, "cache_write_tokens": 0,
    })
    monkeypatch.setattr(MeteredClient, "sent", [])
    return tmp_path / "report.json"


def read(path: Path) -> Any:
    """Contenu JSON d'un fichier."""
    return json.loads(path.read_text(encoding="utf-8"))


def test_default_mode_never_creates_a_client(runs: Path, monkeypatch: pytest.MonkeyPatch, capsys: Any) -> None:
    """Sans ``--run`` : ni client ni essai, et une fiche imposée introuvable se voit."""
    create = MagicMock(side_effect=AssertionError("client LLM créé à blanc"))
    monkeypatch.setattr(probe, "create_selection_client", create)

    assert probe.main([]) == 1

    assert "INTROUVABLE" in capsys.readouterr().out
    create.assert_not_called()


def test_settings_are_interleaved_and_each_comes_first() -> None:
    """24 essais distincts ; les trois réglages se suivent sur chaque consigne, dans un ordre qui tourne."""
    planned = probe.plan()

    assert len({item.key for item in planned}) == len(planned) == 24
    groups = [planned[start:start + 3] for start in range(0, 24, 3)]
    assert all(len({item.trial.name for item in group}) == 1 for group in groups)
    assert all({item.setting for item in group} == set(probe.SETTINGS) for group in groups)
    first = [group[0].setting.name for group in groups]
    assert all(first.count(setting.name) >= 2 for setting in probe.SETTINGS)


def test_run_records_each_trial_and_hides_the_setting(runs: Path, capsys: Any) -> None:
    """Relevés complets ; effort et palier posés ; Fast au prix double ; listes anonymes sans réglage."""
    assert probe.main(["--run", "--report", str(runs), "--limit", "3"]) == 0

    records = {record["setting"]: record for record in read(runs)}
    assert set(records) == {"low", "none", "low+fast"}
    assert [call["effort"] for call in MeteredClient.sent] == ["low", "none", "low"]
    assert [call["service_tier"] for call in MeteredClient.sent] == [None, None, "fast"]
    assert records["low"]["cost_usd"] > 0
    assert records["low+fast"]["cost_usd"] == pytest.approx(2 * records["low"]["cost_usd"])
    assert records["low+fast"]["served_tiers"] == ["fast"]
    assert all(record["context_tokens"] > 0 and record["turns"] == 1 for record in records.values())
    blind = runs.with_suffix(".blind.json")
    text = blind.read_text(encoding="utf-8")
    assert "fast" not in text and "setting" not in text and "[locations]" in text
    assert set(read(runs.with_suffix(".key.json"))) == {item["list"] for item in read(blind)}
    assert "Ambre du Quai" not in capsys.readouterr().out


def test_second_launch_only_runs_what_is_missing(runs: Path) -> None:
    """Le rapport se reprend : rien n'est repayé."""
    probe.main(["--run", "--report", str(runs), "--limit", "3"])
    probe.main(["--run", "--report", str(runs), "--limit", "2"])

    records = read(runs)
    assert len(records) == len({(r["pass"], r["trial"], r["setting"]) for r in records}) == 5


def test_spending_never_goes_past_the_cap(runs: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Un essai dont le plafond ne tient plus dans le reste ne part pas ; le plafond approuvé ne se relève pas."""
    monkeypatch.setattr(MeteredClient, "completion_tokens", 30000)
    probe.main(["--run", "--report", str(runs), "--max-usd", "0.08"])

    records = read(runs)
    assert 0 < len(records) < 24
    assert sum(record["engaged_usd"] for record in records) <= 0.08
    with pytest.raises(SystemExit):
        probe.main(["--run", "--report", str(runs), "--max-usd", "1"])


async def test_no_turn_is_sent_once_the_budget_is_spent() -> None:
    """Le compteur refuse le tour qui suit un budget épuisé, sans l'envoyer."""
    client = MeteredClient([submit()])
    meter = probe.CallMeter(client, probe.SETTINGS[0], 0.0)

    with pytest.raises(probe.SpendingCapReached):
        await client._make_api_call_with_protection({})
    assert meter.capped and not meter.unanswered


@pytest.mark.parametrize(
    ("failure", "expected"),
    [(RuntimeError("panne"), (2, 0)), (MemoryError("poste"), (0, 3))],
    ids=["reglage-arrete-apres-deux-replis", "memoire-du-poste-invalide-l-essai"],
)
def test_failures_count_against_the_setting_or_not(
    runs: Path, monkeypatch: pytest.MonkeyPatch, failure: Exception, expected: Tuple[int, int]
) -> None:
    """Deux replis arrêtent un réglage ; une erreur de mémoire invalide l'essai. Le plafond est engagé."""
    monkeypatch.setattr(MeteredClient, "failure", failure)
    monkeypatch.setattr(probe, "SETTINGS", probe.SETTINGS[:1])
    probe.main(["--run", "--report", str(runs), "--limit", "3"])

    records = read(runs)
    invalid = [record for record in records if record["invalid"]]
    assert (len(records) - len(invalid), len(invalid)) == expected
    assert all(record["engaged_usd"] == pytest.approx(probe.trial_ceiling(probe.SETTINGS[0])) for record in records)


@pytest.mark.parametrize(
    ("failure", "stops"),
    [(MemoryError("poste"), False), (OSError("File too large"), False), (RuntimeError("rendu en panne"), True)],
    ids=["memoire", "fichier-trop-gros", "autre-erreur"],
)
def test_spend_is_recorded_when_the_trial_fails_after_the_exploration(
    runs: Path, monkeypatch: pytest.MonkeyPatch, failure: Exception, stops: bool
) -> None:
    """Panne après la recherche payée : essai invalide, dépense gardée ; seule une erreur du code arrête la série."""
    monkeypatch.setattr(
        "services.selected_context_service.render_selected_elements", MagicMock(side_effect=failure)
    )
    arguments = ["--run", "--report", str(runs), "--limit", "2"]
    if stops:
        with pytest.raises(RuntimeError, match="rendu en panne"):
            probe.main(arguments)
    else:
        assert probe.main(arguments) == 0

    records = read(runs)
    assert len(records) == (1 if stops else 2)
    assert all(str(failure) in record["invalid"] and record["engaged_usd"] > 0 for record in records)


def test_homonyms_are_named_in_the_blind_lists(runs: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Un homonyme a son id pour clé : nommé quand même, y compris dans un rapport d'avant."""
    chosen = [element(flag_id(1)), element(flag_id(2))]
    monkeypatch.setattr(probe, "create_selection_client", lambda *_: MeteredClient([submit(*chosen)]))
    trial = probe.Trial(
        probe.TRIALS[0].name, "Une scène", expected=(probe.Expected("le flag", ("flags",), "^Flag_double$"),)
    )
    monkeypatch.setattr(probe, "TRIALS", (trial,))
    probe.main(["--run", "--report", str(runs), "--limit", "1"])
    old = read(runs)
    old[0] |= {"found": [], "missing": ["le flag"]}
    runs.write_text(json.dumps(old), encoding="utf-8")
    probe.main(["--run", "--report", str(runs), "--limit", "1"])

    assert [record["found"] for record in read(runs)] == [["le flag"], ["le flag"]]
    assert [item["elements"] for item in read(runs.with_suffix(".blind.json"))] == [["[flags] Flag_double"] * 2] * 2
