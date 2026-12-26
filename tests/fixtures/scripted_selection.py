"""Modèle joué par un script et mini-GDD chargé, pour tester la sélection de contexte sans réseau."""
from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple, Union

from core.context.context_builder import ContextBuilder
from core.llm.llm_client import DummyLLMClient, passages_containing, scripted_tool_turn
from core.llm.answers import CallUsage
from core.llm.tool_calling import ToolTurn
from services.context_organizer import _ORGANIZE_JSON_CACHE
from services.gdd_relation_resolver import build_notion_page_id_index
from services.gdd_system_pages import GddSystemPagesReader
from services.gdd_passage_selector import CHOOSE_TOOL
from tests.fixtures.mini_gdd import fiche, write_mini_gdd

HOMONYMS = ("20000000-0000-4000-8000-000000000011", "20000000-0000-4000-8000-000000000012")
"""Deux personnages nommés « Le Veilleur »."""

SUMMARIZED_SYSTEM = "50000000-0000-4000-8000-000000000002"
"""Système de jeu « Effort », dont le résumé n'est pas la première section."""

_RULES: Dict[str, Any] = {
    "character": {
        "1": [
            {"path": "Nom", "label": "Nom", "is_excerpt": True},
            {"path": "values.Occupation", "label": "Occupation", "is_excerpt": True},
        ],
    },
}

Call = Tuple[str, Dict[str, Any]]
Step = Union[List[Call], Exception, float]
"""Appels rendus, erreur levée, ou secondes d'attente sans réponse."""


def choose(*texts: str) -> List[Call]:
    """Passages choisis : ceux dont le titre ou le texte contient un de ces textes."""
    return [(CHOOSE_TOOL, {"containing": list(texts)})]


class ScriptedClient(DummyLLMClient):
    """Modèle joué : une étape par tour, la dernière répétée ; garde chaque requête."""

    def __init__(self, steps: Sequence[Step], usage: CallUsage = CallUsage(1000, 100, 1100)) -> None:
        """Prépare les tours."""
        super().__init__()
        self.steps = list(steps)
        self.usage = usage
        self.requests: List[Dict[str, Any]] = []

    async def run_tool_turn(self, **request: Any) -> ToolTurn:
        """Rend l'étape courante."""
        step = self.steps[min(len(self.requests), len(self.steps) - 1)]
        self.requests.append(request)
        if isinstance(step, Exception):
            raise step
        if isinstance(step, float):
            await asyncio.sleep(step)
            raise AssertionError("le tour aurait dû être interrompu")
        calls = [
            (name, {"passages": passages_containing(self.message, args["containing"])} if "containing" in args else args)
            for name, args in step
        ]
        return scripted_tool_turn(len(self.requests), calls, self.usage)

    @property
    def message(self) -> str:
        """Consigne et passages proposés au dernier appel."""
        return str(self.requests[-1]["input_items"][0]["content"])


def build_selection_gdd(
    root: Path, more: Optional[Mapping[str, Sequence[Dict[str, Any]]]] = None
) -> Tuple[ContextBuilder, GddSystemPagesReader]:
    """Écrit le mini-GDD, plus deux homonymes et un système résumé, et le charge.

    ``more`` : fiches de plus, par dossier de catégorie.
    Le cache disque du GDD doit être coupé (``GDD_DISK_CACHE=false``).
    """
    categories = write_mini_gdd(root)
    extra = {
        "personnages": [
            fiche("Le Veilleur", HOMONYMS[0], {"Occupation": "Garde du phare"}, {
                "biographie": "Il compte les navires.", "secrets": "Il dort la nuit.",
            }),
            fiche("Le Veilleur", HOMONYMS[1], {"Occupation": "Garde du puits"}, {
                "biographie": "Il compte les seaux.", "secrets": "Il craint l'eau.",
            }),
        ],
        "systemes_de_jeu": [
            fiche("Effort", SUMMARIZED_SYSTEM, {"Type": "Coeur"}, {
                "preamble": "Page de travail.", "re_sume__ia": "Un point d'effort ajoute un.", "cou_ts": "Trois points.",
            }),
        ],
    }
    for folder, records in [*extra.items(), *(more or {}).items()]:
        for record in records:
            path = categories / folder / f"{record['notion_page_id']}.json"
            path.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    config = root / "context_config.json"
    config.write_text(json.dumps(_RULES, ensure_ascii=False), encoding="utf-8")
    builder = ContextBuilder(config_file_path=config, gdd_categories_path=categories, gdd_import_path=root)
    builder.load_gdd_files()
    construction = builder._context_construction_service
    assert construction is not None
    records = [json.loads(path.read_text(encoding="utf-8")) for path in categories.glob("*/*.json")]
    construction._relation_index = build_notion_page_id_index(records)
    _ORGANIZE_JSON_CACHE.clear()
    return builder, GddSystemPagesReader(categories)
