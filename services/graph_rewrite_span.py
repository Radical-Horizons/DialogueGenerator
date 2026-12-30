"""Réécrire une sélection (story 20.13, architecture A5) : prompt et nettoyage des propositions.

Même contexte que les générations du graphe (``GraphPromptContextFactory`` : fiches de la
scène, catalogues, règles du jeu, profil), avec un corps propre : l'historique du chemin
jusqu'à la réplique, le texte entier avec la plage balisée, la consigne. La sortie est
imposée par ``response_model`` (:class:`RewriteSpanLLMResponse`) ; le corps écarte
explicitement le format « nœud » du contrat général, et le prompt est rendu avec
``max_choices=0`` (aucune réponse à écrire).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Sequence

from pydantic import BaseModel, Field

from services.dialogue_path_context import build_ancestor_path_steps, format_path_history_lines
from services.generation_stream import unusable_answer_message
from models.llm_usage import REWRITE_SPAN_ENDPOINT

logger = logging.getLogger(__name__)

REWRITE_VARIANT_COUNT = 3
"""Propositions demandées et montrées (``‹ k/3 ›``)."""

DEFAULT_REWRITE_INSTRUCTION = (
    "Reformuler ce passage : plus juste et plus vivant, même sens, même longueur à peu près."
)
"""Consigne quand l'auteur n'en écrit pas."""

SPAN_OPEN = "⟦"
SPAN_CLOSE = "⟧"

REWRITE_USAGE_ENDPOINT = REWRITE_SPAN_ENDPOINT
"""Libellé d'usage des appels de réécriture."""

NO_VARIANT_MESSAGE = "Le modèle n'a rien proposé d'autre que le texte d'origine. Réessayer ou préciser la consigne."

_WRAPPING_QUOTES = (("«", "»"), ('"', '"'), ("“", "”"), ("'", "'"))


class RewriteSpanLLMResponse(BaseModel):
    """Sortie structurée imposée au modèle."""

    variants: List[str] = Field(
        ...,
        description=(
            "Exactement trois remplacements différents du seul passage balisé, chacun prêt à "
            "prendre sa place dans le texte, sans le texte autour."
        ),
    )


@dataclass(frozen=True)
class RewriteSpanInput:
    """Ce que la réécriture doit savoir de la plage (indices Python dans ``text``)."""

    node_id: str
    field: str
    text: str
    start: int
    end: int
    instruction: str
    dialogue_nodes: Optional[List[Dict[str, Any]]]
    choice_id: Optional[str] = None
    player_label: str = "PJ"

    @property
    def span(self) -> str:
        """Passage à réécrire."""
        return self.text[self.start : self.end]

    @property
    def effective_instruction(self) -> str:
        """Consigne de l'auteur, sinon la consigne par défaut."""
        return self.instruction.strip() or DEFAULT_REWRITE_INSTRUCTION


def _marked(text: str, start: int, end: int) -> str:
    """Texte entier, la plage entourée de ⟦ ⟧."""
    return f"{text[:start]}{SPAN_OPEN}{text[start:end]}{SPAN_CLOSE}{text[end:]}"


def _node_of(nodes: Optional[List[Dict[str, Any]]], node_id: str) -> Optional[Dict[str, Any]]:
    for node in nodes or []:
        if isinstance(node, dict) and str(node.get("id")) == node_id:
            return node
    return None


def build_rewrite_body(data: RewriteSpanInput) -> str:
    """Corps du prompt (section instructions de scène) d'une réécriture.

    Args:
        data: Plage, consigne et dialogue.

    Returns:
        Historique jusqu'à la réplique, texte balisé, consigne et règles de sortie.
    """
    nodes = data.dialogue_nodes or []
    steps = build_ancestor_path_steps(nodes, data.node_id) if nodes else []
    # La dernière étape est la réplique elle-même : elle est citée en entier plus bas.
    history = format_path_history_lines(steps[:-1], data.player_label)
    node = _node_of(nodes, data.node_id)
    speaker = str((node or {}).get("speaker") or "PNJ")

    lines = [
        "TÂCHE PARTICULIÈRE — RÉÉCRIRE UN PASSAGE.",
        "Pour cette requête, n'écris pas de nœud de dialogue : ignore le format de nœud, de "
        "réponses et de tests décrit dans le contrat. Rends seulement des remplacements du "
        f"passage balisé entre {SPAN_OPEN} et {SPAN_CLOSE}.",
        "",
        *history,
        "",
    ]
    if data.field == "choice":
        node_line = str((node or {}).get("line") or "")
        lines.extend(
            [
                f"Réplique ({speaker}) :",
                node_line or "(réplique inconnue)",
                "",
                f"Réponse du joueur ({data.player_label}) qui contient le passage :",
                _marked(data.text, data.start, data.end),
            ]
        )
    else:
        lines.extend(
            [
                f"Réplique ({speaker}) qui contient le passage :",
                _marked(data.text, data.start, data.end),
            ]
        )
    lines.extend(
        [
            "",
            "Passage à réécrire :",
            data.span,
            "",
            "Consigne de l'auteur :",
            data.effective_instruction,
            "",
            "Règles :",
            f"- Exactement {REWRITE_VARIANT_COUNT} remplacements différents, du seul passage "
            "balisé ; le texte autour reste tel quel et ne se répète pas.",
            "- Chaque remplacement prend la place du passage sans retouche : même langue, même "
            "voix, mêmes conventions (narration entre astérisques simples, le PJ en « vous » "
            "dans les didascalies), espaces et ponctuation de bord compatibles.",
            f"- Ni guillemets autour, ni balises {SPAN_OPEN} {SPAN_CLOSE}, ni commentaire.",
        ]
    )
    return "\n".join(lines)


def _strip_wrapping(text: str) -> str:
    """Retire balises et guillemets que le modèle aurait laissés autour d'une proposition."""
    cleaned = text.replace(SPAN_OPEN, "").replace(SPAN_CLOSE, "")
    stripped = cleaned.strip()
    for opening, closing in _WRAPPING_QUOTES:
        if len(stripped) >= 2 and stripped.startswith(opening) and stripped.endswith(closing):
            inner = stripped[len(opening) : len(stripped) - len(closing)].strip()
            # Garder les bords d'origine : le remplacement s'insère à la place exacte du passage.
            leading = cleaned[: len(cleaned) - len(cleaned.lstrip())]
            trailing = cleaned[len(cleaned.rstrip()) :]
            return f"{leading}{inner}{trailing}"
    return cleaned


def _with_original_edges(variant: str, original: str) -> str:
    """Remet les espaces de bord du passage d'origine : le modèle les perd souvent."""
    core = variant.strip()
    leading = original[: len(original) - len(original.lstrip())]
    trailing = original[len(original.rstrip()) :]
    return f"{leading}{core}{trailing}"


def clean_variants(raw: Sequence[Any], original: str) -> List[str]:
    """Propositions utilisables : non vides, différentes du passage, sans doublon, au plus 3.

    Args:
        raw: Ce que le modèle a rendu.
        original: Passage d'origine.

    Returns:
        Les propositions gardées, dans l'ordre du modèle.
    """
    kept: List[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, str):
            continue
        variant = _with_original_edges(_strip_wrapping(item), original)
        key = " ".join(variant.split())
        if not key or key == " ".join(original.split()) or key in seen:
            continue
        seen.add(key)
        kept.append(variant)
        if len(kept) == REWRITE_VARIANT_COUNT:
            break
    return kept


def variants_of_response(result: Any, original: str) -> List[str]:
    """Propositions d'une réponse du client LLM.

    Raises:
        ValueError: Réponse inutilisable ou sans proposition (phrase pour l'auteur).
    """
    if isinstance(result, RewriteSpanLLMResponse):
        raw: Sequence[Any] = result.variants
    elif isinstance(result, dict) and isinstance(result.get("variants"), list):
        raw = result["variants"]
    else:
        logger.error("Réécriture inutilisable (%s) : %.500s", type(result).__name__, result)
        raise ValueError(unusable_answer_message(result))
    variants = clean_variants(raw, original)
    if not variants:
        logger.error("Réécriture sans proposition utilisable : %.500s", raw)
        raise ValueError(NO_VARIANT_MESSAGE)
    return variants
