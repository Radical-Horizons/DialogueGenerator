"""``build_context_json`` lit les fiches précompilées au lieu de les recomposer."""
from __future__ import annotations

from unittest.mock import patch

import pytest

from core.context.context_builder import ContextBuilder
from services.gdd_context_precompile import precompile_entity


@pytest.mark.integration
def test_build_context_json_reads_the_precompiled_sheet() -> None:
    """Une fiche précompilée sort du disque : ``_build_context_item`` n'est pas appelé."""
    context_builder = ContextBuilder()
    context_builder.load_gdd_files()
    name = context_builder.get_characters_names()[0]
    record = context_builder.get_character_details_by_name(name)
    assert record is not None
    written = precompile_entity(
        context_builder,
        category_stem="personnages",
        record=record,
        organization_modes=["narrative"],
        element_modes=["full"],
    )
    assert written == 1

    service = context_builder.construction_service
    with patch.object(service, "_build_context_item", wraps=service._build_context_item) as build:
        result = context_builder.build_context_json(
            selected_elements={"characters": [name]},
            scene_instruction=" ",
            organization_mode="narrative",
        )

    build.assert_not_called()
    assert result.metadata.totalTokens > 0
