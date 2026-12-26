"""Diagnostics sociaux FR94 du rapport de validation d'un document."""

from __future__ import annotations

import logging
from typing import Any, Iterator, Mapping

from pydantic import TypeAdapter

from models.choice_effects import ChoiceEffectAtom, ReputationDeltaEffect
from models.visibility_conditions import ReputationCondition, VisibilityConditionsBlock
from services.game_systems_reputation import validate_dialogue_flags_do_not_store_rep_palier

INFLUENCE_RESPECT_SYSTEM_LABEL = "Influence & Respect (PJ possédés)"

logger = logging.getLogger(__name__)
_visibility_block_adapter = TypeAdapter(VisibilityConditionsBlock)
_choice_effect_adapter = TypeAdapter(ChoiceEffectAtom)


def social_system_confusion_message(axis_id: str) -> str:
    """Formate le diagnostic commun Influence/Respect vs Réputation."""
    return (
        f"{axis_id} appartient au système {INFLUENCE_RESPECT_SYSTEM_LABEL}, "
        "pas à la Réputation."
    )


def diagnose_reputation_axis_confusion(axis_id: str) -> dict[str, str] | None:
    """Signale Influence/Respect lorsqu'ils sont utilisés comme Réputation."""
    if axis_id not in {"Influence", "Respect"}:
        return None
    return {
        "code": "social_system_confusion",
        "message": social_system_confusion_message(axis_id),
    }


def _node_identity(node: Mapping[str, Any]) -> str:
    """Retourne l'identifiant stable utile pour les chemins de diagnostic."""
    return str(node.get("id") or node.get("stableId") or "").strip()


def _parse_visibility_block(raw: Any, path: str) -> VisibilityConditionsBlock | None:
    """Parse un bloc de conditions sans faire échouer la validation globale."""
    if raw is None:
        return None
    try:
        return _visibility_block_adapter.validate_python(raw)
    except Exception:
        logger.debug("Bloc visibilityConditions ignoré pour diagnostics FR94: %s", path, exc_info=True)
        return None


def _parse_choice_effect(raw: Any, path: str) -> ChoiceEffectAtom | None:
    """Parse un effet de choix sans faire échouer la validation globale."""
    try:
        return _choice_effect_adapter.validate_python(raw)
    except Exception:
        logger.debug("choiceEffect ignoré pour diagnostics FR94: %s", path, exc_info=True)
        return None


def _condition_axes(holder: Mapping[str, Any], prefix: str) -> Iterator[tuple[str, str]]:
    """Axes que testent les conditions d'une réplique ou d'une réponse, avec leur chemin."""
    path = f"{prefix}.visibilityConditions"
    block = _parse_visibility_block(holder.get("visibilityConditions"), path)
    for index, atom in enumerate(block.items if block else ()):
        if isinstance(atom, ReputationCondition):
            yield atom.axisId, f"{path}.items[{index}].axisId"


def _effect_axes(choice: Mapping[str, Any], prefix: str) -> Iterator[tuple[str, str]]:
    """Axes que font bouger les effets d'une réponse, avec leur chemin."""
    effects = choice.get("choiceEffects")
    for index, raw_effect in enumerate(effects if isinstance(effects, list) else ()):
        path = f"{prefix}.choiceEffects[{index}]"
        effect = _parse_choice_effect(raw_effect, path)
        if isinstance(effect, ReputationDeltaEffect):
            yield effect.axisId, f"{path}.axisId"


def _node_axes(node: Mapping[str, Any], prefix: str) -> Iterator[tuple[str, str]]:
    """Axes de réputation d'une réplique, puis de chacune de ses réponses."""
    yield from _condition_axes(node, prefix)
    for index, choice in enumerate(node.get("choices") or []):
        if isinstance(choice, Mapping):
            choice_prefix = f"{prefix}.choices[{index}]"
            yield from _condition_axes(choice, choice_prefix)
            yield from _effect_axes(choice, choice_prefix)


def validate_document_social_systems(document: Mapping[str, Any]) -> list[dict[str, str]]:
    """Retourne les diagnostics FR94 à intégrer au rapport de validation document."""
    findings: list[dict[str, str]] = []
    dialogue_flags = document.get("dialogueFlags")
    if isinstance(dialogue_flags, list):
        findings.extend(validate_dialogue_flags_do_not_store_rep_palier(dialogue_flags))

    nodes = document.get("nodes")
    for index, node in enumerate(nodes if isinstance(nodes, list) else ()):
        if not isinstance(node, Mapping):
            continue
        node_id = _node_identity(node)
        prefix = f"nodes[{index}]({node_id})" if node_id else f"nodes[{index}]"
        for axis_id, path in _node_axes(node, prefix):
            diagnostic = diagnose_reputation_axis_confusion(axis_id)
            if diagnostic:
                findings.append({**diagnostic, "path": path})
    return findings
