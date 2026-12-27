"""Aucun renvoi mort dans la documentation et les règles du dépôt.

Une page déplacée ou supprimée, un titre reformulé laissent derrière eux des renvois que personne
n'ouvre : ce test les refuse, liens, ancres et pages citées entre accents graves, ainsi que les
fichiers de code nommés par le harnais (règles, agents, skills du dépôt). Les maquettes de
``docs/design/`` (exports de l'outil de dessin) sont hors périmètre.
"""
import re
from pathlib import Path
from urllib.parse import unquote

import pytest

from services.help_guides import read_guide

pytestmark = [pytest.mark.unit, pytest.mark.p0]

ROOT = Path(__file__).resolve().parents[1]
MAQUETTES = ROOT / "docs" / "design"
#: Études datées : elles nomment les pages telles qu'elles étaient ce jour-là.
ETUDES = ROOT / "docs" / "analysis"

#: Lus dans l'app, qui donne leurs ancres : pas celles de GitHub.
GUIDES_AUTEUR = ROOT / "docs" / "guides" / "auteur"
#: Image d'un guide d'auteur : un nom de la table `HELP_IMAGES`, contrôlé par `tests/api/test_help_guides.py`.
_IMAGE_DE_GUIDE = re.compile(r"!\[[^\]\n]*\]\([a-z0-9-]+(?=[\s)])[^)\n]*\)")

_BLOC = re.compile(r"^(`{3,}|~{3,})[^\n]*\n.*?^\1[^\n]*$", re.M | re.S)
_CODE = re.compile(r"(`+)(?!`)[^\n]+?(?<!`)\1(?!`)")
_LIEN = re.compile(r"\]\(\s*(?:<(?P<chevrons>[^>\n]+)>|(?P<nu>[^)\s]+))(?:\s+\"[^\"\n]*\")?\s*\)")
_REFERENCE = re.compile(r"^\s{0,3}\[[^\]\n]+\]:\s+<?(?P<cible>[^>\s]+)", re.M)
_ADRESSE = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//)", re.I)
_TITRE = re.compile(r"^#{1,6}\s+(.+?)\s*#*$", re.M)
#: Page de documentation citée sans lien ; un motif ou un gabarit (`*`, `<…>`) n'en est pas une.
_CITATION = re.compile(r"`((?:docs|_bmad-output)/[^`\n<>*{}…]+)`")
#: Fichier ou dossier de code cité par le harnais ; un motif à étoile compte, un gabarit non.
_CODE_CITE = re.compile(
    r"`((?:api|services|core|models|factories|utils|frontend|scripts|tests|e2e|config|\.claude|\.github)"
    r"/[^`\s<>{}…:#]+)`"
)
#: Dossiers que l'application ou l'outillage crée : absents d'un dépôt fraîchement cloné.
_CREES_A_L_USAGE = frozenset(
    {"frontend/dist", "frontend/dist.next", "frontend/node_modules", ".claude/worktrees"}
)
#: Skills écrits pour ce dépôt ; les autres viennent d'une installation (BMAD, WDS).
_SKILLS = ("api-runbook", "cloud-agent-runbook", "dialogue-frontend", "llm-model-update", "loop-stories", "prod-release", "test-runbook")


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


def _harnais() -> list[Path]:
    """Pages qui envoient un agent dans le code : CLAUDE.md, règles, agents, commandes, skills du dépôt."""
    claude = ROOT / ".claude"
    pages = [ROOT / "CLAUDE.md"]
    for dossier in ("rules", "agents", "commands"):
        pages += (claude / dossier).glob("*.md")
    for skill in _SKILLS:
        pages += (claude / "skills" / skill).rglob("*.md")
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


def ancres_de_la_page(page: Path) -> set[str]:
    """Rend les ancres d'une page, telles que les donne l'endroit où elle se lit : l'app ou GitHub."""
    guide = read_guide(GUIDES_AUTEUR, page.stem) if page.resolve().parent == GUIDES_AUTEUR else None
    if guide is not None:
        return {section.id for section in guide.sections}
    return ancres(page.read_text(encoding="utf-8"))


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
        return ancre not in (ancres_de_la_page(dossier / chemin) if chemin else ancres(texte))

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


def code_absent(texte: str, racine: Path) -> list[str]:
    """Rend les chemins de code cités dans ``texte`` qui ne mènent à aucun fichier.

    Le harnais abrège : ``utils/x.ts`` part aussi de ``frontend/src``, ``services/x.fonction`` nomme
    un objet de ``services/x.py`` et ``utils/x`` un fichier sans son extension.

    Args:
        texte: Contenu markdown d'une page.
        racine: Racine du dépôt.

    Returns:
        Chemins morts, tels qu'écrits dans la page.
    """

    def existe(cite: str) -> bool:
        module, _, attribut = cite.rpartition(".")
        motifs = [cite, f"{cite}.*"] + ([f"{module}.py"] if attribut and module else [])
        bases = (racine, racine / "frontend" / "src")
        return any(next(base.glob(motif), None) for base in bases for motif in motifs)

    cites = [cite.rstrip("/") for cite in _CODE_CITE.findall(_BLOC.sub("", texte))]
    return [cite for cite in cites if cite not in _CREES_A_L_USAGE and not existe(cite)]


@pytest.mark.parametrize("page", _pages(), ids=_nom)
def test_aucun_lien_mort(page: Path) -> None:
    """Chaque lien relatif de la page mène à un fichier présent, et à un titre qui existe."""
    texte = page.read_text(encoding="utf-8")
    if page.parent == GUIDES_AUTEUR:
        texte = _IMAGE_DE_GUIDE.sub("", texte)
    morts = liens_morts(texte, page.parent)
    assert not morts, f"{_nom(page)} : liens morts {morts}"


@pytest.mark.parametrize("page", [page for page in _pages() if ETUDES not in page.parents], ids=_nom)
def test_aucune_page_citee_absente(page: Path) -> None:
    """Une page de documentation citée entre accents graves existe : un agent ira la lire."""
    morts = citations_mortes(page.read_text(encoding="utf-8"), ROOT)
    assert not morts, f"{_nom(page)} : pages citées absentes {morts}"


@pytest.mark.parametrize("page", _harnais(), ids=_nom)
def test_aucun_code_cite_absent(page: Path) -> None:
    """Un fichier de code nommé par une règle, un agent ou un skill existe encore."""
    morts = code_absent(page.read_text(encoding="utf-8"), ROOT)
    assert not morts, f"{_nom(page)} : fichiers cités absents {morts}"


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


def test_le_controle_voit_un_fichier_de_code_absent(tmp_path: Path) -> None:
    """Un chemin abrégé se retrouve ; un fichier supprimé et un motif sans fichier sont refusés."""
    (tmp_path / "services").mkdir()
    (tmp_path / "services" / "noms.py").write_text("", encoding="utf-8")
    (tmp_path / "frontend" / "src" / "utils").mkdir(parents=True)
    (tmp_path / "frontend" / "src" / "utils" / "chemin.ts").write_text("", encoding="utf-8")
    texte = (
        "`services/noms.py` `services/noms.comparer` `services/` `utils/chemin.ts` `utils/chemin` `utils/ch*.ts`\n"
        "`services/parti.py` `frontend/src/hooks/useFlux*.ts` `services/<nom>.py` `frontend/dist`\n"
    )
    assert code_absent(texte, tmp_path) == ["services/parti.py", "frontend/src/hooks/useFlux*.ts"]
