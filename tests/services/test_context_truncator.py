"""Tests pour le service ContextTruncator."""
import os
import subprocess
import sys
from pathlib import Path
from typing import Iterator, List

import pytest
import tiktoken

from services import context_truncator
from services.context_truncator import (
    ContextTruncator,
    cap_context_text_to_budget,
    count_tokens_in_prompt_context_element,
)

LONG_TEXT = "La Veilleuse garde le phare du détroit. " * 40


class CountingTokenizer:
    """Tokenizer qui retient ce qu'on lui a fait encoder."""

    def __init__(self, tokens_per_text: int = 7) -> None:
        """Chaque texte vaut ``tokens_per_text`` tokens."""
        self.tokens_per_text = tokens_per_text
        self.encoded: List[str] = []

    def encode(self, text: str) -> List[int]:
        """Note le texte et rend un nombre fixe de tokens."""
        self.encoded.append(text)
        return [0] * self.tokens_per_text


@pytest.fixture(autouse=True)
def empty_token_cache() -> Iterator[None]:
    """Chaque test part d'un cache vide et n'en laisse rien."""
    context_truncator.clear_token_count_cache()
    yield
    context_truncator.clear_token_count_cache()


class TestContextTruncatorEstimateTokens:
    """Tests pour estimate_tokens (estimation rapide sans tiktoken)."""

    def test_estimate_tokens_empty(self):
        """Chaîne vide retourne 0."""
        truncator = ContextTruncator(tokenizer=None)
        assert truncator.estimate_tokens("") == 0

    def test_estimate_tokens_short_text(self):
        """Texte court : au moins 1 token."""
        truncator = ContextTruncator(tokenizer=None)
        assert truncator.estimate_tokens("x") == 1
        assert truncator.estimate_tokens("ab") == 1

    def test_estimate_tokens_approx_four_chars_per_token(self):
        """Approximation ~4 caractères par token."""
        truncator = ContextTruncator(tokenizer=None)
        assert truncator.estimate_tokens("a" * 4) == 1
        assert truncator.estimate_tokens("a" * 8) == 2
        assert truncator.estimate_tokens("hello world") == 2  # 11 // 4


class TestCapContextTextToBudget:
    """Tests pour cap_context_text_to_budget (plafond post-sérialisation)."""

    def test_under_budget_unchanged(self):
        """Texte déjà sous le plafond : inchangé."""
        t = ContextTruncator(tokenizer=None)
        short = "one two three"
        assert cap_context_text_to_budget(short, t.count_tokens(short) + 10) == short

    def test_over_budget_truncates(self):
        """Texte au-delà du plafond : troncature avec marqueur."""
        words = " ".join([f"w{i}" for i in range(200)])
        out = cap_context_text_to_budget(words, 5)
        assert len(out) < len(words)
        assert "tronqué" in out


class TestTokenCountCache:
    """Un même texte n'est encodé qu'une fois : la fiche de scène revient à chaque suite d'un lot."""

    def test_same_text_is_encoded_once_across_instances(self) -> None:
        """Le compte est partagé par tous les tronqueurs d'un même tokenizer."""
        tokenizer = CountingTokenizer()

        counts = [ContextTruncator(tokenizer).count_tokens(LONG_TEXT) for _ in range(3)]

        assert counts == [7, 7, 7]
        assert tokenizer.encoded == [LONG_TEXT]

    def test_each_tokenizer_keeps_its_own_counts(self) -> None:
        """Deux tokenizers ne comptent pas pareil : le compte de l'un ne sert jamais à l'autre."""
        small, large = CountingTokenizer(3), CountingTokenizer(90)

        assert ContextTruncator(small).count_tokens(LONG_TEXT) == 3
        assert ContextTruncator(large).count_tokens(LONG_TEXT) == 90
        assert ContextTruncator(small).count_tokens(LONG_TEXT) == 3

    def test_counts_are_those_of_the_tokenizer(self) -> None:
        """Avec le vrai tokenizer, au premier appel comme aux suivants, demi-caractère UTF-16 compris."""
        encoding = tiktoken.get_encoding("cl100k_base")
        truncator = ContextTruncator()

        for text in ("", "Bref.", LONG_TEXT, LONG_TEXT + "é", LONG_TEXT + "\ud800"):
            expected = len(encoding.encode(text))
            assert [truncator.count_tokens(text), truncator.count_tokens(text)] == [expected, expected]

    def test_cache_is_bounded_and_drops_the_least_recently_used(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """Une API qui tourne des semaines ne garde pas un compte par texte vu."""
        monkeypatch.setattr(context_truncator, "_TOKEN_COUNT_CACHE_MAX", 2)
        tokenizer = CountingTokenizer()
        truncator = ContextTruncator(tokenizer)
        first, second, third = (LONG_TEXT + str(i) for i in range(3))

        for text in (first, second, first, third, first, second):
            truncator.count_tokens(text)

        assert tokenizer.encoded == [first, second, third, second]

    def test_streamed_fragments_never_push_out_a_sheet(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """Une réponse diffusée se compte morceau par morceau : ces textes courts restent hors du cache."""
        monkeypatch.setattr(context_truncator, "_TOKEN_COUNT_CACHE_MAX", 2)
        tokenizer = CountingTokenizer()
        truncator = ContextTruncator(tokenizer)

        truncator.count_tokens(LONG_TEXT)
        for i in range(10):
            truncator.count_tokens(f"mot {i}")
        truncator.count_tokens(LONG_TEXT)

        assert tokenizer.encoded.count(LONG_TEXT) == 1

    def test_refused_text_is_refused_every_time(self) -> None:
        """Un jeton spécial écrit en clair lève la même erreur au second appel."""
        truncator = ContextTruncator()

        for _ in range(2):
            with pytest.raises(ValueError):
                truncator.count_tokens(LONG_TEXT + "<|endoftext|>")


class TestEncodingLivreAvecLApp:
    """Le compte ne dépend ni du réseau, ni du dossier temporaire de la machine."""

    def test_the_bundled_encoding_loads_without_network(self, tmp_path: Path) -> None:
        """Processus neuf, proxy fermé, dossier temporaire vide : le compte est celui de tiktoken."""
        env = {k: v for k, v in os.environ.items() if k not in ("TIKTOKEN_CACHE_DIR", "DATA_GYM_CACHE_DIR")}
        env |= {
            name: "http://127.0.0.1:9" for name in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy")
        }
        env |= {name: str(tmp_path) for name in ("TMPDIR", "TEMP", "TMP")}
        sentence = "La Veilleuse garde le phare du détroit."
        script = (
            "from services.context_truncator import ContextTruncator\n"
            f"print(ContextTruncator().count_tokens({sentence!r}))"
        )

        run = subprocess.run(
            [sys.executable, "-c", script],
            cwd=Path(context_truncator.__file__).resolve().parents[1],
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )

        assert run.returncode == 0, run.stderr
        exact = len(tiktoken.get_encoding("cl100k_base").encode(sentence))
        assert exact != ContextTruncator().estimate_tokens(sentence)
        assert int(run.stdout) == exact

    def test_an_unreadable_encoding_estimates_then_recovers(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """Sans encodage, quatre caractères par token ; la même instance recompte juste dès qu'il revient."""
        monkeypatch.setattr(context_truncator, "_next_encoding_attempt", 0.0)
        now = [100.0]
        monkeypatch.setattr(context_truncator.time, "monotonic", lambda: now[0])
        attempts: List[str] = []
        available = [False]

        def get_encoding(name: str) -> CountingTokenizer:
            attempts.append(name)
            if not available[0]:
                raise OSError("hôte injoignable")
            return CountingTokenizer(7)

        monkeypatch.setattr(context_truncator.tiktoken, "get_encoding", get_encoding)
        truncator = ContextTruncator()

        assert truncator.count_tokens(LONG_TEXT) == len(LONG_TEXT) // 4
        assert truncator.count_tokens("Hello world test") == 4
        assert truncator.truncate_context("a" * 100, 5) == "a" * 20 + "\n... (contexte tronqué)"
        assert len(attempts) == 1

        available[0] = True
        now[0] += 61
        assert truncator.count_tokens(LONG_TEXT) == 7


def test_context_tokens_include_a_sheet_section_named_context() -> None:
    """Une section « Contexte » de fiche devient une balise ``<context>`` dans celle du prompt."""
    inner = f"<characters><context>Bref.</context><voice>{LONG_TEXT}</voice></characters>"
    prompt = f"<prompt><context>{inner}</context><scene_instructions>Suite.</scene_instructions></prompt>"

    assert count_tokens_in_prompt_context_element(prompt) == ContextTruncator().count_tokens(inner)
