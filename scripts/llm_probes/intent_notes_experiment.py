"""Expérience appariée des notes d'intention (story 20.23, R23).

Question : demander au modèle une intention (« ce que la réplique cherche à faire ») AVANT
la réplique dégrade-t-il la réplique ? 20 suites de vraies scènes sont régénérées deux fois,
avec et sans ``intent_notes``, la requête étant identique par ailleurs ; un juge
(``gpt-6.2-sol`` par défaut) note les deux sorties à l'aveugle (étiquettes X/Y tirées au sort,
intention retirée, prompt complet du candidat fourni), puis rejoue l'appel en ordre inversé.

Règle de décision : activer ``intent_notes_default`` si et seulement si
``moyenne avec intention ≥ moyenne sans intention − 0,3``.

Deux modes :

- ``--dry-run`` (défaut) : liste les 20 cibles et estime le coût en $ par ``estimate-cost`` ;
  **aucun** appel LLM. API injoignable ⇒ message et sortie 1.
- ``--run --max-usd N`` : appels **réels et facturés** (générations par l'API, juge en
  processus). Le plafond est vérifié **avant** chaque appel sur le coût cumulé ; dépassement ⇒
  arrêt et rapport partiel. Une estimation à blanc au-dessus du plafond ⇒ rien n'est lancé.

Les générations passent par ``/api/v1/unity-dialogues/graph/generate-node`` **sans**
``dialogue_id`` : rien n'annote les scènes de l'auteur, rien n'est écrit dans un document.
La requête de scène approxime ``buildSceneGeneration`` (front) : PNJ = locuteur du parent s'il
est dans la fiche, sinon le premier ; PJ de la fiche ; fiches liées ; lieu ; brief ; tons.
L'approximation vaut pour les deux bras (comparaison appariée) et le rapport la mentionne.

Usage (depuis la racine du dépôt, API du worktree sur un port à part) :
    node scripts/getPythonPath.js scripts/llm_probes/intent_notes_experiment.py --dry-run \
        --api-base http://127.0.0.1:4310
    node scripts/getPythonPath.js scripts/llm_probes/intent_notes_experiment.py --run \
        --max-usd 5 --api-base http://127.0.0.1:4310

Authentification : ``--token`` (ou ``DG_API_TOKEN``), sinon ``--username`` avec le mot de passe
dans ``DG_API_PASSWORD`` ; rien pour une API lancée avec ``DISABLE_AUTH=true``.
"""
from __future__ import annotations

import argparse
import asyncio
import copy
import json
import os
import random
import re
import statistics
import sys
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Optional, Protocol, Sequence, Tuple

from pydantic import BaseModel, Field

REPO_ROOT = Path(__file__).resolve().parents[2]

DEFAULT_SEED = 2023
TARGET_COUNT = 20
PER_SCENE_MAX = 4
REVIEW_PAIRS = 5
JUDGE_MODEL = "gpt-6.2-sol"
DECISION_MARGIN = 0.3
DEFAULT_MAX_USD = 5.0
#: Taux appliqué par ``estimate-cost`` (``api/routers/graph_cost.py``) pour passer de $ en €.
USD_TO_EUR_RATE = 0.92
#: Sortie estimée d'un jugement (deux notes et une justification courte).
JUDGE_COMPLETION_TOKENS = 900
#: Caractères par token pour estimer le prompt du juge (français, prudent).
CHARS_PER_TOKEN = 3.2
#: Consigne d'une suite sans consigne de l'auteur (miroir de ``GRAPH_DEFAULT_REPLY_INSTRUCTION``, front).
DEFAULT_REPLY_INSTRUCTION = "Ecris la réponse du PNJ à ce que dit le PJ"
CATEGORIES_WITH_MODE = ("characters", "locations", "items", "species", "communities")
CATEGORIES_WITHOUT_MODE = ("dialogues_examples", "narrative_structures", "chapters", "scenes")
TEST_OUTCOME_KEYS = ("testCriticalFailureNode", "testFailureNode", "testSuccessNode", "testCriticalSuccessNode")
SCENE_CONTEXT_BUDGETS = (10000, 20000, 80000, 150000)
GRAPH_PREFIX = "/api/v1/unity-dialogues/graph"
#: Préfixes des documents qui ne sont pas des scènes d'auteur (fixtures e2e).
DEFAULT_EXCLUDED_PREFIXES = ("e2e-",)
#: Documents hors modèle écartés d'office : import Notion hors modèle, exemple de format.
DEFAULT_EXCLUDED_IDS = ("voknir_latelier_du_cartographe", "Dialogue_Unity")

BIAS_NOTE = (
    "Biais connu : le juge est le même modèle que celui qui génère (gpt-6.2-sol) ; il peut "
    "préférer son propre style. L'aveugle (X/Y tirés au sort, ordre inversé) neutralise l'ordre, "
    "pas cette préférence commune aux deux bras."
)
JUDGE_SYSTEM_PROMPT = (
    "Tu es éditeur narratif d'un RPG et tu notes à l'aveugle deux suites candidates, X et Y, "
    "écrites pour la même place d'un dialogue. Tu ne sais pas comment elles ont été produites et "
    "tu ne dois pas le deviner. Note chacune indépendamment de l'autre, de 0 à 10, sans favoriser "
    "une position (X ou Y). Ta justification est en français, en 2 à 4 phrases."
)


def approximation_note(with_sheet: int, total: int) -> str:
    """Limite de la requête de scène, avec le nombre réel de cibles qui avaient une fiche."""
    return (
        "Requête de scène approximée côté script (pas `buildSceneGeneration` du front), identique "
        f"pour les deux bras : la comparaison reste appariée. {with_sheet} cible(s) sur {total} avaient "
        "une fiche de scène (PNJ = locuteur du parent s'il est dans la fiche, sinon le premier ; PJ, "
        "fiches liées, lieu, brief, tons de la fiche) ; les autres ont pris le repli PNJ = locuteur "
        "du parent, sans PJ. Profil d'auteur et réglages de compte non envoyés."
    )


class ApiUnavailable(RuntimeError):
    """L'API ne répond pas (connexion refusée, délai, 5xx au health)."""


class ApiError(RuntimeError):
    """Réponse HTTP en erreur (4xx/5xx) d'une route de l'API."""


class BudgetExceeded(RuntimeError):
    """Le prochain appel ferait dépasser le plafond ``--max-usd``."""


class JudgeVerdict(BaseModel):
    """Sortie structurée du juge : une note par sortie, X puis Y."""

    score_x: float = Field(..., description="Note de la sortie X, de 0 (inutilisable) à 10 (excellente)")
    score_y: float = Field(..., description="Note de la sortie Y, de 0 (inutilisable) à 10 (excellente)")
    reason: str = Field(..., description="Justification en 2 à 4 phrases, en français")


class ExperimentApi(Protocol):
    """Ce que l'expérience demande à l'API (client HTTP réel ou faux client de test)."""

    def health(self) -> None:
        """Lève ``ApiUnavailable`` si l'API ne répond pas."""

    def list_document_ids(self) -> List[str]:
        """Identifiants des dialogues visibles (stem du fichier)."""
        ...

    def get_document(self, document_id: str) -> Dict[str, Any]:
        """Document persisté, fiche de scène comprise sous ``scene``."""
        ...

    def estimate_cost(self, request: Dict[str, Any]) -> Dict[str, Any]:
        """Réponse de ``estimate-cost`` (aucun appel LLM)."""
        ...

    def prompt_preview(self, request: Dict[str, Any]) -> Dict[str, Any]:
        """Réponse de ``prompt-preview`` (aucun appel LLM)."""
        ...

    def generate_node(self, request: Dict[str, Any]) -> Tuple[Dict[str, Any], Optional[str]]:
        """Réponse de ``generate-node`` et identifiant de requête serveur (``X-Request-ID``)."""
        ...

    def usage_cost_usd(self, request_id: str) -> Optional[float]:
        """Coût réel tracé pour cette requête, ``None`` si introuvable."""


JudgeFn = Callable[[str], Awaitable[Tuple[JudgeVerdict, float]]]


@dataclass
class Target:
    """Une réponse déjà reliée, à régénérer comme si elle était vide."""

    document_id: str
    parent_id: str
    choice_index: int
    choice_text: str
    original_node_id: str
    request: Dict[str, Any]
    has_sheet: bool = False
    estimate_usd: float = 0.0
    prompt_tokens: int = 0
    completion_tokens: int = 0

    @property
    def label(self) -> str:
        """Libellé court pour la liste et le rapport."""
        return f"{self.document_id} · {self.parent_id} › réponse {self.choice_index + 1}"


@dataclass
class ArmOutput:
    """Sortie d'un bras : nœud généré, intention éventuelle, coût réel."""

    node: Dict[str, Any]
    intention: Optional[str]
    cost_usd: float


@dataclass
class PairResult:
    """Résultat d'une cible : les deux sorties et leurs notes moyennes sur deux passes."""

    target: Target
    without: ArmOutput
    with_intent: ArmOutput
    score_without: float
    score_with: float
    reasons: List[str] = field(default_factory=list)

    @property
    def difference(self) -> float:
        """Note avec intention moins note sans."""
        return self.score_with - self.score_without


@dataclass
class ExperimentOutcome:
    """Tout ce que le rapport affiche."""

    results: List[PairResult]
    planned: int
    spent_usd: float
    stopped_reason: Optional[str] = None
    targets_with_sheet: int = 0


class Budget:
    """Plafond dur vérifié avant chaque appel sur le coût cumulé."""

    def __init__(self, max_usd: float) -> None:
        """Crée un budget de ``max_usd`` dollars, rien de dépensé."""
        self.max_usd = max_usd
        self.spent_usd = 0.0

    def check(self, next_estimate_usd: float, what: str) -> None:
        """Lève ``BudgetExceeded`` si l'appel suivant ferait dépasser le plafond."""
        if self.spent_usd + next_estimate_usd > self.max_usd:
            raise BudgetExceeded(
                f"{what} : {self.spent_usd:.4f} $ dépensés + ≈ {next_estimate_usd:.4f} $ "
                f"> plafond {self.max_usd:.2f} $"
            )

    def add(self, cost_usd: float) -> None:
        """Ajoute un coût réel au cumul."""
        self.spent_usd += max(0.0, cost_usd)


# --- Choix des cibles et requête de scène -------------------------------------------------


def _nodes_of(document: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Nœuds d'un document persisté (objet ``{nodes}`` ou ancienne liste nue)."""
    nodes = document.get("nodes") if isinstance(document, dict) else document
    return [node for node in nodes or [] if isinstance(node, dict) and isinstance(node.get("id"), str)]


def _is_tested(choice: Dict[str, Any]) -> bool:
    """Une réponse testée (test ou issue) n'a jamais de ``targetNode`` à régénérer."""
    return bool(choice.get("test")) or any(choice.get(key) for key in TEST_OUTCOME_KEYS)


def _references(node: Dict[str, Any]) -> List[Tuple[Optional[int], str]]:
    """Liens sortants d'un nœud : ``(index de réponse ou None, cible)``.

    Réponses (``targetNode`` et issues de test), suite (``nextNode``) et issues d'une barre de test.
    """
    found: List[Tuple[Optional[int], str]] = []
    for index, choice in enumerate(node.get("choices") or []):
        if not isinstance(choice, dict):
            continue
        for key in ("targetNode", *TEST_OUTCOME_KEYS):
            if isinstance(choice.get(key), str):
                found.append((index, choice[key]))
    for key in ("nextNode", *TEST_OUTCOME_KEYS):
        if isinstance(node.get(key), str):
            found.append((None, node[key]))
    return found


def reachable_ids(
    nodes: Sequence[Dict[str, Any]], skip: Optional[Tuple[str, int]] = None
) -> List[str]:
    """Nœuds atteints depuis ``START`` ; ``skip = (parent, index)`` traite cette réponse comme vide."""
    by_id = {node["id"]: node for node in nodes}
    if "START" not in by_id:
        return []
    seen = ["START"]
    queue = ["START"]
    while queue:
        current = queue.pop(0)
        for index, target in _references(by_id[current]):
            if skip == (current, index) or target in seen or target not in by_id:
                continue
            seen.append(target)
            queue.append(target)
    return seen


def eligible_targets(document: Dict[str, Any]) -> List[Tuple[str, int, str]]:
    """Réponses reliées à une réplique écrite qui ne vit que par elles : ``(parent, index, cible)``.

    La cible n'est ni ``START`` ni le parent, et cette réponse est son seul lien entrant (pas de
    renvoi vers une réplique déjà atteinte, pas de carrefour). Le parent est atteint depuis
    ``START``. Écarte les réponses testées, vides, vers ``END`` ou une réplique absente.
    """
    nodes = _nodes_of(document)
    by_id = {node["id"]: node for node in nodes}
    incoming: Dict[str, int] = {}
    for node in nodes:
        for _index, target in _references(node):
            incoming[target] = incoming.get(target, 0) + 1
    reachable = set(reachable_ids(nodes))
    found: List[Tuple[str, int, str]] = []
    for node in nodes:
        if node["id"] not in reachable:
            continue
        for index, choice in enumerate(node.get("choices") or []):
            if not isinstance(choice, dict) or _is_tested(choice):
                continue
            target = choice.get("targetNode")
            text = choice.get("text")
            if not isinstance(target, str) or not isinstance(text, str) or not text.strip():
                continue
            if target in ("START", node["id"]) or incoming.get(target, 0) != 1:
                continue
            written = by_id.get(target)
            if written is None or not str(written.get("line") or "").strip():
                continue
            found.append((node["id"], index, target))
    return found


def _speaker_key(name: str) -> str:
    """Clé de comparaison d'un locuteur (casse et espaces ignorés)."""
    return " ".join(name.split()).casefold()


def _ref_name(ref: Any) -> Optional[str]:
    """Nom d'une référence de fiche (``{entryId, name}``), ``None`` si vide."""
    if isinstance(ref, dict) and isinstance(ref.get("name"), str) and ref["name"].strip():
        return ref["name"].strip()
    return None


def _add_unique(values: List[str], name: str) -> None:
    """Ajoute ``name`` s'il n'y est pas encore."""
    if name not in values:
        values.append(name)


def scene_selections(sheet: Dict[str, Any], npc: Optional[str], pc: Optional[str]) -> Dict[str, Any]:
    """Sélection de contexte d'une fiche de scène (approximation de ``buildSceneGeneration``)."""
    selections: Dict[str, Any] = {f"{c}_{m}": [] for c in CATEGORIES_WITH_MODE for m in ("full", "excerpt")}
    selections.update({c: [] for c in CATEGORIES_WITHOUT_MODE})
    for entry in sheet.get("linkedEntries") or []:
        if not isinstance(entry, dict):
            continue
        category, name = entry.get("category"), entry.get("name")
        if not isinstance(category, str) or not isinstance(name, str) or not name:
            continue
        if category in CATEGORIES_WITH_MODE:
            key = f"{category}_{'excerpt' if entry.get('mode') == 'excerpt' else 'full'}"
        elif category in CATEGORIES_WITHOUT_MODE:
            key = category
        else:
            continue
        _add_unique(selections[key], name)
    npc_names = [name for name in (_ref_name(ref) for ref in sheet.get("npcs") or []) if name]
    for other in npc_names:
        if npc and _speaker_key(other) == _speaker_key(npc):
            continue
        if other not in selections["characters_excerpt"]:
            _add_unique(selections["characters_full"], other)
    if npc:
        selections["characters_excerpt"] = [n for n in selections["characters_excerpt"] if n != npc]
        _add_unique(selections["characters_full"], npc)
    if pc:
        selections["characters_full"] = [n for n in selections["characters_full"] if n != pc]
        _add_unique(selections["characters_excerpt"], pc)
    place = _ref_name(sheet.get("place"))
    if place:
        selections["scene_location"] = {"lieu": place}
        place_ref = sheet.get("place") or {}
        if place_ref.get("entryId") and place not in selections["locations_excerpt"]:
            _add_unique(selections["locations_full"], place)
    selections["scene_protagonists"] = {
        **({"personnage_a": pc} if pc else {}),
        **({"personnage_b": npc} if npc else {}),
    }
    return selections


def _instructions(brief: str) -> str:
    """``composeSceneInstructions(brief, GRAPH_DEFAULT_REPLY_INSTRUCTION)`` ; mentions sans @."""
    cleaned = re.sub(r"@(?=\w)", "", brief or "").strip()
    if not cleaned:
        return DEFAULT_REPLY_INSTRUCTION
    return f"Brief de la scène : {cleaned}\n\n{DEFAULT_REPLY_INSTRUCTION}"


def build_scene_request(
    document: Dict[str, Any], parent_id: str, choice_index: int, original_node_id: str
) -> Dict[str, Any]:
    """Requête ``generate-node`` de la suite d'une réponse, rouverte comme si elle était vide.

    Seuls partent les nœuds encore atteints depuis ``START`` une fois la réponse vidée : la
    réplique qui la suivait et la branche qui n'existait que par elle sortent. La réponse perd
    son ``targetNode`` ; aucun ``dialogue_id`` (rien n'annote la scène) ; ``intent_notes`` est
    posé par le bras.
    """
    all_nodes = _nodes_of(document)
    kept = set(reachable_ids(all_nodes, skip=(parent_id, choice_index))) | {parent_id}
    nodes = [copy.deepcopy(node) for node in all_nodes if node["id"] in kept]
    parent = next(node for node in nodes if node["id"] == parent_id)
    parent["choices"][choice_index].pop("targetNode", None)
    raw_sheet = document.get("scene")
    sheet: Dict[str, Any] = raw_sheet if isinstance(raw_sheet, dict) else {}
    npc_names = [name for name in (_ref_name(ref) for ref in sheet.get("npcs") or []) if name]
    speaker = str(parent.get("speaker") or "").strip()
    npc = next((name for name in npc_names if speaker and _speaker_key(name) == _speaker_key(speaker)), None)
    npc = npc or (npc_names[0] if npc_names else (speaker or None))
    pc = _ref_name(sheet.get("pc"))
    request: Dict[str, Any] = {
        "parent_node_id": parent_id,
        "parent_node_content": parent,
        "user_instructions": _instructions(str(sheet.get("brief") or "")),
        "context_selections": scene_selections(sheet, npc, pc),
        "target_choice_index": choice_index,
        "dialogue_nodes": nodes,
    }
    if npc:
        request["npc_speaker_id"] = npc
    if pc:
        request["player_character_id"] = pc
    tones = [tone for tone in sheet.get("tones") or [] if isinstance(tone, str) and tone.strip()]
    if tones:
        request["narrative_tags"] = tones
    if sheet.get("contextBudget") in SCENE_CONTEXT_BUDGETS:
        request["max_context_tokens"] = sheet["contextBudget"]
    return request


def select_targets(
    documents: Dict[str, Dict[str, Any]],
    seed: int = DEFAULT_SEED,
    count: int = TARGET_COUNT,
    per_scene: int = PER_SCENE_MAX,
) -> List[Target]:
    """Tire ``count`` cibles, ``per_scene`` au plus par scène, à graine fixe.

    Les scènes qui portent une fiche passent avant les autres ; l'ordre ne dépend que de la
    graine et des identifiants (le listing de l'API peut changer d'ordre).
    """
    rng = random.Random(seed)
    with_sheet = sorted(doc_id for doc_id, doc in documents.items() if isinstance(doc.get("scene"), dict))
    without_sheet = sorted(doc_id for doc_id in documents if doc_id not in with_sheet)
    rng.shuffle(with_sheet)
    rng.shuffle(without_sheet)
    targets: List[Target] = []
    for document_id in with_sheet + without_sheet:
        document = documents[document_id]
        candidates = eligible_targets(document)
        for parent_id, index, original in rng.sample(candidates, min(per_scene, len(candidates))):
            if len(targets) >= count:
                return targets
            parent = next(node for node in _nodes_of(document) if node["id"] == parent_id)
            targets.append(
                Target(
                    document_id=document_id,
                    parent_id=parent_id,
                    choice_index=index,
                    choice_text=str(parent["choices"][index].get("text") or ""),
                    original_node_id=original,
                    request=build_scene_request(document, parent_id, index, original),
                    has_sheet=isinstance(document.get("scene"), dict),
                )
            )
    return targets


def arm_request(target: Target, intent_notes: bool, model: Optional[str]) -> Dict[str, Any]:
    """Requête d'un bras : celle de la cible, seul ``intent_notes`` change."""
    request = copy.deepcopy(target.request)
    request["intent_notes"] = intent_notes
    if model:
        request["llm_model_identifier"] = model
    return request


# --- Juge à l'aveugle ---------------------------------------------------------------------


def candidate_view(node: Dict[str, Any]) -> Dict[str, Any]:
    """Ce que le juge voit d'une sortie : locuteur, titre, réplique, réponses ; jamais d'intention ni d'id."""
    choices = []
    for choice in node.get("choices") or []:
        if isinstance(choice, dict):
            choices.append({key: value for key, value in choice.items() if key in ("text", "test")})
    return {
        "speaker": node.get("speaker"),
        "title": node.get("title"),
        "line": node.get("line"),
        "choices": choices,
    }


def judge_prompt(candidate_prompt: str, x_node: Dict[str, Any], y_node: Dict[str, Any]) -> str:
    """Prompt du juge : le prompt reçu par le candidat, puis les sorties X et Y."""
    return (
        "Tu es éditeur narratif d'un RPG. Un modèle a reçu le prompt ci-dessous et a écrit la suite "
        "d'un dialogue ; deux sorties candidates (X et Y) sont proposées pour la même place.\n"
        "Note chacune de 0 à 10, indépendamment l'une de l'autre, selon : continuité avec le "
        "dialogue déjà écrit, fidélité aux fiches et au brief, voix du PNJ, respect des "
        "conventions du prompt (didascalies, PJ, format des réponses), qualité littéraire, "
        "intérêt des réponses proposées au joueur. 5 = correcte mais sans relief ; réserve 9-10 à "
        "une suite qu'un auteur garderait telle quelle.\n\n"
        "=== PROMPT REÇU PAR LE CANDIDAT ===\n"
        f"{candidate_prompt}\n"
        "=== FIN DU PROMPT ===\n\n"
        "=== SORTIE X ===\n"
        f"{json.dumps(candidate_view(x_node), ensure_ascii=False, indent=2)}\n\n"
        "=== SORTIE Y ===\n"
        f"{json.dumps(candidate_view(y_node), ensure_ascii=False, indent=2)}\n"
    )


def _clamp(score: float) -> float:
    """Ramène une note dans [0, 10]."""
    return max(0.0, min(10.0, float(score)))


async def judge_pair(
    judge: JudgeFn,
    budget: Budget,
    estimate_judge_usd: Callable[[str], float],
    candidate_prompt: str,
    without: Dict[str, Any],
    with_intent: Dict[str, Any],
    rng: random.Random,
) -> Tuple[float, float, List[str]]:
    """Deux passes à l'aveugle (ordre tiré au sort, puis inversé) ; notes moyennes ``(sans, avec)``."""
    with_first = rng.random() < 0.5
    orders = [with_first, not with_first]
    scores_without: List[float] = []
    scores_with: List[float] = []
    reasons: List[str] = []
    for with_is_x in orders:
        x_node, y_node = (with_intent, without) if with_is_x else (without, with_intent)
        prompt = judge_prompt(candidate_prompt, x_node, y_node)
        budget.check(estimate_judge_usd(prompt), "jugement")
        verdict, cost = await judge(prompt)
        budget.add(cost)
        score_x, score_y = _clamp(verdict.score_x), _clamp(verdict.score_y)
        scores_with.append(score_x if with_is_x else score_y)
        scores_without.append(score_y if with_is_x else score_x)
        reasons.append(verdict.reason.strip())
    return statistics.fmean(scores_without), statistics.fmean(scores_with), reasons


# --- Déroulé -------------------------------------------------------------------------------


def load_documents(
    api: ExperimentApi,
    exclude: Sequence[str] = (),
    excluded_prefixes: Sequence[str] = DEFAULT_EXCLUDED_PREFIXES,
) -> Dict[str, Dict[str, Any]]:
    """Documents de la bibliothèque, hors ``exclude``, ``DEFAULT_EXCLUDED_IDS`` et fixtures.

    Un document refusé (403, 404, 422) est ignoré avec un message ; l'API injoignable remonte.
    """
    excluded = set(exclude) | set(DEFAULT_EXCLUDED_IDS)
    documents: Dict[str, Dict[str, Any]] = {}
    for document_id in api.list_document_ids():
        if document_id in excluded or document_id.startswith(tuple(excluded_prefixes)):
            continue
        try:
            documents[document_id] = api.get_document(document_id)
        except ApiError as exc:
            print(f"  · {document_id} ignoré : {exc}", file=sys.stderr)
    return documents


def estimate_targets(api: ExperimentApi, targets: Sequence[Target], model: Optional[str]) -> None:
    """Pose l'estimation ``estimate-cost`` de chaque cible (en $, un nœud, sans appel LLM)."""
    for target in targets:
        estimate = api.estimate_cost(arm_request(target, False, model))
        target.estimate_usd = float(estimate.get("estimated_cost_eur") or 0.0) / USD_TO_EUR_RATE
        target.prompt_tokens = int(estimate.get("prompt_tokens") or 0)
        target.completion_tokens = int(estimate.get("completion_tokens") or 0)


def judge_estimate_from_tokens(
    prompt_tokens: int, completion_tokens: int, price: Callable[[int, int], float]
) -> float:
    """Coût d'un jugement estimé à blanc : prompt du candidat + deux sorties en entrée."""
    return price(prompt_tokens + 2 * completion_tokens + 400, JUDGE_COMPLETION_TOKENS)


def planned_cost_usd(targets: Sequence[Target], price: Callable[[int, int], float]) -> Tuple[float, float]:
    """Coût estimé ``(générations, jugements)`` : 2 générations et 2 jugements par cible."""
    generations = sum(2 * target.estimate_usd for target in targets)
    judgements = sum(
        2 * judge_estimate_from_tokens(target.prompt_tokens, target.completion_tokens, price)
        for target in targets
    )
    return generations, judgements


def _generated_node(response: Dict[str, Any]) -> Dict[str, Any]:
    """Nœud renvoyé par ``generate-node`` (``node`` ou premier de ``nodes``)."""
    node = response.get("node")
    if not isinstance(node, dict):
        nodes = response.get("nodes") or []
        node = nodes[0] if nodes and isinstance(nodes[0], dict) else {}
    return node


def _generate_arm(
    api: ExperimentApi, budget: Budget, target: Target, intent_notes: bool, model: Optional[str]
) -> ArmOutput:
    """Un bras : plafond vérifié, appel, coût réel (sinon l'estimation)."""
    budget.check(target.estimate_usd, "génération")
    response, request_id = api.generate_node(arm_request(target, intent_notes, model))
    node = _generated_node(response)
    cost = api.usage_cost_usd(request_id) if request_id else None
    budget.add(cost if cost is not None else target.estimate_usd)
    intention = (response.get("intentions") or {}).get(node.get("id")) if intent_notes else None
    return ArmOutput(node=node, intention=intention, cost_usd=cost if cost is not None else target.estimate_usd)


async def run_experiment(
    api: ExperimentApi,
    judge: JudgeFn,
    targets: Sequence[Target],
    max_usd: float,
    estimate_judge_usd: Callable[[str], float],
    seed: int = DEFAULT_SEED,
    model: Optional[str] = None,
) -> ExperimentOutcome:
    """Génère et juge chaque cible ; s'arrête avant l'appel qui dépasserait ``max_usd``."""
    budget = Budget(max_usd)
    rng = random.Random(seed + 1)
    with_sheet = sum(1 for target in targets if target.has_sheet)
    results: List[PairResult] = []
    stopped: Optional[str] = None
    for target in targets:
        try:
            candidate_prompt = str(api.prompt_preview(arm_request(target, False, model)).get("raw_prompt") or "")
            without = _generate_arm(api, budget, target, False, model)
            with_intent = _generate_arm(api, budget, target, True, model)
            score_without, score_with, reasons = await judge_pair(
                judge, budget, estimate_judge_usd, candidate_prompt, without.node, with_intent.node, rng
            )
        except BudgetExceeded as exc:
            stopped = f"Plafond atteint avant l'appel suivant — {exc}"
            break
        except Exception as exc:  # erreur HTTP, juge, API tombée : garder ce qui est déjà payé
            stopped = f"Arrêt sur erreur à {target.label} — {type(exc).__name__} : {exc}"
            print(f"  ✗ {stopped}", file=sys.stderr)
            break
        results.append(PairResult(target, without, with_intent, score_without, score_with, reasons))
        print(f"  ✓ {target.label} : sans {score_without:.2f} · avec {score_with:.2f}", file=sys.stderr)
    return ExperimentOutcome(
        results=results,
        planned=len(targets),
        spent_usd=budget.spent_usd,
        stopped_reason=stopped,
        targets_with_sheet=with_sheet,
    )


# --- Agrégat, décision, rapport ------------------------------------------------------------


@dataclass
class Aggregate:
    """Moyennes et dispersion des notes appariées."""

    count: int
    mean_without: float
    mean_with: float
    gap: float
    stdev_difference: Optional[float]


def aggregate(results: Sequence[PairResult]) -> Optional[Aggregate]:
    """Moyennes, écart (avec − sans) et écart-type de la différence ; ``None`` sans résultat."""
    if not results:
        return None
    mean_without = statistics.fmean(result.score_without for result in results)
    mean_with = statistics.fmean(result.score_with for result in results)
    differences = [result.difference for result in results]
    return Aggregate(
        count=len(results),
        mean_without=mean_without,
        mean_with=mean_with,
        gap=mean_with - mean_without,
        stdev_difference=statistics.stdev(differences) if len(differences) >= 2 else None,
    )


def decide(mean_with: float, mean_without: float, margin: float = DECISION_MARGIN) -> bool:
    """Règle R23 : activer par défaut ssi ``moyenne avec ≥ moyenne sans − marge``."""
    return mean_with >= mean_without - margin - 1e-9


def _node_text(node: Dict[str, Any]) -> str:
    """Réplique et réponses d'un nœud, pour la relecture de l'auteur."""
    lines = [f"> **{node.get('speaker') or '?'}** — {node.get('line') or ''}"]
    for choice in node.get("choices") or []:
        if isinstance(choice, dict):
            lines.append(f">   - {choice.get('text') or ''}")
    return "\n".join(lines)


def render_report(outcome: ExperimentOutcome, seed: int, max_usd: float, judge_model: str) -> str:
    """Rapport Markdown : décision, moyennes, écart, dispersion, 5 paires, coût, biais."""
    stats = aggregate(outcome.results)
    lines = [
        "# Notes d'intention — expérience appariée (story 20.23)",
        "",
        f"- Date : {datetime.now().isoformat(timespec='minutes')}",
        f"- Cibles jugées : {len(outcome.results)} sur {outcome.planned} (graine {seed})",
        f"- Juge : `{judge_model}`, à l'aveugle, deux passes (ordre tiré au sort puis inversé)",
        f"- Coût réel : {outcome.spent_usd:.4f} $ (plafond {max_usd:.2f} $)",
    ]
    if outcome.stopped_reason:
        lines += ["", f"**Rapport partiel.** {outcome.stopped_reason}"]
    lines.append("")
    if stats is None:
        lines += ["Aucune paire jugée : pas de décision.", ""]
    else:
        enable = decide(stats.mean_with, stats.mean_without)
        stdev = f"{stats.stdev_difference:.2f}" if stats.stdev_difference is not None else "n/a"
        lines += [
            "## Résultat",
            "",
            "| Mesure | Valeur |",
            "|---|---|",
            f"| Moyenne sans intention | {stats.mean_without:.2f} / 10 |",
            f"| Moyenne avec intention | {stats.mean_with:.2f} / 10 |",
            f"| Écart (avec − sans) | {stats.gap:+.2f} |",
            f"| Écart-type de la différence | {stdev} |",
            "",
            f"**Décision (règle : avec ≥ sans − {DECISION_MARGIN}) : "
            f"{'activer' if enable else 'ne pas activer'} `intent_notes_default`.**",
            "",
        ]
        if outcome.stopped_reason:
            lines += ["Décision sur un échantillon partiel : à confirmer avant de changer le défaut.", ""]
        lines += ["## Détail par cible", "", "| Cible | Sans | Avec | Différence |", "|---|---|---|---|"]
        for result in outcome.results:
            lines.append(
                f"| {result.target.label} | {result.score_without:.2f} | {result.score_with:.2f} | "
                f"{result.difference:+.2f} |"
            )
        lines.append("")
        review = random.Random(seed + 2).sample(list(outcome.results), min(REVIEW_PAIRS, len(outcome.results)))
        lines += ["## Paires à relire par l'auteur", ""]
        for number, result in enumerate(review, start=1):
            lines += [
                f"### {number}. {result.target.label}",
                "",
                f"Réponse du joueur : « {result.target.choice_text} »",
                "",
                f"**Sans intention** — note {result.score_without:.2f}",
                "",
                _node_text(result.without.node),
                "",
                f"**Avec intention** — note {result.score_with:.2f}",
                "",
                f"*Intention déclarée :* {result.with_intent.intention or '(aucune)'}",
                "",
                _node_text(result.with_intent.node),
                "",
                "Justifications du juge : " + " / ".join(result.reasons),
                "",
            ]
    lines += [
        "## Limites",
        "",
        f"- {BIAS_NOTE}",
        f"- {approximation_note(outcome.targets_with_sheet, outcome.planned)}",
        "",
    ]
    return "\n".join(lines)


def render_targets(targets: Sequence[Target], generations_usd: float, judgements_usd: float) -> str:
    """Liste des cibles et estimation à blanc."""
    lines = [f"{len(targets)} cibles :"]
    for number, target in enumerate(targets, start=1):
        lines.append(
            f"  {number:2d}. {target.label} — « {target.choice_text[:60]} » "
            f"(≈ {target.prompt_tokens} + {target.completion_tokens} tokens, ≈ {target.estimate_usd:.4f} $)"
        )
    total = generations_usd + judgements_usd
    lines += [
        "",
        f"Estimation : générations ≈ {generations_usd:.2f} $ (2 × {len(targets)}), "
        f"jugements ≈ {judgements_usd:.2f} $ (2 × {len(targets)}), total ≈ {total:.2f} $.",
    ]
    return "\n".join(lines)


# --- Client HTTP et juge réels -------------------------------------------------------------


class HttpExperimentApi:
    """Client HTTP de l'API DialogueGenerator (``httpx``, synchrone)."""

    def __init__(self, base_url: str, token: Optional[str] = None, timeout: float = 600.0) -> None:
        """Prépare le client ; ``token`` = JWT, absent pour une API sans authentification."""
        import httpx

        self._httpx = httpx
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        self._client = httpx.Client(base_url=base_url.rstrip("/"), headers=headers, timeout=timeout)

    def _call(self, method: str, path: str, **kwargs: Any) -> Any:
        """Requête JSON ; connexion impossible ⇒ ``ApiUnavailable``, autre erreur HTTP levée."""
        try:
            response = self._client.request(method, path, **kwargs)
        except (self._httpx.ConnectError, self._httpx.TimeoutException) as exc:
            raise ApiUnavailable(f"API injoignable ({self._client.base_url}) : {exc}") from exc
        if response.is_error:
            raise ApiError(f"{method} {path} : HTTP {response.status_code} — {response.text[:300]}")
        return response

    def login(self, username: str, password: str) -> None:
        """Ouvre une session JWT et la garde pour les appels suivants."""
        body = self._call("POST", "/api/v1/auth/login", json={"username": username, "password": password}).json()
        self._client.headers["Authorization"] = f"Bearer {body['access_token']}"

    def health(self) -> None:
        """Lève ``ApiUnavailable`` si ``/health`` ne répond pas."""
        try:
            self._call("GET", "/health")
        except ApiError as exc:
            raise ApiUnavailable(f"API en erreur sur /health : {exc}") from exc

    def list_document_ids(self) -> List[str]:
        """Stems des dialogues visibles."""
        body = self._call("GET", "/api/v1/unity-dialogues").json()
        return [Path(str(item["filename"])).stem for item in body.get("dialogues", []) if item.get("filename")]

    def get_document(self, document_id: str) -> Dict[str, Any]:
        """Document persisté, fiche de scène sous ``scene``."""
        return self._call("GET", f"/api/v1/documents/{document_id}").json()["document"]

    def estimate_cost(self, request: Dict[str, Any]) -> Dict[str, Any]:
        """``estimate-cost`` : aucun appel LLM."""
        return self._call("POST", f"{GRAPH_PREFIX}/estimate-cost", json=request).json()

    def prompt_preview(self, request: Dict[str, Any]) -> Dict[str, Any]:
        """``prompt-preview`` : aucun appel LLM."""
        return self._call("POST", f"{GRAPH_PREFIX}/prompt-preview", json=request).json()

    def generate_node(self, request: Dict[str, Any]) -> Tuple[Dict[str, Any], Optional[str]]:
        """``generate-node`` : un appel LLM **facturé** par l'API."""
        response = self._call("POST", f"{GRAPH_PREFIX}/generate-node", json=request)
        return response.json(), response.headers.get("X-Request-ID")

    def usage_cost_usd(self, request_id: str) -> Optional[float]:
        """Somme des coûts tracés pour ``request_id`` dans l'historique du jour."""
        try:
            for page in (1, 2, 3):
                body = self._call("GET", "/api/v1/llm-usage/history", params={"page": page, "page_size": 200}).json()
                matching = [r for r in body.get("records", []) if r.get("request_id") == request_id]
                if matching:
                    return float(sum(r.get("estimated_cost") or 0.0 for r in matching))
                if page >= int(body.get("total_pages") or 0):
                    break
        except ApiError:
            return None
        return None


def build_price(model: str) -> Callable[[int, int], float]:
    """Tarif en $ d'un appel de ``model`` (``config/llm_pricing.json``), sans appel."""
    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))
    from services.llm_pricing_service import LLMPricingService

    pricing = LLMPricingService()
    return lambda prompt_tokens, completion_tokens: pricing.calculate_cost(model, prompt_tokens, completion_tokens)


def build_real_judge(model: str) -> JudgeFn:
    """Juge en processus par la fabrique de clients LLM (sortie structurée, coût tracé au budget).

    Refuse de tourner sur ``DummyLLMClient`` (clé absente) : un juge factice fausserait la décision.
    Pas de chaîne de repli : le juge doit rester ``model``.
    """
    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))
    from dotenv import find_dotenv, load_dotenv

    # Un worktree n'a pas de .env : ``find_dotenv`` remonte depuis ce script jusqu'au dépôt principal.
    load_dotenv(find_dotenv(), override=False)
    from api.llm_usage_factory import create_llm_usage_service
    from core.llm.llm_client import DummyLLMClient
    from factories.llm_factory import LLMClientFactory
    from services.configuration_service import ConfigurationService

    config_service = ConfigurationService()
    usage_service = create_llm_usage_service()
    client = LLMClientFactory.create_client(
        model,
        config_service.get_llm_config(),
        config_service.get_available_llm_models(),
        usage_service=usage_service,
        request_id=f"intent-notes-experiment-{uuid.uuid4().hex[:8]}",
        endpoint="intent_notes_experiment",
    )
    if isinstance(client, DummyLLMClient):
        raise RuntimeError(f"Juge {model} indisponible (clé absente) : l'expérience réelle exige la vraie clé.")

    async def judge(prompt: str) -> Tuple[JudgeVerdict, float]:
        """Un jugement : verdict validé et coût réel de l'appel."""
        variants = await client.generate_variants(
            prompt, k=1, response_model=JudgeVerdict, user_system_prompt_override=JUDGE_SYSTEM_PROMPT
        )
        verdict = variants[0]
        if not isinstance(verdict, JudgeVerdict):
            verdict = JudgeVerdict.model_validate(verdict if isinstance(verdict, dict) else json.loads(str(verdict)))
        return verdict, float(getattr(client, "last_call_cost", 0.0) or 0.0)

    return judge


# --- Point d'entrée ------------------------------------------------------------------------


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    """Arguments de la ligne de commande."""
    parser = argparse.ArgumentParser(description="Expérience appariée des notes d'intention (story 20.23).")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="Liste et estimation, aucun appel LLM (défaut).")
    mode.add_argument("--run", action="store_true", help="Appels réels et facturés ; exige --max-usd.")
    parser.add_argument("--max-usd", type=float, default=None, help="Plafond dur du coût cumulé ($).")
    parser.add_argument("--api-base", default="http://127.0.0.1:4243", help="Racine de l'API (port du worktree).")
    parser.add_argument("--token", default=os.environ.get("DG_API_TOKEN"), help="JWT (ou DG_API_TOKEN).")
    parser.add_argument("--username", default=None, help="Connexion ; mot de passe dans DG_API_PASSWORD.")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--count", type=int, default=TARGET_COUNT)
    parser.add_argument("--per-scene", type=int, default=PER_SCENE_MAX)
    parser.add_argument("--model", default=None, help="Modèle des générations (défaut : celui du serveur).")
    parser.add_argument("--judge-model", default=JUDGE_MODEL)
    parser.add_argument("--exclude", action="append", default=[], help="Document à écarter (répétable).")
    parser.add_argument("--report", type=Path, default=None, help="Fichier du rapport (défaut : tmp/…).")
    args = parser.parse_args(argv)
    if args.run and args.max_usd is None:
        parser.error("--run exige --max-usd")
    return args


def main(
    argv: Optional[Sequence[str]] = None,
    api: Optional[ExperimentApi] = None,
    judge: Optional[JudgeFn] = None,
    price: Optional[Callable[[int, int], float]] = None,
) -> int:
    """Exécute l'expérience ; ``api``, ``judge`` et ``price`` injectables pour les tests.

    Returns:
        0 si tout s'est déroulé (rapport partiel compris, écrit même après une erreur en cours de
        route), 1 si l'API est injoignable ou en erreur avant tout appel LLM, ou si le juge ne peut
        pas être créé, 2 si l'estimation à blanc dépasse le plafond (rien n'est lancé).
    """
    args = parse_args(argv)
    if api is None:
        api = HttpExperimentApi(args.api_base, token=args.token)
    try:
        api.health()
        if args.username and isinstance(api, HttpExperimentApi):
            api.login(args.username, os.environ.get("DG_API_PASSWORD", ""))
        documents = load_documents(api, args.exclude)
        targets = select_targets(documents, args.seed, args.count, args.per_scene)
        estimate_targets(api, targets, args.model)
    except ApiUnavailable as exc:
        print(f"{exc}\nLancer l'API du worktree (port à part) ou passer --api-base.", file=sys.stderr)
        return 1
    except ApiError as exc:
        print(f"API en erreur avant tout appel LLM : {exc}", file=sys.stderr)
        return 1
    price = price or build_price(args.judge_model)
    generations_usd, judgements_usd = planned_cost_usd(targets, price)
    print(render_targets(targets, generations_usd, judgements_usd))
    if len(targets) < args.count:
        print(f"Seulement {len(targets)} cibles éligibles sur {args.count} demandées.", file=sys.stderr)
    if not args.run:
        print("\nÀ blanc : aucun appel LLM. Pour lancer : --run --max-usd N.")
        return 0
    if generations_usd + judgements_usd > args.max_usd:
        print(
            f"\nEstimation ≈ {generations_usd + judgements_usd:.2f} $ > plafond {args.max_usd:.2f} $ : "
            "rien n'est lancé.",
            file=sys.stderr,
        )
        return 2
    if judge is None:
        try:
            judge = build_real_judge(args.judge_model)
        except RuntimeError as exc:
            print(f"{exc}", file=sys.stderr)
            return 1

    def estimate_judge_usd(prompt: str) -> float:
        return price(int(len(prompt) / CHARS_PER_TOKEN), JUDGE_COMPLETION_TOKENS)

    outcome = asyncio.run(
        run_experiment(api, judge, targets, args.max_usd, estimate_judge_usd, args.seed, args.model)
    )
    report = render_report(outcome, args.seed, args.max_usd, args.judge_model)
    path = args.report or REPO_ROOT / "tmp" / f"intent_notes_experiment_{datetime.now():%Y%m%d_%H%M}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(report, encoding="utf-8")
    print(f"\n{report}\nRapport écrit : {path}")
    return 0


if __name__ == "__main__":
    # La console Windows (cp1252) ne sait pas écrire « ≈ » ni « › » du résumé : vécu au premier dry-run.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
