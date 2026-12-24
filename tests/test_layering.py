"""Cliquet d'architecture : les couches métier n'importent pas davantage la couche API.

``services/``, ``core/`` et ``models/`` devraient se passer de FastAPI, de ses schémas et de
ses exceptions HTTP. La dette existante est figée ici, couple par couple : un import nouveau
fait échouer le test, un import retiré aussi, pour que la liste ne puisse que rétrécir.
Entre routers, aucun emprunt de nom privé.
"""
from __future__ import annotations

import ast
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parent.parent

LOWER_LAYERS = ("services", "core", "models")

#: ``(fichier, module api importé)``. Ne jamais allonger cette liste.
KNOWN_API_IMPORTS: frozenset[tuple[str, str]] = frozenset(
    {
        ("core/llm/errors.py", "api.exceptions"),
        ("core/llm/fallback_client.py", "api.exceptions"),
        ("core/llm/provider_call.py", "api.utils.circuit_breaker"),
        ("core/llm/provider_call.py", "api.utils.retry"),
        ("services/ai_conversation_service.py", "api.exceptions"),
        ("services/author_profile_service.py", "api.schemas.author_profile"),
        ("services/batch_export_service.py", "api.exceptions"),
        ("services/choice_effect_validation.py", "api.schemas.choice_effects"),
        ("services/context_construction_service.py", "api.schemas.context"),
        ("services/context_dropping_rules_service.py", "api.schemas.validation_rules"),
        ("services/context_field_manager.py", "api.schemas.context"),
        ("services/context_rule_service.py", "api.schemas.context_rules"),
        ("services/context_selection_optimizer.py", "api.schemas.dialogue"),
        ("services/context_token_budget.py", "api.schemas.dialogue"),
        ("services/dialogue_flag_reference_validation.py", "api.schemas.choice_effects"),
        ("services/dialogue_flag_reference_validation.py", "api.schemas.visibility_conditions"),
        ("services/dialogue_flag_reference_validation_service.py", "api.schemas.graph"),
        ("services/dialogue_preview_eval.py", "api.schemas.visibility_conditions"),
        ("services/dialogue_preview_service.py", "api.schemas.dialogue_preview"),
        ("services/dialogue_tree_expansion_service.py", "api.schemas.dialogue"),
        ("services/export_log_recorder.py", "api.exceptions"),
        ("services/game_systems_integration_service.py", "api.schemas.game_systems"),
        ("services/game_systems_social_diagnostics.py", "api.schemas.choice_effects"),
        ("services/game_systems_social_diagnostics.py", "api.schemas.visibility_conditions"),
        ("services/gdd_context_fingerprint.py", "api.utils.gdd_cache"),
        ("services/gdd_context_precompile.py", "api.utils.gdd_cache"),
        ("services/gdd_context_refresh.py", "api.utils.gdd_cache"),
        ("services/gdd_disk_cache.py", "api.utils.gdd_cache"),
        ("services/gdd_loader.py", "api.utils.gdd_cache"),
        ("services/gdd_passage_selector.py", "api.schemas.context"),
        ("services/gdd_passages.py", "api.schemas.context_selection"),
        ("services/generation_stream.py", "api.exceptions"),
        ("services/graph_prompt_context.py", "api.schemas.dialogue"),
        ("services/graph_validation_service.py", "api.schemas.graph"),
        ("services/llm_quality_judge_service.py", "api.schemas.dialogue_quality"),
        ("services/llm_usage_service.py", "api.middleware.billable_user_context"),
        ("services/lore_contradiction_validator.py", "api.schemas.dialogue"),
        ("services/narrative_guides_service.py", "api.utils.notion_cache"),
        ("services/owned_item_access.py", "api.utils.job_ownership"),
        ("services/preset_service.py", "api.schemas.preset"),
        ("services/scene_dramatis.py", "api.schemas.dialogue"),
        ("services/scene_review.py", "api.schemas.graph_rewrite"),
        ("services/scene_review.py", "api.schemas.scene_review"),
        ("services/scene_search_context.py", "api.schemas.context_selection"),
        ("services/scene_search_context.py", "api.schemas.dialogue"),
        ("services/selected_context_service.py", "api.schemas.context"),
        ("services/template_ab_testing_service.py", "api.exceptions"),
        ("services/template_ab_testing_service.py", "api.schemas.dialogue"),
        ("services/template_ab_testing_service.py", "api.schemas.dialogue_quality"),
        ("services/template_ab_testing_service.py", "api.schemas.template"),
        ("services/template_access_service.py", "api.schemas.template"),
        ("services/template_service.py", "api.schemas.preset"),
        ("services/template_service.py", "api.schemas.template"),
        ("services/template_suggestion_service.py", "api.schemas.template"),
        ("services/template_suggestion_service.py", "api.utils.job_ownership"),
        ("services/unity_dialogue_orchestrator.py", "api.exceptions"),
        ("services/unity_dialogue_orchestrator.py", "api.schemas.dialogue"),
        ("services/unity_export_validation_service.py", "api.utils.unity_schema_validator"),
        ("services/unity_persisted_document_io.py", "api.exceptions"),
        ("services/visibility_condition_validation.py", "api.schemas.visibility_conditions"),
        ("services/vocabulary_service.py", "api.utils.notion_cache"),
    }
)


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


def test_no_new_api_import_in_lower_layers() -> None:
    """Un fichier métier ne se met pas à dépendre d'un module ``api.*`` de plus."""
    added = _current_api_imports() - KNOWN_API_IMPORTS
    assert not added, (
        "Nouvel import de la couche API dans services/, core/ ou models/ :\n"
        f"{_as_lines(added)}\n"
        "Placer le code partagé dans models/, services/ ou utils/, ou laisser le router "
        "traduire (schéma, exception HTTP). Ne pas allonger KNOWN_API_IMPORTS."
    )


def test_removed_api_imports_leave_the_known_list() -> None:
    """Un import retiré sort de la liste, sinon il pourrait revenir sans bruit."""
    removed = set(KNOWN_API_IMPORTS) - _current_api_imports()
    assert not removed, (
        "Ces imports n'existent plus : les retirer de KNOWN_API_IMPORTS "
        "(tests/test_layering.py).\n"
        f"{_as_lines(removed)}"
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
