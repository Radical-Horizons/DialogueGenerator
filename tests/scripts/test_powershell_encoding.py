"""Les scripts PowerShell se lisent aussi avec le PowerShell 5.1 de Windows, celui des scripts npm.

Sans BOM, il décode un fichier UTF-8 en Windows-1252 : le dernier octet d'un tiret long, d'une flèche
ou d'un « coché » y devient un guillemet courbe, qui ouvre ou ferme une chaîne. Deux scripts ne se
lisaient plus du tout, sans que rien ne le signale sous PowerShell 7.
"""
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = sorted((ROOT / "scripts").glob("**/*.ps1"))
_BOM = b"\xef\xbb\xbf"
_GUILLEMETS = set("\u2018\u2019\u201a\u201b\u201c\u201d\u201e")


def lignes_illisibles(contenu: bytes) -> list[int]:
    """Rend les numéros des lignes où PowerShell 5.1 verrait un guillemet que l'auteur n'a pas écrit."""
    if contenu.startswith(_BOM):
        return []
    lignes = contenu.decode("cp1252", errors="replace").split("\n")
    return [numero for numero, ligne in enumerate(lignes, 1) if _GUILLEMETS & set(ligne)]


@pytest.mark.parametrize("script", SCRIPTS, ids=lambda script: script.name)
def test_script_lisible_par_powershell_5(script: Path) -> None:
    """Aucun caractère dont la lecture en Windows-1252 donne un guillemet."""
    assert lignes_illisibles(script.read_bytes()) == []


def test_le_controle_voit_un_tiret_long() -> None:
    """Un accent passe, un tiret long non, et un BOM règle la question."""
    contenu = 'Write-Host "déjà prêt"\nWrite-Host "a \u2014 b"\n'.encode()
    assert lignes_illisibles(contenu) == [2]
    assert lignes_illisibles(_BOM + contenu) == []
