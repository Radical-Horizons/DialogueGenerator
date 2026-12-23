"""Mini-GDD écrit sur disque, à la forme réelle des fiches Notion synchronisées."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

PORT = "10000000-0000-4000-8000-000000000001"
AMBRE = "20000000-0000-4000-8000-000000000001"
BRUME = "20000000-0000-4000-8000-000000000002"
CORAIL_PERSO = "20000000-0000-4000-8000-000000000003"
CORAIL_ESPECE = "30000000-0000-4000-8000-000000000001"
GUILDE = "40000000-0000-4000-8000-000000000001"
REPUTATION = "50000000-0000-4000-8000-000000000001"
PAGE_ABSENTE = "90000000-0000-4000-8000-000000000009"


def flag_id(rank: int) -> str:
    """Id du flag de rang ``rank``."""
    return f"60000000-0000-4000-8000-{rank:012d}"


def fiche(
    name: str,
    page_id: str,
    values: Optional[Dict[str, str]] = None,
    sections: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """Une fiche telle que la synchronisation Notion l'écrit."""
    record: Dict[str, Any] = {"Nom": name, "notion_page_id": page_id, "values": values or {}}
    if sections is not None:
        record["sections"] = sections
        record["section_titles"] = {slug: slug.replace("_", " ").capitalize() for slug in sections}
    return record


def flags(count: int = 90) -> List[Dict[str, Any]]:
    """Flags : un tiers par portée, deux homonymes en tête."""
    scopes = ("Lieu", "Personnage", "Quête")
    records = [
        fiche(
            f"Flag_{rank:03d}",
            flag_id(rank),
            {"Portée": scopes[rank % 3], "Type de valeur": "bool" if rank % 9 == 0 else "enum"},
        )
        for rank in range(count)
    ]
    records[1]["Nom"] = records[2]["Nom"] = "Flag_double"
    return records


def write_mini_gdd(root: Path) -> Path:
    """Écrit le mini-GDD sous ``root`` et rend son dossier de catégories."""
    folders: Dict[str, List[Dict[str, Any]]] = {
        "personnages": [
            fiche(
                "Ambre du Quai",
                AMBRE,
                {
                    "Alias": "La Passeuse",
                    "Occupation": "Passeuse de contrebande",
                    "Espèce": CORAIL_ESPECE,
                    "Lieux de vie": f"{PORT},{PAGE_ABSENTE}",
                    "Relations": BRUME,
                },
                {
                    "biographie": "Ambre a grandi sur les quais du Port-Gris. Elle doit une dette à Brume.",
                    "secrets": "Elle cache une cargaison de sel noir. " + "Le sel dort sous la jetée. " * 200,
                },
            ),
            fiche(
                "Brume",
                BRUME,
                {"Occupation": "Usurière", "Communautés": GUILDE},
                {"biographie": "Brume prête de l'argent aux marins et ne pardonne aucun retard."},
            ),
            fiche("Corail", CORAIL_PERSO, {"Occupation": "Plongeuse"}, {"biographie": "Corail plonge."}),
        ],
        "lieux": [
            fiche("Port-Gris", PORT, {"Région": "Côte"}, {"ambiance": "Un port noyé de brouillard."}),
        ],
        "especes": [fiche("Corail", CORAIL_ESPECE, {}, {"physiologie": "Des êtres de corail vivant."})],
        "communautes": [fiche("Guilde des Prêteurs", GUILDE, {"Type": "Guilde"}, {"but": "Tenir les dettes."})],
        "systemes_de_jeu": [
            fiche("Réputation", REPUTATION, {}, {"regles": "La réputation change le prix des services."}),
        ],
    }
    categories = root / "GDD_categories"
    for folder, records in folders.items():
        (categories / folder).mkdir(parents=True, exist_ok=True)
        for record in records:
            path = categories / folder / f"{record['notion_page_id']}.json"
            path.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    for stem, records in {
        "Flags": flags(),
        "Game_Design": [fiche("Game Design", "70000000-0000-4000-8000-000000000001", {}, {"tests": "Un test."})],
    }.items():
        (categories / f"{stem}.json").write_text(json.dumps(records, ensure_ascii=False), encoding="utf-8")
    return categories
