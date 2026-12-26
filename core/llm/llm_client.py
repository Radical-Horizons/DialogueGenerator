"""Interface des clients LLM, et client factice."""
import asyncio
import json
import logging
import os
import re
from abc import ABC, abstractmethod
from typing import Any, AsyncIterator, Callable, Dict, List, Optional, Sequence, Tuple, Type, Union
from pydantic import BaseModel, ValidationError

from core.llm.answers import Answer, CallUsage
from core.llm.tool_calling import ToolCall, ToolCallingUnsupportedError, ToolTurn

logger = logging.getLogger(__name__)

class ILLMClient(ABC):
    """Interface des clients LLM : les réglages que l'appelant pose avant l'appel, la demande, et son coût.

    Un client qui diffuse a aussi ``generate_variants_streaming`` : il rend des ``StreamChunk``,
    puis la réponse de chaque variante.
    """

    model_name: str = "unknown"
    """Modèle facturé."""

    system_prompt_template: Optional[str] = None
    """Instructions système quand l'appelant n'en donne pas."""

    max_tokens: Optional[int] = None
    """Plafond de tokens de la réponse ; ``None`` = celui du modèle."""

    reasoning_effort: Optional[str] = None
    """Niveau de raisonnement ; ``None`` = celui du modèle. Sans effet sur un modèle qui ne raisonne pas."""

    reasoning_summary: Optional[str] = None
    """``auto`` demande un résumé du raisonnement. Sans effet sur un modèle qui n'en donne pas."""

    simulated: bool = False
    """Client factice : rien n'est facturé ni inscrit à l'usage."""

    reasoning_trace: Optional[Dict[str, Any]] = None
    """Résumé de raisonnement du dernier appel, s'il en a donné un."""

    last_call_cost: float = 0.0
    """Coût du dernier appel inscrit à l'usage, en dollars, réponse inutilisable comprise."""

    last_usage_prompt_tokens: int = 0
    """Tokens d'entrée du dernier appel inscrit."""

    last_usage_completion_tokens: int = 0
    """Tokens de sortie du dernier appel inscrit."""

    @abstractmethod
    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Answer]:
        """Demande ``k`` variantes d'une réponse.

        Args:
            prompt: Prompt envoyé au modèle.
            k: Nombre de variantes.
            response_model: Schéma demandé, ``None`` pour un texte libre.
            previous_dialogue_context: Messages précédents de la conversation.
            user_system_prompt_override: Remplace ``system_prompt_template``.

        Returns:
            Une réponse par variante. Inutilisable (coupée, refusée, hors schéma), elle est rendue en
            ``UnusableAnswer`` et déjà inscrite à l'usage. La liste est plus courte que ``k`` si le
            fournisseur a cessé de répondre après une variante exploitable.

        Raises:
            LLMProviderError: Le fournisseur n'a rendu aucune réponse exploitable avant de cesser de répondre.
        """

    async def run_tool_turn(
        self,
        *,
        instructions: str,
        input_items: List[Dict[str, Any]],
        tools: List[Dict[str, Any]],
        tool_choice: str = "auto",
        max_output_tokens: Optional[int] = None,
        reasoning_effort: Optional[str] = None,
        service_tier: Optional[str] = None,
        on_received: Optional[Callable[[], object]] = None,
    ) -> ToolTurn:
        """Fait un tour d'une conversation où le modèle peut appeler des outils.

        Contrairement à ``generate_variants``, une réponse inutilisable est levée (``ToolTurnError``) :
        la conversation ne peut pas continuer sans elle.

        Args:
            instructions: Consigne système, identique à chaque tour de la conversation.
            input_items: Conversation complète : messages, items rendus par les tours
                précédents, résultats d'outils (``function_call_output``).
            tools: Définitions de fonctions, identiques à chaque tour.
            tool_choice: ``auto`` ou ``required`` (au moins un appel d'outil par tour).
            max_output_tokens: Plafond de la réponse, raisonnement compris ; ``None`` = client.
            reasoning_effort: Effort de ce tour ; ``None`` = celui du client.
            service_tier: Palier demandé (``fast`` : plus rapide, plus cher) ; ``None`` = standard.
            on_received: Appelé dès que la réponse est là, avant son inscription à l'usage :
                l'appelant y désarme son délai, une réponse payée ne se jette pas.

        Returns:
            Items de sortie, appels demandés, texte et usage du tour.

        Raises:
            ToolCallingUnsupportedError: Le client ne gère pas les outils (défaut).
        """
        raise ToolCallingUnsupportedError(f"{type(self).__name__} ne gère pas les appels d'outils.")

    async def close(self) -> None:
        """Libère la connexion du client ; rien à faire pour un client qui n'en garde pas."""


DUMMY_LLM_DELAY_ENV = "DUMMY_LLM_DELAY_SECONDS"


def _dummy_delay_from_env() -> float:
    """Délai factice lu dans ``DUMMY_LLM_DELAY_SECONDS`` (0 si absent ou invalide).

    Permet de reproduire en local une génération qui dure, sans clé API.
    """
    raw = os.environ.get(DUMMY_LLM_DELAY_ENV, "").strip()
    if not raw:
        return 0.0
    try:
        return max(0.0, float(raw))
    except ValueError:
        logger.warning("%s invalide (%r), délai ignoré.", DUMMY_LLM_DELAY_ENV, raw)
        return 0.0


DUMMY_STREAM_PIECE_CHARS = 12
"""Taille des morceaux de JSON diffusés par ``DummyLLMClient``."""

DUMMY_TRACE_PIECES = (
    "Je relis la scène ",
    "et la dernière réplique, ",
    "puis j'écris la suite (trace factice).",
)
"""Résumé de raisonnement factice, diffusé quand ``reasoning_summary`` vaut ``auto``."""


_REVIEW_LINE = re.compile(r"^\[([^\]]+)\] [^:\n]*: (.+)$", re.MULTILINE)


def _dummy_scene_review(prompt: str) -> Dict[str, Any]:
    """Notes factices de relecture lues dans les lignes repérées du prompt.

    Une note ``quality`` avec un passage lié (si une deuxième ligne existe) et une note
    ``language`` ; chaque extrait est un passage réel (les trois premiers mots de la ligne).
    """
    lines = [(m.group(1), m.group(2).split()) for m in _REVIEW_LINE.finditer(prompt)]
    lines = [(ref, words) for ref, words in lines if words]
    notes: List[Dict[str, Any]] = []
    if lines:
        ref, words = lines[0]
        related = [{"ref": f"[{lines[1][0]}]", "excerpt": " ".join(lines[1][1][:2])}] if len(lines) > 1 else []
        notes.append({
            "ref": f"[{ref}]",
            "kind": "quality",
            "title": "Tournure fréquente (DummyLLMClient)",
            "comment": "Note factice : cette tournure revient ailleurs dans la scène.",
            "excerpt": " ".join(words[:3]),
            "related": related,
        })
    if len(lines) > 1:
        ref, words = lines[-1]
        cleaned = [w.strip(".,;:!?…»«*") for w in words]
        plain = [w for w in cleaned if re.fullmatch(r"[\w'’-]+", w)]
        notes.append({
            "ref": f"[{ref}]",
            "kind": "language",
            "title": "Faute probable (DummyLLMClient)",
            "comment": "Note factice : vérifier l'orthographe de ce passage.",
            "excerpt": plain[-1] if plain else words[0],
            "related": [],
        })
    return {"notes": notes}


DUMMY_TOOL_SCRIPT_ENV = "DUMMY_TOOL_SCRIPT"
"""Fichier JSON des tours d'outils du client factice : ``[[["outil", {arguments}], …], …]``.

``{"containing": ["texte", …]}`` à la place des arguments désigne les passages numérotés du message
qui contiennent ces textes : leur numéro dépend du GDD chargé."""


def passages_containing(message: str, texts: Sequence[str]) -> List[int]:
    """Numéros des passages ``[n] …`` d'un message dont le titre ou le texte contient un de ces textes."""
    found: List[int] = []
    title = ""
    for block in re.split(r"\n(?=\[\d+\] |## )", message):
        if block.startswith("## "):
            title = block
        elif (number := re.match(r"\[(\d+)\] ", block)) and any(text in f"{title}\n{block}" for text in texts):
            found.append(int(number.group(1)))
    return found


def scripted_tool_turn(
    rank: int, calls: Sequence[Tuple[str, Dict[str, Any]]], usage: CallUsage = CallUsage(1000, 100, 1100)
) -> ToolTurn:
    """Tour joué : les items et appels qu'un modèle rendrait, raisonnement compris.

    Args:
        rank: Rang du tour dans la conversation, à partir de 1.
        calls: Outils appelés, avec leurs arguments.
        usage: Tokens annoncés.
    """
    tool_calls = [ToolCall(f"call_{rank}_{place}", name, json.dumps(args)) for place, (name, args) in enumerate(calls)]
    items: List[Dict[str, Any]] = [{"type": "reasoning", "id": f"rs_{rank}", "summary": []}]
    items += [
        {"type": "function_call", "call_id": call.call_id, "name": call.name, "arguments": call.arguments}
        for call in tool_calls
    ]
    return ToolTurn(output_items=items, tool_calls=tool_calls, usage=usage)


def _dummy_tool_script() -> Optional[List[List[Tuple[str, Dict[str, Any]]]]]:
    """Tours du fichier ``DUMMY_TOOL_SCRIPT``, relu à chaque tour ; ``None`` s'il manque ou ne se lit pas."""
    path = os.getenv(DUMMY_TOOL_SCRIPT_ENV, "").strip()
    if not path:
        return None
    try:
        with open(path, encoding="utf-8") as file:
            steps = [[(str(name), dict(arguments)) for name, arguments in step] for step in json.load(file)]
    except (OSError, ValueError, TypeError) as exc:
        logger.warning("Script d'outils factice illisible (%s) : %s", path, exc)
        return None
    return steps or None


class DummyLLMClient(ILLMClient):
    """Client sans réseau : réponses factices, pour le développement sans clé et les tests."""

    simulated = True

    def __init__(self, delay_seconds: Optional[float] = None):
        """Client factice, sans réseau.

        Args:
            delay_seconds: Délai par variante ; ``None`` lit ``DUMMY_LLM_DELAY_SECONDS``.
        """
        self.delay_seconds = _dummy_delay_from_env() if delay_seconds is None else delay_seconds
        logger.info(f"DummyLLMClient initialisé avec un délai de {self.delay_seconds}s par variante.")

    async def run_tool_turn(self, *, input_items: List[Dict[str, Any]], **request: Any) -> ToolTurn:
        """Joue le tour suivant du fichier ``DUMMY_TOOL_SCRIPT``, le dernier répété ; sans script, refuse.

        Le rang se lit dans la conversation : un client neuf par recherche reprend au premier tour.
        """
        steps = _dummy_tool_script()
        if steps is None:
            return await super().run_tool_turn(input_items=input_items, **request)
        done = sum(1 for item in input_items if item.get("type") == "reasoning")
        if self.delay_seconds > 0:
            await asyncio.sleep(self.delay_seconds)
        message = str(input_items[0].get("content", "")) if input_items else ""
        calls = [
            (name, {"passages": passages_containing(message, args["containing"])} if "containing" in args else args)
            for name, args in steps[min(done, len(steps) - 1)]
        ]
        return scripted_tool_turn(done + 1, calls)

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Answer]:
        """Rend ``k`` variantes factices, après le délai réglé pour chacune."""
        logger.info(f"DummyLLMClient (délai={self.delay_seconds}s): Début de la génération de {k} variante(s). response_model: {response_model.__name__ if response_model else 'None'}")
        variants: List[Answer] = []
        for i in range(k):
            if self.delay_seconds > 0:
                await asyncio.sleep(self.delay_seconds)
            variants.append(self._dummy_variant(response_model, i, prompt))
        return variants

    async def generate_variants_streaming(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
        chunk_callback: Optional[Any] = None,
    ) -> AsyncIterator[Any]:
        """Diffuse comme le client OpenAI : trace factice (si demandée), JSON en morceaux, résultat.

        Le délai de la variante est réparti entre les morceaux, pour que diffusion et
        interruption se testent sans clé. Chaque morceau porte ``simulated`` : rien n'est
        facturé.

        Yields:
            ``StreamChunk`` puis la variante (modèle Pydantic, dict ou texte).
        """
        from core.llm.openai.stream_parser import StreamChunk

        for i in range(k):
            variant = self._dummy_variant(response_model, i, prompt)
            if isinstance(variant, BaseModel):
                payload = variant.model_dump_json()
            elif isinstance(variant, dict):
                payload = json.dumps(variant, ensure_ascii=False)
            else:
                payload = str(variant)
            chunks: List[Any] = []
            if self.reasoning_summary == "auto":
                for piece in DUMMY_TRACE_PIECES:
                    chunks.append(
                        StreamChunk(
                            event_type="response.reasoning_summary_text.delta",
                            data={"item_id": f"dummy-reasoning-{i}", "delta": piece, "simulated": True},
                        )
                    )
                chunks.append(
                    StreamChunk(
                        event_type="response.reasoning_summary_text.done",
                        data={"item_id": f"dummy-reasoning-{i}", "text": "".join(DUMMY_TRACE_PIECES), "simulated": True},
                    )
                )
            event_type = (
                "response.function_call_arguments.delta" if response_model else "response.output_text.delta"
            )
            for start in range(0, len(payload), DUMMY_STREAM_PIECE_CHARS):
                piece = payload[start : start + DUMMY_STREAM_PIECE_CHARS]
                data: Dict[str, Any] = {"item_id": f"dummy-call-{i}", "simulated": True}
                data["delta" if response_model else "text"] = piece
                chunks.append(StreamChunk(event_type=event_type, data=data))
            pause = self.delay_seconds / len(chunks) if chunks else 0.0
            for chunk in chunks:
                await asyncio.sleep(pause)
                if chunk_callback is not None:
                    await chunk_callback(chunk)
                yield chunk
            yield variant

    def _dummy_variant(
        self, response_model: Optional[Type[BaseModel]], i: int, prompt: str = ""
    ) -> Union[str, BaseModel, Dict[str, Any]]:
        """Variante factice ``i`` pour ``response_model`` (texte sans modèle) ; ``prompt`` sert aux réponses qui le citent."""
        if not response_model:
            # DummyLLMClient : génération de variante factice (structured output ou texte)
            logger.info(f"DummyLLMClient: Variante {i+1} générée (mode test).")
            return f"Variante {i+1} générée par DummyLLMClient (mode test)"
        dummy_data: Dict[str, Any]
        from models.dialogue_structure.unity_dialogue_node import (
            is_unity_generation_model as _is_unity_generation_model,
        )

        # Cas spécial pour UnityDialogueGenerationResponse
        if response_model.__name__ == "DialogueQualityJudgeStructuredResult":
            from models.dialogue_quality_judge import (
                DialogueQualityCriterionJudgeItem,
            )

            dummy_criteria = [
                DialogueQualityCriterionJudgeItem(
                    criterion_id="narrative_coherence",
                    score=7,
                    comment="Cohérence factice (DummyLLMClient).",
                ),
                DialogueQualityCriterionJudgeItem(
                    criterion_id="characterization",
                    score=7,
                    comment="Caractérisation factice.",
                ),
                DialogueQualityCriterionJudgeItem(
                    criterion_id="agency",
                    score=6,
                    comment="Agentivité factice.",
                ),
                DialogueQualityCriterionJudgeItem(
                    criterion_id="style",
                    score=7,
                    comment="Style factice.",
                ),
            ]
            dummy_data = {
                "overall_score": 7,
                "criteria": [c.model_dump() for c in dummy_criteria],
                "global_comment": "Évaluation simulée (DummyLLMClient, sans clé API).",
                "improvement_suggestions": [],
                "strengths": ["Structure de dialogue lisible (dummy)."],
            }
        elif _is_unity_generation_model(response_model):
            dummy_data = {
                "title": "Dialogue de test généré par DummyLLMClient",
                "node": {
                    "displayName": "Nœud de test DummyLLM",
                    "line": "Texte de test généré par DummyLLMClient pour Unity JSON.",
                    "choices": [
                        {
                            "text": "Choix de test 1"
                        },
                        {
                            "text": "Choix de test 2"
                        }
                    ]
                }
            }
            if "intention" in response_model.model_fields:
                # Note d'intention (story 20.23) : seulement si le schéma la déclare.
                dummy_data["intention"] = (
                    "Intention factice (DummyLLMClient) : prolonger la scène sans appel facturé."
                )
        elif response_model.__name__ == "RewriteSpanLLMResponse":
            # Réécrire une sélection (story 20.13) : trois remplacements factices de la plage.
            dummy_data = {
                "variants": [f"passage réécrit {n} (DummyLLMClient)" for n in range(1, 4)]
            }
        elif response_model.__name__ == "SceneReviewLLMResponse":
            # Relire la scène (story 20.14 lot B) : notes dont l'extrait est un vrai passage du prompt.
            dummy_data = _dummy_scene_review(prompt)
        else:
            # Pour les autres modèles (Interaction, etc.)
            dummy_data = {
                "interaction_id": f"dummy_id_{i+1}",
                "title": f"Dummy Title {i+1}",
            }
            if hasattr(response_model, "model_fields"):
                phase_idx = 1
                while f"phase_{phase_idx}" in response_model.model_fields:
                    field_info = response_model.model_fields[f"phase_{phase_idx}"]
                    field_type_name = str(field_info.annotation)
                    if "DialogueLineElement" in field_type_name:
                        dummy_data[f"phase_{phase_idx}"] = {"element_type": "dialogue_line", "speaker":"DummyPNJ", "text":f"Ligne PNJ phase {phase_idx} var {i+1}"}
                    elif "PlayerChoicesBlockElement" in field_type_name:
                        dummy_data[f"phase_{phase_idx}"] = {"element_type": "player_choices_block", "choices":[{"text":f"Choix {c_idx+1}", "next_interaction_id":f"next_dummy_{i+1}_{phase_idx}_{c_idx+1}"} for c_idx in range(2)]}
                    phase_idx += 1

        try:
            parsed_dummy = response_model.model_validate(dummy_data)
            logger.info(f"DummyLLMClient: Variante structurée {i+1} (simulée) générée pour {response_model.__name__}.")
            return parsed_dummy
        except ValidationError as e_dummy_parse:
            logger.warning(f"DummyLLMClient: Erreur de validation Pydantic factice {response_model.__name__} pour la variante {i+1}: {e_dummy_parse}. Retour d'un dict brut: {dummy_data}")
            return dummy_data
