"""Liste d'identifiants passée à une requête en un seul paramètre.

SQLite borne le nombre de paramètres d'une requête (32 766, 999 avant la 3.32) : un ``?`` par
identifiant ferait échouer le listing d'une grande bibliothèque.
"""

from __future__ import annotations

from collections.abc import Iterable
import json
from typing import Final

#: S'écrit après un nom de colonne ; son paramètre est ``id_list(…)``.
IN_ID_LIST: Final = "IN (SELECT value FROM json_each(?))"


def id_list(ids: Iterable[str]) -> str:
    """Paramètre attendu par ``IN_ID_LIST``."""
    return json.dumps(list(ids))
