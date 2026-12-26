#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Dit quels champs de context_config.json ont quitté le GDD, et par quoi les remplacer."""
import argparse
import sys
from pathlib import Path

_root_dir = Path(__file__).parent.parent
if str(_root_dir) not in sys.path:
    sys.path.insert(0, str(_root_dir))

from core.context.context_builder import ContextBuilder
from services.configuration_service import ConfigurationService
from services.context_field_validator import ContextFieldValidator


def main() -> None:
    """Affiche le rapport de tous les types de fiches, ou d'un seul."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--element-type", help="Un seul type de fiche (character, location, etc.)")
    element_type = parser.parse_args().element_type

    context_config = ConfigurationService().get_context_config()
    if not context_config:
        sys.exit("[ERREUR] context_config.json est vide ou introuvable")
    if element_type:
        if element_type not in context_config:
            sys.exit(f"[ERREUR] Type de fiche '{element_type}' absent de context_config.json")
        context_config = {element_type: context_config[element_type]}

    context_builder = ContextBuilder()
    context_builder.load_gdd_files()
    print(ContextFieldValidator(context_builder).get_validation_report(context_config))


if __name__ == "__main__":
    main()
