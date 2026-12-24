"""Horodatage commun aux réponses de l'API et aux journaux."""
from datetime import datetime, timezone


def utc_now_iso() -> str:
    """Retourne l'heure UTC en ISO 8601, suffixée ``Z``.

    ``isoformat()`` écrit déjà ``+00:00`` : lui ajouter un ``Z`` donnait une date que personne ne sait relire.
    """
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
