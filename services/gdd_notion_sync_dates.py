"""Date de synchro des fiches, tenue par la synchro à côté des bases.

La date d'un fichier ne la donne pas : un ``git pull`` la réécrit. Le GDD arrive en production par
git, donc ce fichier est versionné avec les fiches. Il n'a pas l'extension ``.json`` : tout ``*.json``
de ce dossier est lu comme une base.
"""
from __future__ import annotations

import json
import logging
from collections.abc import Iterable, Mapping
from datetime import datetime, timezone
from pathlib import Path

from services.gdd_notion_atomic_io import write_json_atomic
from services.gdd_notion_sync_utils import category_stem_to_list_category_key

logger = logging.getLogger(__name__)

SYNC_DATES_FILE = ".dates_synchro"

#: Date de la dernière relecture entière d'une base ; les autres clés sont des ``notion_page_id``.
WHOLE_BASE = "base"

#: Dossier de la base (``personnages``) → date de la base et des fiches synchronisées seules depuis.
SyncDates = Mapping[str, Mapping[str, str]]


def read_sync_dates(path: Path) -> dict[str, dict[str, str]]:
    """Dates enregistrées ; vide si le fichier est absent ou son contenu abîmé.

    Raises:
        OSError: Fichier impossible à ouvrir. Le dire vide ferait effacer les dates des autres
            bases à la prochaine écriture.
    """
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except ValueError as exc:
        logger.warning("Dates de synchro illisibles, ignorées (%s) : %s", path, exc)
        return {}
    return raw if isinstance(raw, dict) else {}


def dates_as_of(dates: SyncDates, moment: datetime) -> dict[str, dict[str, str]]:
    """Dates d'un GDD revenu à ``moment`` : aucune ne peut lui être postérieure.

    Args:
        dates: Dates du GDD remplacé.
        moment: Date (UTC) du contenu rétabli.
    """
    limit = moment.isoformat(timespec="seconds")
    return {
        base: {key: min(date, limit) for key, date in entries.items()}
        for base, entries in dates.items()
    }


def synced_at(dates: SyncDates, category_key: str, page_id: str) -> str | None:
    """Date de synchro d'une fiche (ISO UTC) ; ``None`` si la synchro ne l'a pas notée."""
    base = dates.get(category_key, {})
    return base.get(page_id) or base.get(WHOLE_BASE)


def record_synced(gdd_root: Path, category_file: str, page_ids: Iterable[str] | None = None) -> None:
    """Date de maintenant les fiches qui viennent d'être écrites.

    Une base relue en entier tient en une ligne : une sync complète ne change pas une ligne par
    fiche. Seules les bases découpées en fiches montrent leur date ; les autres sont ignorées.

    Args:
        gdd_root: Dossier ``GDD_categories`` servi à l'application.
        category_file: Base écrite (``Personnages.json``).
        page_ids: Fiches écrites ; ``None`` = la base entière.

    Raises:
        OSError: Fichier des dates impossible à lire ou à écrire ; il est resté intact.
    """
    category_key = category_stem_to_list_category_key(Path(category_file).stem)
    if category_key is None:
        return
    path = gdd_root / SYNC_DATES_FILE
    dates = read_sync_dates(path)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    if page_ids is None:
        dates[category_key] = {WHOLE_BASE: now}
    else:
        dates.setdefault(category_key, {}).update(dict.fromkeys(page_ids, now))
    write_json_atomic(path, dict(sorted(dates.items())))
