"""Configuration à deux étages : une base versionnée et une surcharge locale ignorée par git.

``config/llm_config.json`` arrive avec le code et change à chaque version ; ce que
l'administrateur règle depuis l'application vit à côté, dans ``llm_config.local.json``, et ne
contient que ce qui diffère de la base. Un déploiement remplace l'une sans toucher à l'autre.

La surcharge suit JSON Merge Patch (RFC 7396) : une clé à ``null`` retire celle de la base.
"""
from __future__ import annotations

import json
import logging
from collections.abc import Mapping
from copy import deepcopy
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from services.atomic_io import unlink_with_retry, write_text_atomic

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Collection:
    """Section dont les éléments se fusionnent un par un : modèles, tarifs, sources.

    Attributes:
        usable_alone: Clés sans lesquelles un élément absent de la base ne vaut rien. La retouche
            locale d'un élément que la base a retiré depuis ne les porte pas : elle disparaît
            avec lui, au lieu de laisser un modèle sans nom.
        id_key: Clé d'identité quand la section est une liste ; ``None`` quand c'est un objet.
    """

    usable_alone: frozenset[str]
    id_key: str | None = None


Collections = Mapping[str, Collection]

LLM_CONFIG_COLLECTIONS: Final[Collections] = {
    "available_models": Collection(frozenset({"api_identifier"}), id_key="api_identifier"),
}
LLM_PRICING_COLLECTIONS: Final[Collections] = {
    "models": Collection(frozenset({"input_price_per_1M", "output_price_per_1M"})),
}
GDD_SYNC_COLLECTIONS: Final[Collections] = {
    "sources": Collection(frozenset({"category_file", "notion_id"}), id_key="category_file"),
}

#: Fichiers versionnés que l'application modifie, relatifs à la racine du dépôt.
LAYERED_FILES: Final[Mapping[str, Collections]] = {
    "config/llm_config.json": LLM_CONFIG_COLLECTIONS,
    "config/llm_pricing.json": LLM_PRICING_COLLECTIONS,
    "data/gdd_notion_sync/settings.json": GDD_SYNC_COLLECTIONS,
}


class ConfigUnreadableError(OSError):
    """Base ou surcharge illisible : l'enregistrer effacerait ce qu'elle contenait."""


def local_path_of(base_path: Path) -> Path:
    """Chemin de la surcharge locale d'un fichier versionné (``x.json`` → ``x.local.json``)."""
    return base_path.with_name(f"{base_path.stem}.local.json")


def merge(
    base: Mapping[str, Any], patch: Mapping[str, Any], collections: Collections | None = None
) -> dict[str, Any]:
    """Applique une surcharge à une base.

    Args:
        base: Contenu versionné.
        patch: Surcharge produite par ``difference``.
        collections: Sections de premier niveau fusionnées élément par élément.

    Returns:
        La configuration effective, sans rien partager avec les deux entrées.
    """
    merged = deepcopy(dict(base))
    for key, change in patch.items():
        collection = (collections or {}).get(key)
        if change is None:
            merged.pop(key, None)
        elif collection is not None and isinstance(change, dict):
            merged[key] = _merge_collection(merged.get(key), change, collection)
        elif isinstance(change, dict) and isinstance(merged.get(key), dict):
            merged[key] = merge(merged[key], change)
        else:
            merged[key] = deepcopy(change)
    return merged


def difference(
    base: Mapping[str, Any], effective: Mapping[str, Any], collections: Collections | None = None
) -> dict[str, Any]:
    """Calcule la surcharge qui mène de la base à une configuration effective.

    Une valeur ``None`` compte comme une absence : c'est ainsi que se lisent ces fichiers.

    Args:
        base: Contenu versionné.
        effective: Configuration voulue.
        collections: Sections de premier niveau comparées élément par élément.

    Returns:
        La plus petite surcharge ; vide quand les deux se valent.
    """
    patch: dict[str, Any] = {}
    for key in [*effective, *(name for name in base if name not in effective)]:
        before, after = base.get(key), effective.get(key)
        if before == after:
            continue
        collection = (collections or {}).get(key)
        if after is None:
            patch[key] = None
        elif collection is not None:
            patch[key] = _collection_difference(before, after, collection)
        elif isinstance(before, dict) and isinstance(after, dict):
            patch[key] = difference(before, after)
        else:
            patch[key] = deepcopy(after)
    return {key: change for key, change in patch.items() if change != {} or key not in base}


def _by_identity(section: Any, collection: Collection) -> dict[str, Any] | None:
    """Éléments d'une section (absente : aucun) ; ``None`` si l'un d'eux n'a pas sa propre identité."""
    if section is None:
        return {}
    if collection.id_key is None:
        return section if isinstance(section, dict) else None
    if not isinstance(section, list):
        return None
    items: dict[str, Any] = {}
    for item in section:
        identity = item.get(collection.id_key) if isinstance(item, dict) else None
        if not isinstance(identity, str) or identity in items:
            return None
        items[identity] = item
    return items


def _merge_collection(section: Any, changes: Mapping[str, Any], collection: Collection) -> Any:
    """Fusionne une section élément par élément ; les ajouts locaux viennent après la base."""
    items = dict(_by_identity(section, collection) or {})
    for identity, change in changes.items():
        if change is None:
            items.pop(identity, None)
        elif identity in items:
            items[identity] = merge(items[identity], change)
        elif collection.usable_alone <= set(change):
            items[identity] = deepcopy(change)
    return items if collection.id_key is None else list(items.values())


def _collection_difference(before: Any, after: Any, collection: Collection) -> Any:
    """Changements élément par élément ; la section entière si elle n'est pas identifiable."""
    old = _by_identity(before, collection)
    new = _by_identity(after, collection)
    if old is None or new is None:
        return deepcopy(after)
    changes: dict[str, Any] = {}
    for identity, item in new.items():
        if identity not in old:
            changes[identity] = deepcopy(item)
        elif change := difference(old[identity], item):
            changes[identity] = change
    changes.update({identity: None for identity in old if identity not in new})
    return changes


class LayeredConfigFile:
    """Fichier versionné lu avec sa surcharge locale ; seule la surcharge s'écrit.

    Attributes:
        base_path: Fichier versionné, jamais modifié.
        local_path: Surcharge locale, absente tant que rien ne diffère de la base.
    """

    def __init__(self, base_path: Path, collections: Collections) -> None:
        """Décrit la paire de fichiers, sans la lire.

        Args:
            base_path: Fichier versionné.
            collections: Sections fusionnées élément par élément.
        """
        self.base_path = base_path
        self.local_path = local_path_of(base_path)
        self._collections = collections
        self._unreadable: Path | None = None

    def load(self) -> dict[str, Any]:
        """Lit la configuration effective.

        Returns:
            Base et surcharge fusionnées. Un fichier absent vaut un objet vide. Un fichier
            illisible aussi, avec une erreur au journal, mais ``save`` est alors refusé.
        """
        self._unreadable = None
        return merge(self._read(self.base_path), self._read(self.local_path), self._collections)

    def load_base(self) -> dict[str, Any]:
        """Lit la version livrée, sans la surcharge."""
        return self._read(self.base_path)

    def save(self, effective: Mapping[str, Any], shipped: Mapping[str, Any] | None = None) -> None:
        """Enregistre une configuration effective : seul ce qui diffère de la base est écrit.

        Args:
            effective: Configuration complète.
            shipped: Base telle que livrée, quand celle du disque a été modifiée sur place.

        Raises:
            ConfigUnreadableError: Un des deux fichiers était illisible au dernier chargement.
            OSError: Écriture impossible ; la surcharge précédente est intacte.
        """
        base = self.load_base()
        if self._unreadable is not None:
            raise ConfigUnreadableError(
                f"{self._unreadable} est illisible : réparez-le puis relancez l'application."
            )
        patch = difference(base if shipped is None else shipped, effective, self._collections)
        if patch:
            write_text_atomic(
                self.local_path, json.dumps(patch, ensure_ascii=False, indent=2) + "\n"
            )
        else:
            unlink_with_retry(self.local_path)

    def stamp(self) -> tuple[tuple[int, int] | None, ...]:
        """Empreinte des deux fichiers, pour savoir si un autre lecteur doit les relire."""
        return tuple(self._stamp_of(path) for path in (self.base_path, self.local_path))

    @staticmethod
    def _stamp_of(path: Path) -> tuple[int, int] | None:
        try:
            status = path.stat()
        except OSError:
            return None
        return status.st_mtime_ns, status.st_size

    def _read(self, path: Path) -> dict[str, Any]:
        try:
            content = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as error:
            logger.error("Configuration illisible, ignorée : %s (%s)", path, error)
        else:
            if isinstance(content, dict):
                return content
            logger.error("Configuration ignorée, un objet JSON est attendu : %s", path)
        self._unreadable = path
        return {}
