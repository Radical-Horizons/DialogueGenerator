"""Story 18.7 : le libellé court de l'IA titre la réplique générée, sans aucun repli."""

from typing import Any, Dict, List, Optional

import pytest

from models.dialogue_structure.unity_dialogue_node import (
    UnityDialogueGenerationResponse,
    UnityDialogueNodeContent,
)
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.json_renderer.unity_json_renderer import UnityJsonRenderer
from services.unity_dialogue_generation_service import UnityDialogueGenerationService


class LabelClient:
    """Client LLM simulé : rend les libellés donnés, un par appel, dans l'ordre."""

    def __init__(self, labels: List[Optional[str]]) -> None:
        self.labels = list(labels)

    async def generate_variants(self, prompt: str, k: int = 1, **_kwargs: Any) -> List[Any]:
        """Rend une réplique dont seul le libellé varie."""
        return [_response(self.labels.pop(0))]

    def get_max_tokens(self) -> int:
        """Plafond factice."""
        return 1000


def _response(label: Optional[str]) -> UnityDialogueGenerationResponse:
    """Réponse de l'IA avec titre de dialogue et réplique, replis possibles à ne jamais prendre."""
    return UnityDialogueGenerationResponse(
        title="Titre du dialogue",
        node=UnityDialogueNodeContent(displayName=label, speaker="Grish", line="« Non. »\nIl recule."),
    )


async def _generate(
    labels: List[Optional[str]], choices: List[Dict[str, Any]], **options: Any
) -> List[Dict[str, Any]]:
    """Génère depuis un parent par le vrai orchestrateur du graphe et rend les nœuds."""
    orchestrator = GraphNodeOrchestrator(generation_service=UnityDialogueGenerationService())
    result = await orchestrator.generate(
        llm_client=LabelClient(labels),
        parent_node_id="P",
        parent_node_content={"id": "P", "speaker": "Grish", "line": "Alors ?", "choices": choices},
        user_instructions="Suite",
        context_selections={},
        **options,
    )
    return result.nodes


@pytest.mark.asyncio
async def test_continuation_takes_the_ai_label_as_title() -> None:
    """Suite directe : ``title`` et ``displayName`` portent le libellé, espaces retirés."""
    (node,) = await _generate(["  Refus du pacte "], [])
    assert node["title"] == "Refus du pacte"
    assert node["displayName"] == "Refus du pacte"


@pytest.mark.asyncio
async def test_title_fits_on_one_line() -> None:
    """Retours à la ligne et blancs répétés du libellé : un seul espace dans ``title``."""
    (node,) = await _generate(["Refus\r\ndu \t  pacte\n"], [])
    assert node["title"] == "Refus du pacte"


@pytest.mark.asyncio
async def test_outcomes_keep_their_label_and_take_the_ai_title() -> None:
    """Issues d'un test : ``displayName`` dit l'issue, ``title`` de quoi parle la réplique."""
    labels = ["Refus du pacte", "Doute du forgeron", None, "Serment de la forge"]
    nodes = await _generate(
        labels, [{"text": "Je force la porte", "test": "Force+Athletisme:8"}], target_choice_index=0
    )
    by_outcome = {node["displayName"]: node for node in nodes}
    assert by_outcome["Échec critique"]["title"] == "Refus du pacte"
    assert len(by_outcome) == 4
    assert sorted(node["title"] for node in nodes if "title" in node) == sorted(filter(None, labels))


@pytest.mark.asyncio
async def test_batch_titles_each_node_from_its_own_label() -> None:
    """Tous les choix : chaque réplique garde son libellé ; celle qui n'en a pas reste sans titre."""
    nodes = await _generate(
        ["Offre de travail", None],
        [{"text": "Je cherche du travail"}, {"text": "Rien, merci"}],
        generate_all_choices=True,
    )
    assert len(nodes) == 2
    assert [node.get("title") for node in nodes if "title" in node] == ["Offre de travail"]


@pytest.mark.parametrize("label", [None, "", "   "])
def test_no_label_means_no_title_key(label: Optional[str]) -> None:
    """Libellé absent ou blanc : pas de clé ``title``, même avec titre de dialogue et issue."""
    (node,) = UnityDialogueGenerationService().enrich_with_ids(
        _response(label), start_id="node-1", display_name_override="Échec critique"
    )
    assert "title" not in node
    assert node["displayName"] == "Échec critique"


def test_title_survives_the_unity_rendering() -> None:
    """Le rendu normalisé garde le titre à côté du ``displayName``."""
    nodes = UnityDialogueGenerationService().enrich_with_ids(_response("Refus du pacte"))
    rendered = UnityJsonRenderer().render_unity_nodes(nodes=nodes, normalize=True)
    assert '"title": "Refus du pacte"' in rendered


def test_label_description_asks_for_a_subject() -> None:
    """La consigne envoyée à l'IA demande 3 à 5 mots disant de quoi parle la réplique."""
    description = UnityDialogueNodeContent.model_json_schema()["properties"]["displayName"]["description"]
    assert "3 à 5 mots" in description
    assert "de quoi elle parle" in description
