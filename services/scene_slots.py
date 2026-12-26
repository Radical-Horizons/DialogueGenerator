"""Emplacements d'une scène et portées du lot (story 20.12 lot A).

Un emplacement est une suite à écrire : (parent, index de réponse, issue ou rien). Ce module
est la définition unique des portées (réponse, réplique, niveau 1, scène) et des exclusions
(réponses vides, répliques jamais atteintes, profondeur) : le serveur les calcule, le front
(lot B) les affiche.

Miroir front : ``listOpenSlots``, ``shortestScriptPaths``, ``scriptSlotKey`` et
``scriptCounters`` de ``frontend/src/utils/scriptPath.ts`` ; le test miroir
``frontend/src/__tests__/sceneSlots.mirror.test.ts`` relit les attendus de
``tests/fixtures/scene_slot_scopes.json``, que ``tests/services/test_scene_slots.py`` recalcule.

Règles d'ouverture : celles de ``services/graph_choice_slots.py`` (cible vide ou ``END``, issues
vides d'une réponse testée, fin voulue exclue), à une différence près, tranchée comme le front :
une cible qui désigne un nœud absent du document compte ouverte (``listOpenSlots``), là où
``count_open_slots`` la compte écrite. Une réponse testée qui garde une cible présente se suit
par cette cible et n'a aucun emplacement (les deux s'accordent) ; si cette cible est absente, elle
se suit par ses issues, une par emplacement.
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import AbstractSet, Any, Deque, Dict, Iterable, List, Literal, Mapping, Optional, Sequence, Set, Tuple

from services.graph_choice_slots import TEST_OUTCOMES, choice_has_test, is_intended_end

OPENING_NODE_ID = "START"

# Plafond d'emplacements par lot. Le lot du board par défaut (scène, deux exclusions) en compte
# 105 sur la scène de démonstration : le plafond FR88 (``BATCH_GENERATE_HARD_MAX`` = 100 parents)
# le refuserait. La dépense, elle, est bornée par le contrôle de budget sur l'estimation.
SCENE_LOT_HARD_MAX = 500

SlotScope = Literal["choice", "node", "level", "scene"]

# Nom d'issue (``target_outcome`` de ``generate-node``) par rang, É. CRIT → R. CRIT.
OUTCOME_NAMES: tuple[str, ...] = tuple(name for _field, name in TEST_OUTCOMES)
_OUTCOME_FIELDS: tuple[str, ...] = tuple(field for field, _name in TEST_OUTCOMES)


# Parent, clé stable de la réponse, rang de l'issue : contrairement à ``key``, survit à la
# suppression ou au déplacement d'une réponse voisine.
SlotIdentity = Tuple[str, str, Optional[int]]


@dataclass(frozen=True)
class SceneSlot:
    """Une suite à écrire de la scène.

    Attributes:
        key: ``parent|réponse|issue`` (rang 0–3 ou ``-``), comme ``scriptSlotKey`` du front.
        parent_node_id: Réplique qui porte la réponse.
        choice_index: Index de la réponse dans ``choices`` du parent.
        outcome_rank: Rang de l'issue (0 É. CRIT → 3 R. CRIT), ``None`` sans test.
        level: Niveau du parent (plus court chemin depuis l'ouverture), ``None`` si jamais atteint.
        empty_response: Vrai si la réponse n'a pas de texte.
        choice_key: Clé stable de la réponse (``choiceKeyOf`` du front) : son ``choiceId``, sinon
            ``__idx_<i>``. C'est elle, pas l'index, qui désigne la réponse à l'arrivée.
    """

    key: str
    parent_node_id: str
    choice_index: int
    outcome_rank: Optional[int]
    level: Optional[int]
    empty_response: bool
    choice_key: str = ""

    @property
    def identity(self) -> SlotIdentity:
        """Ce qui désigne la suite quand ses voisines bougent : parent, réponse, issue."""
        return (self.parent_node_id, self.choice_key, self.outcome_rank)

    @property
    def outcome(self) -> Optional[str]:
        """Nom de l'issue pour ``target_outcome`` (``None`` sans test)."""
        return None if self.outcome_rank is None else OUTCOME_NAMES[self.outcome_rank]

    def as_dict(self) -> Dict[str, Any]:
        """Forme JSON (schéma d'API, fichier du job)."""
        return {
            "key": self.key,
            "parent_node_id": self.parent_node_id,
            "choice_index": self.choice_index,
            "outcome": self.outcome,
            "outcome_rank": self.outcome_rank,
            "level": self.level,
            "empty_response": self.empty_response,
            "choice_key": self.choice_key,
        }


@dataclass(frozen=True)
class SlotFilters:
    """Exclusions d'un lot ; défaut du board : les deux cochées, profondeur coupée."""

    skip_empty_responses: bool = True
    skip_unreached: bool = True
    max_depth: Optional[int] = None


@dataclass(frozen=True)
class SlotSelection:
    """Résultat d'une portée : retenus, brut et ce que retire chaque exclusion.

    Attributes:
        slots: Emplacements retenus, dans l'ordre de lecture.
        raw_count: Emplacements de la portée avant toute exclusion.
        removed_empty: Retirés par « réponses vides » seul.
        removed_unreached: Retirés par « jamais atteintes » seul.
        removed_both: Retirés par l'une ou l'autre des deux exclusions (union).
        removed_depth: Retirés par la profondeur, après les exclusions actives (0 hors
            portées ``level`` et ``scene`` ou sans profondeur).
        removed_busy: Retirés, après tout le reste, parce qu'une génération isolée les écrit.
    """

    slots: List[SceneSlot]
    raw_count: int
    removed_empty: int
    removed_unreached: int
    removed_both: int
    removed_depth: int
    removed_busy: int = 0


def slot_key(parent_node_id: str, choice_index: int, outcome_rank: Optional[int]) -> str:
    """Clé d'un emplacement, identique à ``scriptSlotKey`` du front."""
    rank = "-" if outcome_rank is None else str(outcome_rank)
    return f"{parent_node_id}|{choice_index}|{rank}"


def _script_nodes(nodes: Iterable[Any]) -> List[Dict[str, Any]]:
    """Nœuds dont se lisent chemins et emplacements (``readPathNodes`` du front).

    Objets dont l'``id`` est une chaîne. Une réponse testée n'y garde pas une cible absente : elle se
    suit par ses issues, sinon la génération en écrirait plusieurs pour un seul emplacement compté.
    """
    script = [n for n in nodes if isinstance(n, dict) and isinstance(n.get("id"), str)]
    ids: Set[str] = {n["id"] for n in script}

    def without_absent_target(choice: Any) -> Any:
        if not isinstance(choice, dict) or not choice.get("targetNode") or not choice_has_test(choice):
            return choice
        return choice if choice["targetNode"] in ids else {**choice, "targetNode": None}

    return [
        {**n, "choices": [without_absent_target(c) for c in n["choices"]]}
        if isinstance(n.get("choices"), list)
        else n
        for n in script
    ]


def _choices(node: Mapping[str, Any]) -> List[tuple[int, Dict[str, Any]]]:
    """Réponses objets d'un nœud avec leur index réel dans ``choices``.

    L'index est celui du document (``target_choice_index`` de ``generate-node``) ; une
    entrée qui n'est pas un objet est ignorée sans décaler les suivantes.
    """
    raw = node.get("choices")
    if not isinstance(raw, list):
        return []
    return [(i, c) for i, c in enumerate(raw) if isinstance(c, dict)]


def choice_key_of(choice: Mapping[str, Any], index: int) -> str:
    """Clé stable d'une réponse, comme ``choiceKeyOf`` du front.

    Args:
        choice: La réponse.
        index: Son index dans ``choices``.

    Returns:
        ``choiceId`` s'il est présent, sinon ``__idx_<index>``.
    """
    choice_id = choice.get("choiceId")
    return str(choice_id) if choice_id is not None else f"__idx_{index}"


def _is_open_target(target: Any) -> bool:
    """Cible vide ou ``END`` (``isOpenTarget``)."""
    return not target or target == "END"


def _is_tested(choice: Mapping[str, Any]) -> bool:
    """Réponse suivie par ses issues : test non vide et pas de cible (``choiceIsTested``)."""
    return choice_has_test(choice) and _is_open_target(choice.get("targetNode"))


def _is_empty_response(choice: Mapping[str, Any]) -> bool:
    """Réponse sans texte (``choiceIsEmpty``, ``_choice_is_empty`` du listing)."""
    text = choice.get("text")
    return not (isinstance(text, str) and text.strip())


def parent_levels(nodes: Sequence[Any]) -> Dict[str, int]:
    """Niveau de chaque réplique atteinte : longueur du plus court chemin depuis l'ouverture.

    Même parcours en largeur que ``shortestScriptPaths`` : ``START`` (sinon le premier nœud),
    réponses dans l'ordre, issues É. CRIT → R. CRIT ; une réplique sans réponses mène à son
    ``nextNode`` sans étape. Une réplique absente de la table n'est jamais atteinte.
    """
    script = _script_nodes(nodes)
    by_id = {n["id"]: n for n in script}
    start = by_id.get(OPENING_NODE_ID) or (script[0] if script else None)
    levels: Dict[str, int] = {}
    if start is None:
        return levels
    levels[start["id"]] = 0
    queue: Deque[Dict[str, Any]] = deque([start])

    def reach(target_id: Any, level: int) -> None:
        if not isinstance(target_id, str) or _is_open_target(target_id):
            return
        target = by_id.get(target_id)
        if target is None or target["id"] in levels:
            return
        levels[target["id"]] = level
        queue.append(target)

    while queue:
        node = queue.popleft()
        base = levels[node["id"]]
        choices = _choices(node)
        if not choices:
            reach(node.get("nextNode"), base)
            continue
        for _index, choice in choices:
            if _is_tested(choice):
                for field in _OUTCOME_FIELDS:
                    reach(choice.get(field), base + 1)
            else:
                reach(choice.get("targetNode"), base + 1)
    return levels


def enumerate_scene_slots(nodes: Sequence[Any]) -> List[SceneSlot]:
    """Toutes les suites à écrire de la scène, atteintes ou non.

    Ordre : répliques atteintes dans l'ordre de découverte (comme ``listOpenSlots``), puis les
    jamais atteintes dans l'ordre du document ; dans une réplique, réponses dans l'ordre puis
    issues É. CRIT → R. CRIT.

    Args:
        nodes: ``nodes`` du document Unity (déjà parsé).

    Returns:
        Les emplacements ouverts.
    """
    script = _script_nodes(nodes)
    ids: Set[str] = {n["id"] for n in script}
    levels = parent_levels(script)

    def leads_somewhere(target: Any) -> bool:
        return isinstance(target, str) and not _is_open_target(target) and target in ids

    by_id = {n["id"]: n for n in script}
    # Ordre d'insertion de ``levels`` = ordre de découverte du parcours en largeur.
    reached = [by_id[node_id] for node_id in levels]
    unreached = [n for n in script if n["id"] not in levels]
    slots: List[SceneSlot] = []
    for node in [*reached, *unreached]:
        node_id: str = node["id"]
        level = levels.get(node_id)
        for index, choice in _choices(node):
            empty = _is_empty_response(choice)
            key = choice_key_of(choice, index)
            if _is_tested(choice):
                for rank, field in enumerate(_OUTCOME_FIELDS):
                    if not leads_somewhere(choice.get(field)):
                        slots.append(
                            SceneSlot(slot_key(node_id, index, rank), node_id, index, rank, level, empty, key)
                        )
                continue
            if not leads_somewhere(choice.get("targetNode")) and not is_intended_end(choice):
                slots.append(SceneSlot(slot_key(node_id, index, None), node_id, index, None, level, empty, key))
    return slots


def _in_scope(
    slot: SceneSlot,
    scope: SlotScope,
    parent_node_id: Optional[str],
    choice_index: Optional[int],
) -> bool:
    """Vrai si l'emplacement appartient à la portée."""
    if scope == "scene":
        return True
    if scope == "level":
        return slot.level == 1
    if scope == "node":
        return slot.parent_node_id == parent_node_id
    return slot.parent_node_id == parent_node_id and slot.choice_index == choice_index


def select_scene_slots(
    slots: Sequence[SceneSlot],
    scope: SlotScope,
    filters: SlotFilters,
    *,
    parent_node_id: Optional[str] = None,
    choice_index: Optional[int] = None,
    busy: AbstractSet[SlotIdentity] = frozenset(),
) -> SlotSelection:
    """Emplacements retenus d'une portée et retrait de chaque exclusion.

    Args:
        slots: Résultat d'``enumerate_scene_slots``.
        scope: ``choice`` (parent + réponse), ``node`` (parent), ``level`` (parents de niveau
            1) ou ``scene``.
        filters: Exclusions ; ``max_depth`` ne vaut que pour ``level`` et ``scene`` et retire
            aussi les répliques jamais atteintes (elles n'ont pas de niveau).
        parent_node_id: Parent des portées ``choice`` et ``node``.
        choice_index: Réponse de la portée ``choice``.
        busy: Suites déjà en génération hors du lot (ou texte reçu qui attend) : exclues.

    Returns:
        La sélection (retenus, brut, retraits).
    """
    in_scope = [s for s in slots if _in_scope(s, scope, parent_node_id, choice_index)]
    removed_empty = sum(1 for s in in_scope if s.empty_response)
    removed_unreached = sum(1 for s in in_scope if s.level is None)
    removed_both = sum(1 for s in in_scope if s.empty_response or s.level is None)
    kept = [
        s
        for s in in_scope
        if not (filters.skip_empty_responses and s.empty_response)
        and not (filters.skip_unreached and s.level is None)
    ]
    removed_depth = 0
    if filters.max_depth is not None and scope in ("level", "scene"):
        deep = [s for s in kept if s.level is None or s.level > filters.max_depth]
        removed_depth = len(deep)
        kept = [s for s in kept if s.level is not None and s.level <= filters.max_depth]
    free = [s for s in kept if s.identity not in busy]
    return SlotSelection(
        slots=free,
        raw_count=len(in_scope),
        removed_empty=removed_empty,
        removed_unreached=removed_unreached,
        removed_both=removed_both,
        removed_depth=removed_depth,
        removed_busy=len(kept) - len(free),
    )


def scope_counts(slots: Sequence[SceneSlot]) -> Dict[str, Any]:
    """Comptes d'une scène figés par le miroir front (``scene_slot_scopes.json``).

    ``raw`` : tous les emplacements ; ``reachable`` : ceux de ``listOpenSlots`` ; ``empty`` :
    réponse vide ; ``unreached`` : parent jamais atteint ; ``overlap`` : les deux ; ``by_level`` :
    emplacements atteints par niveau du parent ; ``reachable_slots`` : ``[clé, niveau du parent]``
    des emplacements atteints, dans l'ordre de ``listOpenSlots`` (garde la clé ``scriptSlotKey``
    par laquelle le front retrouve un résultat de lot).
    """
    by_level: Dict[str, int] = {}
    for slot in slots:
        if slot.level is not None:
            by_level[str(slot.level)] = by_level.get(str(slot.level), 0) + 1
    return {
        "raw": len(slots),
        "reachable": sum(1 for s in slots if s.level is not None),
        "empty": sum(1 for s in slots if s.empty_response),
        "unreached": sum(1 for s in slots if s.level is None),
        "overlap": sum(1 for s in slots if s.empty_response and s.level is None),
        "by_level": dict(sorted(by_level.items(), key=lambda item: int(item[0]))),
        "reachable_slots": [[s.key, s.level] for s in slots if s.level is not None],
    }
