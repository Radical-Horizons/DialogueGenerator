"""Signal « je suis vivant » vers un surveillant extérieur (healthchecks.io ou équivalent).

C'est son absence qui alerte : serveur éteint, sauvegarde ou envoi en échec se voient de la même
façon, sans que l'application ait à prévenir de sa propre panne.
"""

from __future__ import annotations

import urllib.request

_TIMEOUT_SECONDS = 15


class SceneBackupHeartbeat:
    """Adresse à appeler ; elle vaut un secret, donc aucune erreur ni aucun journal ne la cite."""

    def __init__(self, url: str) -> None:
        """Retient l'adresse.

        Args:
            url: Adresse propre à ce serveur, donnée par le surveillant.
        """
        self._url = url

    def ping(self) -> None:
        """Appelle l'adresse une fois.

        Raises:
            OSError: Surveillant injoignable ou réponse en erreur (``urllib.error`` en hérite).
            ValueError: Adresse mal écrite.
        """
        with urllib.request.urlopen(self._url, timeout=_TIMEOUT_SECONDS):
            pass
