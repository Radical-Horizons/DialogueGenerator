"""Recherche plein texte BM25 du GDD, sans dépendance, à l'ordre stable.

Accents et casse ignorés, pluriels simples rapprochés ; à score égal, l'identifiant départage :
la même requête sur les mêmes textes rend toujours la même liste.
"""
from __future__ import annotations

from collections import Counter, defaultdict
import math
import re
from typing import Collection, Dict, Iterable, List, Tuple
import unicodedata

_WORD_RE = re.compile(r"[^\W_]+")
_COMBINING_RE = re.compile(r"[\u0300-\u036f]+")
_STOPWORDS = frozenset(
    """
    au aux avec ce ces cet cette comme dans de des du elle elles en est et eux il ils je la le
    les leur leurs lui ma mais me mes moi mon ne nos notre nous on ou par pas pour que qui sa
    se ses son sont sur ta te tes toi ton tu un une vos votre vous
    """.split()
)
# Un mot du nom compte comme autant d'occurrences dans le texte : la fiche « Grish » passe
# devant celles qui la citent.
_NAME_WEIGHT = 8
_K1 = 1.2
_B = 0.75


def tokenize(text: str) -> List[str]:
    """Mots comparables de ``text`` : sans accents ni casse, mots vides et lettres seules retirés."""
    folded = _COMBINING_RE.sub("", unicodedata.normalize("NFD", text.lower()))
    folded = folded.replace("œ", "oe").replace("æ", "ae")
    return [
        word[:-1] if len(word) > 3 and word[-1] in "sx" else word
        for word in _WORD_RE.findall(folded)
        if len(word) > 1 and word not in _STOPWORDS
    ]


class Bm25Index:
    """Index BM25 immuable sur des documents ``(id, nom, texte)``."""

    def __init__(self, documents: Iterable[Tuple[str, str, str]]) -> None:
        """Indexe les documents ; ``id`` doit être unique."""
        self._postings: Dict[str, List[Tuple[str, int]]] = defaultdict(list)
        self._lengths: Dict[str, int] = {}
        for doc_id, name, text in documents:
            counts = Counter(tokenize(text))
            self._lengths[doc_id] = sum(counts.values())
            for word in tokenize(name):
                counts[word] += _NAME_WEIGHT
            for word, count in counts.items():
                self._postings[word].append((doc_id, count))
        total = sum(self._lengths.values())
        self._average = (total / len(self._lengths)) if total else 1.0

    def search(self, query: str, allowed: Collection[str]) -> List[Tuple[str, float]]:
        """Documents de ``allowed`` qui contiennent un mot de ``query``, du meilleur au moins bon.

        Args:
            query: Question ou mots-clés, tels qu'écrits.
            allowed: Identifiants admis (type demandé, exclusions de l'auteur).

        Returns:
            Paires ``(id, score)`` ; score arrondi, égalités départagées par l'identifiant.
        """
        scores: Dict[str, float] = defaultdict(float)
        size = len(self._lengths)
        for word in dict.fromkeys(tokenize(query)):
            postings = self._postings.get(word)
            if not postings:
                continue
            idf = math.log(1 + (size - len(postings) + 0.5) / (len(postings) + 0.5))
            for doc_id, count in postings:
                if doc_id in allowed:
                    norm = _K1 * (1 - _B + _B * self._lengths[doc_id] / self._average)
                    scores[doc_id] += idf * count * (_K1 + 1) / (count + norm)
        ranked = [(doc_id, round(score, 4)) for doc_id, score in scores.items()]
        return sorted(ranked, key=lambda item: (-item[1], item[0]))
