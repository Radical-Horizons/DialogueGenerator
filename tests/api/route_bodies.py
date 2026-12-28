"""Modèles Pydantic atteints par le corps d'une route, pour les inventaires."""
from __future__ import annotations

import typing
from typing import Any

from fastapi.routing import RouteContext
from pydantic import BaseModel


def reached_models(annotation: Any, seen: set[type]) -> None:
    """Ajoute à ``seen`` les modèles Pydantic atteints depuis une annotation."""
    if isinstance(annotation, type) and issubclass(annotation, BaseModel):
        if annotation in seen:
            return
        seen.add(annotation)
        for field in annotation.model_fields.values():
            reached_models(field.annotation, seen)
    for argument in typing.get_args(annotation):
        reached_models(argument, seen)


def body_models(route: RouteContext) -> set[type]:
    """Modèles du corps d'une route ; vide si elle n'en a pas."""
    seen: set[type] = set()
    if route.body_field is not None:
        reached_models(route.body_field.field_info.annotation, seen)
    return seen
