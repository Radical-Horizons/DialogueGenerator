"""Répartition du budget de tokens du contexte GDD entre les fiches sélectionnées.

Sans répartition, le contexte sérialisé était coupé depuis la fin : la première fiche
(souvent le PNJ, très longue) consommait tout le budget et le PJ, le lieu de la scène et
l'exemple de dialogue n'arrivaient jamais au LLM. Ici, chaque fiche prioritaire reçoit sa
part avant les autres (partage max-min : une fiche courte garde tout, le reste se partage
entre les longues), puis chaque fiche trop longue est raccourcie champ par champ : ce qui sert à
écrire la réplique est servi d'abord, les notes de production en dernier. Les passages choisis par la
recherche de fiches sont réservés avant tout partage.
"""
from __future__ import annotations

import copy
import logging
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

from models.prompt_structure import CHOSEN_PASSAGES
from services.context_serializer.text_serializer import TextSerializer
from utils.text_folding import comparable_name

logger = logging.getLogger(__name__)

TokenCounter = Callable[[str], int]

# Catégories toujours prioritaires : le lieu et la voix d'exemple ancrent la scène.
PRIORITY_CATEGORY_TYPES: frozenset[str] = frozenset({"locations", "dialogues_examples"})

_EXCERPT_MARK = " … (extrait)"
# En deçà, couper un champ au milieu ne laisse qu'un fragment sans valeur : on s'arrête avant.
_MIN_PARTIAL_FIELD_TOKENS = 20
_ONE_LINE_FIELD_TOKENS = 40
_CHOSEN_RANK = -1

# Les rubriques changent de nom d'une fiche à l'autre (« Ce qu'il ou elle sait », « Ce qu'elle sait »,
# slug « ce_qu_elle_sait ») : elles se reconnaissent à un motif, sur un libellé sans accents ni ponctuation.
_PRODUCTION_FIELD = re.compile(
    r"\b(remarques? de conception|re ?compenses?|me ?moire syste ?me|instructions? inventaire|inventaires? pnj"
    r"|repre ?sentations? visuelles?|builds?|gameplay|flags?|maps?|collisions?|syste ?mes? de jeu"
    r"|synergies|spe ?cialisations possibles|capacite ?s uniques|note d arbitrage)\b"
)
# Reconnu depuis le début du libellé : cherché n'importe où, « espèce » servait d'abord « Histoire de
# l'Espèce », qui prenait toute la part de la fiche (2026-12-30).
_FIRST_FIELD = re.compile(
    r"(?:(?:nom|alias|pronoms?|occupation|e ?pithe ?te|re ?sume|voix|apparence et voix|registre|langage"
    r"|style de dialogue|expressions? courantes?|exemples? de dialogues?|champs? lexica(?:l|ux)"
    r"|ce qu(?!e le joueur).*\b(?:sait|savent|ignore|ignorent)|de ?sirs?|motivations?|rencontre initiale"
    r"|relations? (?:au de ?but du jeu|de son vivant|principales?|secondaires?|cle ?s)|enjeux)\b"
    r"|(?:espe ?ce|relations?)(?: (?:extrait|complet|\d+))*$)"
)


def plain_label(label: str) -> str:
    """Libellé sans accents, casse ni ponctuation, pour y chercher un motif."""
    return " ".join(re.findall(r"[a-z0-9]+", comparable_name(label)))


def _keep_rank(label: str, tokens: int) -> int:
    """Rang de service d'un champ dans une fiche trop longue : 0 d'abord, 2 en dernier.

    Une propriété d'une ligne (genre, communauté, rêveur du lieu) coûte trop peu pour céder sa place.
    """
    name = plain_label(label)
    if _PRODUCTION_FIELD.search(name):
        return 2
    return 0 if tokens <= _ONE_LINE_FIELD_TOKENS or _FIRST_FIELD.match(name) else 1


def _normalize(name: str) -> str:
    """Clé de comparaison de noms (casse, espaces, apostrophes typographiques)."""
    return " ".join(name.replace("’", "'").split()).casefold()


def section_lines(item_section: Any) -> List[Tuple[str, str]]:
    """Champs d'une section de fiche sous forme ``(libellé, texte)`` dans l'ordre d'affichage."""
    raw_content = getattr(item_section, "raw_content", None)
    content = getattr(item_section, "content", None)
    if not content and isinstance(raw_content, dict):
        return [
            (str(label), TextSerializer._raw_content_to_text({label: value}))
            for label, value in raw_content.items()
        ]
    text = content or TextSerializer._raw_content_to_text(raw_content)
    return [("", text)] if text else []


def _item_text(item: Any) -> str:
    """Texte d'une fiche tel que ``TextSerializer`` le rend (marqueurs compris)."""
    parts = [f"--- {item.name} ---"]
    for item_section in item.sections:
        parts.append(f"--- {item_section.title} ---")
        parts.extend(text for _, text in section_lines(item_section))
        parts.append("")
    return "\n".join(parts)


def fair_shares(sizes: Sequence[int], budget: int) -> List[int]:
    """Partage max-min : chaque fiche reçoit ``min(sa taille, part égale du reste)``."""
    shares = [0] * len(sizes)
    remaining = max(0, budget)
    order = sorted(range(len(sizes)), key=lambda i: sizes[i])
    for position, index in enumerate(order):
        share = remaining // (len(order) - position)
        shares[index] = min(sizes[index], share)
        remaining -= shares[index]
    return shares


def cut_text(text: str, max_tokens: int, count_tokens: TokenCounter) -> str:
    """Raccourcit ``text`` à environ ``max_tokens`` en coupant sur un espace."""
    if max_tokens <= 0:
        return ""
    total = count_tokens(text)
    if total <= max_tokens:
        return text
    cut = text[: max(1, len(text) * max_tokens // total)]
    while cut and count_tokens(cut + _EXCERPT_MARK) > max_tokens:
        cut = cut[: int(len(cut) * 0.9)]
    last_space = cut.rfind(" ")
    if last_space > len(cut) * 0.8:
        cut = cut[:last_space]
    return cut.rstrip() + _EXCERPT_MARK if cut.strip() else ""


def _shared_out(fields: Dict[int, Tuple[int, int]], headers: Mapping[int, int], budget: int) -> Dict[int, int]:
    """Tokens servis aux champs d'un même rang : partage max-min, sans miette inutilisable.

    Quand la part d'un champ ne laisserait qu'un fragment, le dernier d'entre eux cède la sienne, et
    l'en-tête de sa rubrique avec s'il y était seul.

    Args:
        fields: Champ → (rubrique, tokens).
        headers: Coût de l'en-tête des rubriques pas encore ouvertes.
        budget: Tokens à partager, en-têtes compris.
    """
    served = dict(fields)
    while served:
        sizes = [tokens for _, tokens in served.values()]
        spent = sum(headers.get(section, 0) for section in {section for section, _ in served.values()})
        shares = dict(zip(served, fair_shares(sizes, max(0, budget - spent))))
        crumbs = [index for index, share in shares.items() if share < min(served[index][1], _MIN_PARTIAL_FIELD_TOKENS)]
        if not crumbs:
            return shares
        del served[crumbs[-1]]
    return {}


def _chosen_labels(item: Any) -> frozenset[str]:
    """Libellés des rubriques réduites aux passages choisis (recherche de fiches)."""
    return frozenset((getattr(item, "metadata", None) or {}).get(CHOSEN_PASSAGES) or ())


def _reserved_tokens(item: Any, count_tokens: TokenCounter) -> int:
    """Place que prennent les passages choisis d'une fiche, en-têtes et marque d'extrait compris ; 0 sans eux."""
    chosen = _chosen_labels(item)
    kept = [
        (item_section.title, [text for label, text in section_lines(item_section) if label in chosen])
        for item_section in item.sections
    ]
    if not any(texts for _, texts in kept):
        return 0
    return count_tokens(f"--- {item.name} ---") + count_tokens(_EXCERPT_MARK) + sum(
        count_tokens(f"--- {title} ---") + sum(map(count_tokens, texts)) for title, texts in kept if texts
    )


def _shares_above(sizes: Sequence[int], floors: Sequence[int], budget: int) -> List[int]:
    """Partage max-min où aucune fiche ne descend sous son plancher (somme des planchers ≤ ``budget``)."""
    shares = list(floors)
    free = list(range(len(sizes)))
    while free:
        held = sum(shares[index] for index in range(len(sizes)) if index not in free)
        offered = dict(zip(free, fair_shares([sizes[index] for index in free], budget - held)))
        short = [index for index, share in offered.items() if share < floors[index]]
        if not short:
            for index, share in offered.items():
                shares[index] = share
            break
        free = [index for index in free if index not in short]
    return shares


def _trim_item(item: Any, allowance: int, count_tokens: TokenCounter) -> Any:
    """Copie de la fiche réduite à ``allowance`` tokens.

    Les passages choisis passent avant tout, puis les champs par rang (:func:`_keep_rank`),
    et s'affichent dans l'ordre de la fiche : coupée par la fin, Valkazer perdait ce qu'il sait et sa
    rencontre avec le PJ, et gardait sa biographie.
    """
    from models.prompt_structure import ItemSection

    chosen = _chosen_labels(item)
    rows = [
        (position, _CHOSEN_RANK if label in chosen else _keep_rank(label, tokens), text, tokens)
        for position, item_section in enumerate(item.sections)
        for label, text in section_lines(item_section)
        for tokens in [count_tokens(text)]
    ]
    # La marque d'extrait est réservée d'avance : elle doit toujours tenir dans la part.
    remaining = allowance - count_tokens(f"--- {item.name} ---") - count_tokens(_EXCERPT_MARK)
    headers = {
        position: count_tokens(f"--- {item_section.title} ---") for position, item_section in enumerate(item.sections)
    }
    kept: Dict[int, str] = {}
    for served_rank in sorted({rank for _, rank, _, _ in rows}):
        candidates = {
            index: (position, tokens) for index, (position, rank, _, tokens) in enumerate(rows) if rank == served_rank
        }
        for index, share in _shared_out(candidates, headers, remaining).items():
            remaining -= share + headers.pop(rows[index][0], 0)
            kept[index] = cut_text(rows[index][2], share, count_tokens)

    kept_sections: List[Any] = []
    for position, item_section in enumerate(item.sections):
        body = "\n".join(kept[index] for index, row in enumerate(rows) if row[0] == position and kept.get(index))
        if body:
            kept_sections.append(
                ItemSection(
                    title=item_section.title, content=body, raw_content=None, tokenCount=count_tokens(body)
                )
            )
    if kept_sections and not kept_sections[-1].content.endswith(_EXCERPT_MARK):
        last = kept_sections[-1]
        last.content += _EXCERPT_MARK
        last.tokenCount = count_tokens(last.content)
    trimmed = copy.copy(item)
    trimmed.sections = kept_sections
    trimmed.tokenCount = sum(s.tokenCount or 0 for s in kept_sections)
    return trimmed


def _context_categories(structured_context: Any) -> Iterable[Any]:
    """Catégories de fiches GDD du contexte structuré."""
    for section in getattr(structured_context, "sections", None) or []:
        yield from getattr(section, "categories", None) or []


@dataclass(frozen=True)
class BudgetAllocation:
    """Contexte servi dans le budget, et ce qu'il a fallu couper pour y tenir."""

    context: Any
    abridged: List[str] = field(default_factory=list)
    """Fiches raccourcies, par nom affiché."""
    removed: List[str] = field(default_factory=list)
    """Fiches qui n'entrent pas du tout dans le budget."""


def allocate_context_budget(
    structured_context: Any,
    max_tokens: int,
    *,
    priority_names: Sequence[Optional[str]],
    count_tokens: TokenCounter,
) -> Any:
    """Contexte seul de :func:`allocate_context_budget_with_cuts`."""
    return allocate_context_budget_with_cuts(
        structured_context, max_tokens, priority_names=priority_names, count_tokens=count_tokens
    ).context


def _shown_name(item: Any) -> str:
    """Nom affiché d'une fiche (``item.name`` peut n'être que « PNJ 1 »)."""
    metadata = getattr(item, "metadata", None) or {}
    return str(metadata.get("real_name") or metadata.get("name") or item.name or "")


def allocate_context_budget_with_cuts(
    structured_context: Any,
    max_tokens: int,
    *,
    priority_names: Sequence[Optional[str]],
    count_tokens: TokenCounter,
) -> BudgetAllocation:
    """Répartit ``max_tokens`` entre les fiches et raccourcit celles qui dépassent leur part.

    Args:
        structured_context: ``PromptStructure`` issu du ContextBuilder.
        max_tokens: Budget du bloc contexte.
        priority_names: Fiches servies en premier (PNJ qui parle, PJ).
        count_tokens: Compteur de tokens (celui de la troncature finale).

    Returns:
        Le contexte d'origine s'il tient dans le budget, sinon une copie réduite et les fiches
        coupées.
    """
    categories = list(_context_categories(structured_context))
    entries = [(category, item) for category in categories for item in category.items]
    if not entries or max_tokens <= 0:
        return BudgetAllocation(structured_context)

    full_text = TextSerializer().serialize(structured_context)
    total = count_tokens(full_text)
    if total <= max_tokens:
        return BudgetAllocation(structured_context)

    sizes = [count_tokens(_item_text(item)) for _, item in entries]
    overhead = max(0, total - sum(sizes))
    available = max(0, max_tokens - overhead)
    wanted = {_normalize(name) for name in priority_names if name}

    def is_priority(category: Any, item: Any) -> bool:
        real_name = (getattr(item, "metadata", None) or {}).get("real_name") or ""
        return (
            getattr(category, "type", "") in PRIORITY_CATEGORY_TYPES
            or _normalize(item.name or "") in wanted
            or _normalize(real_name) in wanted
        )

    first = [i for i, (category, item) in enumerate(entries) if is_priority(category, item)]
    rest = [i for i in range(len(entries)) if i not in first]
    # Les passages choisis d'abord, partout ; ils ne se partagent que s'ils dépassent seuls le budget.
    allowances = fair_shares(
        [min(size, _reserved_tokens(item, count_tokens)) for size, (_, item) in zip(sizes, entries)], available
    )
    for group in (first, rest):
        others = sum(allowances) - sum(allowances[i] for i in group)
        shares = _shares_above([sizes[i] for i in group], [allowances[i] for i in group], available - others)
        for index, share in zip(group, shares):
            allowances[index] = share

    allocated = copy.deepcopy(structured_context)
    cuts = BudgetAllocation(allocated)
    budget_by_entry = iter(zip(sizes, allowances))
    for category in _context_categories(allocated):
        kept_items: List[Any] = []
        for item in category.items:
            size, allowance = next(budget_by_entry)
            if allowance >= size:
                kept_items.append(item)
                continue
            logger.debug("Budget contexte : %s réduite de %d à %d tokens", item.name, size, allowance)
            trimmed = _trim_item(item, allowance, count_tokens) if allowance > 0 else None
            if trimmed is not None:
                kept_items.append(trimmed)
            (cuts.abridged if trimmed is not None and trimmed.sections else cuts.removed).append(_shown_name(item))
        category.items = kept_items
    for section in getattr(allocated, "sections", None) or []:
        if getattr(section, "categories", None):
            section.categories = [c for c in section.categories if c.items]
    return cuts
