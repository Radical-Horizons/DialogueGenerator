"""Service pour générer des dialogues au format Unity JSON."""
import inspect
import logging
import uuid
from contextlib import aclosing
from typing import Any, Callable, Collection, Dict, List, Optional

from models.dialogue_structure.unity_dialogue_node import (
    UnityDialogueGenerationResponse,
    UnityDialogueChoiceContent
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
        
        # Extraire DD du test (format: Attribut+Compétence:DD)
        try:
            test_parts = choice_content.test.split(":")
            if len(test_parts) != 2:
                raise ValueError(f"Format de test invalide: {choice_content.test}")
            dd = int(test_parts[1])
        except (ValueError, IndexError):
            logger.warning(f"Impossible d'extraire DD du test {choice_content.test}, utilisation de DD=8 par défaut")
            dd = 8
        
        # Prompts pour chaque résultat
        result_contexts = [
            {
                "name": "critical-failure",
                "label": "Échec critique",
                "description": f"Le joueur a échoué de manière critique (score < {dd} - 5). La réponse doit être très négative avec des conséquences graves.",
                "node_id_suffix": "CRITICAL_FAILURE"
            },
            {
                "name": "failure",
                "label": "Échec",
                "description": f"Le joueur a échoué (score >= {dd} - 5 et < {dd}). La réponse doit être négative avec des conséquences modérées.",
                "node_id_suffix": "FAILURE"
            },
            {
                "name": "success",
                "label": "Réussite",
                "description": f"Le joueur a réussi (score >= {dd} et < {dd} + 5). La réponse doit être positive avec des conséquences favorables.",
                "node_id_suffix": "SUCCESS"
            },
            {
                "name": "critical-success",
                "label": "Réussite critique",
                "description": f"Le joueur a réussi de manière exceptionnelle (score >= {dd} + 5). La réponse doit être très positive avec des conséquences exceptionnelles.",
                "node_id_suffix": "CRITICAL_SUCCESS"
            }
        ]
        
        if outcomes is not None:
            result_contexts = [rc for rc in result_contexts if rc["name"] in outcomes]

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
        generated_nodes: List[Dict[str, Any]] = []
        node_ids: Dict[str, str] = {}
        errors: List[Exception] = []
        failed_outcomes: List[Dict[str, str]] = []
        for result_context, task in zip(result_contexts, tasks):
            result = task.result()
            if isinstance(result, Exception):
                logger.error("Issue %s en échec: %s", result_context["name"], result, exc_info=result)
                errors.append(result)
                failed_outcomes.append(
                    {
                        "outcome": result_context["name"],
                        "label": result_context["label"],
                        "error": describe_generation_error(result)[0],
                    }
                )
            else:
                node_id, enriched = result
                node_ids[result_context["name"]] = node_id
                generated_nodes.extend(enriched)
        if errors and not generated_nodes:
            raise errors[0]

        # Créer la connexion avec les seules issues écrites
        connection = {"from": parent_node_id, "choice_index": choice_index}
        for field_name, outcome in TEST_OUTCOMES:
            if outcome in node_ids:
                connection[field_name] = node_ids[outcome]

        logger.info(f"Génération terminée: {len(generated_nodes)} nœud(s) pour choix avec test")
        return {
            "nodes": generated_nodes,
            "connections": [connection],
            "failed_outcomes": failed_outcomes,
        }
    
    def enrich_with_ids(
        self,
        content: UnityDialogueGenerationResponse,
        start_id: str = "START",
        test_result_node_ids: Optional[Dict[str, str]] = None,
        display_name_override: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Ajoute les IDs techniques et gère la navigation.
        
        Pour le nœud unique :
        1. Génère un ID unique (START par défaut)
        2. Ajoute targetNode: "END" pour chaque choix (champ technique géré par l'application)
        3. Garantit un ``displayName`` (LLM, override, title, line, ou id)
        4. Écrit le libellé de l'IA dans ``title``, sans aucun repli (story 18.7)
        5. Convertit en dict pour UnityJsonRenderer
        
        Note: Les champs techniques (targetNode, nextNode, successNode, etc.) ne sont jamais
        générés par l'IA. Ils sont gérés uniquement par l'application.
        
        IMPORTANT - "END" comme marqueur de fin (pas un vrai nœud) :
        Le nœud "END" est utilisé par défaut comme placeholder temporaire car on génère
        un fragment de dialogue sans savoir ce qui suivra. C'est un artifice temporaire
        pour que le JSON soit valide. Si on génère la suite du dialogue plus tard,
        les targetNode seront mis à jour pour pointer vers les vrais nœuds suivants.
        
        Le nœud "END" peut aussi être la fin définitive si c'est vraiment une scène d'au revoir,
        mais ce n'est pas le problème du logiciel - c'est l'auteur qui décide.
        
        Le nœud "END" est reconnu par Unity comme marqueur de fin spécial. Il n'est PAS créé
        comme nœud explicite dans le JSON car Unity le gère implicitement. Le validateur
        accepte "END" comme référence valide même sans nœud explicite, et l'interface
        d'édition filtre "END" de l'affichage car ce n'est pas un vrai nœud éditable.
        
        Args:
            content: Réponse de génération contenant un nœud sans ID.
            start_id: ID à utiliser pour le nœud (par défaut "START").
            test_result_node_ids: Mapping optionnel des 4 résultats de test.
            display_name_override: Libellé forcé (ex. label d'un résultat de test).
            
        Returns:
            Liste avec un seul dictionnaire représentant le nœud Unity avec ID :
            - [START] (END n'est pas créé car Unity le gère implicitement)
        """
        logger.info("Enrichissement du nœud avec ID technique")
        
        node_content = content.node
        
        # Convertir le nœud en dict
        node_dict: Dict[str, Any] = {
            "id": start_id,
            "displayName": resolve_generated_display_name(
                content,
                start_id,
                fallback_title=display_name_override,
            ),
        }
        # Seul le libellé de l'IA titre la réplique : un repli (titre du dialogue, première phrase,
        # issue du test) répéterait dans la scène ce qui s'y lit déjà.
        ai_title = " ".join((node_content.displayName or "").split())
        if ai_title:
            node_dict["title"] = ai_title
        
        # Ajouter les champs du contenu
        if node_content.speaker:
            node_dict["speaker"] = node_content.speaker
        if node_content.line:
            node_dict["line"] = node_content.line
        if node_content.test:
            node_dict["test"] = node_content.test
        if node_content.consequences:
            node_dict["consequences"] = {
                "flag": node_content.consequences.flag
            }
            if node_content.consequences.description:
                node_dict["consequences"]["description"] = node_content.consequences.description
        if node_content.isLongRest is not None:
            node_dict["isLongRest"] = node_content.isLongRest
        if node_content.startState is not None:
            node_dict["startState"] = node_content.startState
        
        # Gérer les choix
        if node_content.choices:
            choices_list = []
            for choice_index, choice_content in enumerate(node_content.choices):
                choice_dict: Dict[str, Any] = {
                    "choiceId": stable_choice_id(start_id, choice_index),
                    "text": tidy_choice_action_markup(choice_content.text),
                    "targetNode": "END"  # Placeholder temporaire : sera mis à jour si on génère la suite
                }
                
                # Ajouter les champs optionnels du choix (champs créatifs que l'IA peut générer)
                if choice_content.test:
                    choice_dict["test"] = choice_content.test
                    # Si test_result_node_ids est fourni, établir les 4 connexions
                    if test_result_node_ids:
                        choice_dict["testCriticalFailureNode"] = test_result_node_ids.get("critical-failure")
                        choice_dict["testFailureNode"] = test_result_node_ids.get("failure")
                        choice_dict["testSuccessNode"] = test_result_node_ids.get("success")
                        choice_dict["testCriticalSuccessNode"] = test_result_node_ids.get("critical-success")
                if choice_content.traitRequirements:
                    choice_dict["traitRequirements"] = [
                        tr.model_dump(mode="json") for tr in choice_content.traitRequirements
                    ]
                if choice_content.allowInfluenceForcing is not None:
                    choice_dict["allowInfluenceForcing"] = choice_content.allowInfluenceForcing
                if choice_content.influenceThreshold is not None:
                    choice_dict["influenceThreshold"] = choice_content.influenceThreshold
                if choice_content.influenceDelta is not None:
                    choice_dict["influenceDelta"] = choice_content.influenceDelta
                if choice_content.respectDelta is not None:
                    choice_dict["respectDelta"] = choice_content.respectDelta
                
                choices_list.append(choice_dict)
            
            node_dict["choices"] = choices_list
        
        # Note: nextNode, successNode, failureNode, testSuccessNode, testFailureNode
        # sont des champs techniques qui ne doivent pas être générés par l'IA
        # Ils seront gérés par l'application si nécessaire
        
        # Ne pas créer de nœud "END" explicite : Unity gère "END" implicitement comme marqueur de fin.
        # Le validateur accepte "END" comme référence valide même sans nœud explicite.
        # Cela évite d'afficher un nœud "END" éditable dans l'interface, car ce n'est pas un vrai nœud.
        logger.info("Enrichissement terminé: nœud avec ID")
        # Cette réplique va à l'auteur, pas au jeu : une réponse rendue sans texte lui revient à écrire.
        normalized = normalize_unity_export_document(
            {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [node_dict]},
            keep_author_input=True,
        )
        return normalized["nodes"]

