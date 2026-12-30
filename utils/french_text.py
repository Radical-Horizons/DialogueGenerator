"""Accords des phrases montrées à l'auteur."""
from __future__ import annotations


def counted(count: int, singular: str, plural: str = "") -> str:
    """Nombre et groupe accordé : ``1 réplique``, ``3 répliques``, ``0 réplique``.

    Args:
        count: Quantité annoncée.
        singular: Groupe au singulier.
        plural: Groupe au pluriel ; vide : le singulier suivi d'un « s ».
    """
    return f"{count} {(plural or singular + 's') if count > 1 else singular}"
