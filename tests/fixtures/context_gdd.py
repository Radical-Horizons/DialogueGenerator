"""Mini-GDD et règles de champs du rendu de contexte : les cinq types configurés, plus des chapitres."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

from core.context.context_builder import ContextBuilder
from services.context_organizer import _ORGANIZE_JSON_CACHE
from services.gdd_relation_resolver import build_notion_page_id_index
from tests.fixtures.mini_gdd import fiche

VEILLEUSE = "a1000000-0000-4000-8000-000000000001"
PASSEUR = "a1000000-0000-4000-8000-000000000002"
PHARE = "a2000000-0000-4000-8000-000000000001"
LANTERNE = "a3000000-0000-4000-8000-000000000001"
VOLUTES = "a4000000-0000-4000-8000-000000000001"
VEILLEURS = "a5000000-0000-4000-8000-000000000001"
CHAPITRE_RESUME = "a6000000-0000-4000-8000-000000000001"
CHAPITRE_SANS_RESUME = "a6000000-0000-4000-8000-000000000002"
CHAPITRE_RESUME_VIDE = "a6000000-0000-4000-8000-000000000003"

RESUME = "re_sume__de_la_fiche"
IMAGE = "![vue](https://exemple.test/vue.png)"

RULES: Dict[str, Any] = {
    "character": {
        "1": [
            {"path": "Nom", "label": "Nom", "is_excerpt": True},
            {"path": "values.Occupation", "label": "Occupation/Rôle", "is_excerpt": True},
            {"path": f"sections.{RESUME}", "label": "Résumé", "truncate_excerpt": 800, "is_excerpt": True},
        ],
        "2": [{"path": "values.Espèce", "label": "Espèce", "is_excerpt": True}],
        "3": [
            {"path": "sections.contexte", "label": "Contexte Background"},
            {
                "path": "sections.registre_de_langage_du_personnage",
                "label": "Style de dialogue",
                "condition_flag": "include_dialogue_type",
                "is_excerpt": True,
            },
        ],
    },
    "location": {
        "1": [
            {"path": "Nom", "label": "Nom", "is_excerpt": True},
            {"path": f"sections.{RESUME}", "label": "Résumé", "is_excerpt": True},
        ],
        "3": [{"path": "sections.histoire_du_lieu", "label": "Histoire (extrait)"}],
    },
    "item": {"1": [{"path": "Nom", "label": "Nom Objet"}, {"path": "values.Type", "label": "Type/Rareté"}]},
    "species": {
        "1": [{"path": "Nom", "label": "Nom Espèce", "is_excerpt": True}],
        "2": [{"path": "sections.physiologie", "label": "Physiologie (extrait)"}],
    },
    "community": {
        "1": [
            {"path": "Nom", "label": "Nom Communauté", "is_excerpt": True},
            {"path": "sections.histoire", "label": "Rôle dans l'intrigue", "is_excerpt": True},
        ],
    },
}
"""Formes de ``context_config.json``, figées : retoucher la vraie configuration ne change pas la référence."""


def _records() -> Dict[str, List[Dict[str, Any]]]:
    """Fiches du mini-GDD, par dossier."""
    return {
        "personnages": [
            fiche(
                "La Veilleuse",
                VEILLEUSE,
                {
                    "Alias": "Celle qui veille",
                    "Occupation": "Gardienne du phare",
                    "Espèce": VOLUTES,
                    "Slug": "la-veilleuse",
                },
                {
                    RESUME: "Elle entretient la flamme depuis la noyade de sa sœur.",
                    "contexte": "Le phare guide les navires du détroit.",
                    "histoire": "Née sur un récif. " + "Elle a compté chaque marée. " * 5,
                    "registre_de_langage_du_personnage": "Phrases brèves, jamais de question.",
                    "vignette": IMAGE,
                    "secrets": "Elle a éteint la flamme une nuit, exprès.",
                },
            ),
            fiche(
                "Le Passeur",
                PASSEUR,
                {"Occupation": "Batelier"},
                {RESUME: "Il traverse le détroit sans boussole.", "histoire": "Il a fui une dette.", "secrets": "Il est aveugle."},
            ),
        ],
        "lieux": [
            fiche(
                "Phare du Détroit",
                PHARE,
                {"Rôle": "Refuge"},
                {
                    RESUME: "Une tour noire battue par les vagues.",
                    "histoire_du_lieu": "Bâti sur une épave.",
                    "ambiance": "Une odeur d'huile froide.",
                },
            ),
        ],
        "objets": [
            fiche(
                "Lanterne de sel",
                LANTERNE,
                {"Type": "Relique", "Créé par (personne)": VEILLEUSE},
                {RESUME: "Elle brûle sans mèche.", "fonctionnement": "On la nourrit de sel."},
            ),
        ],
        "especes": [
            fiche("Volutes", VOLUTES, {"Type": "Civilisée"}, {"physiologie": "Des corps de brume.", "rites": "Ils chantent."}),
        ],
        "communautes": [
            fiche("Les Veilleurs", VEILLEURS, {"Culture": "Silence"}, {"histoire": "Un serment de marins.", "dogmes": "Ne jamais dormir."}),
        ],
        "chapitres": [
            fiche(
                "La nuit sans phare",
                CHAPITRE_RESUME,
                {"Thème": "Extinction"},
                {RESUME: "La flamme s'éteint.", "enjeux": "Un navire approche.", "deroule": "Trois actes."},
            ),
            fiche("Retour au quai", CHAPITRE_SANS_RESUME, {}, {"enjeux": "Rendre des comptes.", "deroule": "Un procès."}),
            fiche("Marée basse", CHAPITRE_RESUME_VIDE, {}, {RESUME: IMAGE, "enjeux": "Fouiller l'épave."}),
        ],
    }


def build_context_gdd(root: Path) -> ContextBuilder:
    """Écrit le mini-GDD sous ``root`` et le charge dans un vrai ``ContextBuilder``.

    Le cache disque du GDD doit être coupé (``GDD_DISK_CACHE=false``) et la racine du cache
    précompilé redirigée, ce que fait déjà ``tests/conftest.py``.
    """
    records = _records()
    categories = root / "GDD_categories"
    for folder, items in records.items():
        (categories / folder).mkdir(parents=True, exist_ok=True)
        for record in items:
            path = categories / folder / f"{record['notion_page_id']}.json"
            path.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    config = root / "context_config.json"
    config.write_text(json.dumps(RULES, ensure_ascii=False), encoding="utf-8")
    builder = ContextBuilder(config_file_path=config, gdd_categories_path=categories, gdd_import_path=root)
    builder.load_gdd_files()
    construction = builder._context_construction_service
    assert construction is not None
    # Le conteneur de l'API injecte cet index ; sans lui, une relation n'a pas de nom à montrer.
    construction._relation_index = build_notion_page_id_index([r for items in records.values() for r in items])
    # Partagé par tout le processus et indexé par nom de fiche, pas par contenu.
    _ORGANIZE_JSON_CACHE.clear()
    return builder
