"""Service de gestion des tokens et troncature de contexte."""
import hashlib
import json
import logging
import os
import re
import threading
import time
from collections import OrderedDict
from pathlib import Path
from typing import Any, Optional, Sequence, Tuple, Union

import tiktoken

logger = logging.getLogger(__name__)

ENCODING_NAME = "cl100k_base"
# Le fichier porte le nom que tiktoken lui cherche (empreinte SHA-1 de son adresse). Sans lui, tiktoken
# le télécharge au premier compte et le range dans le dossier temporaire, que ``PrivateTmp`` vide à
# chaque redémarrage du service. Posé ici, seul module qui charge un encodage : le serveur, les scripts
# et les tests passent tous par lui.
BUNDLED_ENCODINGS_DIR = Path(__file__).resolve().parent / "tiktoken_encodings"
os.environ.setdefault("TIKTOKEN_CACHE_DIR", str(BUNDLED_ENCODINGS_DIR))

# Un encodage illisible se redemande, mais pas à chaque texte compté : sans fichier local, chaque
# essai est un téléchargement.
_ENCODING_RETRY_SECONDS = 60.0
_next_encoding_attempt = 0.0

_CHARS_PER_TOKEN = 4

_TOKEN_COUNT_CACHE_MAX = 4096
# Sous cette longueur, encoder prend quelques microsecondes, et une réponse diffusée, comptée
# morceau par morceau, chasserait les fiches du cache.
_TOKEN_COUNT_CACHE_MIN_CHARS = 200
# Le tokenizer lui-même est dans la clé, pas son ``id`` : retenu par le cache, il ne peut pas céder son
# identité à un autre. Le texte n'y est que par son empreinte, une fiche entière pèse trop.
_TOKEN_COUNT_CACHE: "OrderedDict[Tuple[Any, bytes], int]" = OrderedDict()
_TOKEN_COUNT_CACHE_LOCK = threading.Lock()


def clear_token_count_cache() -> None:
    """Vide le cache des comptes de tokens (utilitaire de test)."""
    with _TOKEN_COUNT_CACHE_LOCK:
        _TOKEN_COUNT_CACHE.clear()


def _encoded_length(tokenizer: Any, text: str) -> int:
    """Nombre de tokens de ``text``, encodé une seule fois tant qu'il reste dans le cache.

    Args:
        tokenizer: Tokenizer qui compte.
        text: Texte à compter.

    Returns:
        ``len(tokenizer.encode(text))``.
    """
    if len(text) < _TOKEN_COUNT_CACHE_MIN_CHARS:
        return len(tokenizer.encode(text))
    key = (tokenizer, hashlib.sha256(text.encode("utf-8", "surrogatepass")).digest())
    with _TOKEN_COUNT_CACHE_LOCK:
        count = _TOKEN_COUNT_CACHE.get(key)
        if count is not None:
            _TOKEN_COUNT_CACHE.move_to_end(key)
            return count
    count = len(tokenizer.encode(text))
    with _TOKEN_COUNT_CACHE_LOCK:
        _TOKEN_COUNT_CACHE[key] = count
        while len(_TOKEN_COUNT_CACHE) > _TOKEN_COUNT_CACHE_MAX:
            _TOKEN_COUNT_CACHE.popitem(last=False)
    return count


def _load_encoding() -> Optional[tiktoken.Encoding]:
    """Encodage partagé par le processus, ou ``None`` tant qu'il est illisible (tiktoken le garde en mémoire)."""
    global _next_encoding_attempt
    if time.monotonic() < _next_encoding_attempt:
        return None
    try:
        return tiktoken.get_encoding(ENCODING_NAME)
    except Exception as exc:
        _next_encoding_attempt = time.monotonic() + _ENCODING_RETRY_SECONDS
        logger.warning("Encodage %s illisible, tokens estimés à la longueur : %s", ENCODING_NAME, exc)
        return None


class ContextTruncator:
    """Gère le comptage de tokens et la troncature de contexte.
    
    Compte avec tiktoken ; tant que l'encodage est illisible, estime à quatre caractères par token.
    """
    
    def __init__(self, tokenizer: Optional[Any] = None) -> None:
        """Initialise le tronqueur avec un tokenizer optionnel.
        
        Args:
            tokenizer: Tokenizer qui compte (l'encodage partagé par défaut).
        """
        self._tokenizer = tokenizer

    @property
    def tokenizer(self) -> Optional[Any]:
        """Tokenizer qui compte, redemandé à chaque lecture : un échec passé ne dégrade pas l'instance."""
        return self._tokenizer if self._tokenizer is not None else _load_encoding()
    
    def estimate_tokens(self, text: str) -> int:
        """Estimation rapide du nombre de tokens sans appeler tiktoken.
        
        Utilisé dans les boucles (par élément) pour éviter N encodages coûteux.
        Approximation typique : ~4 caractères par token (cl100k_base).
        
        Args:
            text: Texte à estimer.
            
        Returns:
            Estimation du nombre de tokens.
        """
        if not text:
            return 0
        return max(1, len(text) // _CHARS_PER_TOKEN)

    def count_tokens(self, text: Union[str, Any]) -> int:
        """Compte le nombre de tokens dans un texte.
        
        Args:
            text: Texte à analyser.
            
        Returns:
            Nombre de tokens, estimé à la longueur du texte si l'encodage est illisible.
        """
        if not isinstance(text, str):
            if isinstance(text, (dict, list)):
                text = json.dumps(text, ensure_ascii=False)
            else:
                text = str(text)
        tokenizer = self.tokenizer
        if tokenizer is None:
            return self.estimate_tokens(text)
        return _encoded_length(tokenizer, text)
    
    def truncate_context(self, context: str, max_tokens: int) -> str:
        """Tronque un contexte pour respecter une limite de tokens.
        
        Args:
            context: Contexte à tronquer.
            max_tokens: Nombre maximum de tokens autorisés.
            
        Returns:
            Contexte tronqué avec indicateur si nécessaire.
        """
        tokens = self.count_tokens(context)
        
        if tokens <= max_tokens:
            return context
        
        logger.warning(f"ContextTruncator: Limite de tokens ({max_tokens}) atteinte. Troncature du contexte ({tokens} tokens).")
        
        tokenizer = self.tokenizer
        if tokenizer is None:
            kept = context[: max_tokens * _CHARS_PER_TOKEN]
        else:
            kept = tokenizer.decode(tokenizer.encode(context)[:max_tokens])
        return kept + "\n... (contexte tronqué)"


_GDD_CATEGORY_MARKERS: tuple[str, ...] = (
    "--- LOCATIONS ---",
    "--- ITEMS ---",
    "--- SPECIES ---",
    "--- COMMUNITIES ---",
    "--- QUESTS ---",
    "--- NARRATIVE_STRUCTURES ---",
    "--- CHAPTERS ---",
    "--- SCENES ---",
)


def _extract_gdd_entity_block(section_text: str, entity_name: str, entity_names: Sequence[str]) -> str:
    """Extrait le bloc texte d'une fiche GDD (marqueur ``--- Nom ---``)."""
    start_marker = f"--- {entity_name} ---"
    start_idx = section_text.find(start_marker)
    if start_idx < 0:
        return ""
    end_idx = len(section_text)
    search_from = start_idx + len(start_marker)
    for other in entity_names:
        if other == entity_name:
            continue
        marker = f"\n--- {other} ---"
        pos = section_text.find(marker, search_from)
        if pos >= 0:
            end_idx = min(end_idx, pos)
    for cat_marker in _GDD_CATEGORY_MARKERS:
        pos = section_text.find(f"\n{cat_marker}", search_from)
        if pos >= 0:
            end_idx = min(end_idx, pos)
    return section_text[start_idx:end_idx].strip()


def cap_context_text_preserving_entities(
    text: str,
    max_tokens: int,
    protect_entity_names: Sequence[str],
    *,
    all_entity_names: Optional[Sequence[str]] = None,
) -> Optional[str]:
    """Tronque le contexte GDD en préservant les fiches ``protect_entity_names``.

    Les entités protégées sont conservées intégralement ; le reste est tronqué
    depuis la fin pour respecter ``max_tokens``.

    Args:
        text: Contexte sérialisé (format ``--- … ---``).
        max_tokens: Plafond de tokens.
        protect_entity_names: Noms de fiches à ne jamais couper.
        all_entity_names: Tous les noms de fiches présents (délimitation des blocs).

    Returns:
        Texte tronqué, ou None si la section CHARACTERS est absente.
    """
    if not text or max_tokens <= 0 or not protect_entity_names:
        return None

    truncator = get_shared_truncator()
    if truncator.count_tokens(text) <= max_tokens:
        return text

    char_match = re.search(r"\n--- CHARACTERS ---\n", text)
    if not char_match:
        return None

    prefix = text[: char_match.end()]
    characters_body = text[char_match.end() :]
    names = list(dict.fromkeys(n for n in (all_entity_names or protect_entity_names) if n))

    protected_blocks: list[str] = []
    for name in protect_entity_names:
        block = _extract_gdd_entity_block(characters_body, name, names)
        if block:
            protected_blocks.append(block)

    if not protected_blocks:
        return None

    protected_text = "\n\n".join(protected_blocks)
    assembled = f"{prefix}{protected_text}"
    if truncator.count_tokens(assembled) > max_tokens:
        return truncator.truncate_context(text, max_tokens)

    remainder_budget = max_tokens - truncator.count_tokens(assembled)
    if remainder_budget <= 0:
        return assembled + "\n... (contexte tronqué)"

    other_blocks: list[str] = []
    for name in names:
        if name in protect_entity_names:
            continue
        block = _extract_gdd_entity_block(characters_body, name, names)
        if block:
            other_blocks.append(block)

    categories_tail = ""
    for marker in _GDD_CATEGORY_MARKERS:
        pos = text.find(marker, char_match.end())
        if pos >= 0:
            categories_tail = text[pos:].strip()
            break

    remainder_parts = list(other_blocks)
    if categories_tail:
        remainder_parts.append(categories_tail)
    remainder_text = "\n\n".join(p for p in remainder_parts if p)
    if not remainder_text:
        return assembled

    capped_tail = truncator.truncate_context(remainder_text, remainder_budget)
    return f"{assembled}\n\n{capped_tail}"


_SHARED_TRUNCATOR: Optional["ContextTruncator"] = None


def get_shared_truncator() -> "ContextTruncator":
    """Retourne une instance ``ContextTruncator`` partagée (tokenizer tiktoken réutilisé).

    Évite de recréer un tokenizer à chaque appel des helpers de comptage/troncature
    (chemin chaud estimate-tokens). Le ``ContextTruncator`` est sans état mutable entre
    appels, donc le partage est sûr.

    Returns:
        Instance singleton de ``ContextTruncator``.
    """
    global _SHARED_TRUNCATOR
    if _SHARED_TRUNCATOR is None:
        _SHARED_TRUNCATOR = ContextTruncator()
    return _SHARED_TRUNCATOR


def cap_context_text_to_budget(
    text: Union[str, Any, None],
    max_tokens: int,
    *,
    protect_entity_names: Optional[Sequence[str]] = None,
    all_entity_names: Optional[Sequence[str]] = None,
) -> str:
    """Tronque un texte de contexte sérialisé s'il dépasse ``max_tokens``.

    Politique alignée sur la génération Unity (orchestrateur + endpoints dialogue) :
    comptage via ``ContextTruncator.count_tokens`` puis ``truncate_context`` si besoin.
    Si ``protect_entity_names`` est fourni, les fiches correspondantes sont préservées.

    Args:
        text: Contexte après ``serialize_context_to_text`` (ou équivalent).
        max_tokens: Plafond demandé par la requête (ex. ``max_context_tokens``).
        protect_entity_names: Noms de fiches GDD à ne pas sacrifier à la troncature.
        all_entity_names: Noms de toutes les fiches (délimitation des blocs).

    Returns:
        Texte inchangé si sous le plafond, sinon tronqué avec marqueur de troncature.
    """
    if text is None:
        return ""
    if max_tokens <= 0:
        return "" if not text else (text if isinstance(text, str) else json.dumps(text, ensure_ascii=False))
    if not text:
        return text if isinstance(text, str) else ""
    if not isinstance(text, str):
        text = json.dumps(text, ensure_ascii=False) if isinstance(text, (dict, list)) else str(text)
    truncator = get_shared_truncator()
    if truncator.count_tokens(text) <= max_tokens:
        return text
    if protect_entity_names:
        preserved = cap_context_text_preserving_entities(
            text,
            max_tokens,
            protect_entity_names,
            all_entity_names=all_entity_names,
        )
        if preserved is not None:
            return preserved
    return truncator.truncate_context(text, max_tokens)


def count_literal_tokens(text: str) -> int:
    """Tokens d'un texte, comptés comme le reste du contexte.

    Un jeton spécial écrit dans une consigne ou une fiche (``<|endoftext|>``) est du texte
    ordinaire ; par défaut, tiktoken le refuse par une ``ValueError``.
    """
    truncator = get_shared_truncator()
    tokenizer = truncator.tokenizer
    if tokenizer is None:
        return truncator.estimate_tokens(text)
    return len(tokenizer.encode(text, disallowed_special=()))


def count_tokens_in_prompt_context_element(raw_xml: str) -> int:
    """Compte les tokens du contenu interne de la balise ``<context>`` du prompt.

    Utilisé pour aligner ``context_tokens`` (API estimate) sur ce que le LLM reçoit réellement
    dans la section contexte du XML assemblé par ``PromptEngine``.

    Une fiche qui a une section « Contexte » en imbrique une seconde : le contenu va jusqu'à la
    dernière balise fermante.

    Args:
        raw_xml: Document XML du prompt (ex. ``BuiltPrompt.raw_prompt``).

    Returns:
        Nombre de tokens (``ContextTruncator``) du fragment interne à ``<context>``, ou 0 si absent.
    """
    if not raw_xml:
        return 0
    match = re.search(r"<context(?:\s[^>]*)?>([\s\S]*)</context>", raw_xml)
    if not match:
        return 0
    inner = match.group(1).strip()
    if not inner:
        return 0
    return get_shared_truncator().count_tokens(inner)
