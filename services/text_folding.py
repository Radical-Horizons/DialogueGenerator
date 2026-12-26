"""Comparaison de noms : une seule définition de « c'est le même nom » (miroir : ``utils/textFolding.ts``)."""
from __future__ import annotations

import unicodedata

_QUOTES = str.maketrans({"’": "'", "‘": "'", "\u02bc": "'", "`": "'", "“": '"', "”": '"'})


def strip_accents(text: str) -> str:
    """Texte décomposé (NFKD) sans ses marques combinantes ; la casse reste."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def comparable_name(text: str) -> str:
    """Nom comparable : casse, accents, guillemets et apostrophes typographiques, espaces ignorés.

    Args:
        text: Nom saisi par l'auteur, écrit par le modèle ou lu dans le GDD.

    Returns:
        La clé de comparaison ; vide pour un nom vide.
    """
    return " ".join(strip_accents(text.translate(_QUOTES)).split()).casefold()


def fold_search_text(text: str) -> str:
    """Texte comparable sans accents ni casse, **de même longueur** que l'original.

    Chaque caractère est remplacé par la première lettre de sa décomposition, en minuscule ;
    les positions d'une correspondance valent donc dans le texte d'origine (extrait).
    """
    out: list[str] = []
    for char in text:
        base = unicodedata.normalize("NFD", char)[:1].lower()
        if char in "’‘":
            base = "'"
        out.append(base if len(base) == 1 else char)
    return "".join(out)
