"""Schémas Pydantic pour les endpoints document (GET/PUT) avec revision.

Story 16.2 : document canonique, schemaVersion, revision ; pas de nodes/edges au top level.
"""
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from api.schemas.dialogue_access import DialogueCapabilitiesResponse
from services.scene_version_service import RequestedOrigin, VersionOrigin

ValidationMode = Literal["draft", "export"]


class ValidationErrorItem(BaseModel):
    """Une erreur de validation structurée (code, message, path)."""

    code: str = Field(..., description="Code d'erreur (ex. missing_choice_id, validation_error)")
    message: str = Field(..., description="Message lisible")
    path: str = Field(default="", description="Chemin JSON ou champ concerné")


class DocumentGetResponse(BaseModel):
    """Réponse GET /documents/{id} : document persisté + schemaVersion + revision."""

    document: Dict[str, Any] = Field(..., description="Document canonique (schemaVersion, nodes)")
    schemaVersion: str = Field(..., description="Version du schéma depuis le document")
    revision: int = Field(..., ge=1, description="Numéro de révision du document")
    capabilities: Optional[DialogueCapabilitiesResponse] = Field(
        default=None,
        description="Capacités CRUD de l'utilisateur courant.",
    )
    saveId: Optional[str] = Field(
        default=None,
        description=(
            "``saveId`` de l'enregistrement qui a écrit cette révision, s'il s'est nommé : un client "
            "dont la réponse s'est perdue y reconnaît son propre envoi."
        ),
    )
    recoveredRevision: Optional[int] = Field(
        default=None,
        description=(
            "Révision posée quand la scène est revenue d'une sauvegarde. Un client parti d'une "
            "révision plus basse, mais au-dessus de ``recoveredFromRevision``, tient une scène plus "
            "avancée : il la garde entière, sans fusion."
        ),
    )
    recoveredFromRevision: Optional[int] = Field(
        default=None,
        description=(
            "Dernière révision d'avant la récupération dont la scène descend : celle de l'archive, "
            "puis celle de l'onglet le plus avancé qui a remis la sienne."
        ),
    )


class PutDocumentRequest(BaseModel):
    """Corps PUT /documents/{id} : document + revision + optionnel validationMode."""

    document: Dict[str, Any] = Field(..., description="Document canonique (schemaVersion, nodes)")
    revision: int = Field(..., ge=1, description="Révision côté client (pour optimistic locking)")
    validationMode: ValidationMode = Field(
        default="draft",
        description="draft: validation non bloquante (autosave) ; export: validation bloquante.",
    )
    createOnly: bool = Field(
        default=False,
        description="Refuse atomiquement toute création si le document existe déjà.",
    )
    mustExist: bool = Field(
        default=False,
        description=(
            "Refuse toute création : le client édite un document déjà persisté. "
            "Un document supprimé entre-temps donne 404 au lieu d'être recréé."
        ),
    )
    versionOrigin: Optional[RequestedOrigin] = Field(
        default=None,
        description=(
            "Ce qui remplace l'état présent (première pose d'un lot, renommage, restauration, "
            "fusion après un 409, conflit de texte après un 409, scène ouverte avant une "
            "récupération) : le serveur garde cet état comme version de la scène, sous ce libellé."
        ),
    )
    saveId: Optional[str] = Field(
        default=None, max_length=64, description="Nom de cet enregistrement, choisi par le client."
    )
    afterSaveId: Optional[str] = Field(
        default=None,
        max_length=64,
        description=(
            "Enregistrement encore sans réponse dont ``revision`` devine le résultat (page quittée "
            "pendant l'envoi). 409 si la révision présente vient d'un autre."
        ),
    )
    recoveredFromRevision: Optional[int] = Field(
        default=None,
        ge=1,
        description=(
            "Scène remise entière à la place d'une sauvegarde : révision, d'avant la récupération, "
            "d'où elle part."
        ),
    )


class PutDocumentResponse(BaseModel):
    """Réponse PUT /documents/{id} en succès : revision + validationReport."""

    revision: int = Field(..., ge=1, description="Nouvelle révision après persistance")
    validationReport: List[ValidationErrorItem] = Field(
        default_factory=list,
        description="Erreurs de validation structurées (code, message, path)",
    )
    flagThresholdWarnings: List[str] = Field(
        default_factory=list,
        description="Alertes non bloquantes seuils flags dialogue (Story 9.1)",
    )


# --- Layout (Story 16.3) ---


class LayoutGetResponse(BaseModel):
    """Réponse GET /documents/{id}/layout : layout persisté + revision."""

    layout: Dict[str, Any] = Field(..., description="Layout libre (positions, viewport, etc.)")
    revision: int = Field(..., ge=1, description="Numéro de révision du layout")


class PutLayoutRequest(BaseModel):
    """Corps PUT /documents/{id}/layout : layout + revision (optimistic locking)."""

    layout: Dict[str, Any] = Field(..., description="Layout libre (positions, viewport, etc.)")
    revision: int = Field(..., ge=1, description="Révision côté client (pour optimistic locking)")


class PutLayoutResponse(BaseModel):
    """Réponse PUT /documents/{id}/layout en succès : revision."""

    revision: int = Field(..., ge=1, description="Numéro de révision après persistance")


class CopySceneResponse(BaseModel):
    """Réponse POST /documents/{id}/copy : la scène née de la copie."""

    documentId: str = Field(..., description="Identifiant de la copie")
    title: str = Field(..., description="Titre de la copie : « Titre (copie) », « (copie 2) »…")


# --- Versions de la scène (Story 10.5) ---


class SceneVersionStamp(BaseModel):
    """Dernière modification d'un état de la scène."""

    at: str = Field(..., description="Date ISO UTC")
    by: Optional[str] = Field(default=None, description="Nom de l'auteur, s'il est connu")


class SceneVersionItem(SceneVersionStamp):
    """Une version de la liste ; ``at`` et ``by`` sont ceux de l'état gardé."""

    id: str = Field(..., description="Identifiant horodaté de la version")
    origin: VersionOrigin = Field(..., description="Ce qui a remplacé cet état")
    name: Optional[str] = Field(default=None, description="Nom donné par un auteur")
    replyCount: int = Field(..., ge=0, description="Nombre de répliques écrites")


class SceneVersionListResponse(BaseModel):
    """Réponse GET /documents/{id}/versions, de la plus récente à la plus ancienne."""

    current: Optional[SceneVersionStamp] = Field(
        default=None, description="Dernière modification de la scène actuelle"
    )
    versions: List[SceneVersionItem] = Field(default_factory=list)


class SceneVersionResponse(BaseModel):
    """Réponse GET /documents/{id}/versions/{version_id} : contenu entier."""

    version: SceneVersionItem
    document: Dict[str, Any] = Field(..., description="Document canonique, sans fiche de scène")
    scene: Optional[Dict[str, Any]] = Field(default=None, description="Fiche de scène")
    layout: Optional[Dict[str, Any]] = Field(default=None, description="Positions du graphe")


class PatchSceneVersionRequest(BaseModel):
    """Corps PATCH /documents/{id}/versions/{version_id}."""

    name: Optional[str] = Field(
        ..., max_length=120, description="Nom de la version ; vide ou null le retire"
    )


# --- Journal d'édition (Story 20.17, A12) ---

#: Taille maximale d'un journal d'édition sérialisé (413 au-delà).
EDIT_JOURNAL_MAX_BYTES = 2 * 1024 * 1024


class EditJournalContent(BaseModel):
    """Contenu du journal : une entrée par réplique (versions, variantes, provenance, notes écartées)."""

    model_config = {"extra": "allow"}

    entries: Dict[str, Dict[str, Any]] = Field(
        default_factory=dict,
        description="Entrées par id de nœud : versions, variants, provenance, dismissed",
    )


class EditJournalGetResponse(BaseModel):
    """Réponse GET /documents/{id}/journal (et corps du 409) : journal + révision propre."""

    journal: Dict[str, Any] = Field(..., description="Journal d'édition ({entries: {...}})")
    revision: int = Field(..., ge=1, description="Révision du journal (indépendante du document)")
    recoveredRevision: Optional[int] = Field(
        default=None, description="Comme celle du document, à la révision du journal."
    )


class PutEditJournalRequest(BaseModel):
    """Corps PUT /documents/{id}/journal : journal complet + révision connue du client."""

    journal: EditJournalContent = Field(..., description="Journal d'édition complet")
    revision: int = Field(..., ge=1, description="Révision du journal côté client")


class PutEditJournalResponse(BaseModel):
    """Réponse PUT /documents/{id}/journal en succès."""

    revision: int = Field(..., ge=1, description="Révision du journal après écriture")
