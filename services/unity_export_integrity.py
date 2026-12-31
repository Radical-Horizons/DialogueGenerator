"""Ce que le schéma Unity ne voit pas dans une scène à exporter.

Le schéma juge chaque valeur seule. Ici se vérifie ce qui tient ensemble : les liens, les identifiants,
les textes manquants, et ce que l'export réécrit. Lu sur le document enregistré, avant sa mise au format :
une réponse garde le numéro que l'auteur voit, celles que l'export retire comprises.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field
from difflib import get_close_matches
from typing import Any, Dict, Iterable, Iterator, List, Set, Tuple

from services.graph_choice_slots import (
    TEST_OUTCOMES,
    choice_has_test,
    choice_is_empty,
    choice_is_unwritten,
)
from services.skill_check_catalog import SkillCheckCatalogEntry, load_attribute_entries, load_skill_entries
from services.unity_export_normalizer import normalize_unity_flag_token, split_legacy_condition
from services.unity_export_validation_service import SchemaValidationIssue
from utils.french_text import counted
from utils.text_folding import comparable_name

_NODE_LINK_FIELDS = ("criticalSuccessNode", "successNode", "failureNode", "criticalFailureNode")


@dataclass
class IntegrityReport:
    """Constats sur une scène : ``errors`` empêche la livraison, ``warnings`` la signale."""

    errors: List[SchemaValidationIssue] = field(default_factory=list)
    warnings: List[SchemaValidationIssue] = field(default_factory=list)


def _dicts(value: Any) -> List[Dict[str, Any]]:
    """Objets d'une liste, dans l'ordre ; rien si ce n'en est pas une."""
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def answer_label(index: int) -> str:
    """Nom d'une réponse, au numéro de l'écran."""
    return f"Réponse {index + 1:02d}"


def written_choice_indexes(node: Dict[str, Any]) -> List[int]:
    """Rang, dans la scène, de chaque réponse que l'export garde."""
    return [
        index for index, choice in enumerate(_dicts(node.get("choices"))) if not choice_is_unwritten(choice)
    ]


def document_nodes(document: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Répliques d'un document, telles que l'export les parcourt."""
    return _dicts(document.get("nodes"))


def _written_choices(node: Dict[str, Any]) -> List[Tuple[int, Dict[str, Any]]]:
    """Réponses que l'export garde, avec leur rang dans la scène."""
    choices = _dicts(node.get("choices"))
    return [(index, choices[index]) for index in written_choice_indexes(node)]


def _is_missing(target: Any, known_ids: Set[str]) -> bool:
    """Vrai si le lien mène à une réplique absente de la scène."""
    return isinstance(target, str) and bool(target.strip()) and target != "END" and target not in known_ids


def _node_link_errors(node: Dict[str, Any], node_id: str, known_ids: Set[str]) -> Iterator[SchemaValidationIssue]:
    """Liens de la réplique elle-même ; le jeu ignore sa suite quand elle a des réponses."""
    fields = _NODE_LINK_FIELDS if _written_choices(node) else ("nextNode", *_NODE_LINK_FIELDS)
    if any(_is_missing(node.get(name), known_ids) for name in fields):
        yield SchemaValidationIssue(
            code="missing_target",
            message="La suite de cette réplique mène à une réplique supprimée : la relier ou la délier.",
            node_id=node_id,
        )


def _link_errors(node: Dict[str, Any], known_ids: Set[str]) -> Iterator[SchemaValidationIssue]:
    """Liens de la réplique et de ses réponses qui ne mènent nulle part."""
    node_id = str(node["id"])
    yield from _node_link_errors(node, node_id, known_ids)
    for index, choice in _written_choices(node):
        fields = ["targetNode"]
        if choice_has_test(choice):
            fields += [name for name, _ in TEST_OUTCOMES]
        if any(_is_missing(choice.get(name), known_ids) for name in fields):
            yield SchemaValidationIssue(
                code="missing_target",
                message=f"{answer_label(index)} : mène à une réplique supprimée. La relier ou la délier.",
                node_id=node_id,
            )


def _broken_scene_errors(nodes: List[Dict[str, Any]]) -> Iterator[SchemaValidationIssue]:
    """Ce que le jeu ne pourrait pas suivre : identifiants en double et liens morts."""
    ids = [str(node["id"]) for node in nodes if node.get("id")]
    for node_id, count in Counter(ids).items():
        if count > 1:
            yield SchemaValidationIssue(
                code="duplicate_node_id",
                message=f"{count} répliques ont le même identifiant : le jeu ne saurait pas laquelle lire. "
                "Copier le texte des autres dans de nouvelles répliques, puis les supprimer.",
                node_id=node_id,
            )
    for node in nodes:
        if node.get("id"):
            yield from _link_errors(node, set(ids))


def _missing_text_warnings(nodes: List[Dict[str, Any]]) -> Iterator[SchemaValidationIssue]:
    """Textes à écrire. La scène part quand même : retirer la réponse couperait la suite écrite derrière."""
    for node in nodes:
        node_id = str(node.get("id") or "")
        if not node_id or node_id == "END":
            continue
        line = node.get("line")
        if not (isinstance(line, str) and line.strip()) and not node.get("test"):
            yield SchemaValidationIssue(
                code="empty_line", message="Réplique vide : l'écrire ou la supprimer.", node_id=node_id
            )
        for index, choice in _written_choices(node):
            # Champ absent : le schéma le refuse déjà.
            if "text" in choice and choice_is_empty(choice):
                yield SchemaValidationIssue(
                    code="empty_linked_choice",
                    message=f"{answer_label(index)} : reliée à une suite, mais sans texte. L'écrire ou la délier.",
                    node_id=node_id,
                )


def _written_flags(node: Dict[str, Any]) -> Iterator[Tuple[str, str]]:
    """Flags de la réplique que l'export met au format du jeu : (écrit, livré)."""
    consequences = node.get("consequences")
    flag = consequences.get("flag") if isinstance(consequences, dict) else None
    if isinstance(flag, str):
        yield flag.strip(), normalize_unity_flag_token(flag)
    for _, choice in _written_choices(node):
        condition = split_legacy_condition(choice.get("condition"))
        if condition is not None:
            yield condition[1], normalize_unity_flag_token(condition[1])


def _renamed_flag_warnings(nodes: List[Dict[str, Any]]) -> Iterator[SchemaValidationIssue]:
    """Un seul avertissement, qui nomme chaque flag dont le nom change dans le fichier livré."""
    renamed = {
        written: delivered
        for node in nodes
        for written, delivered in _written_flags(node)
        if written and written != delivered
    }
    if renamed:
        names = ", ".join(f"{written} → {delivered}" for written, delivered in renamed.items())
        yield SchemaValidationIssue(
            code="flags_renamed",
            message=f"{counted(len(renamed), 'flag mis', 'flags mis')} au format du jeu dans le fichier : {names}.",
        )


def _tests_of(node: Dict[str, Any]) -> Iterator[Tuple[str, str]]:
    """Tests ``Caractéristique+Compétence:DD`` : ceux des réponses, puis celui de la réplique."""
    holders = [(f"{answer_label(index)} : ", choice) for index, choice in _written_choices(node)]
    for place, holder in (*holders, ("", node)):
        test = holder.get("test")
        if isinstance(test, str) and "+" in test:
            yield place, test


def _known_names(entries: Iterable[SkillCheckCatalogEntry]) -> Dict[str, str]:
    """Identifiant du jeu par nom comparable, écrit sous l'identifiant ou sous le libellé."""
    return {comparable_name(name): entry.id for entry in entries for name in (entry.id, entry.label)}


def _unknown_name_errors(nodes: List[Dict[str, Any]]) -> Iterator[SchemaValidationIssue]:
    """Caractéristique ou compétence de test que Notion n'a pas : le jeu ne saurait pas quoi comparer."""
    attributes = load_attribute_entries()
    skills = _known_names(load_skill_entries())
    catalogs = (("caractéristique", _known_names(attributes)), ("compétence", skills))
    for node in nodes:
        for place, test in _tests_of(node):
            for (kind, known), name in zip(catalogs, test.split(":")[0].split("+")):
                wanted = comparable_name(name)
                # Catalogue absent : rien à comparer, `/health` le signale.
                if not known or not wanted or wanted in known:
                    continue
                if known is skills:
                    close = [known[match] for match in get_close_matches(wanted, known, n=1, cutoff=0.85)]
                    advice = f"Au catalogue : {close[0]}." if close else "En choisir une au catalogue."
                else:
                    advice = f"Choisir parmi {', '.join(entry.id for entry in attributes)}."
                yield SchemaValidationIssue(
                    code="test_out_of_catalog",
                    message=f"{place}{kind} « {name.strip()} » absente du GDD. {advice}",
                    node_id=node.get("id"),
                )


def check_export_integrity(document: Dict[str, Any]) -> IntegrityReport:
    """Vérifie une scène enregistrée avant de la mettre au format du jeu.

    Args:
        document: Document enregistré, non modifié.

    Returns:
        Erreurs qui empêchent la livraison et avertissements.
    """
    nodes = document_nodes(document)
    report = IntegrityReport(errors=[*_broken_scene_errors(nodes), *_unknown_name_errors(nodes)])
    if nodes and not any(node.get("id") == "START" for node in nodes):
        report.warnings.append(
            SchemaValidationIssue(
                code="missing_start",
                message="Aucune réplique d'ouverture (START) dans cette scène.",
                path="nodes",
            )
        )
    report.warnings.extend(_missing_text_warnings(nodes))
    report.warnings.extend(_renamed_flag_warnings(nodes))
    return report
