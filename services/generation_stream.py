"""Diffusion d'une génération en cours : brouillon lisible, trace et coût engagé (story 20.11).

Un appel LLM diffusé rend des morceaux de JSON (arguments de l'appel de fonction) et,
quand le modèle en donne un, un résumé de raisonnement. :class:`GenerationStreamSink`
les reçoit (``StreamChunk``), en tire un **brouillon** (titre, réplique, textes des
réponses) et tient le coût engagé, que l'appel aille au bout ou non.

Le puits passe par une ``ContextVar``, comme la provenance : seul
``UnityDialogueGenerationService.generate_dialogue_node`` le lit, l'orchestrateur du
graphe et son aiguillage n'en savent rien.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Callable, Dict, Iterator, List, Optional, Tuple

from pydantic import ValidationError

from core.errors import AuthorFacingError, INTERNAL_ERROR_MESSAGE
from core.llm.answers import UnusableAnswer, UnusableReason
from core.llm.errors import TIMED_OUT_MESSAGE, provider_failure
from core.llm.openai.stream_parser import StreamChunk
from core.llm.usage_recording import interruptible_calls
from services.context_truncator import ContextTruncator
from services.llm_call_provenance import BilledCall, capture_llm_cost
from services.token_estimation_service import count_prompt_tokens_for_model

logger = logging.getLogger(__name__)

FUNCTION_CALL_DELTA = "response.function_call_arguments.delta"
OUTPUT_TEXT_DELTA = "response.output_text.delta"
REASONING_SUMMARY_DELTA = "response.reasoning_summary_text.delta"
REASONING_SUMMARY_DONE = "response.reasoning_summary_text.done"
RESPONSE_COMPLETED = "response.completed"
RESPONSE_INCOMPLETE = "response.incomplete"

TRUNCATED_ANSWER_MESSAGE = (
    "La réponse du modèle a été coupée : augmenter la longueur maximale dans les Réglages."
)
TRUNCATED_FIXED_LENGTH_MESSAGE = (
    "La réponse du modèle a été coupée avant la fin. Réessayer ou changer de modèle dans les Réglages."
)
UNUSABLE_ANSWER_MESSAGE = "La réponse du modèle est inutilisable. Réessayer."
EMPTY_ANSWER_MESSAGE = "Le modèle n'a rien rendu. Réessayer."

DEFAULT_DRAFT_INTERVAL_SECONDS = 0.15
"""Écart minimal entre deux brouillons publiés : chaque brouillon relit tout le JSON reçu."""

PublishFn = Callable[[Dict[str, Any]], None]


# ---------------------------------------------------------------------------
# JSON partiel → brouillon
# ---------------------------------------------------------------------------


class _Missing:
    """Valeur absente : le préfixe s'arrête avant qu'elle commence."""


_MISSING = _Missing()


class _Truncated(Exception):
    """Fin du préfixe atteinte ; ``value`` est ce qui a pu être lu de la valeur en cours."""

    def __init__(self, value: Any) -> None:
        super().__init__("préfixe JSON tronqué")
        self.value = value


_SCALAR_END = frozenset(",}] \t\r\n")
_LITERALS = {"true": True, "false": False, "null": None}
_INCOMPLETE_UNICODE_ESCAPE = re.compile(r"\\u[0-9a-fA-F]{0,3}$")


def _skip_ws(text: str, index: int) -> int:
    """Index du premier caractère non blanc à partir de ``index``."""
    while index < len(text) and text[index] in " \t\r\n":
        index += 1
    return index


def _decode_partial_string(raw: str) -> str:
    """Décode le corps d'une chaîne coupée, sans l'échappement inachevé de la fin."""
    trailing = len(raw) - len(raw.rstrip("\\"))
    if trailing % 2 == 1:
        raw = raw[:-1]
    else:
        match = _INCOMPLETE_UNICODE_ESCAPE.search(raw)
        if match:
            backslashes = len(raw[: match.start()]) - len(raw[: match.start()].rstrip("\\"))
            if backslashes % 2 == 0:
                raw = raw[: match.start()]
    try:
        decoded = json.loads(f'"{raw}"', strict=False)
    except ValueError:
        return ""
    # Moitié haute d'une paire de substitution dont la moitié basse n'est pas arrivée.
    if decoded and "\ud800" <= decoded[-1] <= "\udbff":
        decoded = decoded[:-1]
    return decoded


def _parse_string(text: str, index: int) -> Tuple[str, int]:
    """Chaîne JSON commençant après le guillemet ouvrant ``index - 1``."""
    start = index
    while index < len(text):
        char = text[index]
        if char == "\\":
            index += 2
            continue
        if char == '"':
            return json.loads(text[start - 1 : index + 1], strict=False), index + 1
        index += 1
    raise _Truncated(_decode_partial_string(text[start:]))


def _parse_scalar(text: str, index: int) -> Tuple[Any, int]:
    """Nombre ou littéral ; coupé en fin de préfixe, il est écarté (il pourrait continuer)."""
    end = index
    while end < len(text) and text[end] not in _SCALAR_END:
        end += 1
    if end >= len(text):
        raise _Truncated(_MISSING)
    token = text[index:end]
    if token in _LITERALS:
        return _LITERALS[token], end
    try:
        return json.loads(token), end
    except ValueError as exc:
        raise ValueError(f"Valeur JSON invalide à la position {index}") from exc


def _parse_value(text: str, index: int) -> Tuple[Any, int]:
    """Valeur JSON à ``index`` ; lève :class:`_Truncated` si le préfixe s'arrête dedans."""
    index = _skip_ws(text, index)
    if index >= len(text):
        raise _Truncated(_MISSING)
    char = text[index]
    if char == "{":
        return _parse_object(text, index + 1)
    if char == "[":
        return _parse_array(text, index + 1)
    if char == '"':
        return _parse_string(text, index + 1)
    return _parse_scalar(text, index)


def _parse_object(text: str, index: int) -> Tuple[Dict[str, Any], int]:
    """Objet JSON commençant après ``{`` ; une clé coupée est ignorée."""
    result: Dict[str, Any] = {}
    while True:
        index = _skip_ws(text, index)
        if index >= len(text):
            raise _Truncated(result)
        char = text[index]
        if char == "}":
            return result, index + 1
        if char == ",":
            index += 1
            continue
        if char != '"':
            raise ValueError(f"Clé attendue à la position {index}")
        try:
            key, index = _parse_string(text, index + 1)
        except _Truncated:
            raise _Truncated(result) from None
        index = _skip_ws(text, index)
        if index >= len(text):
            raise _Truncated(result)
        if text[index] != ":":
            raise ValueError(f"« : » attendu à la position {index}")
        try:
            value, index = _parse_value(text, index + 1)
        except _Truncated as truncated:
            if truncated.value is not _MISSING:
                result[key] = truncated.value
            raise _Truncated(result) from None
        result[key] = value


def _parse_array(text: str, index: int) -> Tuple[List[Any], int]:
    """Tableau JSON commençant après ``[``."""
    result: List[Any] = []
    while True:
        index = _skip_ws(text, index)
        if index >= len(text):
            raise _Truncated(result)
        char = text[index]
        if char == "]":
            return result, index + 1
        if char == ",":
            index += 1
            continue
        try:
            value, index = _parse_value(text, index)
        except _Truncated as truncated:
            if truncated.value is not _MISSING:
                result.append(truncated.value)
            raise _Truncated(result) from None
        result.append(value)


def parse_partial_json(prefix: str) -> Any:
    """Lit le début d'un document JSON, en refermant ce qui est resté ouvert.

    Une chaîne coupée garde ce qui est arrivé (sans un échappement inachevé), un nombre
    ou un littéral coupé est écarté, une clé sans valeur aussi.

    Args:
        prefix: Début du document JSON reçu.

    Returns:
        La valeur lue (``None`` si rien n'est encore lisible).

    Raises:
        ValueError: Le préfixe n'est pas le début d'un JSON valide.
    """
    try:
        value, _end = _parse_value(prefix, 0)
    except _Truncated as truncated:
        return None if truncated.value is _MISSING else truncated.value
    return value


def empty_draft() -> Dict[str, Any]:
    """Brouillon vide (rien de lisible n'est encore arrivé)."""
    return {"title": "", "line": "", "choices": []}


def extract_partial_node(prefix: str) -> Dict[str, Any]:
    """Brouillon lisible d'un nœud en cours d'écriture, tiré du JSON partiel.

    Le JSON est celui de ``UnityDialogueGenerationResponse`` : ``title`` est le libellé
    de la réplique (``node.displayName``, qui devient le titre du nœud), ``line`` la
    réplique et ``choices`` le texte de chaque réponse, dans l'ordre.

    Args:
        prefix: Arguments de l'appel de fonction reçus jusqu'ici.

    Returns:
        ``{"title": str, "line": str, "choices": [str]}``, vide si rien n'est lisible.
    """
    try:
        parsed = parse_partial_json(prefix or "")
    except ValueError:
        logger.debug("Brouillon illisible : préfixe JSON invalide (%d caractères)", len(prefix or ""))
        return empty_draft()
    if not isinstance(parsed, dict):
        return empty_draft()
    node = parsed.get("node")
    if not isinstance(node, dict):
        return empty_draft()
    choices: List[str] = []
    raw_choices = node.get("choices")
    if isinstance(raw_choices, list):
        for choice in raw_choices:
            if isinstance(choice, dict):
                text = choice.get("text")
                choices.append(text if isinstance(text, str) else "")
    title = node.get("displayName")
    line = node.get("line")
    return {
        "title": title if isinstance(title, str) else "",
        "line": line if isinstance(line, str) else "",
        "choices": choices,
    }


# ---------------------------------------------------------------------------
# Puits
# ---------------------------------------------------------------------------


class GenerationStreamSink:
    """Reçoit les morceaux d'un appel diffusé et en publie brouillon, trace et coût engagé.

    Coût engagé = tokens du prompt envoyé + tokens reçus (JSON et trace), au prix du
    modèle. Un client factice (``simulated``) n'engage rien.

    Args:
        model_name: Modèle facturé (prix de ``LLMPricingService``).
        publish: Reçoit chaque événement ``sent`` / ``draft`` / ``trace`` (``None`` : rien n'est publié).
        stopped_by_author: Dit si l'auteur a demandé l'arrêt (sinon : panne, délai, arrêt du serveur).
        pricing_service: Service de prix (``calculate_cost``) ; absent = coût 0.
        draft_interval_seconds: Écart minimal entre deux brouillons publiés.
        clock: Horloge monotone (tests).
    """

    def __init__(
        self,
        *,
        model_name: str,
        publish: Optional[PublishFn] = None,
        stopped_by_author: Callable[[], bool] = lambda: False,
        pricing_service: Optional[Any] = None,
        draft_interval_seconds: float = DEFAULT_DRAFT_INTERVAL_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.model_name = model_name
        self.stopped_by_author = stopped_by_author
        self._publish = publish
        self._pricing_service = pricing_service
        self._draft_interval = max(0.0, draft_interval_seconds)
        self._clock = clock
        self._truncator = ContextTruncator()
        self.started = False
        self.simulated = False
        self.completed = False
        self.billed_costs: List[BilledCall] = []
        self.prompt_tokens = 0
        self.completion_tokens = 0
        self.json_text = ""
        self._trace_text = ""
        self._trace_part_closed = False
        self._started_at: Optional[float] = None
        self._last_draft_at: Optional[float] = None
        self._published_draft: Optional[Dict[str, Any]] = None
        self._draft_cache: Tuple[int, Dict[str, Any]] = (0, empty_draft())

    # -- lecture -----------------------------------------------------------

    @property
    def draft(self) -> Dict[str, Any]:
        """Dernier état complet du nœud en cours (instantané, pas un delta)."""
        length, cached = self._draft_cache
        if length != len(self.json_text):
            cached = extract_partial_node(self.json_text)
            self._draft_cache = (len(self.json_text), cached)
        return {"title": cached["title"], "line": cached["line"], "choices": list(cached["choices"])}

    @property
    def trace(self) -> Optional[str]:
        """Résumé de raisonnement reçu, ``None`` si le modèle n'en a pas donné."""
        return self._trace_text or None

    @property
    def cost_engaged_usd(self) -> float:
        """Coût des tokens déjà envoyés et reçus, au prix du modèle.

        Appel déjà inscrit par le client : son coût réel, que l'estimation dépasse de
        beaucoup dès que le prompt sort du cache du fournisseur.
        """
        if self.completed and self.billed_costs:
            return sum(call.cost_usd for call in self.billed_costs)
        if not self.started or self.simulated or self._pricing_service is None:
            return 0.0
        try:
            return self._pricing_service.calculate_cost(
                model_name=self.model_name,
                prompt_tokens=self.prompt_tokens,
                completion_tokens=self.completion_tokens,
            )
        except Exception:
            logger.exception("Coût engagé incalculable pour %s", self.model_name)
            return 0.0

    @property
    def received_tokens(self) -> int:
        """Tokens reçus du modèle jusqu'ici (JSON et trace)."""
        return self.completion_tokens

    @property
    def elapsed_ms(self) -> int:
        """Durée depuis l'envoi du prompt."""
        if self._started_at is None:
            return 0
        return int((self._clock() - self._started_at) * 1000)

    # -- écriture ----------------------------------------------------------

    def _count(self, text: str) -> int:
        """Tokens d'un morceau de texte (même comptage que l'estimation)."""
        return count_prompt_tokens_for_model(text, self.model_name, self._truncator)

    def begin_call(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        *,
        simulated: bool = False,
    ) -> None:
        """Le prompt part : ses tokens sont engagés dès maintenant, et l'auteur le voit.

        Le premier morceau peut tarder (raisonnement muet) ou ne jamais venir (modèle qui rend sa
        réponse d'un bloc) : sans cet événement, le coût affiché resterait à 0 jusqu'à la fin.

        Args:
            prompt: Prompt utilisateur envoyé.
            system_prompt: Instructions système envoyées avec lui.
            simulated: Client factice (rien n'est engagé ni inscrit).
        """
        self.started = True
        self.simulated = self.simulated or simulated
        if self._started_at is None:
            self._started_at = self._clock()
        self.prompt_tokens += self._count(prompt or "") + self._count(system_prompt or "")
        self._emit({"type": "sent"})

    def feed(self, chunk: StreamChunk) -> None:
        """Reçoit un morceau du flux et publie ce qui a changé.

        Args:
            chunk: Morceau rendu par ``generate_variants_streaming``.
        """
        if not self.started:
            self.started = True
            self._started_at = self._clock()
        data = chunk.data if isinstance(chunk.data, dict) else {}
        if data.get("simulated") is True:
            self.simulated = True
        event_type = str(chunk.event_type)
        if event_type in (FUNCTION_CALL_DELTA, OUTPUT_TEXT_DELTA):
            delta = data.get("delta") if event_type == FUNCTION_CALL_DELTA else data.get("text")
            if isinstance(delta, str) and delta:
                self.json_text += delta
                self.completion_tokens += self._count(delta)
                self._maybe_publish_draft()
        elif event_type == REASONING_SUMMARY_DELTA:
            delta = data.get("delta")
            if isinstance(delta, str) and delta:
                if self._trace_part_closed and self._trace_text:
                    delta = "\n\n" + delta
                self._trace_part_closed = False
                self._trace_text += delta
                self.completion_tokens += self._count(delta)
                self._emit({"type": "trace", "delta": delta})
        elif event_type == REASONING_SUMMARY_DONE:
            self._trace_part_closed = True
        elif event_type == RESPONSE_COMPLETED and data.get("response"):
            # Sans objet ``response``, le client n'inscrit pas l'usage : l'appel reste à compter.
            self.completed = True
        elif event_type == RESPONSE_INCOMPLETE and getattr(data.get("response"), "usage", None):
            # Réponse coupée par l'API : le client inscrit son usage réel s'il est donné.
            self.completed = True

    def end_call(self, answered: bool) -> None:
        """Le flux est allé au bout ; s'il a rendu une réponse, même inutilisable, le client l'a inscrite.

        Args:
            answered: Le flux a rendu une réponse.
        """
        if answered:
            self.completed = True

    def fail_call(self, error: BaseException) -> None:
        """L'appel a échoué : décide s'il reste un usage à estimer.

        Refusé par le fournisseur, il n'a rien coûté ; inscrit par le client, il est déjà
        compté. Dans tous les autres cas, le prompt est parti et l'estimation reste due.

        Args:
            error: Erreur levée par le client.
        """
        failure = provider_failure(error)
        if failure is None:
            return
        if failure.refused:
            self.prompt_tokens = 0
        if failure.refused or failure.recorded:
            self.completed = True

    def flush(self) -> None:
        """Publie le dernier brouillon s'il n'a pas encore été publié."""
        self._publish_draft_if_changed()

    def _maybe_publish_draft(self) -> None:
        """Publie le brouillon si l'intervalle minimal est écoulé."""
        now = self._clock()
        if self._last_draft_at is not None and now - self._last_draft_at < self._draft_interval:
            return
        self._publish_draft_if_changed()

    def _publish_draft_if_changed(self) -> None:
        """Publie le brouillon s'il diffère du dernier publié (jamais un brouillon vide)."""
        draft = self.draft
        if draft == self._published_draft or draft == empty_draft():
            return
        self._published_draft = draft
        self._last_draft_at = self._clock()
        self._emit({"type": "draft", "draft": draft})

    def _emit(self, payload: Dict[str, Any]) -> None:
        """Ajoute coût engagé et tokens reçus, puis publie ; un échec ne coupe pas le flux."""
        if self._publish is None:
            return
        payload["cost_engaged_usd"] = self.cost_engaged_usd
        payload["received_tokens"] = self.received_tokens
        try:
            self._publish(payload)
        except Exception:
            logger.exception("Publication d'un événement %s impossible", payload.get("type"))


_current_sink: ContextVar[Optional[GenerationStreamSink]] = ContextVar(
    "generation_stream_sink", default=None
)


@contextmanager
def stream_generation_to(sink: GenerationStreamSink) -> Iterator[GenerationStreamSink]:
    """Active le puits pour les appels LLM faits dans ce contexte.

    Args:
        sink: Puits qui recevra les morceaux du flux.

    Yields:
        Le même puits.
    """
    token = _current_sink.set(sink)
    try:
        with capture_llm_cost() as sink.billed_costs, interruptible_calls(sink.stopped_by_author) as interruption:
            try:
                yield sink
            except asyncio.CancelledError:
                # Appel en échec ou client sans diffusion : aucun morceau n'a dit au puits qu'il est compté.
                sink.completed = sink.completed or interruption.recorded
                raise
    finally:
        _current_sink.reset(token)


def current_generation_sink() -> Optional[GenerationStreamSink]:
    """Puits actif, ou ``None`` hors d'une génération diffusée."""
    return _current_sink.get()


def describe_generation_error(exc: BaseException) -> Tuple[str, str]:
    """(message pour l'auteur, code d'événement) d'une génération en échec.

    Args:
        exc: Erreur remontée de la génération.
    """
    failure = provider_failure(exc)
    if failure is not None:
        return str(failure), failure.event_code
    if isinstance(exc, AuthorFacingError):
        return str(exc.detail), str(exc.code).lower()
    if isinstance(exc, (asyncio.TimeoutError, TimeoutError)):
        return TIMED_OUT_MESSAGE, "timeout"
    # Les ``ValueError`` de nos services s'adressent à l'auteur. Celles du décodage et de Pydantic
    # héritent du même type mais citent des données internes.
    technical = (UnicodeError, json.JSONDecodeError, ValidationError)
    if isinstance(exc, ValueError) and not isinstance(exc, technical) and str(exc):
        return str(exc), "validation"
    # Le détail d'une erreur imprévue reste dans le journal serveur.
    return INTERNAL_ERROR_MESSAGE, "internal"


def unusable_answer_message(answer: object, *, length_is_a_setting: bool = True) -> str:
    """Phrase pour l'auteur quand le modèle a répondu sans rien rendre d'utilisable.

    Args:
        answer: Ce que le client a rendu à la place de la réponse demandée ; son détail reste au journal.
        length_is_a_setting: L'appel suit la longueur maximale des Réglages ; sinon, conseiller de
            l'augmenter ne changerait rien.
    """
    if not isinstance(answer, UnusableAnswer) or answer.reason is not UnusableReason.OUTPUT_LIMIT:
        return UNUSABLE_ANSWER_MESSAGE
    return TRUNCATED_ANSWER_MESSAGE if length_is_a_setting else TRUNCATED_FIXED_LENGTH_MESSAGE


def interrupted_usage_estimate(sink: GenerationStreamSink) -> Optional[Tuple[int, int]]:
    """Tokens (prompt, réponse) à inscrire pour un appel coupé avant sa fin.

    Rien (``None``) si l'appel n'est pas parti, s'il est factice, si le fournisseur l'a
    refusé, ou si le client a inscrit lui-même son usage (réponse complète ou tronquée).
    """
    if not sink.started or sink.simulated or sink.completed:
        return None
    return sink.prompt_tokens, sink.completion_tokens


SERVER_STOPPED_MESSAGE = "Génération interrompue par l'arrêt du serveur"


def record_interrupted_usage(
    sink: Optional[GenerationStreamSink],
    usage_service: Optional[Any],
    *,
    request_id: str,
    endpoint: str,
    error_message: str,
) -> Optional[str]:
    """Inscrit au journal d'usage (``success=False``) un appel interrompu ou en erreur.

    Le client réel n'inscrit rien quand le flux est coupé : sans cette ligne, le coût
    engagé n'entrerait pas au budget.

    Args:
        sink: Puits de la génération.
        usage_service: Service de suivi d'usage (``track_usage``).
        request_id: Requête ou job de la génération.
        endpoint: Libellé d'usage.
        error_message: Raison de l'interruption.

    Returns:
        ``call_id`` de la ligne inscrite, ou ``None`` s'il n'y avait rien à inscrire.
    """
    if sink is None or usage_service is None:
        return None
    estimate = interrupted_usage_estimate(sink)
    if estimate is None:
        return None
    prompt_tokens, completion_tokens = estimate
    try:
        call_id = usage_service.track_usage(
            request_id=request_id,
            model_name=sink.model_name,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            duration_ms=sink.elapsed_ms,
            success=False,
            endpoint=endpoint,
            error_message=error_message,
            response=sink.json_text or None,
            interrupted=sink.stopped_by_author(),
        )
    except Exception:
        logger.exception("Usage de la génération interrompue %s non inscrit", request_id)
        return None
    return call_id if isinstance(call_id, str) else None
