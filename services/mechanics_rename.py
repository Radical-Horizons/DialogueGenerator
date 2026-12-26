"""Renommer une mécanique dans une ou toutes les scènes (story 20.19 lot B, R21).

Une mécanique est un trait (``choices[].traitRequirements[].trait``), la compétence d'un test
(partie ``Compétence`` de ``Caractéristique+Compétence:DD``, sur la réponse et sur le nœud) ou un
flag (``flagId`` des atomes de condition du nœud et de la réponse, des effets de la réponse,
``condition`` de la réponse dans l'ancien format, ``consequences.flag`` du nœud et
``dialogueFlags[].flagId``).

Ce module est la définition unique des occurrences. Miroir front :
``frontend/src/utils/mechanicsOccurrences.ts`` ; attendus partagés
``tests/fixtures/mechanics_occurrences.json``, relus par ``tests/services/test_mechanics_rename.py``
et ``frontend/src/utils/mechanicsOccurrences.test.ts``.

Comparaison : casse et accents ignorés, espaces retirés (même pliage que
``frontend/src/utils/mechanicsCatalog.ts``). Une occurrence déjà égale à la cible n'en est pas une.
"""
from __future__ import annotations

import logging
import math
import re
from copy import deepcopy
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Iterable, List, Literal, Mapping, Optional, Sequence, Tuple

from services.document_persistence_service import (
    DialogueAccessDeniedError,
    DialogueNotFoundError,
    DialogueRevisionConflictError,
)
from services.text_folding import comparable_name
from services.trait_gender_aliases import gender_aliases
from services.unity_export_normalizer import split_legacy_condition

MechanicKind = Literal["trait", "skill", "flag"]

OccurrenceField = Literal[
    "trait", "test", "condition", "legacy_condition", "effect", "pose", "declaration"
]

# Longueur de l'extrait d'une réplique (en caractères Unicode, comme ``Array.from`` du front).
EXCERPT_MAX = 80

#: Format de ``consequences.flag`` dans le schéma Unity.
_POSED_FLAG = re.compile(r"^[A-Z][A-Z0-9_]*$")
_WHITESPACE = re.compile(r"\s+")

logger = logging.getLogger(__name__)


def fold(text: str) -> str:
    """Forme comparable : accents et casse ignorés, espaces retirés (``compact`` du front).

    Args:
        text: Valeur saisie ou lue dans le document.

    Returns:
        La valeur repliée.
    """
    return _WHITESPACE.sub("", comparable_name(text))


@dataclass(frozen=True)
class MechanicOccurrence:
    """Un endroit du document où la mécanique est écrite.

    Attributes:
        node_id: Réplique qui la porte ; ``None`` pour une déclaration ``dialogueFlags``.
        excerpt: Début de la réplique (sinon son titre, sinon son id).
        choice_index: Index de la réponse ; ``None`` sur le nœud.
        choice_key: ``choiceKeyOf`` de la réponse ; ``None`` sur le nœud.
        field: ``trait`` | ``test`` | ``condition`` | ``legacy_condition`` | ``effect`` |
            ``pose`` | ``declaration``.
        path: Chemin pointé dans le document (``nodes.3.choices.0.test``).
        value: Valeur actuelle (la compétence seule pour un test, le flag seul, sans ``NOT``,
            pour une condition d'ancien format).
    """

    node_id: Optional[str]
    excerpt: str
    choice_index: Optional[int]
    choice_key: Optional[str]
    field: OccurrenceField
    path: str
    value: str

    def to_dict(self) -> Dict[str, Any]:
        """Forme JSON (attendus partagés, réponse d'API)."""
        return {
            "node_id": self.node_id,
            "excerpt": self.excerpt,
            "choice_index": self.choice_index,
            "choice_key": self.choice_key,
            "field": self.field,
            "path": self.path,
            "value": self.value,
        }


def choice_key_of(choice: Mapping[str, Any], index: int) -> str:
    """Clé d'une réponse, comme ``choiceKeyOf`` du front : ``choiceId``, sinon ``__idx_<i>``."""
    choice_id = choice.get("choiceId")
    if isinstance(choice_id, str):
        return choice_id
    return f"__idx_{index}"


def node_excerpt(node: Mapping[str, Any]) -> str:
    """Début de la réplique, espaces réduits ; sinon le titre, sinon l'id."""
    for key in ("line", "title", "id"):
        raw = node.get(key)
        if isinstance(raw, str) and raw.strip():
            text = _WHITESPACE.sub(" ", raw).strip()
            if len(text) > EXCERPT_MAX:
                return text[: EXCERPT_MAX - 1].rstrip() + "…"
            return text
    return ""


@dataclass(frozen=True)
class _TestParts:
    """Découpe d'une chaîne de test : ``prefix`` + compétence + ``suffix``."""

    prefix: str
    skill: str
    suffix: str


def split_test(value: str) -> Optional[_TestParts]:
    """Isole la compétence d'un test, comme ``parseAttributeSkillTest`` du front.

    Args:
        value: ``Caractéristique+Compétence:DD`` (DD facultatif).

    Returns:
        ``None`` si la chaîne n'a pas de ``+`` (pas de compétence), sinon ses trois morceaux :
        recoller ``prefix + skill + suffix`` rend la chaîne d'origine (bords retirés).
    """
    trimmed = value.strip()
    colon = trimmed.rfind(":")
    head = trimmed if colon < 0 else trimmed[:colon]
    suffix = "" if colon < 0 else trimmed[colon:]
    plus = head.find("+")
    if plus < 0:
        return None
    return _TestParts(prefix=head[: plus + 1], skill=head[plus + 1 :], suffix=suffix)


def _atom_flag_paths(
    block: Any, base: str
) -> Iterable[Tuple[str, Dict[str, Any]]]:
    """Atomes porteurs d'un ``flagId`` d'un bloc de conditions ``{combinator, items}``."""
    if not isinstance(block, dict):
        return
    items = block.get("items")
    if not isinstance(items, list):
        return
    for index, atom in enumerate(items):
        if isinstance(atom, dict) and isinstance(atom.get("flagId"), str):
            yield f"{base}.items.{index}.flagId", atom


def _matches(raw: Any, source: str, target: Optional[str]) -> bool:
    """Vrai si ``raw`` désigne ``source`` (replié) sans être déjà exactement ``target``."""
    if not isinstance(raw, str) or not raw.strip():
        return False
    if target is not None and raw.strip() == target:
        return False
    return fold(raw) == source


def _nodes_of(document: Mapping[str, Any]) -> List[Any]:
    """Liste ``nodes`` du document (vide si absente ou mal formée)."""
    nodes = document.get("nodes")
    return nodes if isinstance(nodes, list) else []


def find_occurrences(
    document: Mapping[str, Any],
    kind: MechanicKind,
    source: str,
    target: Optional[str] = None,
) -> List[MechanicOccurrence]:
    """Occurrences de ``source`` dans le document, dans l'ordre du document.

    Args:
        document: Document Unity (``nodes``, ``dialogueFlags``).
        kind: ``trait`` | ``skill`` | ``flag``.
        source: Valeur à renommer (comparée repliée).
        target: Cible ; une valeur déjà égale à elle n'est pas une occurrence.

    Returns:
        Les occurrences ; vide si ``source`` est vide.
    """
    folded = fold(source)
    if not folded:
        return []
    found: List[MechanicOccurrence] = []

    def add(
        node: Optional[Mapping[str, Any]],
        choice_index: Optional[int],
        choice: Optional[Mapping[str, Any]],
        field: OccurrenceField,
        path: str,
        value: str,
    ) -> None:
        """Ajoute une occurrence, avec l'extrait et la clé de réponse de son nœud."""
        node_id = node.get("id") if node is not None else None
        found.append(
            MechanicOccurrence(
                node_id=node_id if isinstance(node_id, str) else None,
                excerpt=node_excerpt(node) if node is not None else "",
                choice_index=choice_index,
                choice_key=(
                    choice_key_of(choice, choice_index)
                    if choice is not None and choice_index is not None
                    else None
                ),
                field=field,
                path=path,
                value=value,
            )
        )

    for node_index, node in enumerate(_nodes_of(document)):
        if not isinstance(node, dict):
            continue
        base = f"nodes.{node_index}"
        if kind == "flag":
            for path, atom in _atom_flag_paths(node.get("visibilityConditions"), f"{base}.visibilityConditions"):
                if _matches(atom["flagId"], folded, target):
                    add(node, None, None, "condition", path, atom["flagId"])
        if kind == "skill" and isinstance(node.get("test"), str):
            parts = split_test(node["test"])
            if parts is not None and _matches(parts.skill, folded, target):
                add(node, None, None, "test", f"{base}.test", parts.skill)
        if kind == "flag":
            consequences = node.get("consequences")
            if isinstance(consequences, dict) and _matches(consequences.get("flag"), folded, target):
                add(node, None, None, "pose", f"{base}.consequences.flag", consequences["flag"])
        choices = node.get("choices")
        if not isinstance(choices, list):
            continue
        for choice_index, choice in enumerate(choices):
            if not isinstance(choice, dict):
                continue
            choice_base = f"{base}.choices.{choice_index}"
            if kind == "trait" and isinstance(choice.get("traitRequirements"), list):
                for req_index, requirement in enumerate(choice["traitRequirements"]):
                    if isinstance(requirement, dict) and _matches(requirement.get("trait"), folded, target):
                        add(
                            node,
                            choice_index,
                            choice,
                            "trait",
                            f"{choice_base}.traitRequirements.{req_index}.trait",
                            requirement["trait"],
                        )
            if kind == "skill" and isinstance(choice.get("test"), str):
                parts = split_test(choice["test"])
                if parts is not None and _matches(parts.skill, folded, target):
                    add(node, choice_index, choice, "test", f"{choice_base}.test", parts.skill)
            if kind == "flag":
                legacy = split_legacy_condition(choice.get("condition"))
                if legacy is not None and _matches(legacy[1], folded, target):
                    add(node, choice_index, choice, "legacy_condition", f"{choice_base}.condition", legacy[1])
                for path, atom in _atom_flag_paths(
                    choice.get("visibilityConditions"), f"{choice_base}.visibilityConditions"
                ):
                    if _matches(atom["flagId"], folded, target):
                        add(node, choice_index, choice, "condition", path, atom["flagId"])
                effects = choice.get("choiceEffects")
                if isinstance(effects, list):
                    for effect_index, effect in enumerate(effects):
                        if isinstance(effect, dict) and _matches(effect.get("flagId"), folded, target):
                            add(
                                node,
                                choice_index,
                                choice,
                                "effect",
                                f"{choice_base}.choiceEffects.{effect_index}.flagId",
                                effect["flagId"],
                            )

    if kind == "flag":
        declarations = document.get("dialogueFlags")
        if isinstance(declarations, list):
            for index, declaration in enumerate(declarations):
                if isinstance(declaration, dict) and _matches(declaration.get("flagId"), folded, target):
                    add(None, None, None, "declaration", f"dialogueFlags.{index}.flagId", declaration["flagId"])
    return found


def rename_in_document(
    document: Mapping[str, Any],
    kind: MechanicKind,
    source: str,
    target: str,
) -> Tuple[Dict[str, Any], int]:
    """Copie du document où chaque occurrence de ``source`` devient ``target``.

    Pour un test, seule la compétence change (caractéristique et DD intacts) ; une condition
    d'ancien format garde son ``NOT``. Pour un flag, une déclaration ``dialogueFlags`` renommée
    vers une cible déjà déclarée disparaît (pas de doublon).

    Args:
        document: Document Unity, jamais modifié.
        kind: ``trait`` | ``skill`` | ``flag``.
        source: Valeur à renommer (comparée repliée).
        target: Valeur écrite, déjà canonique (forme du catalogue).

    Returns:
        ``(document renommé, nombre d'occurrences renommées)``.
    """
    renamed: Dict[str, Any] = deepcopy(dict(document))
    occurrences = find_occurrences(renamed, kind, source, target)
    declarations_dropped: List[int] = []
    for occurrence in occurrences:
        segments = occurrence.path.split(".")
        holder: Any = renamed
        for segment in segments[:-1]:
            holder = holder[int(segment)] if isinstance(holder, list) else holder[segment]
        key = segments[-1]
        if occurrence.field == "test":
            parts = split_test(holder[key])
            if parts is not None:
                holder[key] = f"{parts.prefix}{target}{parts.suffix}"
        elif occurrence.field == "legacy_condition":
            legacy = split_legacy_condition(holder[key])
            if legacy is not None:
                holder[key] = f"{legacy[0]}{target}"
        elif occurrence.field == "declaration":
            declarations_dropped.append(int(segments[1]))
        else:
            holder[key] = target

    if declarations_dropped:
        declarations = renamed.get("dialogueFlags")
        kept: List[Any] = []
        declared = {
            item.get("flagId")
            for index, item in enumerate(declarations or [])
            if index not in declarations_dropped and isinstance(item, dict)
        }
        for index, item in enumerate(declarations or []):
            if index not in declarations_dropped:
                kept.append(item)
                continue
            if target in declared:
                continue
            declared.add(target)
            kept.append({**item, "flagId": target})
        renamed["dialogueFlags"] = kept
    return renamed, len(occurrences)


def rename_in_journal(
    journal: Mapping[str, Any],
    kind: MechanicKind,
    source: str,
    target: str,
) -> Tuple[Dict[str, Any], int]:
    """Copie du journal d'édition où les réponses des options de chaque réplique sont renommées.

    Returns:
        ``(journal renommé, nombre d'occurrences renommées)``.
    """
    renamed: Dict[str, Any] = deepcopy(dict(journal))
    total = 0
    entries = renamed.get("entries")
    for entry in entries.values() if isinstance(entries, dict) else []:
        variants = entry.get("variants") if isinstance(entry, dict) else None
        options = variants.get("options") if isinstance(variants, dict) else None
        for option in options if isinstance(options, list) else []:
            if not isinstance(option, dict):
                continue
            document, count = rename_in_document(
                {"nodes": [{"choices": option.get("choices")}]}, kind, source, target
            )
            if count:
                option["choices"] = document["nodes"][0]["choices"]
                total += count
    return renamed, total


# ---------------------------------------------------------------------------
# Cible : canonisée par le catalogue
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class CatalogName:
    """Une valeur du catalogue et tous les noms qui la désignent (libellé, id, alias)."""

    value: str
    names: Tuple[str, ...]


@dataclass(frozen=True)
class TargetResolution:
    """Cible résolue : ``value`` si elle est au catalogue, sinon ``suggestion``."""

    value: Optional[str]
    suggestion: Optional[str]


def _edit_distance(a: str, b: str) -> int:
    """Distance de Damerau (transpositions adjacentes), comme ``mechanicsCatalog.ts``."""
    rows, cols = len(a) + 1, len(b) + 1
    d = [[0] * cols for _ in range(rows)]
    for i in range(rows):
        d[i][0] = i
    for j in range(cols):
        d[0][j] = j
    for i in range(1, rows):
        for j in range(1, cols):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
    return d[len(a)][len(b)]


def resolve_target(raw: str, catalog: Sequence[CatalogName]) -> TargetResolution:
    """Forme du catalogue d'une saisie, ou la valeur la plus proche.

    Args:
        raw: Cible saisie.
        catalog: Valeurs du catalogue et leurs noms.

    Returns:
        ``value`` si un nom correspond (replié) ; sinon ``suggestion`` : un nom qui commence
        par la saisie ou la contient, à défaut la plus petite distance d'édition, au plus
        ``max(2, ⌈n/3⌉)``.
    """
    query = fold(raw)
    if not query:
        return TargetResolution(value=None, suggestion=None)
    for entry in catalog:
        if any(fold(name) == query for name in entry.names):
            return TargetResolution(value=entry.value, suggestion=None)
    for entry in catalog:
        if any(fold(name).startswith(query) for name in entry.names):
            return TargetResolution(value=None, suggestion=entry.value)
    for entry in catalog:
        if any(query in fold(name) for name in entry.names):
            return TargetResolution(value=None, suggestion=entry.value)
    best: Optional[Tuple[int, str]] = None
    for entry in catalog:
        for name in entry.names:
            distance = _edit_distance(query, fold(name))
            if best is None or distance < best[0]:
                best = (distance, entry.value)
    tolerance = max(2, math.ceil(len(query) / 3))
    if best is not None and best[0] <= tolerance:
        return TargetResolution(value=None, suggestion=best[1])
    return TargetResolution(value=None, suggestion=None)


def trait_catalog_names(traits: Iterable[Mapping[str, str]]) -> List[CatalogName]:
    """Traits du catalogue (deux pôles par axe) : libellé et alias de genre, écrits sous le libellé.

    Args:
        traits: Lignes de ``TraitCatalogService.load_traits`` (``positive``, ``negative``).
    """
    names: List[CatalogName] = []
    for trait in traits:
        for pole in ("positive", "negative"):
            label = (trait.get(pole) or "").strip()
            if label:
                names.append(CatalogName(value=label, names=(label, *gender_aliases(label))))
    return names


def skill_catalog_names(entries: Iterable[Any]) -> List[CatalogName]:
    """Compétences de ``SkillCatalog.csv`` : id Unity ou libellé, écrites sous l'id."""
    return [CatalogName(value=entry.id, names=(entry.id, entry.label)) for entry in entries]


def flag_catalog_names(definitions: Iterable[Mapping[str, Any]]) -> List[CatalogName]:
    """Flags du catalogue qu'une réplique peut poser, désignés par leur id.

    Un renommage touche aussi les flags posés (``consequences.flag``), que le schéma Unity n'accepte
    qu'en majuscules : un flag du GDD (``Flag_lieu_…``) n'est donc pas une cible.
    """
    names: List[CatalogName] = []
    for definition in definitions:
        flag_id = str(definition.get("id") or "").strip()
        if _POSED_FLAG.match(flag_id):
            names.append(CatalogName(value=flag_id, names=(flag_id,)))
    return names


# ---------------------------------------------------------------------------
# Plusieurs documents : aperçu, puis écriture par révision
# ---------------------------------------------------------------------------

RenameScope = Literal["document", "all"]
RenameStatus = Literal["renamed", "conflict", "forbidden", "unchanged", "missing"]


class MechanicTargetNotInCatalogError(ValueError):
    """Cible absente du catalogue du type : rien ne s'écrit (422)."""

    def __init__(self, target: str, suggestion: Optional[str]) -> None:
        """Garde la saisie refusée et la valeur la plus proche du catalogue."""
        super().__init__(f"« {target} » n'est pas au catalogue")
        self.target = target
        self.suggestion = suggestion


class MechanicRenameSourceError(ValueError):
    """Valeur à renommer vide, ou déjà égale à la cible (422)."""


@dataclass(frozen=True)
class DocumentOccurrences:
    """Occurrences d'un document listable par l'utilisateur."""

    document_id: str
    title: str
    revision: int
    writable: bool
    occurrences: List[MechanicOccurrence]


def document_title(document: Mapping[str, Any], document_id: str) -> str:
    """Titre posé sur le document, sinon son id (comme la bibliothèque)."""
    title = document.get("title")
    if isinstance(title, str) and title.strip():
        return title.strip()
    return document_id


def _excluded_id(document_id: Optional[str]) -> Optional[str]:
    """Id du document ouvert, comparé sans casse (Windows : ``Scene.json`` = ``scene.json``)."""
    return document_id.casefold() if document_id else None


class MechanicsRenameService:
    """Liste et renomme une mécanique dans les dialogues de ``Assets/Dialogue``.

    Les droits viennent de ``DocumentPersistenceService`` : un document non listable n'est pas
    lu ; un document listable mais non modifiable est listé et jamais écrit. Le document ouvert
    dans l'éditeur (``exclude_document_id``) n'est jamais écrit ici : le front le renomme dans son
    store, frappes non enregistrées comprises. Les options masquées gardées au journal d'édition de
    chaque document écrit suivent le renommage.
    """

    def __init__(
        self,
        persistence_service: Any,
        base_dir: Path,
        journal_base_dir: Optional[Path] = None,
    ) -> None:
        """Garde l'autorité de persistance et le dossier des dialogues.

        Args:
            persistence_service: ``DocumentPersistenceService``.
            base_dir: Dossier des dialogues (``Assets/Dialogue``).
            journal_base_dir: Dossier des journaux d'édition ; ``None`` : options non renommées.
        """
        self._persistence = persistence_service
        self._base_dir = base_dir
        self._journal_base_dir = journal_base_dir

    def _rename_journal_options(
        self,
        document_id: str,
        kind: MechanicKind,
        source: str,
        target: str,
        current_user: Mapping[str, object],
    ) -> None:
        """Renomme dans les options masquées du journal ; le document, déjà écrit, fait foi.

        Une révision changée entre-temps (journal enregistré par un éditeur ouvert) vaut une relance.
        """
        if self._journal_base_dir is None:
            return
        for attempt in range(2):
            try:
                persisted = self._persistence.read_edit_journal(
                    self._base_dir, self._journal_base_dir, document_id, current_user
                )
                journal, count = rename_in_journal(persisted.journal, kind, source, target)
                if count:
                    self._persistence.write_edit_journal(
                        self._base_dir,
                        self._journal_base_dir,
                        document_id,
                        journal,
                        persisted.revision,
                        current_user,
                    )
                return
            except DialogueRevisionConflictError:
                if attempt:
                    logger.warning("Renommage : options de %s non renommées (journal modifié)", document_id)
            except (ValueError, OSError, DialogueAccessDeniedError, DialogueNotFoundError):
                logger.warning("Renommage : options de %s non renommées", document_id, exc_info=True)
                return

    @staticmethod
    def validate(source: str, raw_target: str, catalog: Sequence[CatalogName]) -> str:
        """Cible canonique ; lève si elle est hors catalogue ou si ``source`` ne change rien.

        Raises:
            MechanicRenameSourceError: ``source`` vide, ou égal à la cible.
            MechanicTargetNotInCatalogError: cible absente du catalogue.
        """
        if not source.strip():
            raise MechanicRenameSourceError("La valeur à renommer est vide.")
        resolution = resolve_target(raw_target, catalog)
        if resolution.value is None:
            raise MechanicTargetNotInCatalogError(raw_target.strip(), resolution.suggestion)
        if source.strip() == resolution.value:
            raise MechanicRenameSourceError("La valeur à renommer est déjà la cible.")
        return resolution.value

    def _document_ids(self, scope: RenameScope, document_id: Optional[str]) -> List[str]:
        """Ids de la portée : le seul ``document_id``, ou tous les dialogues du dossier."""
        if scope == "document":
            return [document_id] if document_id else []
        if not self._base_dir.exists():
            return []
        return sorted(
            path.stem
            for path in self._base_dir.glob("*.json")
            if not path.name.endswith(".layout.json") and not path.name.endswith(".json.json")
        )

    def preview(
        self,
        kind: MechanicKind,
        source: str,
        target: str,
        scope: RenameScope,
        document_id: Optional[str],
        exclude_document_id: Optional[str],
        current_user: Mapping[str, object],
    ) -> List[DocumentOccurrences]:
        """Documents qui portent la mécanique, avec leurs occurrences ; aucune écriture.

        Args:
            kind: Type de mécanique.
            source: Valeur à renommer.
            target: Cible canonique (``validate``).
            scope: ``document`` (seul ``document_id``) ou ``all``.
            document_id: Document de la portée ``document``.
            exclude_document_id: Document ouvert, dont le front calcule les occurrences.
            current_user: Utilisateur courant.

        Returns:
            Un élément par document qui a au moins une occurrence, par id.
        """
        excluded = _excluded_id(exclude_document_id)
        listed: List[DocumentOccurrences] = []
        for doc_id in self._document_ids(scope, document_id):
            if doc_id.casefold() == excluded:
                continue
            path = self._base_dir / f"{doc_id}.json"
            if not path.exists() or not self._persistence.can_list(doc_id, current_user, path):
                continue
            try:
                persisted = self._persistence.read_document(self._base_dir, doc_id, current_user)
            except (ValueError, OSError, PermissionError):
                logger.warning("Renommage : dialogue %s illisible, ignoré", doc_id, exc_info=True)
                continue
            occurrences = find_occurrences(persisted.document, kind, source, target)
            if not occurrences:
                continue
            listed.append(
                DocumentOccurrences(
                    document_id=doc_id,
                    title=document_title(persisted.document, doc_id),
                    revision=persisted.revision,
                    writable=bool(persisted.capabilities.can_edit),
                    occurrences=occurrences,
                )
            )
        return listed

    def apply(
        self,
        kind: MechanicKind,
        source: str,
        target: str,
        revisions: Mapping[str, int],
        exclude_document_id: Optional[str],
        current_user: Mapping[str, object],
    ) -> List[Tuple[str, str, RenameStatus, int, Optional[int]]]:
        """Renomme dans chaque document de l'aperçu, à la révision de l'aperçu.

        Args:
            kind: Type de mécanique.
            source: Valeur à renommer.
            target: Cible canonique.
            revisions: ``{document_id: révision}`` de l'aperçu ; seuls ces documents sont écrits.
            exclude_document_id: Document ouvert, jamais écrit ici.
            current_user: Utilisateur courant.

        Returns:
            ``(document_id, titre, statut, occurrences renommées, nouvelle révision)`` par document.
        """
        excluded = _excluded_id(exclude_document_id)
        results: List[Tuple[str, str, RenameStatus, int, Optional[int]]] = []
        for doc_id in sorted(revisions):
            if doc_id.casefold() == excluded:
                continue
            path = self._base_dir / f"{doc_id}.json"
            if not path.exists() or not self._persistence.can_list(doc_id, current_user, path):
                results.append((doc_id, doc_id, "missing", 0, None))
                continue
            try:
                persisted = self._persistence.read_document(self._base_dir, doc_id, current_user)
            except DialogueAccessDeniedError:
                results.append((doc_id, doc_id, "forbidden", 0, None))
                continue
            except (ValueError, OSError):
                logger.warning("Renommage : dialogue %s illisible, non modifié", doc_id, exc_info=True)
                results.append((doc_id, doc_id, "missing", 0, None))
                continue
            title = document_title(persisted.document, doc_id)
            if not persisted.capabilities.can_edit:
                results.append((doc_id, title, "forbidden", 0, None))
                continue
            if persisted.revision != revisions[doc_id]:
                results.append((doc_id, title, "conflict", 0, persisted.revision))
                continue
            renamed, count = rename_in_document(persisted.document, kind, source, target)
            if count == 0:
                results.append((doc_id, title, "unchanged", 0, persisted.revision))
                continue
            try:
                new_revision = self._persistence.write_document(
                    self._base_dir,
                    doc_id,
                    renamed,
                    persisted.revision,
                    current_user,
                    must_exist=True,
                    version_origin="rename",
                )
            except DialogueRevisionConflictError as exc:
                results.append((doc_id, title, "conflict", 0, exc.revision))
                continue
            except DialogueAccessDeniedError:
                results.append((doc_id, title, "forbidden", 0, None))
                continue
            except DialogueNotFoundError:
                results.append((doc_id, title, "missing", 0, None))
                continue
            logger.info("Renommage %s « %s » → « %s » : %s (%d)", kind, source, target, doc_id, count)
            self._rename_journal_options(doc_id, kind, source, target, current_user)
            results.append((doc_id, title, "renamed", count, new_revision))
        return results
