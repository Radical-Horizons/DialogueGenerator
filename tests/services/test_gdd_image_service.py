"""Images des fiches du GDD (story 20.20 lot B) : retouche, WebP, index, copie Notion.

Toutes les images sont générées par Pillow dans le test : aucune image d'auteur.
"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

from services.gdd_image_service import (
    COVER_SIZE,
    FILIGRANE_MAX_OPACITY,
    FILIGRANE_SIZE,
    MAX_UPLOAD_BYTES,
    MAX_WEBP_BYTES,
    PORTRAIT_SIZE,
    RETOUCH_BRIGHTNESS_FACTOR,
    GddImageError,
    GddImageService,
    first_notion_image_url,
    normalize_entry_id,
    notion_source_key,
    retouch,
)

ENTRY = "1c36e4d2-1b45-80f2-8124-e9ddf8d9359e"
ENTRY_KEY = "1c36e4d21b4580f28124e9ddf8d9359e"


def _png(size: tuple[int, int] = (300, 400), color: tuple[int, int, int] = (200, 120, 60)) -> bytes:
    """PNG uni de la taille demandée."""
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def _noise_png(size: tuple[int, int]) -> bytes:
    """PNG de bruit : incompressible, pour forcer la baisse de qualité du WebP."""
    buffer = io.BytesIO()
    Image.frombytes("RGB", size, os.urandom(size[0] * size[1] * 3)).save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.fixture
def root(tmp_path: Path) -> Path:
    """Dossier des images, à part des dossiers posés par ``tests/conftest.py``."""
    return tmp_path / "gdd_images"


def _open(path: Path) -> Image.Image:
    """Ouvre un WebP écrit."""
    image = Image.open(path)
    image.load()
    return image


def test_trois_webp_aux_bonnes_tailles_et_sous_200_ko(root: Path) -> None:
    """Un dépôt écrit portrait 192², couverture 960 × 540 et filigrane 520 × 112, chacun ≤ 200 Ko."""
    service = GddImageService(root)
    meta = service.save(ENTRY, _noise_png((1400, 1000)))
    expected = {"portrait": PORTRAIT_SIZE, "cover": COVER_SIZE, "filigrane": FILIGRANE_SIZE}
    for variant, size in expected.items():
        path = service.variant_path(ENTRY, variant)  # type: ignore[arg-type]
        assert path is not None and path.parent.name == ENTRY_KEY
        assert path.stat().st_size <= MAX_WEBP_BYTES
        image = _open(path)
        assert image.format == "WEBP"
        assert image.size == size
    assert meta["source"] == "manual"
    assert len(meta["version"]) == 12
    stored = json.loads((root / ENTRY_KEY / "meta.json").read_text(encoding="utf-8"))
    assert stored["version"] == meta["version"]


def test_retouche_commune_desature_et_assombrit() -> None:
    """Même retouche pour toutes : moins saturée et plus sombre que l'original."""
    out = retouch(Image.new("RGB", (10, 10), (240, 40, 40)))
    r, g, b = out.getpixel((5, 5))
    assert r < 240 * RETOUCH_BRIGHTNESS_FACTOR + 1
    # Désaturé : l'écart entre canaux se resserre.
    assert (r - g) < (240 - 40) * RETOUCH_BRIGHTNESS_FACTOR


def test_portrait_recadre_le_tiers_haut(root: Path) -> None:
    """Image haute : le portrait prend le haut (rouge), pas le bas (bleu)."""
    image = Image.new("RGB", (200, 900), (0, 0, 255))
    image.paste((255, 0, 0), (0, 0, 200, 450))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    service = GddImageService(root)
    service.save(ENTRY, buffer.getvalue())
    portrait = _open(service.variant_path(ENTRY, "portrait")).convert("RGB")  # type: ignore[arg-type]
    r, _g, b = portrait.getpixel((96, 96))
    assert r > b


def test_filigrane_fondu_transparent_a_gauche(root: Path) -> None:
    """Le fondu est intégré au fichier : alpha nul à gauche, ≈ 0,55 à droite."""
    service = GddImageService(root)
    service.save(ENTRY, _png((800, 600)))
    filigrane = _open(service.variant_path(ENTRY, "filigrane")).convert("RGBA")  # type: ignore[arg-type]
    assert filigrane.getpixel((0, 50))[3] <= 3
    right = filigrane.getpixel((FILIGRANE_SIZE[0] - 1, 50))[3]
    assert abs(right - 255 * FILIGRANE_MAX_OPACITY) <= 4


def test_version_change_avec_l_image_et_index(root: Path) -> None:
    """La version suit les octets du portrait ; l'index rend version et source."""
    service = GddImageService(root)
    first = service.save(ENTRY, _png(color=(10, 200, 10)))
    second = service.save(ENTRY, _png(color=(200, 10, 200)))
    assert first["version"] != second["version"]
    assert service.index() == {ENTRY_KEY: {"version": second["version"], "source": "manual"}}
    assert [p.name for p in root.iterdir()] == [ENTRY_KEY]


def test_suppression(root: Path) -> None:
    """``delete`` retire le dossier ; une seconde fois, rien."""
    service = GddImageService(root)
    service.save(ENTRY, _png())
    assert service.delete(ENTRY) is True
    assert service.index() == {}
    assert service.delete(ENTRY) is False
    assert service.variant_path(ENTRY, "portrait") is None


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (b"ceci n'est pas une image", "unreadable"),
        (b"", "unreadable"),
    ],
)
def test_refus_fichier_illisible(root: Path, data: bytes, code: str) -> None:
    """Fichier illisible : refus explicite, rien d'écrit."""
    with pytest.raises(GddImageError) as excinfo:
        GddImageService(root).save(ENTRY, data)
    assert excinfo.value.code == code
    assert not (root / ENTRY_KEY).exists()


def test_refus_format_hors_liste(root: Path) -> None:
    """BMP lisible mais hors PNG / JPEG / WebP / GIF : refusé."""
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20)).save(buffer, format="BMP")
    with pytest.raises(GddImageError) as excinfo:
        GddImageService(root).save(ENTRY, buffer.getvalue())
    assert excinfo.value.code == "unsupported"


def test_refus_trop_gros(root: Path) -> None:
    """Au-delà de 10 Mo (plafond nginx) : refusé avant tout décodage."""
    with pytest.raises(GddImageError) as excinfo:
        GddImageService(root).save(ENTRY, b"0" * (MAX_UPLOAD_BYTES + 1))
    assert excinfo.value.code == "too_large"


@pytest.mark.parametrize("fmt", ["JPEG", "WEBP", "GIF"])
def test_formats_acceptes(root: Path, fmt: str) -> None:
    """JPEG, WebP et GIF passent comme le PNG."""
    buffer = io.BytesIO()
    Image.new("RGB", (120, 90), (90, 30, 30)).save(buffer, format=fmt)
    assert GddImageService(root).save(ENTRY, buffer.getvalue())["version"]


def test_png_transparent_accepte(root: Path) -> None:
    """Un PNG RVBA est posé sur du noir puis retouché."""
    buffer = io.BytesIO()
    Image.new("RGBA", (64, 64), (255, 255, 255, 0)).save(buffer, format="PNG")
    service = GddImageService(root)
    service.save(ENTRY, buffer.getvalue())
    portrait = _open(service.variant_path(ENTRY, "portrait")).convert("RGB")  # type: ignore[arg-type]
    assert max(portrait.getpixel((10, 10))) < 10


def test_atomicite_echec_garde_l_ancienne_image(root: Path) -> None:
    """Un dépôt refusé ne touche pas à l'image en place ni ne laisse de dossier temporaire."""
    service = GddImageService(root)
    first = service.save(ENTRY, _png())
    with pytest.raises(GddImageError):
        service.save(ENTRY, b"pas une image")
    assert service.index()[ENTRY_KEY]["version"] == first["version"]
    assert [p.name for p in root.iterdir()] == [ENTRY_KEY]


def test_id_invalide() -> None:
    """Aucun chemin ne se construit sur une valeur libre."""
    assert normalize_entry_id(ENTRY) == ENTRY_KEY
    for bad in ["../etc", "", "1c36e4d2", "z" * 32, None]:
        with pytest.raises(ValueError):
            normalize_entry_id(bad)


def test_url_notion_propriete_files_d_abord() -> None:
    """Propriété ``files`` (image) d'abord, sinon l'image markdown du préambule puis des sections."""
    record: dict[str, Any] = {
        "sections": {
            "suite": "![](https://s3.example/b/second.png?X-Amz=2)",
            "preamble": "Intro\n![image](https://s3.example/a/first.png?X-Amz=1)",
        }
    }
    page = {
        "properties": {
            "Doc": {"type": "files", "files": [{"type": "file", "file": {"url": "https://s3.example/doc.pdf"}}]},
            "Portrait": {
                "type": "files",
                "files": [{"type": "external", "external": {"url": "https://cdn.example/p.jpg"}}],
            },
        }
    }
    assert first_notion_image_url(record, page) == "https://cdn.example/p.jpg"
    assert first_notion_image_url(record) == "https://s3.example/a/first.png?X-Amz=1"
    assert first_notion_image_url({"sections": {"preamble": "texte seul"}}) is None
    assert first_notion_image_url({}) is None


def test_cle_source_sans_requete() -> None:
    """Les URL S3 signées changent à chaque synchro, leur chemin non."""
    a = notion_source_key("https://prod-files-secure.s3.amazonaws.com/x/y/image.png?X-Amz-Signature=1")
    b = notion_source_key("https://prod-files-secure.s3.amazonaws.com/x/y/image.png?X-Amz-Signature=2#f")
    assert a == b == "https://prod-files-secure.s3.amazonaws.com/x/y/image.png"


def test_copie_notion_respecte_le_depot_manuel(root: Path) -> None:
    """Dépôt manuel jamais écrasé ; même clé source ⇒ aucun téléchargement ; échec rendu, pas levé."""
    service = GddImageService(root)
    calls: list[str] = []

    def fetch(url: str) -> bytes:
        calls.append(url)
        return _png(color=(1, 2, 3))

    first = service.copy_from_notion(ENTRY, "https://s3.example/a.png?sig=1", fetch)
    assert first["status"] == "copied"
    assert service.meta(ENTRY)["source"] == "notion"  # type: ignore[index]
    assert service.copy_from_notion(ENTRY, "https://s3.example/a.png?sig=2", fetch) == {"status": "unchanged"}
    assert len(calls) == 1

    service.save(ENTRY, _png(color=(9, 9, 9)))
    assert service.copy_from_notion(ENTRY, "https://s3.example/b.png", fetch) == {"status": "manual"}
    assert len(calls) == 1

    def broken(_url: str) -> bytes:
        raise ConnectionError("réseau coupé")

    other = "2c36e4d21b4580f28124e9ddf8d9359e"
    failed = service.copy_from_notion(other, "https://s3.example/c.png", broken)
    assert failed["status"] == "error" and "réseau coupé" in failed["error"]
    assert service.meta(other) is None


def test_depot_manuel_pendant_le_telechargement_notion_l_emporte(root: Path) -> None:
    """Un dépôt manuel posé pendant le téléchargement Notion n'est pas écrasé à l'écriture."""
    service = GddImageService(root)
    manual: dict[str, Any] = {}

    def fetch(_url: str) -> bytes:
        # Le router dépose avec sa propre instance, sur la même racine, pendant le téléchargement.
        manual.update(GddImageService(root).save(ENTRY, _png(color=(9, 9, 9))))
        return _png(color=(1, 2, 3))

    assert service.copy_from_notion(ENTRY, "https://s3.example/a.png", fetch) == {"status": "manual"}
    assert service.meta(ENTRY) == manual
    assert service.save(ENTRY, _png(color=(4, 5, 6)), source="notion") == manual
    assert service.meta(ENTRY)["version"] == manual["version"]  # type: ignore[index]


def test_verrou_partage_par_racine(root: Path, tmp_path: Path) -> None:
    """Deux services de la même racine partagent un verrou ; une autre racine, non."""
    from services.gdd_image_service import _root_lock

    assert GddImageService(root)._lock is GddImageService(root)._lock
    assert _root_lock(root) is not _root_lock(tmp_path / "ailleurs")


@pytest.mark.parametrize("property_name", ["Map", "Maps", "Carte du secteur", "Plans"])
def test_url_notion_ignore_une_carte(property_name: str) -> None:
    """Une propriété ``files`` de carte n'est jamais une couverture : l'image du corps l'emporte."""
    record: dict[str, Any] = {"sections": {"preamble": "![](https://s3.example/a/decor.png?X-Amz=1)"}}
    page = {
        "properties": {
            property_name: {
                "type": "files",
                "files": [{"type": "file", "file": {"url": "https://s3.example/map.png"}}],
            },
        }
    }
    assert first_notion_image_url(record, page) == "https://s3.example/a/decor.png?X-Amz=1"
