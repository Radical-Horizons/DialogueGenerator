"""Schémas Pydantic des conversations IA (sujets enfichables)."""

from __future__ import annotations

from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, field_validator

from services.ai_conversation_subjects import MAX_SHORTCUT_LENGTH, MAX_SHORTCUTS

MAX_MESSAGE_LENGTH = 4000

# Écrans que le front peut annoncer pour une question sur l'outil (``ui_help``) ; leur
# description vient du guide « ecrans », jamais du client (``services/help_guides.py``).
UiHelpScreen = Literal[
    "scene.script",
    "scene.graphe",
    "scene.jouer",
    "accueil",
    "fiches",
    "reglages",
    "profils",
    "usage",
    "administration",
    "aide",
]


class DialogueNodeSubject(BaseModel):
    """Sujet ``dialogue_node`` : le nœud qu'une génération IA a produit."""

    kind: Literal["dialogue_node"] = "dialogue_node"
    dialogue_id: str = Field(..., min_length=1, max_length=205)
    node_id: str = Field(..., min_length=1, max_length=200)

    @field_validator("dialogue_id", "node_id")
    @classmethod
    def _trim(cls, value: str) -> str:
        """Refuse un identifiant composé uniquement d'espaces."""
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Identifiant vide")
        return trimmed


def _question(value: str) -> str:
    """Question sans espaces superflus ; vide refusée."""
    trimmed = " ".join(value.split())
    if not trimmed:
        raise ValueError("La question est vide")
    return trimmed


class GddQuerySubject(BaseModel):
    """Sujet ``gdd_query`` : une question sur le GDD, telle que tapée dans la palette."""

    kind: Literal["gdd_query"] = "gdd_query"
    question: str = Field(..., min_length=1, max_length=MAX_MESSAGE_LENGTH)

    @field_validator("question")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        """Refuse une question vide (espaces seuls)."""
        return _question(value)


class UiHelpSubject(BaseModel):
    """Sujet ``ui_help`` : une question sur l'outil, avec l'écran ouvert et ses raccourcis."""

    kind: Literal["ui_help"] = "ui_help"
    question: str = Field(..., min_length=1, max_length=MAX_MESSAGE_LENGTH)
    screen: UiHelpScreen
    shortcuts: list[Annotated[str, Field(max_length=MAX_SHORTCUT_LENGTH)]] = Field(
        default_factory=list,
        max_length=MAX_SHORTCUTS,
        description="Raccourcis de l'écran ouvert, tels que l'aide clavier les affiche.",
    )

    @field_validator("question")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        """Refuse une question vide (espaces seuls)."""
        return _question(value)


# Union discriminée sur ``kind`` : chaque nouveau sujet y ajoute son modèle.
AIConversationSubject = Annotated[
    Union[DialogueNodeSubject, GddQuerySubject, UiHelpSubject],
    Field(discriminator="kind"),
]


class AIConversationSourceResponse(BaseModel):
    """Source qu'une réponse « Demander » peut citer : fiche du GDD ou section d'un guide."""

    key: str = Field(..., description="Numéro de l'extrait envoyé au modèle.")
    kind: Literal["fiche", "guide"]
    name: str
    category: Optional[str] = Field(default=None, description="Catégorie de la fiche (clé de l'écran Fiches).")
    category_label: Optional[str] = Field(
        default=None, description="Catégorie de la fiche, ou titre du guide d'une section."
    )
    entry_id: Optional[str] = Field(default=None, description="Identifiant de la fiche.")
    guide_id: Optional[str] = None
    section_id: Optional[str] = Field(default=None, description="Ancre de la section dans le guide.")


class AIConversationCreateRequest(BaseModel):
    """Ouverture d'une conversation sur un sujet."""

    subject: AIConversationSubject
    llm_model_identifier: Optional[str] = Field(
        default=None,
        max_length=200,
        description="Modèle à utiliser ; défaut : celui de la génération, sinon le modèle par défaut.",
    )


class AIConversationMessageCreateRequest(BaseModel):
    """Question posée à l'IA."""

    content: str = Field(..., min_length=1, max_length=MAX_MESSAGE_LENGTH)

    @field_validator("content")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        """Refuse une question vide (espaces seuls)."""
        if not value.strip():
            raise ValueError("La question est vide")
        return value


class AIConversationGenerationResponse(BaseModel):
    """Instantané de la génération sur laquelle porte la conversation."""

    output_text: Optional[str] = None
    output_line: Optional[str] = Field(
        default=None,
        description="Réplique écrite par la génération (``node.line`` de la sortie), texte brut.",
    )
    intention: Optional[str] = Field(
        default=None,
        description=(
            "Intention déclarée par le modèle avant d'écrire la réplique (story 20.23), "
            "lue dans la sortie ; absente sans note d'intention."
        ),
    )
    reasoning_summary: Optional[str] = None
    model_name: Optional[str] = None
    generated_at: Optional[str] = None
    request_id: Optional[str] = None
    call_id: Optional[str] = None
    option_rank: Optional[int] = Field(
        default=None, description="Rang de l'option gardée (1 = première), si l'auteur en a gardé une."
    )
    option_count: Optional[int] = Field(
        default=None, description="Nombre d'options de la réplique au moment du choix."
    )
    sources: list[AIConversationSourceResponse] = Field(
        default_factory=list,
        description="Extraits envoyés au modèle (sujets gdd_query et ui_help), numérotés.",
    )
    screen: Optional[str] = Field(default=None, description="Écran ouvert (ui_help).")
    screen_label: Optional[str] = Field(default=None, description="Nom de l'écran ouvert (ui_help).")


class AIConversationMessageResponse(BaseModel):
    """Message d'une conversation."""

    id: str
    position: int
    role: Literal["user", "assistant"]
    content: str
    reasoning_summary: Optional[str] = None
    llm_call_id: Optional[str] = None
    model_name: Optional[str] = None
    cost_usd: Optional[float] = None
    created_at: str
    sources: list[AIConversationSourceResponse] = Field(
        default_factory=list,
        description="Sources citées par la réponse (sa ligne « SOURCES : » retirée du texte).",
    )


class AIConversationResponse(BaseModel):
    """Conversation complète."""

    id: str
    subject: AIConversationSubject
    title: str
    model_name: str
    generation: AIConversationGenerationResponse
    messages: list[AIConversationMessageResponse] = Field(default_factory=list)
    created_at: str
    updated_at: str
    max_messages: int = Field(..., description="Plafond de messages (questions et réponses) de la conversation.")


class AIConversationSummaryResponse(BaseModel):
    """Conversation dans une liste (sans messages)."""

    id: str
    subject: AIConversationSubject
    title: str
    model_name: str
    message_count: int
    created_at: str
    updated_at: str


class AIConversationExchangeResponse(BaseModel):
    """Question persistée et réponse de l'IA."""

    user_message: AIConversationMessageResponse
    assistant_message: AIConversationMessageResponse


class AIConversationEstimateRequest(BaseModel):
    """Question en cours de frappe, comptée dans l'estimation (facultative)."""

    content: str = Field(default="", max_length=MAX_MESSAGE_LENGTH)


class AIConversationPreviewRequest(AIConversationEstimateRequest):
    """Aperçu d'une conversation avant sa création : même sujet que la création."""

    subject: AIConversationSubject
    llm_model_identifier: Optional[str] = Field(default=None, max_length=200)


class AIConversationTurnEstimate(BaseModel):
    """Coût estimé d'un tour, aucun appel LLM ; euros convertis par le serveur."""

    model_name: str
    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float
    estimated_cost_eur: float = Field(..., description="Converti par le serveur : aucun taux dans le front")


class AIConversationPreviewResponse(BaseModel):
    """Trace de la génération et coût du premier tour, sans conversation créée."""

    generation: AIConversationGenerationResponse
    estimate: AIConversationTurnEstimate
    max_messages: int
