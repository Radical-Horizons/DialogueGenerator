"""Positions UTF-16, celles d'un ``<textarea>``, dans un texte Python."""


def utf16_length(text: str) -> int:
    """Longueur de ``text`` en unités UTF-16 (celle de ``String.length`` côté navigateur)."""
    return len(text.encode("utf-16-le")) // 2


def utf16_offset_to_index(text: str, offset: int) -> int:
    """Indice Python d'une position UTF-16 de ``text``.

    Raises:
        ValueError: Position hors du texte ou au milieu d'une paire de substitution.
    """
    if offset < 0:
        raise ValueError("Position négative")
    units = 0
    for index, char in enumerate(text):
        if units == offset:
            return index
        units += 2 if ord(char) > 0xFFFF else 1
        if units > offset:
            raise ValueError("Position au milieu d'un caractère")
    if units == offset:
        return len(text)
    raise ValueError("Position hors du texte")
