"""Aucun lien relatif mort dans la documentation et les règles du dépôt.

Une page déplacée ou supprimée laisse derrière elle des liens que personne n'ouvre : ce test les
refuse. Les maquettes de ``docs/design/`` (exports de l'outil de dessin) sont hors périmètre.
"""
import re
from pathlib import Path
from urllib.parse import unquote

import pytest

pytestmark = [pytest.mark.unit, pytest.mark.p0]

ROOT = Path(__file__).resolve().parents[1]
MAQUETTES = ROOT / "docs" / "design"

_BLOC = re.compile(r"^(`{3,}|~{3,})[^\n]*\n.*?^\1[^\n]*$", re.M | re.S)
_CODE = re.compile(r"(`+)(?!`)[^\n]+?(?<!`)\1(?!`)")
_LIEN = re.compile(r"\]\(\s*(?:<(?P<chevrons>[^>\n]+)>|(?P<nu>[^)\s]+))(?:\s+\"[^\"\n]*\")?\s*\)")
_REFERENCE = re.compile(r"^\s{0,3}\[[^\]\n]+\]:\s+<?(?P<cible>[^>\s]+)", re.M)
_ADRESSE = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//|#)", re.I)


def _pages() -> list[Path]:
    """Pages contrôlées : harnais, README et documentation."""
    pages = [ROOT / "CLAUDE.md", ROOT / "AGENTS.md", ROOT / "frontend" / "README.md"]
    pages += ROOT.glob("README*.md")
    pages += (ROOT / ".claude" / "rules").glob("*.md")
    pages += (page for page in (ROOT / "docs").rglob("*.md") if MAQUETTES not in page.parents)
    return sorted(pages)


def liens_morts(texte: str, dossier: Path) -> list[str]:
    """Rend les cibles relatives de ``texte`` qui n'existent pas depuis ``dossier``.

    Args:
        texte: Contenu markdown d'une page.
        dossier: Dossier de la page, d'où partent ses liens relatifs.

    Returns:
        Cibles mortes, telles qu'écrites dans la page.
    """
    prose = _CODE.sub("`code`", _BLOC.sub("", texte))
    cibles = [m["chevrons"] or m["nu"] for m in _LIEN.finditer(prose)]
    cibles += [m["cible"] for m in _REFERENCE.finditer(prose)]
    return [
        cible
        for cible in cibles
        if not _ADRESSE.match(cible) and not (dossier / unquote(cible.split("#")[0])).exists()
    ]


@pytest.mark.parametrize("page", _pages(), ids=lambda page: page.relative_to(ROOT).as_posix())
def test_aucun_lien_mort(page: Path) -> None:
    """Chaque lien relatif de la page mène à un fichier ou à un dossier présent."""
    morts = liens_morts(page.read_text(encoding="utf-8"), page.parent)
    assert not morts, f"{page.relative_to(ROOT).as_posix()} : liens morts {morts}"


def test_le_controle_voit_un_lien_mort(tmp_path: Path) -> None:
    """Le contrôle refuse une cible absente, accents encodés et ancre compris."""
    (tmp_path / "présent.md").write_text("", encoding="utf-8")
    texte = (
        "[ok](pr%C3%A9sent.md#titre) [ancre](#titre) [web](https://exemple.fr/x.md)\n"
        "[mort](absent.md#titre) ![image](<deux mots.png>)\n[ref]: perdu.md\n"
    )
    assert liens_morts(texte, tmp_path) == ["absent.md#titre", "deux mots.png", "perdu.md"]


def test_le_code_n_est_pas_un_lien(tmp_path: Path) -> None:
    """Un exemple entre accents graves ou dans un bloc n'est pas un lien."""
    texte = "`[a](absent.md)`, le libellé [`b`](.) compte\n\n```md\n[c](absent.md)\n```\n"
    assert liens_morts(texte, tmp_path) == []
