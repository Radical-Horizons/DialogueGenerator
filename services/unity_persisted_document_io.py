"""Lecture sécurisée de documents Unity persistés sur disque (Story 5.2 / 5.3)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

from core.errors import AuthorFacingError
from services.configuration_service import ConfigurationService
from services.unity_document_format import to_canonical_document

#: Fichier de scène présent mais abîmé : la seule issue pour l'auteur est la sauvegarde.
DAMAGED_SCENE_MESSAGE = (
    "Le fichier de cette scène est abîmé. Récupérer la scène dans Réglages › Sauvegardes."
)

#: Fichier que le disque refuse de lire, sans qu'on sache s'il est abîmé.
UNREADABLE_SCENE_MESSAGE = (
    "Le fichier de cette scène ne se lit pas sur le serveur. "
    "Réessayer ; si l'erreur revient, prévenir l'administrateur."
)


class ScenesFolderUnavailableError(AuthorFacingError):
    """Dossier des scènes absent ou inaccessible : une panne du serveur, pas une faute de la scène."""

    def __init__(self, request_id: Optional[str] = None) -> None:
        """Ne prend que la requête : la panne n'a rien à préciser à l'auteur."""
        super().__init__(
            "Le serveur n'accède plus au dossier des scènes. Réessayer dans un instant ; "
            "si l'erreur revient, prévenir l'administrateur.",
            status_code=503,
            code="SCENES_FOLDER_UNAVAILABLE",
            request_id=request_id,
        )


def resolve_unity_dir(
    config_service: ConfigurationService,
    request_id: Optional[str] = None,
) -> Path:
    """Retourne le répertoire Unity dialogues.

    Args:
        config_service: Service de configuration.
        request_id: ID requête pour les exceptions.

    Returns:
        Chemin du répertoire Unity dialogues.

    Raises:
        ScenesFolderUnavailableError: Dossier absent ou inaccessible.
    """
    unity_path = config_service.get_unity_dialogues_path()
    if not unity_path:
        raise ScenesFolderUnavailableError(request_id)
    return Path(unity_path)


def read_document_blob(base_dir: Path, document_id: str) -> dict:
    """Lit le fichier JSON document. Lève FileNotFoundError si absent.

    Args:
        base_dir: Répertoire contenant les fichiers ``{document_id}.json``.
        document_id: Identifiant sans extension.

    Returns:
        Document à la forme canonique, quel que soit l'âge du fichier.

    Raises:
        FileNotFoundError: Document absent.
        json.JSONDecodeError: JSON invalide.
        ValueError: Le JSON n'est ni un objet, ni une liste.
    """
    path = base_dir / f"{document_id}.json"
    if not path.is_file():
        raise FileNotFoundError(f"Document {document_id} non trouvé")
    return to_canonical_document(json.loads(path.read_text(encoding="utf-8")))
