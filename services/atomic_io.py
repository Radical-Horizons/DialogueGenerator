"""Écriture atomique des fichiers d'état : un lecteur voit l'ancien contenu ou le nouveau.

Un fichier ouvert en ``"w"`` est vidé avant d'être rempli : un arrêt, un disque plein ou un
processus tué entre les deux laisse un fichier tronqué, que certains lecteurs prenaient
pour « rien d'enregistré » avant d'écraser le reste.
"""
from __future__ import annotations

import contextlib
import os
import time
import uuid
from pathlib import Path

_REPLACE_ATTEMPTS = 5


def write_text_atomic(path: Path, text: str, *, fsync: bool = True) -> None:
    """Remplace le contenu d'un fichier d'un seul coup, en UTF-8.

    Pour du JSON, l'appelant sérialise d'abord : une donnée non sérialisable échoue alors
    avant toute écriture.

    Args:
        path: Fichier cible ; son dossier est créé au besoin, un lien symbolique est suivi.
        text: Contenu complet.
        fsync: Attend que le contenu soit sur le disque avant de remplacer l'ancien, pour
            survivre aussi à une coupure de courant. À couper pour des écritures en masse
            que l'on sait refaire.

    Raises:
        OSError: Écriture ou remplacement impossible ; l'ancien fichier est intact.
    """
    target = path.resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    # Nom unique : deux écrivains partageant un même temporaire publieraient un mélange.
    # Court : les fiches du GDD ont des noms longs, et Windows limite le chemin entier.
    temporary = target.with_name(f"{target.name}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        with open(temporary, "w", encoding="utf-8") as handle:
            handle.write(text)
            if fsync:
                handle.flush()
                os.fsync(handle.fileno())
        _replace_with_retry(temporary, target)
    finally:
        # Déjà renommé en cas de succès ; un nettoyage raté ne doit pas masquer l'erreur.
        with contextlib.suppress(OSError):
            temporary.unlink(missing_ok=True)


def _replace_with_retry(source: Path, target: Path) -> None:
    """``os.replace`` avec quelques reprises.

    Sous Windows, un lecteur (autre processus, antivirus) qui tient le fichier ouvert fait
    échouer le remplacement pendant un instant.

    Args:
        source: Fichier temporaire complet.
        target: Fichier à remplacer.

    Raises:
        PermissionError: Fichier toujours tenu après la dernière reprise.
    """
    for attempt in range(1, _REPLACE_ATTEMPTS + 1):
        try:
            os.replace(source, target)
            return
        except PermissionError:
            if attempt == _REPLACE_ATTEMPTS:
                raise
            time.sleep(0.05 * attempt)
