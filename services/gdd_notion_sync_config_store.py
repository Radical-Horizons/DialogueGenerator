"""Persistance configuration sync GDD Notion (hors secret en réponse API)."""
from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

from services.atomic_io import write_text_atomic
from services.gdd_notion_sync_utils import normalize_notion_id
from services.layered_config import GDD_SYNC_COLLECTIONS, LayeredConfigFile

logger = logging.getLogger(__name__)

DEFAULT_SETTINGS: Dict[str, Any] = {
    "schema_version": 1,
    "sync_interval_minutes": 60,
    "auto_sync_enabled": False,
    "sources": [],
    "included_categories": [],
    "mirror_rebuild_on_full_sync": False,
    "archive_retention_count": 10,
}


class GddNotionSyncConfigStore:
    """Réglages de la synchro (base versionnée et surcharge locale) et token sur disque."""

    def __init__(
        self,
        settings_path: Path,
        token_path: Path,
    ) -> None:
        """Initialise les chemins de persistance.

        Args:
            settings_path: Fichier JSON versionné des paramètres non secrets ; ce que
                l'administrateur change s'écrit dans sa surcharge locale.
            token_path: Fichier texte une ligne (token Notion), optionnel si NOTION_API_KEY.
        """
        self._settings = LayeredConfigFile(settings_path, GDD_SYNC_COLLECTIONS)
        self._token_path = token_path

    @property
    def token_path(self) -> Path:
        return self._token_path

    def load_settings(self) -> Dict[str, Any]:
        """Charge les réglages, complétés par les défauts."""
        return {**DEFAULT_SETTINGS, **self._settings.load()}

    def save_settings(self, data: Dict[str, Any]) -> None:
        """Écrit les réglages (sans token).

        Args:
            data: Réglages complets, tels que rendus par ``load_settings``.

        Raises:
            OSError: Écriture impossible, ou fichier illisible que l'écrire effacerait.
        """
        self._settings.save(data)

    def read_token(self) -> Optional[str]:
        """Lit le token depuis fichier dédié puis NOTION_API_KEY."""
        if self._token_path.exists():
            try:
                t = self._token_path.read_text(encoding="utf-8").strip()
                if t:
                    return t
            except OSError as exc:
                logger.warning("Lecture token sync GDD échouée: %s", exc)
        env = os.getenv("NOTION_API_KEY", "").strip()
        return env or None

    def write_token(self, token: str) -> None:
        """Persiste le token (fichier local restreint au déploiement)."""
        write_text_atomic(self._token_path, token.strip())

    def token_configured(self) -> bool:
        """True si un token fichier ou variable d'environnement est disponible."""
        return bool(self.read_token())

    def public_settings_view(self) -> Dict[str, Any]:
        """Vue sérialisable API (aucun secret)."""
        s = self.load_settings()
        return {
            "schema_version": s.get("schema_version", 1),
            "sync_interval_minutes": int(s.get("sync_interval_minutes") or 60),
            "auto_sync_enabled": bool(s.get("auto_sync_enabled")),
            "sources": list(s.get("sources") or []),
            "included_categories": list(s.get("included_categories") or []),
            "mirror_rebuild_on_full_sync": bool(s.get("mirror_rebuild_on_full_sync")),
            "archive_retention_count": max(
                1, int(s.get("archive_retention_count") or 10)
            ),
            "token_configured": self.token_configured(),
        }

    def validate_sources(self, sources: List[Dict[str, Any]]) -> None:
        """Valide la forme des sources (lève ValueError si invalide).

        Les pages Skill Notion IA (``Skills.json``, ``Gestion_de_*.json``…) sont
        refusées à l'enregistrement : elles ne doivent jamais être importées.
        """
        from services.gdd_notebooklm_export import _is_notion_skill_page

        for i, src in enumerate(sources):
            if not isinstance(src, dict):
                raise ValueError(f"sources[{i}] doit être un objet")
            if src.get("kind") not in ("database", "page"):
                raise ValueError(f"sources[{i}].kind doit être database ou page")
            if not str(src.get("category_file", "")).strip():
                raise ValueError(f"sources[{i}].category_file requis")
            cf = str(src.get("category_file", "")).strip()
            if _is_notion_skill_page(cf):
                raise ValueError(
                    f"sources[{i}].category_file '{cf}' est une page Skill Notion IA "
                    f"(préfixe 'skill' ou 'gestion_') — ces pages ne doivent pas être importées."
                )
            raw_id = str(src.get("notion_id", "")).strip()
            if not raw_id:
                raise ValueError(f"sources[{i}].notion_id requis")
            try:
                src["notion_id"] = normalize_notion_id(raw_id)
            except ValueError as exc:
                raise ValueError(f"sources[{i}].notion_id: {exc}") from exc
            raw_ds = src.get("notion_data_source_ids")
            if raw_ds is None:
                pass
            elif not isinstance(raw_ds, list):
                raise ValueError(
                    f"sources[{i}].notion_data_source_ids doit être une liste"
                )
            else:
                norm_ds: List[str] = []
                for j, d in enumerate(raw_ds):
                    if not isinstance(d, str) or not str(d).strip():
                        raise ValueError(
                            f"sources[{i}].notion_data_source_ids[{j}] "
                            "doit être une chaîne non vide"
                        )
                    try:
                        norm_ds.append(normalize_notion_id(str(d).strip()))
                    except ValueError as exc:
                        raise ValueError(
                            f"sources[{i}].notion_data_source_ids[{j}]: {exc}"
                        ) from exc
                src["notion_data_source_ids"] = norm_ds
