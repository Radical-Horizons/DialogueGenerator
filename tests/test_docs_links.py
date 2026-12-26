"""Aucun renvoi mort dans la documentation et les règles du dépôt.

Une page déplacée ou supprimée, un titre reformulé laissent derrière eux des renvois que personne
n'ouvre : ce test les refuse, liens, ancres et pages citées entre accents graves. Les maquettes de
``docs/design/`` (exports de l'outil de dessin) sont hors périmètre.
"""
import re
from pathlib import Path
from urllib.parse import unquote

import pytest

pytestmark = [pytest.mark.unit, pytest.mark.p0]

ROOT = Path(__file__).resolve().parents[1]
MAQUETTES = ROOT / "docs" / "design"
#: Études datées : elles nomment les pages telles qu'elles étaient ce jour-là.
ETUDES = ROOT / "docs" / "analysis"

_BLOC = re.compile(r"^(`{3,}|~{3,})[^\n]*\n.*?^\1[^\n]*$", re.M | re.S)
_CODE = re.compile(r"(`+)(?!`)[^\n]+?(?<!`)\1(?!`)")
_LIEN = re.compile(r"\]\(\s*(?:<(?P<chevrons>[^>\n]+)>|(?P<nu>[^)\s]+))(?:\s+\"[^\"\n]*\")?\s*\)")
_REFERENCE = re.compile(r"^\s{0,3}\[[^\]\n]+\]:\s+<?(?P<cible>[^>\s]+)", re.M)
_ADRESSE = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//)", re.I)
_TITRE = re.compile(r"^#{1,6}\s+(.+?)\s*#*$", re.M)
#: Page de documentation citée sans lien ; un motif ou un gabarit (`*`, `<…>`) n'en est pas une.
_CITATION = re.compile(r"`((?:docs|_bmad-output)/[^`\n<>*{}…]+)`")


def _pages() -> list[Path]:
    """Pages contrôlées : harnais, README, documentation et contexte chargé par les stories."""
    pages = [
        ROOT / "CLAUDE.md",
        ROOT / "AGENTS.md",
        ROOT / "frontend" / "README.md",
        ROOT / "_bmad-output" / "project-context.md",
    ]
    pages += ROOT.glob("README*.md")
    pages += (ROOT / ".claude" / "rules").glob("*.md")
    pages += (page for page in (ROOT / "docs").rglob("*.md") if MAQUETTES not in page.parents)
    return sorted(pages)


def _nom(page: Path) -> str:
    """Chemin de la page depuis la racine du dépôt."""
    return page.relative_to(ROOT).as_posix()


def ancres(texte: str) -> set[str]:
    """Rend les ancres que GitHub donne aux titres d'une page.

    Args:
        texte: Contenu markdown de la page.

    Returns:
        Ancres sans ``#`` ; un titre répété reçoit ``-1``, ``-2``…
    """
    vues: dict[str, int] = {}
    for titre in _TITRE.findall(_BLOC.sub("", texte)):
        libelle = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", titre)
        ancre = re.sub(r"[^\w\- ]", "", libelle.lower()).replace(" ", "-")
        rang = vues.get(ancre, 0)
        vues[ancre] = rang + 1
        if rang:
            vues[f"{ancre}-{rang}"] = 1
    return set(vues)


def liens_morts(texte: str, dossier: Path) -> list[str]:
    """Rend les cibles relatives de ``texte`` qui ne mènent nulle part depuis ``dossier``.

    Args:
        texte: Contenu markdown d'une page.
        dossier: Dossier de la page, d'où partent ses liens relatifs.

    Returns:
        Cibles mortes, telles qu'écrites dans la page : fichier absent, ou titre absent d'une page.
    """
    prose = _CODE.sub("`code`", _BLOC.sub("", texte))
    cibles = [m["chevrons"] or m["nu"] for m in _LIEN.finditer(prose)]
    cibles += [m["cible"] for m in _REFERENCE.finditer(prose)]

    def morte(cible: str) -> bool:
        chemin, _, ancre = unquote(cible).partition("#")
        if chemin and not (dossier / chemin).exists():
            return True
        if not ancre or (chemin and not chemin.endswith(".md")):
            return False
        visee = (dossier / chemin).read_text(encoding="utf-8") if chemin else texte
        return ancre not in ancres(visee)

    return [cible for cible in cibles if not _ADRESSE.match(cible) and morte(cible)]


def citations_mortes(texte: str, racine: Path) -> list[str]:
    """Rend les pages de ``docs/`` et ``_bmad-output/`` citées dans ``texte`` et absentes.

    Args:
        texte: Contenu markdown d'une page.
        racine: Racine du dépôt, d'où partent les chemins cités.

    Returns:
        Chemins morts, tels qu'écrits dans la page.
    """
    cites = _CITATION.findall(_BLOC.sub("", texte))
    return [cite for cite in cites if not (racine / cite.partition("#")[0]).exists()]


@pytest.mark.parametrize("page", _pages(), ids=_nom)
def test_aucun_lien_mort(page: Path) -> None:
    """Chaque lien relatif de la page mène à un fichier présent, et à un titre qui existe."""
    morts = liens_morts(page.read_text(encoding="utf-8"), page.parent)
    assert not morts, f"{_nom(page)} : liens morts {morts}"


@pytest.mark.parametrize("page", [page for page in _pages() if ETUDES not in page.parents], ids=_nom)
def test_aucune_page_citee_absente(page: Path) -> None:
    """Une page de documentation citée entre accents graves existe : un agent ira la lire."""
    morts = citations_mortes(page.read_text(encoding="utf-8"), ROOT)
    assert not morts, f"{_nom(page)} : pages citées absentes {morts}"


def test_le_controle_voit_un_lien_mort(tmp_path: Path) -> None:
    """Le contrôle refuse une cible ou un titre absents, accents encodés compris."""
    (tmp_path / "présent.md").write_text("# Titre\n", encoding="utf-8")
    texte = (
        "# La vue `Jouer` — l'été\n## Bis\n## Bis\n"
        "[ok](pr%C3%A9sent.md#titre) [ici](#la-vue-jouer--lété) [bis](#bis-1)\n"
        "[web](https://exemple.fr/x.md#nulle-part)\n"
        "[mort](absent.md#titre) ![image](<deux mots.png>)\n[ref]: perdu.md\n"
        "[titre](présent.md#disparu) [ici](#ailleurs)\n"
    )
    assert liens_morts(texte, tmp_path) == [
        "absent.md#titre",
        "deux mots.png",
        "présent.md#disparu",
        "#ailleurs",
        "perdu.md",
    ]


def test_le_code_n_est_pas_un_lien(tmp_path: Path) -> None:
    """Un exemple entre accents graves ou dans un bloc n'est pas un lien."""
    texte = "`[a](absent.md)`, le libellé [`b`](.) compte\n\n```md\n[c](absent.md)\n```\n"
    assert liens_morts(texte, tmp_path) == []


def test_le_controle_voit_une_page_citee_absente(tmp_path: Path) -> None:
    """Un chemin cité doit exister ; un motif, un gabarit et un exemple en bloc ne comptent pas."""
    (tmp_path / "docs").mkdir()
    (tmp_path / "docs" / "présente.md").write_text("", encoding="utf-8")
    texte = (
        "`docs/présente.md#titre` `docs/absente.md` `docs/**` `_bmad-output/<slug>/x.md`\n"
        "```\n`docs/exemple.md`\n```\n"
    )
    assert citations_mortes(texte, tmp_path) == ["docs/absente.md"]
