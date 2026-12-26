"""Service pour générer des dialogues au format Unity JSON."""
import inspect
import logging
import uuid
from contextlib import aclosing
from typing import Any, Callable, Collection, Dict, List, Optional

from models.dialogue_structure.unity_dialogue_node import (
    UnityDialogueChoiceContent,
    UnityDialogueGenerationResponse,
    UnityDialogueNodeContent,
)
from core.llm.answers import UnusableAnswer, UnusableReason
from core.llm.llm_client import ILLMClient
from core.llm.openai.stream_parser import StreamChunk
from services.generation_intention import generation_response_model, record_node_intention
from services.generation_stream import (
    GenerationStreamSink,
    current_generation_sink,
    describe_generation_error,
)
from services.graph_choice_slots import TEST_OUTCOMES
from services.dialogue_path_context import DialoguePathStep, format_path_history_lines
from services.llm_call_provenance import capture_llm_calls, link_nodes_to_calls
from services.document_choice_id_service import stable_choice_id
from services.generated_markup_cleanup import tidy_choice_action_markup
from services.unity_document_format import UNITY_SCHEMA_VERSION
from services.sibling_tasks import sibling_tasks
from services.unity_export_normalizer import normalize_unity_export_document
from services.unity_node_validation_service import validate_enriched_node

logger = logging.getLogger(__name__)

TRUNCATED_ANSWER_MESSAGE = (
    "La réponse du modèle a été coupée : augmentez la longueur maximale dans les Réglages."
)
UNUSABLE_ANSWER_MESSAGE = "La réponse du modèle est inutilisable. Réessayez."


def native_streaming_method(llm_client: Any) -> Optional[Callable[..., Any]]:
    """``generate_variants_streaming`` du client s'il diffuse vraiment, sinon ``None``.

    ``hasattr`` ne suffit pas : un ``MagicMock`` a tous les attributs. Seule une méthode
    asynchrone (générateur ou coroutine) compte.
    """
    streaming = getattr(llm_client, "generate_variants_streaming", None)
    if streaming is None or not callable(streaming):
        return None
    if inspect.isasyncgenfunction(streaming) or inspect.iscoroutinefunction(streaming):
        return streaming
    return None


def generate_stable_node_id() -> str:
    """Retourne un identifiant stable unique pour un nœud (schema v1.2.0)."""
    return f"node-{uuid.uuid4().hex}"


def resolve_generated_display_name(
    content: UnityDialogueGenerationResponse,
    start_id: str,
    *,
    fallback_title: Optional[str] = None,
) -> str:
    """Résout le ``displayName`` FR36 pour un nœud généré.

    Priorité : ``fallback_title`` (ex. label résultat de test) → ``node.displayName``
    (LLM) → ``content.title`` → première ligne de ``line`` → ``start_id``.
    """
    node = content.node
    candidates = (
        (fallback_title or "").strip(),
        (node.displayName or "").strip(),
        (content.title or "").strip(),
    )
    for value in candidates:
        if value:
            return value
    line = (node.line or "").strip()
    if line:
        first_line = line.split("\n", 1)[0].strip()
        if first_line:
            return first_line
    return start_id


def unusable_answer_message(answer: UnusableAnswer) -> str:
    """Phrase pour l'auteur quand le modèle a répondu sans rendre de nœud."""
    return TRUNCATED_ANSWER_MESSAGE if answer.reason is UnusableReason.OUTPUT_LIMIT else UNUSABLE_ANSWER_MESSAGE


def unwritten_outcomes_message(failed_outcomes: List[Dict[str, str]]) -> str:
    """Phrase pour l'auteur : les issues non écrites et la raison de la première.

    Args:
        failed_outcomes: ``failed_outcomes`` de ``generate_nodes_for_choice_with_test``, non vide.
    """
    subject = "Issue non écrite" if len(failed_outcomes) == 1 else "Issues non écrites"
    labels = ", ".join(failed["label"] for failed in failed_outcomes)
    return f"{subject} : {labels}. {failed_outcomes[0]['error']}"


def _test_difficulty(test: str) -> int:
    """DD d'un test ``Attribut+Compétence:DD`` ; 8 s'il est illisible."""
    _attribute, _separator, difficulty = test.partition(":")
    try:
        return int(difficulty)
    except ValueError:
        logger.warning("DD illisible dans le test %s : 8 par défaut", test)
        return 8


def _outcome_contexts(dd: int) -> List[Dict[str, str]]:
    """Ce que le prompt dit de chaque issue d'un test, dans l'ordre où elles s'écrivent."""
    return [
        {
            "name": "critical-failure",
            "label": "Échec critique",
            "description": f"Le joueur a échoué de manière critique (score < {dd} - 5). La réponse doit être très négative avec des conséquences graves.",
        },
        {
            "name": "failure",
            "label": "Échec",
            "description": f"Le joueur a échoué (score >= {dd} - 5 et < {dd}). La réponse doit être négative avec des conséquences modérées.",
        },
        {
            "name": "success",
            "label": "Réussite",
            "description": f"Le joueur a réussi (score >= {dd} et < {dd} + 5). La réponse doit être positive avec des conséquences favorables.",
        },
        {
            "name": "critical-success",
            "label": "Réussite critique",
            "description": f"Le joueur a réussi de manière exceptionnelle (score >= {dd} + 5). La réponse doit être très positive avec des conséquences exceptionnelles.",
        },
    ]


def _node_fields(node: UnityDialogueNodeContent) -> Dict[str, Any]:
    """Champs écrits par le modèle, sans ceux qu'il a laissés vides."""
    # Seul le libellé de l'IA titre la réplique : un repli (titre du dialogue, première phrase,
    # issue du test) répéterait dans la scène ce qui s'y lit déjà.
    written = {
        "title": " ".join((node.displayName or "").split()),
        "speaker": node.speaker,
        "line": node.line,
        "test": node.test,
    }
    fields: Dict[str, Any] = {name: value for name, value in written.items() if value}
    if node.consequences:
        fields["consequences"] = {"flag": node.consequences.flag}
        if node.consequences.description:
            fields["consequences"]["description"] = node.consequences.description
    fields.update(node.model_dump(include={"isLongRest", "startState"}, exclude_none=True))
    return fields


def _choice_fields(choice: UnityDialogueChoiceContent) -> Dict[str, Any]:
    fields: Dict[str, Any] = {"text": tidy_choice_action_markup(choice.text), "targetNode": "END"}
    if choice.test:
        fields["test"] = choice.test
    if choice.traitRequirements:
        fields["traitRequirements"] = [
            requirement.model_dump(mode="json") for requirement in choice.traitRequirements
        ]
    fields.update(
        choice.model_dump(
            include={"allowInfluenceForcing", "influenceThreshold", "influenceDelta", "respectDelta"},
            exclude_none=True,
        )
    )
    return fields


class UnityDialogueGenerationService:
    """Service pour générer des dialogues au format Unity JSON.
    
    Utilise Structured Output pour que l'IA génère uniquement le contenu créatif,
    puis enrichit automatiquement avec les IDs techniques et la navigation.
    """
    
    def __init__(self):
        """Initialise le service."""
        logger.info("UnityDialogueGenerationService initialisé")
    
    async def generate_dialogue_node(
        self,
        llm_client: ILLMClient,
        prompt: str,
        system_prompt_override: Optional[str] = None,
        max_choices: Optional[int] = None
    ) -> UnityDialogueGenerationResponse:
        """Génère un nœud de dialogue via Structured Output.

        Sous un puits de diffusion actif (:func:`services.generation_stream.stream_generation_to`)
        et avec un client qui diffuse, l'appel est diffusé : chaque morceau passe au puits
        (brouillon, trace, coût engagé). Sinon, appel d'un bloc, dont le puits n'apprend que le
        départ. Même validation dans les deux cas.

        Args:
            llm_client: Client LLM pour la génération.
            prompt: Prompt utilisateur pour la génération.
            system_prompt_override: Surcharge du system prompt (optionnel).
            max_choices: Nombre maximum de choix à générer (0-8, ou None pour laisser l'IA décider).

        Returns:
            Réponse contenant les nœuds générés par l'IA (sans IDs techniques).
        """
        logger.info("Génération d'un nœud de dialogue Unity via Structured Output")
        sink = current_generation_sink()
        streaming = native_streaming_method(llm_client) if sink is not None else None
        # Schéma d'aujourd'hui, sauf si la requête a ouvert les notes d'intention (20.23).
        response_model = generation_response_model()

        if sink is not None and streaming is not None:
            result = await self._generate_streamed(
                llm_client, streaming, sink, prompt, system_prompt_override, response_model
            )
        else:
            if sink is not None:
                self._announce_call(sink, llm_client, prompt, system_prompt_override)
            try:
                variants = await llm_client.generate_variants(
                    prompt=prompt,
                    k=1,
                    response_model=response_model,
                    user_system_prompt_override=system_prompt_override
                )
            finally:
                if sink is not None:
                    # Un client qui ne diffuse pas inscrit lui-même chacun de ses appels, coupés compris.
                    sink.end_call(True)
            if not variants or len(variants) == 0:
                raise ValueError("Aucune variante générée par le LLM")
            result = variants[0]

        result = self.normalize_generation_response(
            result,
            max_choices=max_choices,
            model_name=llm_client.model_name,
            response_model=response_model,
        )
        logger.info("Nœud généré avec succès")
        return result

    @staticmethod
    def _announce_call(
        sink: GenerationStreamSink,
        llm_client: ILLMClient,
        prompt: str,
        system_prompt_override: Optional[str],
    ) -> None:
        """Dit au puits que le prompt part, avec les instructions système réellement envoyées."""
        sink.begin_call(
            prompt,
            system_prompt_override or llm_client.system_prompt_template,
            simulated=llm_client.simulated,
        )

    async def _generate_streamed(
        self,
        llm_client: ILLMClient,
        streaming: Callable[..., Any],
        sink: GenerationStreamSink,
        prompt: str,
        system_prompt_override: Optional[str],
        response_model: type[UnityDialogueGenerationResponse] = UnityDialogueGenerationResponse,
    ) -> Any:
        """Appel diffusé : chaque ``StreamChunk`` va au puits, le dernier élément est le résultat.

        Raises:
            LLMProviderError: Le fournisseur n'a pas répondu, ou échoue en cours de flux.
            ValueError: Le flux finit sans résultat.
        """
        self._announce_call(sink, llm_client, prompt, system_prompt_override)
        result: Any = None
        try:
            # Refermé dans cette tâche à toute sortie : le suivi d'usage du client y court.
            async with aclosing(
                streaming(
                    prompt=prompt,
                    k=1,
                    response_model=response_model,
                    user_system_prompt_override=system_prompt_override,
                )
            ) as items:
                async for item in items:
                    if isinstance(item, StreamChunk):
                        sink.feed(item)
                    else:
                        result = item
        except Exception as exc:
            sink.fail_call(exc)
            raise
        finally:
            sink.flush()
        sink.end_call(result is not None)
        if result is None:
            raise ValueError("Aucune variante générée par le LLM")
        return result

    def normalize_generation_response(
        self,
        result: Any,
        max_choices: Optional[int] = None,
        model_name: Optional[str] = None,
        response_model: type[UnityDialogueGenerationResponse] = UnityDialogueGenerationResponse,
    ) -> UnityDialogueGenerationResponse:
        """Valide et normalise une réponse de génération déjà produite.

        Partagée par l'appel d'un bloc et l'appel diffusé :
        mêmes invariants de type et de cardinalité des choix.

        Args:
            result: Réponse brute retournée par le client LLM.
            max_choices: Nombre maximum de choix autorisé.
            model_name: Modèle utilisé, cité dans le journal.
            response_model: Schéma demandé (avec ou sans intention) ; un dict y est validé.

        Returns:
            Réponse Pydantic validée et éventuellement tronquée.

        Raises:
            ValueError: Si la réponse n'est pas un structured output valide (phrase pour l'auteur).
        """
        if isinstance(result, UnusableAnswer):
            logger.error("Réponse inutilisable du modèle %s, %s", model_name, result)
            raise ValueError(unusable_answer_message(result))

        if isinstance(result, dict):
            logger.warning(
                "Le client LLM a retourné un dict, conversion en UnityDialogueGenerationResponse"
            )
            try:
                result = response_model.model_validate(result)
            except Exception as exc:
                logger.error("Réponse hors schéma du modèle %s : %s", model_name, exc)
                raise ValueError(UNUSABLE_ANSWER_MESSAGE) from exc

        if not isinstance(result, UnityDialogueGenerationResponse):
            logger.error("Réponse inattendue du modèle %s (%s) : %.500s", model_name, type(result).__name__, result)
            raise ValueError(UNUSABLE_ANSWER_MESSAGE)

        node = result.node
        if not node.choices and not node.line:
            logger.warning(
                "Le nœud généré n'a ni choices ni line. "
                "Le dialogue se terminera à ce nœud."
            )

        if max_choices is not None:
            if node.choices:
                if max_choices == 0:
                    logger.warning(
                        "max_choices=0 mais le nœud a %s choix. Suppression des choix.",
                        len(node.choices),
                    )
                    node.choices = None
                elif len(node.choices) > max_choices:
                    logger.warning(
                        "Le nœud a %s choix, mais max_choices=%s. Troncature.",
                        len(node.choices),
                        max_choices,
                    )
                    node.choices = node.choices[:max_choices]
            return result

        if node.choices is not None:
            num_choices = len(node.choices)
            if num_choices == 0:
                raise ValueError(
                    "Quand 'Nombre max de choix' est vide (libre), le nœud doit avoir entre "
                    "2 et 8 choix, mais le nœud généré a une liste vide de choix."
                )
            if num_choices == 1:
                raise ValueError(
                    "Quand 'Nombre max de choix' est vide (libre), le nœud doit avoir entre "
                    f"2 et 8 choix, mais le nœud généré a seulement {num_choices} choix."
                )
            if num_choices > 8:
                logger.warning(
                    "max_choices est libre (None) mais le nœud a %s choix (> 8). Troncature à 8 choix.",
                    num_choices,
                )
                node.choices = node.choices[:8]

        return result
    
    async def generate_nodes_for_choice_with_test(
        self,
        llm_client: ILLMClient,
        choice_content: UnityDialogueChoiceContent,
        parent_node_id: str,
        choice_index: int,
        instructions: str,
        parent_speaker: str = "PNJ",
        parent_line: str = "",
        system_prompt_override: Optional[str] = None,
        path_steps: Optional[List[DialoguePathStep]] = None,
        player_choice_label: str = "PJ",
        render_prompt: Optional[Callable[[str, Optional[int]], str]] = None,
        outcomes: Optional[Collection[str]] = None,
        max_choices: Optional[int] = None,
        allow_partial: bool = True,
    ) -> Dict[str, Any]:
        """Génère les nœuds d'issues d'un choix avec attribut test (4 par défaut).

        AC: #1, #3 - Génération de 4 réponses (échec critique, échec, réussite, réussite critique).

        Args:
            llm_client: Client LLM pour la génération.
            choice_content: Contenu du choix avec attribut test.
            parent_node_id: ID du nœud parent.
            choice_index: Index du choix dans le nœud parent.
            instructions: Instructions pour la génération.
            parent_speaker: Speaker du nœud parent.
            parent_line: Ligne de dialogue du nœud parent.
            system_prompt_override: Surcharge du system prompt (optionnel).
            path_steps: Chemin START → nœud parent ; remplace le seul parent immédiat.
            player_choice_label: Nom du PJ dans l'historique.
            render_prompt: Enveloppe le corps dans le prompt complet (contexte GDD, catalogues).
            outcomes: Issues à écrire (``critical-failure``, ``failure``, ``success``,
                ``critical-success``) ; ``None`` = les quatre.
            max_choices: Plafond des réponses de chaque issue (Réglages) ; ``None`` = libre.
            allow_partial: Si False, la première issue en échec arrête les autres.

        Returns:
            Dictionnaire contenant:
            - "nodes": Un nœud enrichi par issue écrite, dans l'ordre critical-failure,
              failure, success, critical-success
            - "connections": Liste avec une connexion contenant les champs test*Node écrits
            - "failed_outcomes": Issues en échec (``outcome``, ``label``, ``error`` lisible)

        Raises:
            Exception: Aucune issue n'a pu être écrite (erreur de la première), ou une issue a
                échoué sans ``allow_partial``.
        """
        if not choice_content.test:
            raise ValueError("Le choix doit avoir un attribut test pour générer 4 nœuds")
        
        logger.info(f"Génération des issues pour choix avec test: {choice_content.test}")
        
        dd = _test_difficulty(choice_content.test)
        result_contexts = [
            context for context in _outcome_contexts(dd) if outcomes is None or context["name"] in outcomes
        ]

        if path_steps:
            history_block = "\n".join(format_path_history_lines(path_steps, player_choice_label))
            choice_header = "Réponse du joueur (choix testé):"
        else:
            history_block = f"Contexte précédent:\n{parent_speaker}: {parent_line}"
            choice_header = "Réponse du joueur:"

        # Générer les 4 nœuds en parallèle (réduit le temps total vs 4 appels séquentiels)
        async def generate_one(
            result_context: Dict[str, str],
        ) -> tuple[str, List[Dict[str, Any]]]:
            enriched_prompt = f"""{history_block}

{choice_header}
{choice_content.text}

Test d'attribut: {choice_content.test} (DD={dd})

Résultat du test: {result_context["label"]}
{result_context["description"]}

Instructions pour la suite:
{instructions}
"""
            prompt = (
                render_prompt(enriched_prompt, max_choices) if render_prompt else enriched_prompt
            )
            # Capture posée dans la tâche de l'issue : chacune retrouve son propre appel.
            with capture_llm_calls() as llm_calls:
                response = await self.generate_dialogue_node(
                    llm_client=llm_client,
                    prompt=prompt,
                    system_prompt_override=system_prompt_override,
                    max_choices=max_choices,
                )
            node_id = generate_stable_node_id()
            enriched = self.enrich_with_ids(
                content=response,
                start_id=node_id,
                display_name_override=result_context["label"],
            )
            for node in enriched:
                validate_enriched_node(
                    node,
                    max_choices=max_choices,
                    choices_mode="free" if max_choices is None else "capped",
                )
            produced_ids = [node["id"] for node in enriched]
            link_nodes_to_calls(produced_ids, llm_calls)
            record_node_intention(produced_ids, response)
            return node_id, enriched

        async def write_or_fail(result_context: Dict[str, str]) -> tuple[str, List[Dict[str, Any]]] | Exception:
            """Issue écrite, ou son erreur : elle ne perd pas les autres, déjà payées."""
            try:
                return await generate_one(result_context)
            except Exception as exc:
                if not allow_partial:
                    raise
                return exc

        async with sibling_tasks() as group:
            tasks = [group.create_task(write_or_fail(rc)) for rc in result_contexts]
        results = [(context, task.result()) for context, task in zip(result_contexts, tasks)]
        failures = [(context, result) for context, result in results if isinstance(result, Exception)]
        written = [(context, result) for context, result in results if not isinstance(result, Exception)]
        for context, error in failures:
            logger.error("Issue %s en échec: %s", context["name"], error, exc_info=error)
        if failures and not written:
            raise failures[0][1]

        generated_nodes = [node for _context, (_node_id, nodes) in written for node in nodes]
        node_ids = {context["name"]: node_id for context, (node_id, _nodes) in written}
        connection = {
            "from": parent_node_id,
            "choice_index": choice_index,
            **{field: node_ids[outcome] for field, outcome in TEST_OUTCOMES if outcome in node_ids},
        }

        logger.info(f"Génération terminée: {len(generated_nodes)} nœud(s) pour choix avec test")
        return {
            "nodes": generated_nodes,
            "connections": [connection],
            "failed_outcomes": [
                {
                    "outcome": context["name"],
                    "label": context["label"],
                    "error": describe_generation_error(error)[0],
                }
                for context, error in failures
            ],
        }
    
    def enrich_with_ids(
        self,
        content: UnityDialogueGenerationResponse,
        start_id: str = "START",
        display_name_override: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Réplique du modèle au format Unity, avec ce que l'application gère seule : ids et navigation.

        Chaque réponse part vers ``END``, une cible provisoire que la suite remplacera. Unity traite
        ``END`` comme la fin de la scène : ce n'est jamais un nœud du document.

        Args:
            content: Réponse de génération contenant un nœud sans ID.
            start_id: ID à utiliser pour le nœud (par défaut "START").
            display_name_override: Libellé forcé (ex. label d'un résultat de test).

        Returns:
            Liste d'un seul nœud.
        """
        node_dict: Dict[str, Any] = {
            "id": start_id,
            "displayName": resolve_generated_display_name(
                content,
                start_id,
                fallback_title=display_name_override,
            ),
            **_node_fields(content.node),
        }
        if content.node.choices:
            node_dict["choices"] = [
                {"choiceId": stable_choice_id(start_id, index), **_choice_fields(choice)}
                for index, choice in enumerate(content.node.choices)
            ]
        # Cette réplique va à l'auteur, pas au jeu : une réponse rendue sans texte lui revient à écrire.
        normalized = normalize_unity_export_document(
            {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [node_dict]},
            keep_author_input=True,
        )
        return normalized["nodes"]

