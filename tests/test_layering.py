"""Couches : le métier (``services/``, ``core/``, ``models/``, ``utils/``) n'importe jamais ``api/``.

Il sert aussi hors HTTP (scripts, tests, tâches de fond) ; c'est l'API qui traduit, jamais
l'inverse. Entre routers, aucun emprunt de nom privé.
"""
from __future__ import annotations

import ast
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parent.parent

LOWER_LAYERS = ("services", "core", "models", "utils")


def _api_modules_imported(source: str) -> set[str]:
    """Modules ``api.*`` importés par un fichier, imports locaux et ``TYPE_CHECKING`` compris.

    Args:
        source: Code Python.

    Returns:
        Noms complets (``from api import main`` compte pour ``api.main``).
    """
    modules: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            modules.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0:
            if node.module == "api":
                modules.update(f"api.{alias.name}" for alias in node.names)
            elif node.module:
                modules.add(node.module)
    return {name for name in modules if name.split(".")[0] == "api"}


def _current_api_imports() -> set[tuple[str, str]]:
    """Couples ``(fichier, module api importé)`` présents dans les couches métier."""
    return {
        (path.relative_to(PROJECT_ROOT).as_posix(), module)
        for layer in LOWER_LAYERS
        for path in (PROJECT_ROOT / layer).rglob("*.py")
        for module in _api_modules_imported(path.read_text(encoding="utf-8-sig"))
    }


def _as_lines(pairs: set[tuple[str, str]]) -> str:
    """Une ligne lisible par couple."""
    return "\n".join(f"  - {file} importe {module}" for file, module in sorted(pairs))


def test_lower_layers_never_import_the_api() -> None:
    """Aucun fichier métier ne dépend d'un module ``api.*``."""
    found = _current_api_imports()
    assert not found, (
        "Import de la couche API dans une couche métier :\n"
        f"{_as_lines(found)}\n"
        "Un modèle partagé va dans models/, un refus lisible par l'auteur est une "
        "AuthorFacingError (core/errors.py) que l'API rend telle quelle."
    )


def test_routers_do_not_borrow_private_names() -> None:
    """Un nom privé d'un module ne sert pas à un router : ce qui se partage va dans un module commun."""
    borrowed = [
        f"{path.name} importe {node.module}.{alias.name}"
        for path in sorted((PROJECT_ROOT / "api" / "routers").glob("*.py"))
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8-sig")))
        if isinstance(node, ast.ImportFrom)
        for alias in node.names
        if alias.name.startswith("_")
    ]
    assert not borrowed, (
        "Déplacer la fonction dans api/utils/, api/routers/graph_router_helpers.py ou "
        "services/ :\n" + "\n".join(borrowed)
    )


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("import api.exceptions", {"api.exceptions"}),
        ("from api.schemas.graph import Graph", {"api.schemas.graph"}),
        ("from api import main", {"api.main"}),
        ("def f():\n    from api.utils.retry import retry", {"api.utils.retry"}),
        ("if TYPE_CHECKING:\n    import api.container as c", {"api.container"}),
        ("import apiary\nfrom services.api_keys import key\nfrom . import api", set()),
    ],
)
def test_every_import_form_is_seen(source: str, expected: set[str]) -> None:
    """Le relevé voit toutes les formes d'import, et rien d'autre."""
    assert _api_modules_imported(source) == expected


def test_repo_root_is_not_a_package() -> None:
    """Un ``__init__.py`` à la racine ferait chercher ``services`` dans le dossier parent : pytest y remonte."""
    assert not (PROJECT_ROOT / "__init__.py").exists()
