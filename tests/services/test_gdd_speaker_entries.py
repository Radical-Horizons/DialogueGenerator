"""Locuteur d'une scène → fiche Personnage (portraits de l'accueil sans fiche de scène)."""
from __future__ import annotations

import json
from pathlib import Path

from services.gdd_speaker_entries import character_index, speaker_entry_ids


def _fiche(root: Path, name: str, page_id: str) -> None:
    """Écrit une fiche Personnage en shard."""
    folder = root / "personnages"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{page_id}.json").write_text(
        json.dumps({"Nom": name, "notion_page_id": page_id}, ensure_ascii=False),
        encoding="utf-8",
    )


LIRA = "1bc6e4d2-1b45-8013-831b-e5a42c40dd2f"
ORVEN = "1c36e4d2-1b45-80f2-8124-e9ddf8d9359e"
SETHKOR = "1ae6e4d2-1b45-80d1-9290-fe72cf1375d7"
BRASK = "1b46e4d2-1b45-8081-992e-febbfed44a5d"


def test_resolves_exact_comma_and_prefix_names(tmp_path: Path) -> None:
    """Nom exact (apostrophes unifiées), épithète après virgule retirée, prénom seul."""
    _fiche(tmp_path, "Lira de l’Aube Grise", LIRA)
    _fiche(tmp_path, "Orven Tal'Mereth", ORVEN)
    _fiche(tmp_path, "Seth-Kor Vanaru", SETHKOR)
    _fiche(tmp_path, "Brask T’mor", BRASK)

    resolved = speaker_entry_ids(
        character_index(tmp_path),
        [
            "Lira de l'Aube Grise",
            "Lira",
            "Orven Tal'Mereth, le passeur",
            "Seth-Kor Vanaru, l’Archiviste",
            "brask t'mor",
            "Inconnu",
        ],
    )

    assert resolved == {
        "Lira de l'Aube Grise": LIRA.replace("-", ""),
        "Lira": LIRA.replace("-", ""),
        "Orven Tal'Mereth, le passeur": ORVEN.replace("-", ""),
        "Seth-Kor Vanaru, l’Archiviste": SETHKOR.replace("-", ""),
        "brask t'mor": BRASK.replace("-", ""),
    }


def test_ambiguous_prefix_resolves_nothing(tmp_path: Path) -> None:
    """Deux fiches commencent par le même prénom : aucun portrait plutôt qu'un faux."""
    _fiche(tmp_path, "Mira Sol", "11111111-1111-1111-1111-111111111111")
    _fiche(tmp_path, "Mira Kandar", "22222222-2222-2222-2222-222222222222")

    assert speaker_entry_ids(character_index(tmp_path), ["Mira", "Mir"]) == {}


def test_missing_characters_folder_resolves_nothing(tmp_path: Path) -> None:
    """Sans dossier ``personnages`` (GDD absent), rien n'est résolu."""
    assert speaker_entry_ids(character_index(tmp_path), ["Lira"]) == {}


def test_index_follows_a_new_fiche(tmp_path: Path) -> None:
    """Une fiche ajoutée par une synchro est vue au listing suivant (cache par empreinte)."""
    _fiche(tmp_path, "Orven Tal'Mereth", ORVEN)
    assert speaker_entry_ids(character_index(tmp_path), ["Lira"]) == {}
    _fiche(tmp_path, "Lira de l’Aube Grise", LIRA)
    assert speaker_entry_ids(character_index(tmp_path), ["Lira"]) == {"Lira": LIRA.replace("-", "")}
