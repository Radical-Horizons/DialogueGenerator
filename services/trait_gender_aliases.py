"""Alias de genre des traits (story 20.19, R21).

Le catalogue Unity (`TraitCatalog.csv`) écrit chaque trait sous une seule forme, presque toujours
au féminin (« Loyale », « Provocatrice »), parfois au masculin (« Décent »). L'auteur ou le LLM
écrit souvent l'autre forme : elle est reconnue comme alias et s'écrit sous le libellé du
catalogue, puisqu'Unity compare des chaînes.

Une seule dérivation, ici : le front reçoit les alias tout faits (`GET …/trait-catalog`).
"""
from __future__ import annotations

# (forme du catalogue, autre forme) — le premier suffixe qui s'applique gagne : « -euse » passe
# avant « -esse », « -nte » avant « -te ». Les deux sens sont lus : un libellé au masculin
# (« Décent ») reçoit sa forme féminine (« Décente »).
_FEMININE_TO_MASCULINE: tuple[tuple[str, str], ...] = (
    ("euse", "eux"),
    ("trice", "teur"),
    ("esse", "e"),
    ("ïve", "ïf"),
    ("ive", "if"),
    ("ète", "et"),
    ("elle", "el"),
    ("ée", "é"),
    ("nte", "nt"),
    ("rte", "rt"),
    ("ale", "al"),
)

_MASCULINE_TO_FEMININE: tuple[tuple[str, str], ...] = (
    ("eux", "euse"),
    ("teur", "trice"),
    ("ïf", "ïve"),
    ("if", "ive"),
    ("et", "ète"),
    ("el", "elle"),
    ("é", "ée"),
    ("nt", "nte"),
    ("rt", "rte"),
    ("al", "ale"),
)


def _swap_suffix(label: str, table: tuple[tuple[str, str], ...]) -> str | None:
    lower = label.lower()
    for suffix, replacement in table:
        # Le radical garde au moins deux lettres : « Fiable » ne devient pas « Fiabl ».
        if lower.endswith(suffix) and len(label) - len(suffix) >= 2:
            return label[: len(label) - len(suffix)] + replacement
    return None


def gender_aliases(label: str) -> list[str]:
    """Autres formes de genre d'un libellé du catalogue ; vide pour un épicène.

    Args:
        label: Libellé tel qu'écrit dans `TraitCatalog.csv`.

    Returns:
        Liste (0 ou 1 élément) des formes reconnues en plus du libellé.
    """
    text = (label or "").strip()
    if not text:
        return []
    alias = _swap_suffix(text, _FEMININE_TO_MASCULINE)
    if alias is None:
        alias = _swap_suffix(text, _MASCULINE_TO_FEMININE)
    if alias is None or alias.lower() == text.lower():
        return []
    return [alias]
