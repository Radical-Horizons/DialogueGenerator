"""Disque local de la synchro GDD Notion : dossiers, empreintes, suites d'une écriture."""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from services.gdd_context_refresh import clear_gdd_runtime_caches
from services.gdd_image_service import (
    IMAGE_COPY_WARNING_PREFIX,
    GddImageService,
    default_gdd_images_root,
)
from services.gdd_notion_atomic_io import write_json_atomic
from services.gdd_notion_manifest import GddNotionManifest, content_digest
from services.gdd_notion_sync_errors import GddCategoryFileUnreadableError
from services.gdd_notion_sync_mapper import merge_records_by_nom
from services.gdd_notion_sync_mirror import resolve_gdd_live_path_for_category_file
from services.gdd_notion_sync_utils import (
    category_stem_to_list_category_key,
    notion_id_short,
    redact_notion_token_from_text,
)
from services.gdd_shard_filenames import write_gdd_shard_atomic

logger = logging.getLogger(__name__)

# Copie de l'image d'une fiche : ``(page_id, url) -> {"status", "error"?}``, ne lève jamais.
ImageCopier = Callable[[str, str], Dict[str, Any]]


#: Début de l'avertissement d'un rechargement raté, tel que l'opérateur le lit.
CONTEXT_NOT_RELOADED = "Contexte GDD non rechargé, relancer une synchronisation"


def default_image_copier(page_id: str, url: str) -> Dict[str, Any]:
    """Copie réelle vers ``data/gdd_images/`` (téléchargement par ``httpx``)."""
    return GddImageService(default_gdd_images_root()).copy_from_notion(page_id, url)


@dataclass(frozen=True)
class GddSyncWorkspace:
    """Où la synchro lit et écrit, et ce qu'une écriture entraîne.

    Attributes:
        gdd_root: Dossier ``GDD_categories`` servi à l'application (le « live »).
        manifest_path: Manifeste des dates d'édition Notion.
        checkpoint_dir: Dossier du point de reprise d'une sync complète.
        image_copier: Copie de l'image d'une fiche.
        after_gdd_disk_mutation: Rappel après écriture dans ``gdd_root``.
    """

    gdd_root: Path
    manifest_path: Path
    checkpoint_dir: Path
    image_copier: ImageCopier
    after_gdd_disk_mutation: Optional[Callable[[], None]]

    def _category_digest(self, cat_file: str) -> Optional[str]:
        """Empreinte actuelle d'une catégorie sur le disque (``None`` si absente)."""
        return content_digest(
            resolve_gdd_live_path_for_category_file(self.gdd_root, cat_file)
        )

    def category_changed_outside_sync(
        self, cat_file: str, manifest: GddNotionManifest
    ) -> bool:
        """True si la catégorie n'est plus celle que la dernière sync a écrite.

        Un déploiement (``git reset --hard``) ou un changement de branche remet d'anciennes
        fiches alors que le manifeste, hors dépôt, les dit encore à jour. Sans empreinte
        enregistrée (manifeste antérieur), rien n'est invalidé.
        """
        recorded = manifest.category_digests.get(cat_file)
        return recorded is not None and recorded != self._category_digest(cat_file)

    def record_category_digests(
        self, cat_files: List[str], manifest: GddNotionManifest
    ) -> None:
        """Note dans le manifeste l'empreinte des catégories qui viennent d'être écrites."""
        for cat_file in cat_files:
            digest = self._category_digest(cat_file)
            if digest is None:
                manifest.category_digests.pop(cat_file, None)
            else:
                manifest.category_digests[cat_file] = digest

    def copy_record_images(self, images: List[Tuple[str, str]]) -> List[str]:
        """Copie l'image de chaque fiche écrite ; rend les avertissements (jamais bloquants).

        Args:
            images: ``(page_id, url)`` des fiches écrites qui portent une image.

        Returns:
            Une ligne ``IMAGE_COPY_WARNING_PREFIX …`` par échec.
        """
        warnings: List[str] = []
        for page_id, url in images:
            result = self.image_copier(page_id, url)
            if result.get("status") == "error":
                warnings.append(
                    f"{IMAGE_COPY_WARNING_PREFIX} ({notion_id_short(page_id)}) : "
                    f"{redact_notion_token_from_text(str(result.get('error') or 'erreur inconnue'))}"
                )
        return warnings

    def refresh_gdd_context(self) -> List[str]:
        """Vide le cache fichier GDD puis recharge le ContextBuilder si hook configuré (Story 3.9).

        Returns:
            Un avertissement si le rechargement a échoué : les fichiers écrits, eux, sont en
            place, donc l'écriture n'est jamais annoncée comme échouée.
        """
        clear_gdd_runtime_caches()
        hook = self.after_gdd_disk_mutation
        if hook is None:
            return []
        try:
            hook()
        except Exception as exc:
            logger.warning(
                "after_gdd_disk_mutation a échoué (fichiers GDD déjà à jour sur disque): %s",
                exc,
                exc_info=True,
            )
            detail = redact_notion_token_from_text(str(exc)) or type(exc).__name__
            return [f"{CONTEXT_NOT_RELOADED} : {detail}"]
        return []


def _records_on_disk(path: Path) -> List[Dict[str, Any]]:
    """Fiches d'une base tenue en un seul fichier ; aucune si elle n'a jamais été écrite.

    Raises:
        GddCategoryFileUnreadableError: Fichier illisible : y fusionner une fiche effacerait toutes les autres.
    """
    if not path.exists():
        return []
    try:
        records = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise GddCategoryFileUnreadableError(
            f"{path.name} est illisible (marques de conflit git ?). "
            "Lancer une synchronisation complète : elle relit toute la base."
        ) from exc
    return records if isinstance(records, list) else []


def write_category_records(
    root: Path,
    cat_file: str,
    records: List[Tuple[str, Dict[str, Any]]],
    *,
    replace: bool = False,
) -> List[str]:
    """Écrit des fiches dans leur base : un fichier par fiche, ou le fichier de la base entière.

    Args:
        root: GDD servi à l'application, ou staging d'une sync complète.
        cat_file: ``category_file`` de la base.
        records: ``(page_id, enregistrement)`` des fiches lues.
        replace: Le fichier de la base ne garde rien de ce qu'il contenait ; sinon chaque fiche
            y remplace la sienne.

    Returns:
        Chemin de chaque fiche écrite, relatif à ``root``.

    Raises:
        ValueError: Sans ``replace``, base en un seul fichier illisible ; rien n'est écrit.
    """
    list_key = category_stem_to_list_category_key(Path(cat_file).stem)
    if list_key is not None:
        return [
            f"{list_key}/{write_gdd_shard_atomic(root / list_key, record, page_id).name}"
            for page_id, record in records
        ]
    path = root / cat_file
    written = [record for _page_id, record in records]
    if not replace:
        written = merge_records_by_nom(_records_on_disk(path), written)
    write_json_atomic(path, written)
    return [cat_file] * len(records)


def append_entity_history(
    cat_file: str, written_page_records: List[Tuple[str, Dict[str, Any]]]
) -> None:
    """Enregistre un snapshot par entité après écriture disque (Story 3.9)."""
    from core.context.context_builder import PROJECT_ROOT_DIR
    from services.gdd_entity_history import record_entity_change

    stem = category_stem_to_list_category_key(Path(cat_file).stem) or Path(cat_file).stem
    for _pid, rec_out in written_page_records:
        nom = str(rec_out.get("Nom") or "").strip() or "unknown"
        try:
            record_entity_change(
                PROJECT_ROOT_DIR,
                stem,
                nom,
                dict(rec_out),
                source="notion_sync",
            )
        except OSError as exc:
            logger.warning(
                "Historique entité GDD ignoré (%s / %s): %s",
                stem,
                nom,
                exc,
            )
        try:
            from services.gdd_context_precompile import (
                get_or_create_precompile_context_builder,
                precompile_entity,
            )

            cb = get_or_create_precompile_context_builder()
            precompile_entity(cb, category_stem=stem, record=dict(rec_out))
        except Exception as exc:
            logger.warning(
                "Précompilation contexte ignorée (%s / %s): %s",
                stem,
                nom,
                exc,
            )
