"""Client Mistral AI : son SDK, son appel et sa façon de rendre un texte."""
from __future__ import annotations

import os
from typing import Any, Dict, Optional

from mistralai import Mistral

from core.llm.chat_tools_client import ChatToolsClient


class MistralClient(ChatToolsClient):
    """Client LLM pour Mistral AI."""

    default_model = "labs-mistral-small-creative"
    tool_choice = "any"

    def __init__(
        self,
        api_key: Optional[str] = None,
        config: Optional[Dict[str, Any]] = None,
        usage_service: Optional[Any] = None,
        request_id: Optional[str] = None,
        endpoint: Optional[str] = None,
    ) -> None:
        """Crée le client du SDK ; réglages et suivi : ``ChatToolsClient``.

        Args:
            api_key: Clé Mistral (sinon ``MISTRAL_API_KEY``).
            config: Réglages du modèle.
            usage_service: Suivi d'usage.
            request_id: Requête, pour le suivi.
            endpoint: Libellé d'usage.

        Raises:
            ValueError: Clé absente.
        """
        api_key = api_key or os.getenv("MISTRAL_API_KEY")
        if not api_key:
            raise ValueError("Clé API Mistral non fournie ou non trouvée dans les variables d'environnement.")
        super().__init__(Mistral(api_key=api_key), config, usage_service, request_id, endpoint)

    async def _complete(self, params: Dict[str, Any]) -> Any:
        """Un appel « chat » du SDK Mistral."""
        return await self.client.chat.complete_async(**params)

    def _text_of(self, message: Any) -> str:
        """Texte d'un message, que Mistral rend d'un bloc ou en morceaux typés."""
        content = message.content or ""
        if isinstance(content, list):
            content = "".join(part.text for part in content if part.type == "text")
        return content.strip()
