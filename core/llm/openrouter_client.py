"""Client OpenRouter : Chat Completions compatibles OpenAI, par le SDK OpenAI."""
from __future__ import annotations

import os
from typing import Any, Dict, Optional

from openai import AsyncOpenAI

from core.llm.chat_tools_client import ChatToolsClient
from core.llm.tracking_format import STRUCTURED_TOOL_NAME

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"


class OpenRouterClient(ChatToolsClient):
    """Client LLM pour les modèles servis par OpenRouter."""

    default_model = "aion-labs/aion-2.0"
    tool_choice = {"type": "function", "function": {"name": STRUCTURED_TOOL_NAME}}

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
            api_key: Clé OpenRouter (sinon ``OPENROUTER_API_KEY``).
            config: Réglages du modèle.
            usage_service: Suivi d'usage.
            request_id: Requête, pour le suivi.
            endpoint: Libellé d'usage.

        Raises:
            ValueError: Clé absente.
        """
        api_key = (api_key or os.getenv("OPENROUTER_API_KEY") or "").strip()
        if not api_key:
            raise ValueError("OPENROUTER_API_KEY manquante. Impossible d'utiliser un modèle OpenRouter.")
        identity = {
            "HTTP-Referer": os.getenv("OPENROUTER_HTTP_REFERER"),
            "X-Title": os.getenv("OPENROUTER_APP_TITLE"),
        }
        sdk_client = AsyncOpenAI(
            api_key=api_key,
            base_url=OPENROUTER_BASE_URL,
            default_headers={name: value for name, value in identity.items() if value},
            # Relances et délai global : ``call_provider``, seule couche.
            max_retries=0,
        )
        super().__init__(sdk_client, config, usage_service, request_id, endpoint)

    async def _complete(self, params: Dict[str, Any]) -> Any:
        """Un appel Chat Completions."""
        return await self.client.chat.completions.create(**params)

    async def close(self) -> None:
        """Ferme la connexion HTTP du SDK ; celui de Mistral ferme la sienne seul."""
        await self.client.close()
