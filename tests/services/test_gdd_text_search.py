"""Index BM25 maison."""
from __future__ import annotations

from services.gdd_text_search import Bm25Index, tokenize


def test_tokenize_folds_accents_plurals_and_stopwords() -> None:
    """« Réputations » et « reputation » se rejoignent ; les mots vides tombent."""
    assert tokenize("Les Réputations de la reputation") == ["reputation", "reputation"]


def test_name_match_outranks_mentions() -> None:
    """La fiche nommée passe devant celle qui la cite."""
    index = Bm25Index([
        ("a", "Port", "Brume vient souvent, Brume repart, Brume revient"),
        ("b", "Brume", "Une usurière"),
    ])
    assert [doc for doc, _ in index.search("brume", {"a", "b"})] == ["b", "a"]


def test_equal_scores_are_ordered_by_id_whatever_the_input_order() -> None:
    """À score égal, l'id départage, pas l'ordre d'indexation."""
    docs = [(doc, "Nom", "sel noir") for doc in ("c", "a", "b")]
    expected = ["a", "b", "c"]
    assert [d for d, _ in Bm25Index(docs).search("sel", {"a", "b", "c"})] == expected
    assert [d for d, _ in Bm25Index(reversed(docs)).search("sel", {"a", "b", "c"})] == expected


def test_only_allowed_documents_and_empty_index() -> None:
    """Un document non admis n'est jamais rendu ; un index vide répond vide."""
    index = Bm25Index([("a", "x", "sel"), ("b", "x", "sel")])
    assert [d for d, _ in index.search("sel", {"b"})] == ["b"]
    assert index.search("inconnu", {"a"}) == []
    assert Bm25Index([]).search("sel", set()) == []
