"""Images des fiches du GDD (story 20.20 lot B, architecture A16).

Seul siège du stockage et de la retouche : un dossier par fiche (``notion_page_id`` en 32 hex),
trois WebP tirés d'une même retouche (portrait, couverture, filigrane) et ``meta.json``. Les
images arrivent par dépôt manuel (route ``PUT /api/v1/gdd-images/{id}``) ou par la synchro
Notion, qui ne remplace jamais un dépôt manuel.
"""
from __future__ import annotations

import hashlib
import io
import json
import logging
import re
import shutil
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Literal, Mapping, Optional
from urllib.parse import urlsplit, urlunsplit

from PIL import Image, ImageEnhance, ImageOps, UnidentifiedImageError

from services.gdd_fiches_service import normalize_id

logger = logging.getLogger(__name__)

ImageVariant = Literal["portrait", "cover", "filigrane"]
IMAGE_VARIANTS: tuple[ImageVariant, ...] = ("portrait", "cover", "filigrane")
ImageSource = Literal["manual", "notion"]

PORTRAIT_SIZE = (192, 192)
COVER_SIZE = (960, 540)
# 2× du filigrane de 260 × 56 px du board `Ambiance`.
FILIGRANE_SIZE = (520, 112)
# Opacité du filigrane à droite ; le fondu part de 0 à gauche.
FILIGRANE_MAX_OPACITY = 0.55
# Retouche commune à toutes les images (A16) : même désaturation, même assombrissement.
RETOUCH_COLOR_FACTOR = 0.8
RETOUCH_BRIGHTNESS_FACTOR = 0.85
# Centre vertical des recadrages portrait et filigrane : le tiers haut (visage).
UPPER_THIRD = 1 / 3

MAX_WEBP_BYTES = 200 * 1024
# Même plafond que nginx en production (`client_max_body_size 10m` sur `/api`) : au-delà, l'auteur
# recevrait la page 413 de nginx au lieu d'un message lisible.
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
WEBP_START_QUALITY = 82
WEBP_QUALITY_STEP = 8
WEBP_MIN_QUALITY = 40
WEBP_DOWNSCALE_FACTOR = 0.85
ACCEPTED_FORMATS = frozenset({"PNG", "JPEG", "WEBP", "GIF"})
NOTION_FETCH_TIMEOUT_SECONDS = 15.0
VERSION_LENGTH = 12

# Préfixe des avertissements de la synchro : jamais bloquants pour la promotion miroir.
IMAGE_COPY_WARNING_PREFIX = "Image non copiée"

_ENTRY_ID_RE = re.compile(r"^[0-9a-f]{32}$")
_MARKDOWN_IMAGE_RE = re.compile(r"!\[[^\]]*\]\((\S+?)(?:\s+\"[^\"]*\")?\)")
_IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp", ".gif")

ImageFetcher = Callable[[str], bytes]
ErrorCode = Literal["too_large", "unreadable", "unsupported"]


class GddImageError(ValueError):
    """Fichier refusé : trop gros, illisible ou d'un format non pris en charge."""

    def __init__(self, code: ErrorCode, message: str) -> None:
        """Erreur de dépôt.

        Args:
            code: ``too_large``, ``unreadable`` ou ``unsupported``.
            message: Phrase affichable à l'auteur.
        """
        super().__init__(message)
        self.code: ErrorCode = code
        self.message = message


def normalize_entry_id(value: str | None) -> str:
    """Clé d'une fiche : ``notion_page_id`` sans tirets, en minuscules (32 hex).

    Args:
        value: Id Notion avec ou sans tirets.

    Returns:
        L'id normalisé.

    Raises:
        ValueError: Si la valeur n'est pas un id Notion (aucun chemin ne se construit sur elle).
    """
    normalized = normalize_id(value)
    if not _ENTRY_ID_RE.match(normalized):
        raise ValueError(f"Id de fiche invalide : {value!r}")
    return normalized


def notion_source_key(url: str) -> str:
    """Clé stable d'une image Notion : l'URL sans chaîne de requête ni fragment.

    Les URL S3 signées changent à chaque synchro ; leur chemin, non.

    Args:
        url: URL lue dans la page.

    Returns:
        L'URL sans ``?…`` ni ``#…``.
    """
    parts = urlsplit(url.strip())
    return urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))


def _looks_like_image_url(url: str) -> bool:
    """Vrai si le chemin de l'URL finit par une extension d'image."""
    return urlsplit(url).path.lower().endswith(_IMAGE_EXTENSIONS)


# Une carte (« Map » des Lieux, « Plan »…) n'est pas une illustration : la prendre pour
# couverture montrerait un plan à l'accueil des scènes.
_MAP_PROPERTY_RE = re.compile(r"\b(maps?|cartes?|plans?)\b", re.IGNORECASE)


def _files_property_image_url(page: Mapping[str, Any]) -> Optional[str]:
    """Première URL d'image d'une propriété Notion de type ``files``, cartes exclues."""
    properties = page.get("properties")
    if not isinstance(properties, Mapping):
        return None
    for name, prop in properties.items():
        if not isinstance(prop, Mapping) or prop.get("type") != "files":
            continue
        if _MAP_PROPERTY_RE.search(str(name)):
            continue
        for item in prop.get("files") or []:
            if not isinstance(item, Mapping):
                continue
            inner = item.get(str(item.get("type") or ""))
            url = inner.get("url") if isinstance(inner, Mapping) else None
            if isinstance(url, str) and url.strip() and _looks_like_image_url(url):
                return url.strip()
    return None


def _sections_image_url(record: Mapping[str, Any]) -> Optional[str]:
    """Première image markdown ``![](…)`` des sections, préambule en tête."""
    sections = record.get("sections")
    if not isinstance(sections, Mapping):
        return None
    ordered = sorted(sections.items(), key=lambda item: 0 if item[0] == "preamble" else 1)
    for _key, text in ordered:
        if not isinstance(text, str):
            continue
        match = _MARKDOWN_IMAGE_RE.search(text)
        if match and match.group(1).startswith(("http://", "https://")):
            return match.group(1)
    return None


def first_notion_image_url(
    record: Mapping[str, Any], page: Optional[Mapping[str, Any]] = None
) -> Optional[str]:
    """Image d'une fiche synchronisée : propriété ``files`` d'abord (hors cartes), sinon corps.

    La synchro range les images du corps de page en markdown dans ``sections``
    (``personnages/Voknir_….json``) ; les propriétés ``files`` ne survivent qu'aplaties dans
    ``values``, d'où la page brute en second argument.

    Args:
        record: Enregistrement GDD écrit par la synchro.
        page: Page Notion brute (propriétés), si disponible.

    Returns:
        L'URL de la première image, ou ``None``.
    """
    if page is not None:
        url = _files_property_image_url(page)
        if url:
            return url
    return _sections_image_url(record)


def fetch_image_bytes(url: str) -> bytes:
    """Télécharge une image (synchro Notion) : 15 s, 10 Mo au plus.

    Args:
        url: URL signée lue dans la page.

    Returns:
        Les octets de l'image.

    Raises:
        GddImageError: Au-delà de 10 Mo.
        httpx.HTTPError: Échec réseau ou statut d'erreur.
    """
    import httpx

    with httpx.Client(timeout=NOTION_FETCH_TIMEOUT_SECONDS, follow_redirects=True) as client:
        with client.stream("GET", url) as response:
            response.raise_for_status()
            buffer = bytearray()
            for chunk in response.iter_bytes():
                buffer.extend(chunk)
                if len(buffer) > MAX_UPLOAD_BYTES:
                    raise GddImageError("too_large", "Image de plus de 10 Mo.")
            return bytes(buffer)


def _crop_box(width: int, height: int, ratio: float, center_y: float) -> tuple[int, int, int, int]:
    """Plus grand cadre de rapport ``ratio`` (largeur / hauteur), centré horizontalement.

    Args:
        width: Largeur de l'image.
        height: Hauteur de l'image.
        ratio: Rapport largeur / hauteur voulu.
        center_y: Centre vertical du cadre, en fraction de la hauteur (borné à l'image).

    Returns:
        ``(gauche, haut, droite, bas)``.
    """
    if width / height > ratio:
        crop_h = height
        crop_w = max(1, round(height * ratio))
    else:
        crop_w = width
        crop_h = max(1, round(width / ratio))
    left = (width - crop_w) // 2
    top = round(height * center_y - crop_h / 2)
    top = min(max(top, 0), height - crop_h)
    return left, top, left + crop_w, top + crop_h


def _fit(image: Image.Image, size: tuple[int, int], center_y: float) -> Image.Image:
    """Recadre au rapport de ``size`` puis redimensionne."""
    box = _crop_box(image.width, image.height, size[0] / size[1], center_y)
    return image.crop(box).resize(size, Image.Resampling.LANCZOS)


def _horizontal_fade(size: tuple[int, int]) -> Image.Image:
    """Masque alpha du filigrane : transparent à gauche, ``FILIGRANE_MAX_OPACITY`` à droite."""
    width, height = size
    top = round(255 * FILIGRANE_MAX_OPACITY)
    row = Image.new("L", (width, 1))
    row.putdata([round(top * x / max(1, width - 1)) for x in range(width)])
    return row.resize((width, height), Image.Resampling.NEAREST)


def _encode_webp(image: Image.Image) -> bytes:
    """WebP de 200 Ko au plus : qualité décroissante, puis réduction d'échelle.

    Args:
        image: Image RVB ou RVBA.

    Returns:
        Les octets WebP.
    """
    current = image
    while True:
        quality = WEBP_START_QUALITY
        while quality >= WEBP_MIN_QUALITY:
            buffer = io.BytesIO()
            current.save(buffer, format="WEBP", quality=quality, method=6)
            data = buffer.getvalue()
            if len(data) <= MAX_WEBP_BYTES:
                return data
            quality -= WEBP_QUALITY_STEP
        smaller = (
            max(1, round(current.width * WEBP_DOWNSCALE_FACTOR)),
            max(1, round(current.height * WEBP_DOWNSCALE_FACTOR)),
        )
        if smaller == current.size:
            return data
        current = current.resize(smaller, Image.Resampling.LANCZOS)


def _decode(data: bytes) -> Image.Image:
    """Lit et vérifie un fichier déposé.

    Raises:
        GddImageError: Trop gros, illisible ou format hors PNG / JPEG / WebP / GIF.
    """
    if len(data) > MAX_UPLOAD_BYTES:
        raise GddImageError("too_large", "Image de plus de 10 Mo.")
    try:
        image = Image.open(io.BytesIO(data))
        image_format = (image.format or "").upper()
        if image_format not in ACCEPTED_FORMATS:
            raise GddImageError(
                "unsupported", "Format non pris en charge : PNG, JPEG, WebP ou GIF seulement."
            )
        image.load()
    except GddImageError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise GddImageError("unreadable", "Fichier illisible : ce n'est pas une image.") from exc
    return image


def retouch(image: Image.Image) -> Image.Image:
    """Retouche unique et commune (A16), avant tout recadrage.

    Orientation EXIF, RVB (la transparence est posée sur du noir), désaturation puis
    assombrissement aux mêmes facteurs pour toutes les images.

    Args:
        image: Image décodée.

    Returns:
        Image RVB retouchée.
    """
    oriented = ImageOps.exif_transpose(image) or image
    if oriented.mode in ("RGBA", "LA", "P"):
        rgba = oriented.convert("RGBA")
        base = Image.new("RGB", rgba.size, (0, 0, 0))
        base.paste(rgba, mask=rgba.getchannel("A"))
        rgb = base
    else:
        rgb = oriented.convert("RGB")
    rgb = ImageEnhance.Color(rgb).enhance(RETOUCH_COLOR_FACTOR)
    return ImageEnhance.Brightness(rgb).enhance(RETOUCH_BRIGHTNESS_FACTOR)


def render_variants(data: bytes) -> dict[ImageVariant, bytes]:
    """Les trois WebP d'un fichier déposé.

    Args:
        data: Octets du fichier.

    Returns:
        ``{portrait, cover, filigrane}`` en WebP, chacun ≤ 200 Ko.

    Raises:
        GddImageError: Fichier refusé.
    """
    image = retouch(_decode(data))
    portrait = _fit(image, PORTRAIT_SIZE, UPPER_THIRD)
    cover = _fit(image, COVER_SIZE, 0.5)
    filigrane = _fit(image, FILIGRANE_SIZE, UPPER_THIRD).convert("RGBA")
    filigrane.putalpha(_horizontal_fade(FILIGRANE_SIZE))
    return {
        "portrait": _encode_webp(portrait),
        "cover": _encode_webp(cover),
        "filigrane": _encode_webp(filigrane),
    }


_ROOT_LOCKS: dict[str, threading.Lock] = {}
_ROOT_LOCKS_GUARD = threading.Lock()


def _root_lock(root: Path) -> threading.Lock:
    """Verrou partagé par tous les services d'une même racine.

    Le router et la synchro créent chacun leur ``GddImageService`` : un verrou par instance ne
    sérialiserait rien entre un dépôt et une copie Notion.
    """
    key = str(root.resolve())
    with _ROOT_LOCKS_GUARD:
        lock = _ROOT_LOCKS.get(key)
        if lock is None:
            lock = _ROOT_LOCKS[key] = threading.Lock()
        return lock


class GddImageService:
    """Stockage des images par fiche sous ``root`` (``data/gdd_images/`` en production)."""

    def __init__(self, root: Path) -> None:
        """Service lié à un dossier racine.

        Args:
            root: Dossier des images (créé au premier dépôt).
        """
        self._root = root
        self._lock = _root_lock(root)

    @property
    def root(self) -> Path:
        """Dossier racine des images."""
        return self._root

    def _entry_dir(self, entry_id: str) -> Path:
        """Dossier d'une fiche (id déjà normalisé)."""
        return self._root / entry_id

    def meta(self, entry_id: str) -> Optional[dict[str, Any]]:
        """``meta.json`` d'une fiche, ou ``None`` sans image.

        Args:
            entry_id: Id Notion (avec ou sans tirets).
        """
        path = self._entry_dir(normalize_entry_id(entry_id)) / "meta.json"
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return None
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("meta.json illisible pour l'image %s : %s", entry_id, exc)
            return None
        return payload if isinstance(payload, dict) else None

    def variant_path(self, entry_id: str, variant: ImageVariant) -> Optional[Path]:
        """Fichier WebP d'une variante, ou ``None`` s'il n'existe pas.

        Args:
            entry_id: Id Notion.
            variant: ``portrait``, ``cover`` ou ``filigrane``.
        """
        if variant not in IMAGE_VARIANTS:
            raise ValueError(f"Variante inconnue : {variant!r}")
        path = self._entry_dir(normalize_entry_id(entry_id)) / f"{variant}.webp"
        return path if path.is_file() else None

    def index(self) -> dict[str, dict[str, str]]:
        """``{id: {version, source}}`` de toutes les fiches qui ont une image."""
        out: dict[str, dict[str, str]] = {}
        if not self._root.is_dir():
            return out
        for child in self._root.iterdir():
            if not child.is_dir() or not _ENTRY_ID_RE.match(child.name):
                continue
            meta = self.meta(child.name)
            if meta and isinstance(meta.get("version"), str):
                out[child.name] = {"version": meta["version"], "source": str(meta.get("source") or "manual")}
        return out

    def save(
        self,
        entry_id: str,
        data: bytes,
        *,
        source: ImageSource = "manual",
        notion_source_key_value: Optional[str] = None,
    ) -> dict[str, Any]:
        """Retouche et enregistre une image : les trois WebP et ``meta.json``, d'un bloc.

        Le dossier est écrit à part puis mis en place : un lecteur ne voit jamais un trio
        incomplet.

        Args:
            entry_id: Id Notion de la fiche.
            data: Octets du fichier.
            source: ``manual`` (dépôt) ou ``notion`` (synchro).
            notion_source_key_value: Clé source (synchro), pour ne pas recopier la même image.

        Returns:
            Le ``meta.json`` écrit ; pour une copie Notion arrivée après un dépôt manuel, le
            ``meta.json`` du dépôt, intact.

        Raises:
            GddImageError: Fichier refusé.
            ValueError: Id invalide.
        """
        key = normalize_entry_id(entry_id)
        variants = render_variants(data)
        meta: dict[str, Any] = {
            "source": source,
            "version": hashlib.sha256(variants["portrait"]).hexdigest()[:VERSION_LENGTH],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        if notion_source_key_value:
            meta["notion_source_key"] = notion_source_key_value
        with self._lock:
            # Un dépôt manuel arrivé pendant le téléchargement Notion l'emporte.
            if source == "notion":
                current = self.meta(key)
                if current and current.get("source") == "manual":
                    return current
            self._root.mkdir(parents=True, exist_ok=True)
            staging = self._root / f".tmp-{key}-{uuid.uuid4().hex}"
            staging.mkdir()
            try:
                for variant, payload in variants.items():
                    (staging / f"{variant}.webp").write_bytes(payload)
                (staging / "meta.json").write_text(
                    json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
                )
                self._swap_in(staging, self._entry_dir(key))
            except OSError:
                shutil.rmtree(staging, ignore_errors=True)
                raise
        return meta

    def _swap_in(self, staging: Path, target: Path) -> None:
        """Remplace ``target`` par ``staging`` (Windows ne remplace pas un dossier en un geste)."""
        retired: Optional[Path] = None
        if target.exists():
            retired = target.with_name(f".old-{target.name}-{uuid.uuid4().hex}")
            target.rename(retired)
        try:
            staging.rename(target)
        except OSError:
            if retired is not None:
                retired.rename(target)
            raise
        if retired is not None:
            shutil.rmtree(retired, ignore_errors=True)

    def delete(self, entry_id: str) -> bool:
        """Retire l'image d'une fiche.

        Args:
            entry_id: Id Notion.

        Returns:
            Vrai si une image a été retirée.
        """
        target = self._entry_dir(normalize_entry_id(entry_id))
        with self._lock:
            if not target.exists():
                return False
            retired = target.with_name(f".old-{target.name}-{uuid.uuid4().hex}")
            target.rename(retired)
            shutil.rmtree(retired, ignore_errors=True)
        return True

    def copy_from_notion(
        self, entry_id: str, url: str, fetch: ImageFetcher = fetch_image_bytes
    ) -> dict[str, Any]:
        """Copie l'image d'une page Notion, sans jamais écraser un dépôt manuel.

        Ne lève jamais : une erreur est journalisée et rendue (la synchro continue).

        Args:
            entry_id: Id Notion de la fiche.
            url: URL de l'image (signée, elle expire).
            fetch: Téléchargeur (injectable pour les tests).

        Returns:
            ``{"status": "copied"|"manual"|"unchanged"|"error", "error"?: str, "version"?: str}``.
        """
        try:
            key = normalize_entry_id(entry_id)
        except ValueError as exc:
            return {"status": "error", "error": str(exc)}
        meta = self.meta(key)
        if meta and meta.get("source") == "manual":
            return {"status": "manual"}
        source_key = notion_source_key(url)
        if meta and meta.get("notion_source_key") == source_key:
            return {"status": "unchanged"}
        try:
            data = fetch(url)
            written = self.save(key, data, source="notion", notion_source_key_value=source_key)
        except GddImageError as exc:
            logger.warning("Image Notion refusée pour %s : %s", key, exc.message)
            return {"status": "error", "error": exc.message}
        except Exception as exc:  # noqa: BLE001 — réseau, disque : la synchro ne doit jamais tomber
            logger.warning("Copie de l'image Notion impossible pour %s : %s", key, exc)
            return {"status": "error", "error": f"{type(exc).__name__}: {exc}"}
        if written.get("source") == "manual":
            return {"status": "manual"}
        return {"status": "copied", "version": written["version"]}


# Lu à l'appel : la fixture ``isolated_local_state`` de ``tests/conftest.py`` le redirige.
_GDD_IMAGES_ROOT = Path(__file__).resolve().parent.parent / "data" / "gdd_images"


def default_gdd_images_root() -> Path:
    """``data/gdd_images/`` à la racine du dépôt."""
    return _GDD_IMAGES_ROOT
