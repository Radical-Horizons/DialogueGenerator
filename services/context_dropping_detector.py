"""Détection context dropping : absence ou usage trop faible du contexte dans le dialogue (FR44).

Story 4.10 : ``ContextDroppingOptionsData`` enrichi pour mandatory_info et règles par type.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

from services.context_dropping_constants import (
    GLOBAL_NODE_ID,
    MIN_WORDS_FOR_SUBTLETY,
    RulesProfile,
)
from services.context_dropping_facts import (
    ContextKeyPhrase,
    extract_key_phrases_from_context,
    significant_words,
)
from services.graph_dialogue_text import build_node_id_to_lore_text, iter_dialogue_like_nodes
from services.graph_validation_service import _node_data, _node_id
from services.lore_contradiction_validator import normalize_entity_name
from utils.french_text import counted

CaseKind = Literal["context_dropping", "too_subtle", "mandatory_missing"]


@dataclass
class ContextDroppingCaseInternal:
    """Occurrence interne avant sérialisation API."""

    kind: CaseKind
    node_id: Optional[str]
    node_display_id: Optional[str]
    context_label: str
    message: str
    suggestion: str
    severity: Literal["warning", "info"]


@dataclass
class ContextDroppingOptionsData:
    """Options de détection (Story 4.10 : mandatory_info, type de dialogue, overrides).

    Priorité lors de la fusion : champs requête > règles persistées > constantes.

    Note:
        ``tolerance`` est conservé pour compatibilité API ; la correspondance des mentions
        multi-mots repose sur « au moins un mot significatif » et n'utilise plus ce champ.
    """

    rules_profile: RulesProfile = "strict"
    tolerance: Optional[float] = None
    mandatory_info: List[str] = field(default_factory=list)
    dialogue_type: Optional[str] = None
    dialogue_type_overrides: Dict[str, Dict[str, Any]] = field(default_factory=dict)


@dataclass
class ContextDroppingDetectionResult:
    """Résultat du scan."""

    cases: List[ContextDroppingCaseInternal] = field(default_factory=list)
    message: Optional[str] = None
    rules_profile_effective: str = "strict"
    summary: str = ""
    case_count: int = 0


def _display_id_for_node(node: Dict[str, Any]) -> str:
    data = _node_data(node)
    nid = _node_id(node) or ""
    sid = data.get("stableId")
    if isinstance(sid, str) and sid.strip():
        return sid.strip()
    doc_id = data.get("id")
    if isinstance(doc_id, str) and doc_id.strip():
        return doc_id.strip()
    return nid


def _combined_graph_text(node_text_map: Dict[str, str]) -> str:
    return "\n".join(node_text_map.values())


def _word_in_text(word: str, haystack: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(word)}(?!\w)", haystack) is not None


_NOTHING_FOUND = "Aucun cas détecté"

#: Origine d'une mention (début de ``source_key``) → ce que l'auteur a posé ; une fiche sinon.
_ORIGIN_LABELS = {
    "scene_instruction": "consigne de la scène",
    "context_text": "texte ajouté au contexte",
}


def _unused_message(phrase: ContextKeyPhrase, *, too_short: bool = False) -> str:
    """Phrase d'une mention absente du texte : d'où elle vient, et pourquoi elle est signalée."""
    origin = _ORIGIN_LABELS.get(phrase.source_key.partition(":")[0])
    if origin:
        return f"« {phrase.label} » : {origin}, sans trace dans les répliques et les réponses."
    if too_short:
        return f"« {phrase.label} » : fiche choisie, nom exact absent des répliques et des réponses."
    return f"« {phrase.label} » : fiche choisie, jamais citée dans les répliques ni les réponses."


def _classify_phrase(
    phrase: ContextKeyPhrase,
    combined_norm: str,
) -> Tuple[Optional[CaseKind], Optional[str]]:
    """Retourne (kind, suggestion) ou (None, None) si la mention est jugée utilisée.

    Args:
        phrase: Mention extraite des sélections contexte (GDD) envoyées avec la requête.
        combined_norm: Texte agrégé normalisé (lignes + textes des choix des nœuds dialogue).

    Règle MVP (mentions multi-mots) : au moins **un** mot significatif (len ≥ 3) présent
    comme mot entier suffit — on n'exige plus la phrase complète ni tous les mots.
    Les alias, titres et champs hors ligne/choix ne sont pas pris en compte (voir
    ``graph_dialogue_text.collect_node_text_for_lore_scan``).
    """
    full = phrase.normalized
    if not full:
        return None, None
    # Même normalisation accent-insensible que pour les faits lore (évite faux négatifs).
    if full in combined_norm:
        return None, None

    words = significant_words(full)
    if len(words) >= MIN_WORDS_FOR_SUBTLETY:
        hits = sum(1 for w in words if _word_in_text(w, combined_norm))
        if hits >= 1:
            return None, None
        return "context_dropping", _unused_message(phrase)

    if len(words) == 1:
        if _word_in_text(words[0], combined_norm):
            return None, None
        return "context_dropping", _unused_message(phrase)

    return "context_dropping", _unused_message(phrase, too_short=True)


def _resolve_effective_profile(opts: ContextDroppingOptionsData) -> RulesProfile:
    """Applique les overrides par type de dialogue si disponibles (fallback : global)."""
    override = opts.dialogue_type_overrides.get(opts.dialogue_type or "")
    if override and "rules_profile" in override:
        candidate = override["rules_profile"]
        if candidate in ("strict", "light"):
            return candidate
    return opts.rules_profile if opts.rules_profile in ("strict", "light") else "strict"


def _check_mandatory_info(
    mandatory_info: List[str],
    combined_norm: str,
    global_node_id: Optional[str],
    global_disp_id: Optional[str],
) -> List[ContextDroppingCaseInternal]:
    """Génère un cas par information obligatoire absente du texte agrégé."""
    cases: List[ContextDroppingCaseInternal] = []
    for label in mandatory_info:
        label_stripped = label.strip()
        if not label_stripped:
            continue
        if normalize_entity_name(label_stripped) not in combined_norm:
            msg = (
                f"« {label_stripped} » : information obligatoire absente "
                "des répliques et des réponses."
            )
            cases.append(
                ContextDroppingCaseInternal(
                    kind="mandatory_missing",
                    node_id=global_node_id or GLOBAL_NODE_ID,
                    node_display_id=global_disp_id,
                    context_label=label_stripped[:300],
                    message=msg,
                    suggestion=f"Citer « {label_stripped} » dans une réplique ou une réponse.",
                    severity="warning",
                )
            )
    return cases


_DIGIT_RE = re.compile(r"\d")


def _choice_has_numeric_mechanic(choice: Dict[str, Any]) -> bool:
    """True si le choix porte un DD de test ou un delta de réputation numérique."""
    test = choice.get("test")
    if isinstance(test, str) and _DIGIT_RE.search(test):
        return True
    for key in ("influenceDelta", "respectDelta"):
        if isinstance(choice.get(key), (int, float)):
            return True
    return False


def _check_explicit_mechanics(
    dialogue_nodes: Sequence[Dict[str, Any]],
) -> List[ContextDroppingCaseInternal]:
    """Mode strict : les nœuds à choix doivent exposer DD ou deltas numériques."""
    cases: List[ContextDroppingCaseInternal] = []
    for node in dialogue_nodes:
        data = _node_data(node)
        choices = data.get("choices")
        if not isinstance(choices, list) or not choices:
            continue
        usable = [c for c in choices if isinstance(c, dict)]
        if not usable:
            continue
        if any(_choice_has_numeric_mechanic(choice) for choice in usable):
            continue
        node_id = _node_id(node) or GLOBAL_NODE_ID
        cases.append(
            ContextDroppingCaseInternal(
                kind="too_subtle",
                node_id=node_id,
                node_display_id=str(data.get("title") or "").strip() or str(data.get("displayName") or node_id),
                context_label="Test et réputation",
                message=(
                    "Aucune réponse de cette réplique n'a de test (DD) "
                    "ni de variation d'influence ou de respect."
                ),
                suggestion=(
                    "Ajouter à une réponse un test (ex. Sociabilité+Rhétorique:8) "
                    "ou une variation d'influence ou de respect."
                ),
                severity="warning",
            )
        )
    return cases


class ContextDroppingDetector:
    """Compare des mentions clés du contexte au texte des nœuds dialogue."""

    @classmethod
    def detect(
        cls,
        nodes: Sequence[Dict[str, Any]],
        _edges: Sequence[Dict[str, Any]],
        context_selections: Optional[Dict[str, Any]],
        scene_instruction: str = "",
        context_text: Optional[str] = None,
        options: Optional[ContextDroppingOptionsData] = None,
    ) -> ContextDroppingDetectionResult:
        """Analyse le graphe ; ``edges`` réservé pour cohérence d'API avec les autres détecteurs."""
        opts = options or ContextDroppingOptionsData()
        profile: RulesProfile = _resolve_effective_profile(opts)
        result = ContextDroppingDetectionResult(rules_profile_effective=profile)

        if not nodes:
            result.message = "Aucune réplique à analyser."
            result.summary = _NOTHING_FOUND
            result.case_count = 0
            return result

        phrases = extract_key_phrases_from_context(
            context_selections,
            scene_instruction=scene_instruction,
            context_text=context_text,
            rules_profile=profile,
        )
        node_text_map = build_node_id_to_lore_text(list(nodes))
        combined_lower = _combined_graph_text(node_text_map) if node_text_map else ""
        combined_norm = normalize_entity_name(combined_lower)
        dialogue_nodes = iter_dialogue_like_nodes(list(nodes))
        first_id = _node_id(dialogue_nodes[0]) if dialogue_nodes else None
        first_disp = _display_id_for_node(dialogue_nodes[0]) if dialogue_nodes else None

        # Informations obligatoires : vérifiées indépendamment du contexte GDD (AC #4).
        mandatory_cases = _check_mandatory_info(
            opts.mandatory_info, combined_norm, first_id, first_disp
        )
        result.cases.extend(mandatory_cases)
        if profile == "strict":
            result.cases.extend(_check_explicit_mechanics(dialogue_nodes))

        if not phrases:
            if not result.cases:
                result.message = (
                    "Rien à chercher : contexte et consigne vides. "
                    "Choisir des fiches ou compléter la consigne."
                )
                result.summary = _NOTHING_FOUND
                result.case_count = 0
                return result

        if not node_text_map and not result.cases:
            result.message = "Aucun texte à analyser dans les répliques et les réponses."
            result.summary = _NOTHING_FOUND
            result.case_count = 0
            return result

        for phrase in phrases:
            kind, user_hint = _classify_phrase(phrase, combined_norm)
            if kind is None:
                continue
            assert user_hint is not None
            sev: Literal["warning", "info"] = "warning" if kind == "context_dropping" else "info"
            msg = user_hint if kind == "context_dropping" else f"Subtilité : {user_hint}"
            result.cases.append(
                ContextDroppingCaseInternal(
                    kind=kind,
                    node_id=first_id or GLOBAL_NODE_ID,
                    node_display_id=first_disp,
                    context_label=phrase.label[:300],
                    message=msg,
                    suggestion=user_hint,
                    severity=sev,
                )
            )

        n = len(result.cases)
        result.case_count = n
        if n == 0:
            result.summary = _NOTHING_FOUND
        else:
            dropping_n = sum(1 for c in result.cases if c.kind == "context_dropping")
            subtle_n = sum(1 for c in result.cases if c.kind == "too_subtle")
            mandatory_n = sum(1 for c in result.cases if c.kind == "mandatory_missing")
            parts = []
            if dropping_n:
                parts.append(counted(dropping_n, "élément du contexte non utilisé", "éléments du contexte non utilisés"))
            if subtle_n:
                parts.append(counted(subtle_n, "réplique sans test ni réputation", "répliques sans test ni réputation"))
            if mandatory_n:
                parts.append(
                    counted(mandatory_n, "information obligatoire absente", "informations obligatoires absentes")
                )
            result.summary = f"{counted(n, 'cas détecté', 'cas détectés')} ({', '.join(parts)})"
        if n == 0:
            result.message = (
                "Chaque élément du contexte est cité par au moins un mot "
                "(locuteurs et titres non comptés)."
            )
        return result
